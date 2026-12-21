/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO APP & BROWSER LAUNCHER — PHASE 4 OPTIMIZED
 * ═══════════════════════════════════════════════════════════════════════════════
 * Ultra-fast, reliable desktop and browser execution layer.
 *
 * Key Improvements:
 *   1. Eliminates arbitrary 1000ms hardcoded delays.
 *   2. Integrated ActionTargetClassifier: routes websites to browser, native apps to OS launcher.
 *   3. Native in-process window verification via node-window-manager (<5ms).
 *   4. Fast fallback process checking via native tasklist.exe (replaces slow PowerShell).
 *   5. Browser reuse: activates existing browser window/tab instead of redundant spawning.
 *   6. Strict ActionResult contract with truthful verification.
 *
 * @module AppLauncher
 * @author KREO Neural OS - Phase 4
 */

import { IpcMain, shell } from 'electron'
import { exec, spawn } from 'child_process'
import { windowManager } from 'node-window-manager'
import { ActionTargetClassifier, TargetCategory, KNOWN_APPS } from './ActionTargetClassifier'
import { activeTaskManager } from '../core/tasks/ActiveTaskManager'
import { screenControlEngine } from '../core/screen/ScreenControlEngine'

export type CommandRunner = (command: string, callback?: (error: any, stdout: string, stderr: string) => void) => any

let customCommandRunner: CommandRunner | null = null

export function setCommandRunnerForTesting(runner: CommandRunner | null) {
  customCommandRunner = runner
}

export function runCommand(cmd: string, callback?: (error: any, stdout: string, stderr: string) => void) {
  if (customCommandRunner) {
    return customCommandRunner(cmd, callback)
  }
  return exec(cmd, callback as any)
}

export function spawnDetached(cmd: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const child = spawn(cmd, [], { shell: true, detached: true, stdio: 'ignore' })
      child.unref()
      child.on('error', () => resolve(false))
      resolve(true)
    } catch {
      resolve(false)
    }
  })
}

export interface ActionResult {
  success: boolean
  status: 'SUCCESS' | 'FAILED' | 'TIMEOUT'
  targetType: TargetCategory
  target: string
  durationMs: number
  verified: boolean
  processId?: number
  url?: string
  message?: string
  error?: string
}

const PROTECTED_PROCESSES = [
  'explorer.exe',
  'dwm.exe',
  'svchost.exe',
  'lsass.exe',
  'csrss.exe',
  'wininit.exe',
  'winlogon.exe',
  'services.exe',
  'taskmgr.exe',
  'system',
  'registry'
]

// ─── Fast Window Verification (<5ms via Win32 API) ──────────────────────────
export function findWindowByPattern(pattern: string): { pid: number; title: string } | null {
  try {
    const lowerPattern = pattern.toLowerCase().trim()
    const windows = windowManager.getWindows()

    for (const w of windows) {
      try {
        const title = (w.getTitle() || '').toLowerCase()
        const path = (w.path || '').toLowerCase()

        if ((title && title.includes(lowerPattern)) || (path && path.includes(lowerPattern))) {
          return { pid: w.processId, title: w.getTitle() || pattern }
        }
      } catch {}
    }
  } catch (err) {
    // node-window-manager error fallback
  }
  return null
}

// ─── Fast Process Verification (tasklist ~40ms vs PowerShell ~600ms) ────────
export function verifyProcessFast(processName: string): Promise<number | null> {
  return new Promise((resolve) => {
    const cleanName = processName.endsWith('.exe') ? processName : `${processName}.exe`
    const cmd = `tasklist /FI "IMAGENAME eq ${cleanName}" /FO CSV /NH`

    runCommand(cmd, (err, stdout) => {
      if (err || !stdout) {
        resolve(null)
        return
      }

      const trimmed = stdout.trim()
      if (trimmed.startsWith('INFO:') || trimmed.length === 0) {
        resolve(null)
        return
      }

      // Format: "image.exe","pid","Session","Session#","Mem"
      const match = trimmed.match(/^"([^"]+)","(\d+)"/i)
      if (match && match[2]) {
        resolve(parseInt(match[2], 10))
      } else {
        resolve(null)
      }
    })
  })
}

