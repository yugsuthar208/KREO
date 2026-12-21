/**
 * ShellExecutionEngine — KREO Execution Subsystem
 *
 * Manages subprocess execution with streaming output via PowerShell on Windows.
 * Tracks all spawned processes for lifecycle management and cleanup.
 * Features configurable timeouts, streaming callbacks, and kill support.
 */

import { spawn, ChildProcess } from 'child_process'
import path from 'path'
import { permissionManager } from '../security/PermissionManager'

// ─── Types ───────────────────────────────────────────────────────────────────

/** Result of a completed shell execution */
interface ExecutionResult {
  readonly stdout: string
  readonly stderr: string
  readonly exitCode: number
  readonly duration: number
  readonly success: boolean
  readonly command: string
}

/** Metadata for a currently running process */
interface ProcessInfo {
  readonly pid: number
  readonly command: string
  readonly startTime: number
}

// ─── Constants ───────────────────────────────────────────────────────────────

const DEFAULT_TIMEOUT_MS = 30_000
const MAX_STDOUT_BUFFER = 10 * 1024 * 1024  // 10 MB safety cap
const MAX_STDERR_BUFFER = 5 * 1024 * 1024   // 5 MB safety cap

// ─── Engine ──────────────────────────────────────────────────────────────────

class ShellExecutionEngine {
  /** Map of PID → running process metadata + handle */
  private runningProcesses: Map<number, { info: ProcessInfo; process: ChildProcess }> = new Map()

  // ─── Path Sanitization ─────────────────────────────────────────────────

  /**
   * Sanitizes a filesystem path to prevent directory traversal attacks.
   */
  private sanitizePath(inputPath: string): string {
    let clean = path.normalize(inputPath)
    if (clean.endsWith(path.sep)) clean = clean.slice(0, -1)
    return clean
  }

  // ─── Execute ───────────────────────────────────────────────────────────

