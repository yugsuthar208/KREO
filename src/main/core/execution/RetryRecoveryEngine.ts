/**
 * RetryRecoveryEngine — KREO Execution Subsystem
 *
 * Analyzes execution failures and proposes automatic recovery strategies.
 * Matches stdout/stderr against known failure patterns and generates
 * executable recovery commands. Enforces max 3 retries per original command.
 */

import { shellExecutionEngine } from './ShellExecutionEngine'
import type { ExecutionResult } from './ShellExecutionEngine'

// ─── Types ───────────────────────────────────────────────────────────────────

/** Type of recovery action */
type RecoveryType =
  | 'install_dependency'
  | 'clear_cache'
  | 'rebuild'
  | 'fix_permissions'
  | 'retry'

/** A proposed recovery strategy */
interface RecoveryStrategy {
  readonly type: RecoveryType
  readonly command: string
  readonly description: string
  readonly confidence: number
}

// ─── Failure Pattern Definitions ─────────────────────────────────────────────

interface FailurePattern {
  readonly pattern: RegExp
  readonly type: RecoveryType
  readonly command: string | ((match: RegExpMatchArray) => string)
  readonly description: string | ((match: RegExpMatchArray) => string)
  readonly confidence: number
}

/**
 * Master failure → recovery pattern registry.
 * Ordered by specificity — most specific patterns first for early matching.
 */