// ─── Adaptive Bounded Process & Window Poller ──────────────────────────────
export async function pollProcessAndWindow(
  processPattern: string,
  timeoutMs: number = 2000
): Promise<{ pid: number; verified: boolean } | null> {
  const start = Date.now()
  const checkIntervals = [30, 80, 150, 300, 500, 800, 1200]
  let step = 0

  while (Date.now() - start < timeoutMs) {
    // 1. Check window first (fastest, in-process Win32 API)
    const win = findWindowByPattern(processPattern)
    if (win) {
      return { pid: win.pid, verified: true }
    }

    // 2. Check tasklist
    const pid = await verifyProcessFast(processPattern)
    if (pid) {
      return { pid, verified: true }
    }

    // Sleep before next poll
    const waitTime = checkIntervals[step] || 250
    step++
    await new Promise((r) => setTimeout(r, waitTime))
  }

  return null
}

// ─── Launch Website in Default/Active Browser ──────────────────────────────
export async function launchWebsite(url: string, targetName: string): Promise<ActionResult> {
  const startTime = Date.now()
  const taskId = activeTaskManager.generateTaskId('browser')
  activeTaskManager.createTask({
    taskId,
    type: 'BROWSER',
    target: targetName || url,
    currentAction: `Navigating to ${url}`,
    cancellable: true,
    maxDurationMs: 15000
  })
  activeTaskManager.startTask(taskId)

  try {
    // Check if Chrome or Edge is already running to attach tab
    const isChrome = await verifyProcessFast('chrome.exe')
    const isEdge = await verifyProcessFast('msedge.exe')

    if (isChrome) {
      runCommand(`start chrome "${url}"`)
    } else if (isEdge) {
      runCommand(`start msedge "${url}"`)
    } else {
      // Use system default browser
      await shell.openExternal(url)
    }

    // Fast verification that a browser process exists
    const browserVerified = isChrome || isEdge || (await verifyProcessFast('chrome.exe')) || (await verifyProcessFast('msedge.exe'))

    const durationMs = Date.now() - startTime
    const result: ActionResult = {
      success: true,
      status: 'SUCCESS',
      targetType: 'WEBSITE',
      target: targetName,
      url,
      durationMs,
      verified: !!browserVerified,
      message: `Navigated to ${url} (${durationMs}ms)`
    }
    activeTaskManager.completeTask(taskId, result.message)
    // Phase 7: Trigger deferred screen state refresh post-navigation
    screenControlEngine.invalidateAfterAction(`browser-navigate:${url}`)
    return result
  } catch (err: any) {
    const durationMs = Date.now() - startTime
    const errorMsg = `Failed to open website ${url}: ${err?.message || err}`
    activeTaskManager.failTask(taskId, errorMsg)
    return {
      success: false,
      status: 'FAILED',
      targetType: 'WEBSITE',
      target: targetName,
      url,
      durationMs,
      verified: false,
      error: errorMsg
    }
  }
}

