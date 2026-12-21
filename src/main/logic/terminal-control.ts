import { IpcMain, BrowserWindow } from 'electron'
import { spawn } from 'child_process'
import path from 'path'
import { securityAuditor } from '../core/security/SecurityAuditor'
import { activeTaskManager } from '../core/tasks/ActiveTaskManager'

const MAX_OUTPUT_BYTES = 512 * 1024 // 512KB per command execution
const DEFAULT_TIMEOUT_MS = 45000     // 45s hard limit

export default function registerSystemControl(ipcMain: IpcMain) {
  const sanitizePath = (inputPath: string) => {
    let clean = path.normalize(inputPath)
    if (clean.endsWith(path.sep)) clean = clean.slice(0, -1)
    return clean
  }

  ipcMain.handle('run-shell-command', async (_event, { command, cwd, taskId }) => {
    return new Promise((resolve) => {
      // 1. Security screening
      const validation = securityAuditor.validateShellCommand(command)
      if (!validation.allowed) {
        console.warn(`[TerminalControl] 🚨 Command blocked: ${validation.error}`)
        return resolve({
          success: false,
          output: `Command rejected by Security Policy: ${validation.error}`
        })
      }

      const safeCwd = cwd ? sanitizePath(cwd) : undefined
      const win = BrowserWindow.getAllWindows()[0]

      // 2. Task lifecycle and PID tracking in ActiveTaskManager
      const currentTaskId = taskId || activeTaskManager.generateTaskId('term')
      const task = activeTaskManager.createTask({
        taskId: currentTaskId,
        type: 'SYSTEM',
        target: 'powershell',
        currentAction: `Executing: ${command.substring(0, 40)}`,
        maxDurationMs: DEFAULT_TIMEOUT_MS
      })
      activeTaskManager.startTask(currentTaskId)

      let totalOutputBytes = 0
      let isTimedOut = false

      const child = spawn('powershell.exe', ['-Command', validation.command], {
        cwd: safeCwd,
        stdio: ['ignore', 'pipe', 'pipe']
      })

      if (child.pid) {
        activeTaskManager.registerChildProcess(currentTaskId, child.pid)
      }

      // Hard timeout guard
      const timer = setTimeout(() => {
        isTimedOut = true
        activeTaskManager.timeoutTask(currentTaskId, 'Execution timeout exceeded')
        try {
          if (child.pid) process.kill(child.pid)
        } catch {}
      }, DEFAULT_TIMEOUT_MS)

      child.stdout.on('data', (data) => {
        if (totalOutputBytes < MAX_OUTPUT_BYTES) {
          totalOutputBytes += data.length
          const output = data.toString()
          if (win) win.webContents.send('terminal-data', output)
        }
      })

      child.stderr.on('data', (data) => {
        if (totalOutputBytes < MAX_OUTPUT_BYTES) {
          totalOutputBytes += data.length
          const output = data.toString()
          if (win) win.webContents.send('terminal-data', `\x1b[31m${output}\x1b[0m`)
        }
      })

      child.on('close', (code) => {
        clearTimeout(timer)
        if (isTimedOut) {
          return resolve({ success: false, output: `Process timed out after ${DEFAULT_TIMEOUT_MS}ms` })
        }

        const msg = `\r\n[Process exited with code ${code}]\r\n`
        if (win) win.webContents.send('terminal-data', msg)

        if (code === 0) {
          activeTaskManager.completeTask(currentTaskId, 'Command completed successfully')
        } else {
          activeTaskManager.failTask(currentTaskId, `Process exited with code ${code}`)
        }

        resolve({ success: code === 0, output: `Completed with code ${code}` })
      })

      child.on('error', (err) => {
        clearTimeout(timer)
        if (win) win.webContents.send('terminal-data', `Error: ${err.message}`)
        activeTaskManager.failTask(currentTaskId, err.message)
        resolve({ success: false, output: err.message })
      })
    })
  })
}
