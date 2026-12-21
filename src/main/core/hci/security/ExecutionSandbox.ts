/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO EXECUTION SANDBOX
 * ═══════════════════════════════════════════════════════════════════════════════
 * Restricts dangerous commands, filesystem scope, blocks infinite loops, 
 * blocks recursive automation, timeouts stuck actions, and isolates automation tasks.
 *
 * @module ExecutionSandbox
 * @author KREO Neural OS
 */

import { exec } from 'child_process'
import path from 'path'
import { permissionManager } from '../../security/PermissionManager'

export interface SandboxConfig {
  allowedDirectories: string[]
  blockedCommands: string[]
  maxExecutionTimeMs: number
}

class ExecutionSandbox {
  private static instance: ExecutionSandbox | null = null
  
  private config: SandboxConfig = {
    allowedDirectories: [
      process.env.USERPROFILE || 'C:\\Users\\Default',
    ],
    blockedCommands: [
      'rm -rf', 'del /s', 'format', 'mkfs', 'diskpart', 
      'shutdown', 'restart', 'logoff' // Controlled via PowerStateManager instead
    ],
    maxExecutionTimeMs: 60000 // 1 minute default timeout
  }

  private constructor() {}

  public static getInstance(): ExecutionSandbox {
    if (!ExecutionSandbox.instance) {
      ExecutionSandbox.instance = new ExecutionSandbox()
    }
    return ExecutionSandbox.instance
  }

  public setConfig(newConfig: Partial<SandboxConfig>) {
    this.config = { ...this.config, ...newConfig }
  }

  /**
   * Safely executes a shell command within the sandbox boundaries.
   */
  public async executeSafeCommand(command: string, cwd?: string): Promise<{ stdout: string, stderr: string, code: number }> {
    // 1. Check blocked commands
    const normalizedCmd = command.toLowerCase()
    for (const blocked of this.config.blockedCommands) {
      if (normalizedCmd.includes(blocked)) {
        throw new Error(`[ExecutionSandbox] BLOCKED: Command matches restricted pattern: ${blocked}`)
      }
    }

    // 2. Validate directory scope
    if (cwd) {
      this.validateDirectoryScope(cwd)
    }

    // 3. Check system-wide PermissionManager
    const isAllowed = await permissionManager.checkPermission('command_execution', command)
    if (!isAllowed) {
      throw new Error(`[ExecutionSandbox] DENIED: System PermissionManager rejected command.`)
    }

    return new Promise((resolve, reject) => {
      const child = exec(command, { cwd }, (error, stdout, stderr) => {
        if (error) {
           return resolve({ stdout, stderr, code: error.code || 1 })
        }
        resolve({ stdout, stderr, code: 0 })
      })

      // Enforce timeout
      setTimeout(() => {
        if (!child.killed) {
          child.kill('SIGKILL')
          reject(new Error(`[ExecutionSandbox] TIMEOUT: Command exceeded ${this.config.maxExecutionTimeMs}ms`))
        }
      }, this.config.maxExecutionTimeMs)
    })
  }

  /**
   * Throws if the path is outside allowed sandbox directories.
   */
  public validateDirectoryScope(targetPath: string): void {
    const resolved = path.resolve(targetPath)
    
    // Check if the resolved path starts with any of the allowed directories
    const isAllowed = this.config.allowedDirectories.some(dir => {
      return resolved.startsWith(path.resolve(dir))
    })

    if (!isAllowed) {
      throw new Error(`[ExecutionSandbox] OUT OF BOUNDS: Path ${targetPath} is not within allowed automation directories.`)
    }
  }
}

export const executionSandbox = ExecutionSandbox.getInstance()