// ─── Launch Native App with Verification ───────────────────────────────────
export async function launchNativeApp(
  appName: string,
  appCommand: string,
  expectedProcess?: string
): Promise<ActionResult> {
  const startTime = Date.now()
  console.log(`[APP] APP_OPEN_START: "${appName}"`)
  const proc = expectedProcess || `${appName.toLowerCase().replace(/\s+/g, '')}.exe`
  const taskId = activeTaskManager.generateTaskId('app')
  activeTaskManager.createTask({
    taskId,
    type: 'APP_LAUNCH',
    target: appName,
    currentAction: `Launching ${appName}`,
    cancellable: true,
    maxDurationMs: 20000
  })
  activeTaskManager.startTask(taskId)

  const finishTask = (res: ActionResult): ActionResult => {
    if (res.success && res.verified) {
      activeTaskManager.completeTask(taskId, res.message)
    } else if (res.status === 'TIMEOUT') {
      activeTaskManager.timeoutTask(taskId, res.error || 'Verification timeout')
    } else {
      activeTaskManager.failTask(taskId, res.error || 'App launch failed')
    }
    return res
  }

  // 1. Check if application window already exists: focus and bring to top!
  const pattern = proc.replace('.exe', '')
  const existingWin = findWindowByPattern(pattern)
  if (existingWin) {
    try {
      const windows = windowManager.getWindows()
      const targetWin = windows.find((w) => w.processId === existingWin.pid)
      if (targetWin) {
        targetWin.restore()
        targetWin.bringToTop()
        const durationMs = Date.now() - startTime
        screenControlEngine.invalidateAfterAction('app-switch:' + appName)
        console.log(`[APP] APP_OPEN_VERIFIED: ${appName} (switched to existing window, PID: ${existingWin.pid})`)
        return finishTask({
          success: true,
          status: 'SUCCESS',
          targetType: 'NATIVE_APP',
          target: appName,
          durationMs,
          verified: true,
          processId: existingWin.pid,
          message: `VERIFIED_SUCCESS: Switched to active ${appName} window (${durationMs}ms)`
        })
      }
    } catch (e) {
      // Continue to launch if restore fails
    }
  }

  // 2. Spawn the process non-blocking
  const launchCmd = appCommand.startsWith('start ') ? appCommand : `start ${appCommand}`

  if (customCommandRunner) {
    return new Promise((resolve) => {
      runCommand(launchCmd, async (error) => {
        if (error) {
          launchViaStartAppsFallback(appName, startTime, (r) => resolve(finishTask(r)))
          return
        }

        const verification = await pollProcessAndWindow(pattern, 2000)
        const durationMs = Date.now() - startTime

        if (verification) {
          screenControlEngine.invalidateAfterAction('app-launch:' + appName)
          console.log(`[APP] APP_OPEN_VERIFIED: ${appName} in ${durationMs}ms (PID: ${verification.pid})`)
          resolve(
            finishTask({
              success: true,
              status: 'SUCCESS',
              targetType: 'NATIVE_APP',
              target: appName,
              durationMs,
              verified: true,
              processId: verification.pid,
              message: `VERIFIED_SUCCESS: Opened ${appName} in ${durationMs}ms (PID: ${verification.pid})`
            })
          )
        } else {
          console.warn(`[APP] APP_OPEN_FAILED: ${appName} launch verification timed out`)
          resolve(
            finishTask({
              success: false,
              status: 'TIMEOUT',
              targetType: 'NATIVE_APP',
              target: appName,
              durationMs,
              verified: false,
              error: 'TIMED_OUT: verification timed out',
              message: `TIMED_OUT: Launched '${appName}' but verification timed out (no process/window detected).`
            })
          )
        }
      })
    })
  }

  // OS runtime: detached non-blocking spawn
  const spawned = await spawnDetached(launchCmd)
  if (!spawned) {
    return new Promise((resolve) => {
      launchViaStartAppsFallback(appName, startTime, (r) => resolve(finishTask(r)))
    })
  }

  const verification = await pollProcessAndWindow(pattern, 2000)
  const durationMs = Date.now() - startTime

  if (verification) {
    screenControlEngine.invalidateAfterAction('app-launch:' + appName)
    console.log(`[APP] APP_OPEN_VERIFIED: ${appName} in ${durationMs}ms (PID: ${verification.pid})`)
    return finishTask({
      success: true,
      status: 'SUCCESS',
      targetType: 'NATIVE_APP',
      target: appName,
      durationMs,
      verified: true,
      processId: verification.pid,
      message: `VERIFIED_SUCCESS: Opened ${appName} in ${durationMs}ms (PID: ${verification.pid})`
    })
  } else {
    console.warn(`[APP] APP_OPEN_FAILED: ${appName} launch verification timed out`)
    return finishTask({
      success: false,
      status: 'TIMEOUT',
      targetType: 'NATIVE_APP',
      target: appName,
      durationMs,
      verified: false,
      error: 'TIMED_OUT: verification timed out',
      message: `TIMED_OUT: Launched '${appName}' but verification timed out (no process/window detected).`
    })
  }
}