const FAILURE_PATTERNS: FailurePattern[] = [
  // ─── Missing Node Modules ──────────────────────────────────────────
  {
    pattern: /Cannot find module\s+['"]([@\w\-\/]+)['"]/i,
    type: 'install_dependency',
    command: (match) => {
      const moduleName = match[1]
      // Handle scoped packages and subpath imports
      const basePackage = moduleName.startsWith('@')
        ? moduleName.split('/').slice(0, 2).join('/')
        : moduleName.split('/')[0]
      return `npm install ${basePackage}`
    },
    description: (match) => `Install missing module: ${match[1]}`,
    confidence: 0.95
  },
  {
    pattern: /MODULE_NOT_FOUND/i,
    type: 'install_dependency',
    command: 'npm install',
    description: 'Run npm install to restore missing modules',
    confidence: 0.85
  },
  {
    pattern: /Could not resolve\s+['"](.+?)['"]/i,
    type: 'install_dependency',
    command: (match) => `npm install ${match[1].split('/')[0]}`,
    description: (match) => `Install unresolved package: ${match[1]}`,
    confidence: 0.8
  },
  {
    pattern: /peer dep missing:\s*(.+)/i,
    type: 'install_dependency',
    command: 'npm install --legacy-peer-deps',
    description: 'Install with legacy peer dependency resolution',
    confidence: 0.7
  },

  // ─── Permission Errors ──────────────────────────────────────────────
  {
    pattern: /EACCES:\s*permission denied/i,
    type: 'fix_permissions',
    command: 'echo "Run this terminal as Administrator to fix permission errors"',
    description: 'Permission denied — requires elevated privileges (Admin/sudo)',
    confidence: 0.9
  },
  {
    pattern: /PermissionDenied/i,
    type: 'fix_permissions',
    command: 'echo "Requires elevated privileges — run as Administrator"',
    description: 'PowerShell permission denied — requires Administrator',
    confidence: 0.85
  },
  {
    pattern: /Access is denied/i,
    type: 'fix_permissions',
    command: 'echo "Access denied — run as Administrator"',
    description: 'Windows access denied — requires Administrator',
    confidence: 0.85
  },

  // ─── Disk / Cache Issues ───────────────────────────────────────────
  {
    pattern: /ENOSPC/i,
    type: 'clear_cache',
    command: 'npm cache clean --force',
    description: 'Disk full — clear npm cache to free space',
    confidence: 0.9
  },
  {
    pattern: /npm\s+ERR!\s*code\s+ERESOLVE/i,
    type: 'clear_cache',
    command: 'npm install --force',
    description: 'Dependency resolution conflict — force install',
    confidence: 0.8
  },
  {
    pattern: /Integrity\s+check\s+failed/i,
    type: 'clear_cache',
    command: 'npm cache clean --force && npm install',
    description: 'Cache integrity failure — clean and reinstall',
    confidence: 0.85
  },
  {
    pattern: /ENOTEMPTY/i,
    type: 'clear_cache',
    command: 'Remove-Item -Recurse -Force node_modules; npm install',
    description: 'Directory not empty — nuke node_modules and reinstall',
    confidence: 0.75
  },

  // ─── TypeScript Errors ─────────────────────────────────────────────
  {
    pattern: /error\s+TS2307:\s*Cannot find module/i,
    type: 'install_dependency',
    command: 'npm install',
    description: 'TypeScript cannot find module — install dependencies',
    confidence: 0.8
  },
  {
    pattern: /error\s+TS\d{4,5}/i,
    type: 'rebuild',
    command: 'npx tsc --noEmit',
    description: 'TypeScript compilation error — attempt re-compilation',
    confidence: 0.5
  },

  // ─── Build Failures ────────────────────────────────────────────────
  {
    pattern: /Module build failed/i,
    type: 'rebuild',
    command: 'npm run build',
    description: 'Module build failed — retry build',
    confidence: 0.6
  },
  {
    pattern: /BUILD\s+FAIL/i,
    type: 'rebuild',
    command: 'npm run build',
    description: 'Build failure — retry build command',
    confidence: 0.5
  },
  {
    pattern: /COMPILATION\s+FAIL/i,
    type: 'rebuild',
    command: 'npm run build',
    description: 'Compilation failure — retry build',
    confidence: 0.5
  },

  // ─── Port Conflicts ────────────────────────────────────────────────
  {
    pattern: /EADDRINUSE.*?:(\d+)/i,
    type: 'retry',
    command: (match) => {
      const port = match[1] || '3000'
      return `Stop-Process -Id (Get-NetTCPConnection -LocalPort ${port} -ErrorAction SilentlyContinue).OwningProcess -Force -ErrorAction SilentlyContinue`
    },
    description: (match) => `Port ${match[1] || 'unknown'} in use — kill blocking process`,
    confidence: 0.75
  },

  // ─── Lock File Issues ──────────────────────────────────────────────
  {
    pattern: /npm\s+ERR!\s*code\s+ENOLOCK/i,
    type: 'install_dependency',
    command: 'npm install --package-lock-only && npm install',
    description: 'Missing package-lock — regenerate and install',
    confidence: 0.8
  },

  // ─── Generic Retry ─────────────────────────────────────────────────
  {
    pattern: /ETIMEDOUT|ECONNRESET|ECONNREFUSED|EAI_AGAIN/i,
    type: 'retry',
    command: '',  // Will be filled with the original command
    description: 'Network error — retry the command',
    confidence: 0.6
  }
]

// ─── Constants ───────────────────────────────────────────────────────────────

const MAX_RETRY_ATTEMPTS = 3

// ─── Engine ──────────────────────────────────────────────────────────────────

class RetryRecoveryEngine {
  /** Tracks retry counts per original command to enforce max attempts */
  private retryCounters: Map<string, number> = new Map()

  // ─── Analysis ──────────────────────────────────────────────────────────

  /**
   * Analyzes a failed execution result and determines a recovery strategy.
   * Scans both stdout and stderr against known failure patterns.
   * Returns null if no recovery strategy matches or max retries exceeded.
   * @param result The failed execution result to analyze
   * @returns Recovery strategy or null if unrecoverable
   */
  async analyzeFailure(result: ExecutionResult): Promise<RecoveryStrategy | null> {
    // Only analyze failures
    if (result.success) return null

    // Check retry limits
    const retryCount = this.retryCounters.get(result.command) || 0
    if (retryCount >= MAX_RETRY_ATTEMPTS) {
      console.warn(
        `[RetryRecoveryEngine] Max retries (${MAX_RETRY_ATTEMPTS}) exceeded for: ${result.command}`
      )
      return null
    }

    // Combine stdout and stderr for pattern matching
    const combinedOutput = `${result.stdout}\n${result.stderr}`

    for (const failurePattern of FAILURE_PATTERNS) {
      const match = combinedOutput.match(failurePattern.pattern)

      if (match) {
        // Resolve dynamic command/description strings
        const command =
          typeof failurePattern.command === 'function'
            ? failurePattern.command(match)
            : failurePattern.command || result.command

        const description =
          typeof failurePattern.description === 'function'
            ? failurePattern.description(match)
            : failurePattern.description

        const strategy: RecoveryStrategy = {
          type: failurePattern.type,
          command,
          description,
          confidence: failurePattern.confidence
        }

        console.log(
          `[RetryRecoveryEngine] Strategy found: ${strategy.type} — ` +
            `"${strategy.description}" (confidence: ${(strategy.confidence * 100).toFixed(0)}%)`
        )

        return strategy
      }
    }

    console.log('[RetryRecoveryEngine] No matching recovery pattern found')
    return null
  }

  // ─── Recovery Execution ────────────────────────────────────────────────

  /**
   * Executes a recovery strategy and returns the result.
   * Increments the retry counter for the original command.
   * @param strategy The recovery strategy to execute
   * @param cwd Optional working directory for the recovery command
   * @returns Execution result of the recovery command
   */
  async executeRecovery(
    strategy: RecoveryStrategy,
    cwd?: string
  ): Promise<ExecutionResult> {
    // Increment retry counter
    const currentCount = this.retryCounters.get(strategy.command) || 0
    this.retryCounters.set(strategy.command, currentCount + 1)

    console.log(
      `[RetryRecoveryEngine] EXECUTING RECOVERY: ${strategy.type} — ` +
        `attempt ${currentCount + 1}/${MAX_RETRY_ATTEMPTS} — ` +
        `cmd: "${strategy.command}"`
    )

    try {
      const result = await shellExecutionEngine.execute(
        strategy.command,
        cwd,
        60_000  // Recovery commands get a generous 60s timeout
      )

      if (result.success) {
        console.log('[RetryRecoveryEngine] RECOVERY SUCCESSFUL')
        // Reset the counter on success
        this.retryCounters.delete(strategy.command)
      } else {
        console.warn(
          `[RetryRecoveryEngine] Recovery command failed with exit code ${result.exitCode}`
        )
      }

      return result
    } catch (error: any) {
      const msg = error?.message || 'Unknown recovery execution error'
      console.error(`[RetryRecoveryEngine] Recovery execution failed: ${msg}`)

      return {
        stdout: '',
        stderr: msg,
        exitCode: -1,
        duration: 0,
        success: false,
        command: strategy.command
      }
    }
  }

  // ─── Utilities ─────────────────────────────────────────────────────────

  /**
   * Resets all retry counters. Call when starting a fresh workflow.
   */
  resetCounters(): void {
    this.retryCounters.clear()
  }

  /**
   * Returns the current retry count for a given command.
   */
  getRetryCount(command: string): number {
    return this.retryCounters.get(command) || 0
  }

  /**
   * Returns the maximum allowed retry attempts.
   */
  getMaxRetries(): number {
    return MAX_RETRY_ATTEMPTS
  }
}

// ─── Singleton Export ────────────────────────────────────────────────────────

export const retryRecoveryEngine = new RetryRecoveryEngine()
export default RetryRecoveryEngine
export type { RecoveryStrategy, RecoveryType }