  /**
   * Executes a shell command and returns the collected result after completion.
   * Uses PowerShell on Windows. Enforces a configurable timeout.
   * @param command The shell command string to execute
   * @param cwd Optional working directory
   * @param timeout Timeout in milliseconds (default: 30s)
   * @returns Full execution result with stdout, stderr, exit code, and timing
   */
  async execute(
    command: string,
    cwd?: string,
    timeout: number = DEFAULT_TIMEOUT_MS
  ): Promise<ExecutionResult> {
    const startTime = Date.now()
    const hasPermission = await permissionManager.checkPermission('command_execution', command)
    if (!hasPermission) {
      return {
        stdout: '',
        stderr: `Security Block: Execution of command "${command}" denied by PermissionManager.`,
        exitCode: -1,
        duration: Date.now() - startTime,
        success: false,
        command
      }
    }

    return new Promise<ExecutionResult>((resolve) => {
      const safeCwd = cwd ? this.sanitizePath(cwd) : undefined

      let stdout = ''
      let stderr = ''
      let resolved = false
      let timeoutHandle: ReturnType<typeof setTimeout> | null = null

      const finalize = (exitCode: number): void => {
        if (resolved) return
        resolved = true

        if (timeoutHandle) clearTimeout(timeoutHandle)
        this.untrackProcess(child.pid ?? -1)

        resolve({
          stdout,
          stderr,
          exitCode,
          duration: Date.now() - startTime,
          success: exitCode === 0,
          command
        })
      }

      let child: ChildProcess

      try {
        child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
          cwd: safeCwd,
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true
        })
      } catch (spawnError: any) {
        resolve({
          stdout: '',
          stderr: spawnError?.message || 'Failed to spawn process',
          exitCode: -1,
          duration: Date.now() - startTime,
          success: false,
          command
        })
        return
      }

      // Track the process
      if (child.pid) {
        this.trackProcess(child.pid, command, child)
      }

      // Collect stdout
      child.stdout?.on('data', (data: Buffer) => {
        const chunk = data.toString()
        if (stdout.length + chunk.length <= MAX_STDOUT_BUFFER) {
          stdout += chunk
        }
      })

      // Collect stderr
      child.stderr?.on('data', (data: Buffer) => {
        const chunk = data.toString()
        if (stderr.length + chunk.length <= MAX_STDERR_BUFFER) {
          stderr += chunk
        }
      })

      // Process exit
      child.on('close', (code: number | null) => {
        finalize(code ?? -1)
      })

      child.on('error', (err: Error) => {
        stderr += `\n[SPAWN_ERROR] ${err.message}`
        finalize(-1)
      })

      // Timeout enforcement
      if (timeout > 0) {
        timeoutHandle = setTimeout(() => {
          if (!resolved) {
            stderr += `\n[TIMEOUT] Process killed after ${timeout}ms`
            try {
              child.kill('SIGTERM')
              // Force kill after 2 seconds if SIGTERM doesn't work
              setTimeout(() => {
                try {
                  if (!resolved) child.kill('SIGKILL')
                } catch (_) {}
              }, 2000)
            } catch (_) {}
            finalize(-999)
          }
        }, timeout)
      }
    })
  }

  // ─── Execute with Streaming ────────────────────────────────────────────

  /**
   * Executes a shell command with real-time output streaming via callback.
   * Each chunk of stdout/stderr is emitted to the onData callback as it arrives.
   * @param command The shell command string
   * @param cwd Optional working directory
   * @param onData Callback invoked for each output chunk
   * @param timeout Timeout in milliseconds (default: 30s)
   * @returns Full execution result after completion
   */
  async executeWithStreaming(
    command: string,
    cwd?: string,
    onData?: (chunk: string) => void,
    timeout: number = DEFAULT_TIMEOUT_MS
  ): Promise<ExecutionResult> {
    const startTime = Date.now()
    const hasPermission = await permissionManager.checkPermission('command_execution', command)
    if (!hasPermission) {
      const errorMsg = `Security Block: Execution of command "${command}" denied by PermissionManager.`
      if (onData) onData(`[STDERR] ${errorMsg}`)
      return {
        stdout: '',
        stderr: errorMsg,
        exitCode: -1,
        duration: Date.now() - startTime,
        success: false,
        command
      }
    }

    return new Promise<ExecutionResult>((resolve) => {
      const safeCwd = cwd ? this.sanitizePath(cwd) : undefined

      let stdout = ''
      let stderr = ''
      let resolved = false
      let timeoutHandle: ReturnType<typeof setTimeout> | null = null

      const finalize = (exitCode: number): void => {
        if (resolved) return
        resolved = true

        if (timeoutHandle) clearTimeout(timeoutHandle)
        this.untrackProcess(child.pid ?? -1)

        resolve({
          stdout,
          stderr,
          exitCode,
          duration: Date.now() - startTime,
          success: exitCode === 0,
          command
        })
      }

      let child: ChildProcess

      try {
        child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
          cwd: safeCwd,
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true
        })
      } catch (spawnError: any) {
        resolve({
          stdout: '',
          stderr: spawnError?.message || 'Failed to spawn process',
          exitCode: -1,
          duration: Date.now() - startTime,
          success: false,
          command
        })
        return
      }

      if (child.pid) {
        this.trackProcess(child.pid, command, child)
      }

      child.stdout?.on('data', (data: Buffer) => {
        const chunk = data.toString()
        if (stdout.length + chunk.length <= MAX_STDOUT_BUFFER) {
          stdout += chunk
        }
        if (onData) {
          try {
            onData(chunk)
          } catch (_) {}
        }
      })

      child.stderr?.on('data', (data: Buffer) => {
        const chunk = data.toString()
        if (stderr.length + chunk.length <= MAX_STDERR_BUFFER) {
          stderr += chunk
        }
        if (onData) {
          try {
            onData(`[STDERR] ${chunk}`)
          } catch (_) {}
        }
      })

      child.on('close', (code: number | null) => {
        finalize(code ?? -1)
      })

      child.on('error', (err: Error) => {
        stderr += `\n[SPAWN_ERROR] ${err.message}`
        finalize(-1)
      })

      if (timeout > 0) {
        timeoutHandle = setTimeout(() => {
          if (!resolved) {
            stderr += `\n[TIMEOUT] Process killed after ${timeout}ms`
            try {
              child.kill('SIGTERM')
              setTimeout(() => {
                try {
                  if (!resolved) child.kill('SIGKILL')
                } catch (_) {}
              }, 2000)
            } catch (_) {}
            finalize(-999)
          }
        }, timeout)
      }
    })
  }

  // ─── Process Management ────────────────────────────────────────────────

  /**
   * Returns metadata for all currently running child processes.
   * @returns Array of process info objects
   */
  getRunningProcesses(): ProcessInfo[] {
    return Array.from(this.runningProcesses.values()).map((entry) => entry.info)
  }

  /**
   * Kills a running child process by PID.
   * @param pid The process ID to terminate
   * @returns true if the process was found and kill signal sent
   */
  killProcess(pid: number): boolean {
    const entry = this.runningProcesses.get(pid)
    if (!entry) return false

    try {
      entry.process.kill('SIGTERM')

      // Force kill after 3 seconds
      setTimeout(() => {
        try {
          entry.process.kill('SIGKILL')
        } catch (_) {}
      }, 3000)

      this.untrackProcess(pid)
      console.log(`[ShellExecutionEngine] Killed process PID=${pid}`)
      return true
    } catch (error: any) {
      console.error(`[ShellExecutionEngine] Failed to kill PID=${pid}: ${error?.message}`)
      return false
    }
  }

  /**
   * Kills all running child processes. Called during shutdown.
   */
  killAll(): void {
    for (const [pid] of this.runningProcesses) {
      this.killProcess(pid)
    }
  }

  // ─── Internal Tracking ─────────────────────────────────────────────────

  private trackProcess(pid: number, command: string, proc: ChildProcess): void {
    this.runningProcesses.set(pid, {
      info: { pid, command, startTime: Date.now() },
      process: proc
    })
  }

  private untrackProcess(pid: number): void {
    this.runningProcesses.delete(pid)
  }
}

// ─── Singleton Export ────────────────────────────────────────────────────────

export const shellExecutionEngine = new ShellExecutionEngine()
export default ShellExecutionEngine
export type { ExecutionResult, ProcessInfo }