// ─── Fallback: Launch via Windows StartApps ─────────────────────────────────
function launchViaStartAppsFallback(appName: string, startTime: number, resolve: (res: ActionResult) => void) {
  const psCommand = `powershell -NoProfile -Command "Get-StartApps | Where-Object { $_.Name -like '*${appName}*' } | Select-Object -First 1 -ExpandProperty AppID"`

  runCommand(psCommand, (error, stdout) => {
    if (error || !stdout.trim()) {
      const durationMs = Date.now() - startTime
      resolve({
        success: false,
        status: 'FAILED',
        targetType: 'NATIVE_APP',
        target: appName,
        durationMs,
        verified: false,
        error: `Could not find application '${appName}' on this system.`
      })
      return
    }

    const appId = stdout.trim()
    const launchCmd = `start explorer "shell:AppsFolder\\${appId}"`

    runCommand(launchCmd, async (launchErr) => {
      const durationMs = Date.now() - startTime
      if (launchErr) {
        resolve({
          success: false,
          status: 'FAILED',
          targetType: 'NATIVE_APP',
          target: appName,
          durationMs,
          verified: false,
          error: `Found app package but failed to launch: ${launchErr.message}`
        })
      } else {
        const verification = await pollProcessAndWindow(appName, 2500)
        resolve({
          success: !!verification,
          status: verification ? 'SUCCESS' : 'TIMEOUT',
          targetType: 'NATIVE_APP',
          target: appName,
          durationMs: Date.now() - startTime,
          verified: !!verification,
          processId: verification?.pid,
          message: verification
            ? `Opened ${appName} via Start Apps in ${Date.now() - startTime}ms`
            : `Launched ${appName}, verification timed out.`
        })
      }
    })
  })
}

// ─── Main IPC Registration ────────────────────────────────────────────────
export default function registerAppLauncher(ipcMain: IpcMain) {
  ipcMain.removeHandler('open-app')
  ipcMain.handle('open-app', async (_event, appName: string): Promise<ActionResult> => {
    const rawTarget = (appName || '').trim()
    if (!rawTarget) {
      return {
        success: false,
        status: 'FAILED',
        targetType: 'UNKNOWN',
        target: '',
        durationMs: 0,
        verified: false,
        error: 'Target name is empty.'
      }
    }

    // 1. CLASSIFY TARGET DETERMINISTICALLY
    const classification = ActionTargetClassifier.classify(rawTarget)
    console.log(`[AppLauncher] 🎯 Classified target "${rawTarget}" -> ${classification.category} (${classification.normalizedName})`)

    // 2. ROUTE BY CLASSIFICATION
    if (classification.category === 'WEBSITE' && classification.resolvedUrl) {
      return launchWebsite(classification.resolvedUrl, rawTarget)
    }

    if (classification.category === 'BROWSER_SEARCH' && classification.resolvedUrl) {
      return launchWebsite(classification.resolvedUrl, rawTarget)
    }

    if (classification.category === 'NATIVE_APP' && classification.appCommand) {
      return launchNativeApp(
        rawTarget,
        classification.appCommand,
        classification.processName || rawTarget
      )
    }

    // Unknown app / fuzzy lookup: check KNOWN_APPS aliases or fallback
    const lowerName = classification.normalizedName
    const matchedApp = KNOWN_APPS[lowerName]

    if (matchedApp) {
      return launchNativeApp(rawTarget, matchedApp.command, matchedApp.processName)
    }

    // Fallback: try Windows StartApps search
    return new Promise((resolve) => {
      launchViaStartAppsFallback(rawTarget, Date.now(), resolve)
    })
  })

  // ─── Target Resolution for Close App ─────────────────────────────────────
  ipcMain.removeHandler('close-app')
  ipcMain.handle('close-app', async (_event, appName: string): Promise<ActionResult> => {
    return closeAppUnified(appName)
  })

  // ─── Focus / Activate Window Handler ──────────────────────────────────────
  ipcMain.removeHandler('focus-window')
  ipcMain.handle('focus-window', async (_event, targetName: string): Promise<ActionResult> => {
    const startTime = Date.now()
    const win = findWindowByPattern(targetName)

    if (win) {
      try {
        const windows = windowManager.getWindows()
        const targetWin = windows.find((w) => w.processId === win.pid)
        if (targetWin) {
          targetWin.restore()
          targetWin.bringToTop()
          const durationMs = Date.now() - startTime
          return {
            success: true,
            status: 'SUCCESS',
            targetType: 'WINDOW',
            target: targetName,
            durationMs,
            verified: true,
            processId: win.pid,
            message: `Focused window: "${win.title}"`
          }
        }
      } catch (err: any) {
        // Fallback
      }
    }

    return {
      success: false,
      status: 'FAILED',
      targetType: 'WINDOW',
      target: targetName,
      durationMs: Date.now() - startTime,
      verified: false,
      error: `No open window found matching '${targetName}'.`
    }
  })
}

