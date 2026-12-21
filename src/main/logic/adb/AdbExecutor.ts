import { spawn } from 'child_process'
import { AdbResolver } from './AdbResolver'
import { AdbExecResult, AdbTelemetryEvent } from './types'
import { AdbTimeoutError, AdbDaemonError, AdbNotFoundError } from './AdbErrors'
import { randomUUID } from 'crypto'

export interface ExecOptions {
  timeoutMs?: number
  retries?: number
  serial?: string
}

export class AdbExecutor {
  private resolver: AdbResolver
  private telemetryLog: AdbTelemetryEvent[] = []

  constructor(resolver: AdbResolver) {
    this.resolver = resolver
  }

  public getTelemetry() {
    return this.telemetryLog
  }

  public async execute(args: string[], options: ExecOptions = {}): Promise<AdbExecResult> {
    const { timeoutMs = 10000, retries = 0, serial } = options
    const operationId = randomUUID()
    
    let adbPath: string
    try {
      adbPath = await this.resolver.resolveAdbPath()
    } catch (e) {
      throw new AdbNotFoundError()
    }

    const commandArgs = serial ? ['-s', serial, ...args] : args

    let attempt = 0
    let lastError: any

    while (attempt <= retries) {
      attempt++
      const startTime = Date.now()
      try {
        const result = await this.spawnAdb(adbPath, commandArgs, timeoutMs)
        
        this.logTelemetry({
          operationId,
          timestamp: new Date().toISOString(),
          adbPath,
          selectedSerial: serial || null,
          commandArgs,
          durationMs: Date.now() - startTime,
          stdout: result.stdout,
          stderr: result.stderr,
          exitCode: result.exitCode
        })

        return result
      } catch (e: any) {
        lastError = e
        this.logTelemetry({
          operationId,
          timestamp: new Date().toISOString(),
          adbPath,
          selectedSerial: serial || null,
          commandArgs,
          durationMs: Date.now() - startTime,
          stdout: '',
          stderr: e.message,
          exitCode: null
        })

        if (e instanceof AdbTimeoutError) {
          // Timeout could trigger a retry
        } else {
          throw e // Don't retry parsing/spawn errors immediately without specialized logic
        }
      }
    }

    throw lastError
  }

  private spawnAdb(adbPath: string, args: string[], timeoutMs: number): Promise<AdbExecResult> {
    return new Promise((resolve, reject) => {
      const proc = spawn(adbPath, args, {
        shell: false,
        windowsHide: true,
        env: this.resolver.getPatchedEnv()
      })

      let stdout = ''
      let stderr = ''
      let timeout: NodeJS.Timeout | null = null

      if (timeoutMs > 0) {
        timeout = setTimeout(() => {
          proc.kill('SIGKILL')
          reject(new AdbTimeoutError(`ADB command timed out after ${timeoutMs}ms: adb ${args.join(' ')}`))
        }, timeoutMs)
      }

      proc.stdout?.on('data', (data) => {
        stdout += data.toString()
      })

      proc.stderr?.on('data', (data) => {
        stderr += data.toString()
      })

      proc.on('error', (err) => {
        if (timeout) clearTimeout(timeout)
        reject(new AdbDaemonError(`Spawn error: ${err.message}`))
      })

      proc.on('close', (code) => {
        if (timeout) clearTimeout(timeout)
        resolve({
          stdout: stdout.trim(),
          stderr: stderr.trim(),
          exitCode: code
        })
      })
    })
  }

  private logTelemetry(event: AdbTelemetryEvent) {
    this.telemetryLog.push(event)
    // Keep last 100 events
    if (this.telemetryLog.length > 100) {
      this.telemetryLog.shift()
    }
    console.log(`[ADB TELEMETRY] ${event.durationMs}ms | exit: ${event.exitCode} | adb ${event.commandArgs.join(' ')}`)
  }
}