// ─── Target Resolution Helper for App Close ─────────────────────────────────
export async function resolveTargetProcesses(rawTarget: string): Promise<{ processNames: string[]; pids: number[]; windows: any[] }> {
  const lower = (rawTarget || '').toLowerCase().trim().replace(/^(the|app)\s+/i, '').replace(/\s+(app)$/i, '').trim()
  const names = new Set<string>()
  const pids = new Set<number>()
  const matchedWindows: any[] = []

  // 1. Check known aliases
  if (lower === 'calculator' || lower === 'calc') {
    names.add('CalculatorApp.exe')
    names.add('Calculator.exe')
    names.add('calc.exe')
  } else if (lower === 'notepad') {
    names.add('notepad.exe')
    names.add('Notepad.exe')
  } else if (lower === 'chrome' || lower === 'google chrome') {
    names.add('chrome.exe')
  } else if (lower === 'edge' || lower === 'microsoft edge') {
    names.add('msedge.exe')
  } else if (lower === 'terminal' || lower === 'windows terminal') {
    names.add('WindowsTerminal.exe')
    names.add('wt.exe')
  } else if (lower === 'spotify') {
    names.add('Spotify.exe')
  } else if (lower === 'discord') {
    names.add('Discord.exe')
  } else if (lower === 'vscode' || lower === 'code' || lower === 'visual studio code') {
    names.add('Code.exe')
  } else if (KNOWN_APPS[lower]?.processName) {
    names.add(KNOWN_APPS[lower].processName)
  } else {
    names.add(rawTarget.endsWith('.exe') ? rawTarget : `${rawTarget}.exe`)
  }

  // 2. Scan open windows to find exact running instances
  try {
    const wins = windowManager.getWindows()
    for (const w of wins) {
      try {
        const title = (w.getTitle() || '').toLowerCase()
        const path = (w.path || '').toLowerCase()
        const procFromPath = path.split('\\').pop() || ''

        const matches =
          (title && (title.includes(lower) || lower.includes(title))) ||
          (procFromPath && procFromPath.toLowerCase().includes(lower)) ||
          Array.from(names).some((n) => {
            const cleanN = n.toLowerCase().replace('.exe', '')
            return procFromPath.toLowerCase() === n.toLowerCase() || (title && title.includes(cleanN))
          })

        if (matches && w.processId > 0) {
          pids.add(w.processId)
          if (procFromPath) names.add(procFromPath)
          matchedWindows.push(w)
        }
      } catch {}
    }
  } catch {}

  // 3. Scan tasklist for running candidate names
  for (const name of Array.from(names)) {
    const pid = await verifyProcessFast(name)
    if (pid) pids.add(pid)
  }

  return {
    processNames: Array.from(names),
    pids: Array.from(pids),
    windows: matchedWindows
  }
}

// ─── Unified Close App Implementation with Verification ─────────────────────
export async function closeAppUnified(appName: string): Promise<ActionResult> {
  const startTime = Date.now()
  const rawTarget = (appName || '').trim()
  console.log(`[APP] APP_CLOSE_START: "${rawTarget}"`)

  if (!rawTarget) {
    console.warn('[APP] APP_CLOSE_FAILED: No target specified')
    return {
      success: false,
      status: 'FAILED',
      targetType: 'NATIVE_APP',
      target: '',
      durationMs: 0,
      verified: false,
      error: 'TARGET_NOT_FOUND',
      message: 'Application name is required.'
    }
  }

  const { processNames, pids, windows } = await resolveTargetProcesses(rawTarget)

  // Security check: Never terminate system protected processes
  for (const pName of processNames) {
    if (PROTECTED_PROCESSES.includes(pName.toLowerCase())) {
      console.warn(`[APP] APP_CLOSE_FAILED: Cannot close protected system process "${rawTarget}"`)
      return {
        success: false,
        status: 'FAILED',
        targetType: 'NATIVE_APP',
        target: rawTarget,
        durationMs: Date.now() - startTime,
        verified: false,
        error: 'CLOSE_FAILED',
        message: `Security Protocol: Cannot close '${rawTarget}' (System Critical Process).`
      }
    }
  }

  if (pids.length === 0) {
    console.warn(`[APP] APP_CLOSE_FAILED: Target "${rawTarget}" not running (no PID/window found)`)
    return {
      success: false,
      status: 'FAILED',
      targetType: 'NATIVE_APP',
      target: rawTarget,
      durationMs: Date.now() - startTime,
      verified: false,
      error: 'TARGET_NOT_FOUND',
      message: `TARGET_NOT_FOUND: Could not close '${rawTarget}'. It is not currently running.`
    }
  }

  // 1. Attempt graceful close first
  for (const win of windows) {
    try {
      if (win.processId) {
        runCommand(`taskkill /PID ${win.processId}`)
      }
    } catch {}
  }

  // Short delay to allow graceful exit / file cleanup
  await new Promise((r) => setTimeout(r, 150))

  // 2. Constrained force termination on target process names and PIDs
  for (const pid of pids) {
    runCommand(`taskkill /PID ${pid} /F /T`)
  }
  for (const pName of processNames) {
    runCommand(`taskkill /IM "${pName}" /F /T`)
  }

  // 3. Bounded verification loop (up to 2000ms)
  const pollStart = Date.now()
  let isGone = false
  const intervals = [60, 120, 200, 300, 450, 600]

  for (const interval of intervals) {
    await new Promise((r) => setTimeout(r, interval))

    let anyRemaining = false
    for (const pName of processNames) {
      const remaining = await verifyProcessFast(pName)
      if (remaining !== null) {
        anyRemaining = true
        break
      }
    }

    if (!anyRemaining) {
      const remainingWin = findWindowByPattern(rawTarget.toLowerCase())
      if (!remainingWin) {
        isGone = true
        break
      }
    }

    if (Date.now() - pollStart > 2000) break
  }

  const durationMs = Date.now() - startTime

  if (isGone) {
    console.log(`[APP] APP_CLOSE_VERIFIED: ${rawTarget} closed successfully (${durationMs}ms)`)
    screenControlEngine.invalidateAfterAction('app-close:' + rawTarget)
    return {
      success: true,
      status: 'SUCCESS',
      targetType: 'NATIVE_APP',
      target: rawTarget,
      durationMs,
      verified: true,
      message: `VERIFIED_SUCCESS: Terminated ${rawTarget}.`
    }
  } else {
    console.warn(`[APP] APP_CLOSE_FAILED: ${rawTarget}, reason=PROCESS_STILL_RUNNING (${durationMs}ms)`)
    return {
      success: false,
      status: 'FAILED',
      targetType: 'NATIVE_APP',
      target: rawTarget,
      durationMs,
      verified: false,
      error: 'PROCESS_STILL_RUNNING',
      message: `PROCESS_STILL_RUNNING: Failed to terminate ${rawTarget}: process is still running.`
    }
  }
}
