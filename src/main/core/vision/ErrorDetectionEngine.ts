/**
 * ErrorDetectionEngine — KREO Vision Subsystem
 *
 * Scans screen text for developer-facing errors: npm errors, Python tracebacks,
 * build failures, Git conflicts, TypeScript errors, PowerShell errors, and more.
 * Integrates with the OCR pipeline for full screen → text → error analysis.
 */

import { ocrProcessor } from './OCRProcessor'

// ─── Types ───────────────────────────────────────────────────────────────────

/** Classification of detected error types */
type ErrorType =
  | 'build_error'
  | 'runtime_error'
  | 'syntax_error'
  | 'dependency_error'
  | 'git_conflict'
  | 'unknown'

/** Severity levels for detected errors */
type ErrorSeverity = 'critical' | 'warning' | 'info'

/** A single detected error with context */
interface DetectedError {
  readonly type: ErrorType
  readonly severity: ErrorSeverity
  readonly message: string
  readonly context: string
}

/** Complete error analysis result */
interface ErrorAnalysis {
  readonly hasErrors: boolean
  readonly errors: DetectedError[]
  readonly rawText: string
  readonly timestamp: number
  readonly processingTimeMs: number
}

// ─── Error Pattern Definitions ───────────────────────────────────────────────

interface ErrorPattern {
  readonly pattern: RegExp
  readonly type: ErrorType
  readonly severity: ErrorSeverity
  readonly label: string
}

/**
 * Master pattern registry — ordered by specificity (most specific first).
 * Each pattern extracts context from the matched region.
 */
const ERROR_PATTERNS: ErrorPattern[] = [
  // ─── Git Conflicts ──────────────────────────────────────────────────
  {
    pattern: /^<{7}\s+\w+/m,
    type: 'git_conflict',
    severity: 'critical',
    label: 'Git merge conflict marker'
  },
  {
    pattern: /^={7}$/m,
    type: 'git_conflict',
    severity: 'critical',
    label: 'Git merge conflict separator'
  },
  {
    pattern: /^>{7}\s+\w+/m,
    type: 'git_conflict',
    severity: 'critical',
    label: 'Git merge conflict marker'
  },
  {
    pattern: /CONFLICT\s*\(.*?\):\s*Merge conflict/i,
    type: 'git_conflict',
    severity: 'critical',
    label: 'Git merge conflict'
  },

  // ─── TypeScript / tsc Errors ────────────────────────────────────────
  {
    pattern: /error\s+TS\d{4,5}:\s*.+/i,
    type: 'build_error',
    severity: 'critical',
    label: 'TypeScript compiler error'
  },
  {
    pattern: /TS\d{4,5}/,
    type: 'build_error',
    severity: 'warning',
    label: 'TypeScript error code'
  },

  // ─── NPM / Node Errors ─────────────────────────────────────────────
  {
    pattern: /npm\s+ERR!\s*.+/i,
    type: 'dependency_error',
    severity: 'critical',
    label: 'NPM error'
  },
  {
    pattern: /npm\s+warn\s*.+/i,
    type: 'dependency_error',
    severity: 'warning',
    label: 'NPM warning'
  },
  {
    pattern: /Cannot find module\s+['"](.+?)['"]/i,
    type: 'dependency_error',
    severity: 'critical',
    label: 'Missing Node module'
  },
  {
    pattern: /MODULE_NOT_FOUND/i,
    type: 'dependency_error',
    severity: 'critical',
    label: 'Module not found'
  },
  {
    pattern: /ENOENT:\s*no such file or directory/i,
    type: 'runtime_error',
    severity: 'critical',
    label: 'File not found (ENOENT)'
  },
  {
    pattern: /EACCES:\s*permission denied/i,
    type: 'runtime_error',
    severity: 'critical',
    label: 'Permission denied (EACCES)'
  },
  {
    pattern: /ENOSPC:\s*no space left/i,
    type: 'runtime_error',
    severity: 'critical',
    label: 'Disk full (ENOSPC)'
  },
  {
    pattern: /EADDRINUSE/i,
    type: 'runtime_error',
    severity: 'warning',
    label: 'Port already in use'
  },

  // ─── Python Tracebacks ──────────────────────────────────────────────
  {
    pattern: /Traceback\s*\(most recent call last\)/i,
    type: 'runtime_error',
    severity: 'critical',
    label: 'Python traceback'
  },
  {
    pattern: /^\s*(File\s+".*?",\s*line\s+\d+)/m,
    type: 'runtime_error',
    severity: 'warning',
    label: 'Python file reference in traceback'
  },
  {
    pattern: /(\w+Error):\s*.+/,
    type: 'runtime_error',
    severity: 'critical',
    label: 'Python exception'
  },
  {
    pattern: /ModuleNotFoundError:\s*No module named\s+['"](.+?)['"]/i,
    type: 'dependency_error',
    severity: 'critical',
    label: 'Python missing module'
  },
  {
    pattern: /ImportError:\s*.+/i,
    type: 'dependency_error',
    severity: 'critical',
    label: 'Python import error'
  },

  // ─── Syntax Errors ─────────────────────────────────────────────────
  {
    pattern: /SyntaxError:\s*.+/i,
    type: 'syntax_error',
    severity: 'critical',
    label: 'Syntax error'
  },
  {
    pattern: /Unexpected token\s*.+/i,
    type: 'syntax_error',
    severity: 'critical',
    label: 'Unexpected token'
  },
  {
    pattern: /Unterminated string/i,
    type: 'syntax_error',
    severity: 'critical',
    label: 'Unterminated string literal'
  },
  {
    pattern: /Parse error/i,
    type: 'syntax_error',
    severity: 'critical',
    label: 'Parse error'
  },

  // ─── Build / Compilation Errors ────────────────────────────────────
  {
    pattern: /BUILD\s+FAIL(ED|URE)/i,
    type: 'build_error',
    severity: 'critical',
    label: 'Build failure'
  },
  {
    pattern: /COMPILATION\s+FAIL(ED|URE)/i,
    type: 'build_error',
    severity: 'critical',
    label: 'Compilation failure'
  },
  {
    pattern: /error\[E\d{4}\]/i,
    type: 'build_error',
    severity: 'critical',
    label: 'Rust compiler error'
  },
  {
    pattern: /fatal error:/i,
    type: 'build_error',
    severity: 'critical',
    label: 'Fatal build error'
  },
  {
    pattern: /error:\s*Process completed with exit code [1-9]/i,
    type: 'build_error',
    severity: 'critical',
    label: 'Process non-zero exit'
  },

  // ─── PowerShell Errors ─────────────────────────────────────────────
  {
    pattern: /CategoryInfo\s*:\s*.+/i,
    type: 'runtime_error',
    severity: 'warning',
    label: 'PowerShell error category'
  },
  {
    pattern: /FullyQualifiedErrorId\s*:\s*.+/i,
    type: 'runtime_error',
    severity: 'warning',
    label: 'PowerShell error ID'
  },
  {
    pattern: /CommandNotFoundException/i,
    type: 'runtime_error',
    severity: 'critical',
    label: 'PowerShell command not found'
  },
  {
    pattern: /PermissionDenied/i,
    type: 'runtime_error',
    severity: 'critical',
    label: 'PowerShell permission denied'
  },

  // ─── Webpack / Vite / Bundler Errors ───────────────────────────────
  {
    pattern: /Module build failed/i,
    type: 'build_error',
    severity: 'critical',
    label: 'Module build failed'
  },
  {
    pattern: /ERROR in\s+.+\.(ts|js|tsx|jsx)/i,
    type: 'build_error',
    severity: 'critical',
    label: 'Bundler file error'
  },
  {
    pattern: /\[vite\]\s*(Internal server error|Pre-transform error)/i,
    type: 'build_error',
    severity: 'critical',
    label: 'Vite server error'
  },

  // ─── Generic Error Signals ─────────────────────────────────────────
  {
    pattern: /FATAL:\s*.+/i,
    type: 'runtime_error',
    severity: 'critical',
    label: 'Fatal error'
  },
  {
    pattern: /Unhandled\s*(Promise\s*)?Rejection/i,
    type: 'runtime_error',
    severity: 'critical',
    label: 'Unhandled rejection'
  },
  {
    pattern: /Error:\s+.{10,}/i,
    type: 'unknown',
    severity: 'warning',
    label: 'Generic error'
  }
]

// ─── Engine ──────────────────────────────────────────────────────────────────

class ErrorDetectionEngine {
  // ─── Full Pipeline ─────────────────────────────────────────────────────

  /**
   * Full vision pipeline: takes a raw screenshot buffer, runs OCR,
   * then scans the extracted text for developer errors.
   * @param imageBuffer Raw screenshot buffer (PNG/JPEG)
   * @returns Complete error analysis with raw text and detected errors
   */
  async analyzeScreen(imageBuffer: Buffer): Promise<ErrorAnalysis> {
    const startTime = Date.now()

    try {
      // Run OCR extraction
      const ocrResult = await ocrProcessor.extractText(imageBuffer)

      // Detect errors in the extracted text
      const errors = this.detectErrors(ocrResult.text)

      const analysis: ErrorAnalysis = {
        hasErrors: errors.length > 0,
        errors,
        rawText: ocrResult.text,
        timestamp: Date.now(),
        processingTimeMs: Date.now() - startTime
      }

      if (errors.length > 0) {
        console.log(
          `[ErrorDetectionEngine] DETECTED ${errors.length} error(s) — ` +
            `critical: ${errors.filter((e) => e.severity === 'critical').length}, ` +
            `warnings: ${errors.filter((e) => e.severity === 'warning').length}`
        )
      }

      return analysis
    } catch (error: any) {
      const msg = error?.message || 'Unknown analysis error'
      console.error(`[ErrorDetectionEngine] analyzeScreen failed: ${msg}`)

      // Return a safe failure result instead of throwing
      return {
        hasErrors: false,
        errors: [],
        rawText: '',
        timestamp: Date.now(),
        processingTimeMs: Date.now() - startTime
      }
    }
  }

  // ─── Pattern Detection ─────────────────────────────────────────────────

  /**
   * Scans raw text for developer error patterns using the master pattern registry.
   * Deduplicates errors and extracts surrounding context for each match.
   * @param text Raw text from OCR or any other source
   * @returns Array of detected errors with type, severity, and context
   */
  detectErrors(text: string): DetectedError[] {
    if (!text || text.trim().length === 0) return []

    const errors: DetectedError[] = []
    const seenMessages = new Set<string>()
    const lines = text.split('\n')

    for (const errorPattern of ERROR_PATTERNS) {
      const matches = text.match(new RegExp(errorPattern.pattern, 'gm'))

      if (!matches) continue

      for (const match of matches) {
        const normalizedMatch = match.trim()

        // Deduplicate identical messages
        const dedupeKey = `${errorPattern.type}:${normalizedMatch.substring(0, 80)}`
        if (seenMessages.has(dedupeKey)) continue
        seenMessages.add(dedupeKey)

        // Extract surrounding context (2 lines before and after)
        const context = this.extractContext(lines, normalizedMatch, 2)

        errors.push({
          type: errorPattern.type,
          severity: errorPattern.severity,
          message: `[${errorPattern.label}] ${normalizedMatch}`,
          context
        })
      }
    }

    // Sort: critical first, then warning, then info
    const severityOrder: Record<ErrorSeverity, number> = {
      critical: 0,
      warning: 1,
      info: 2
    }

    errors.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity])

    return errors
  }

  // ─── Context Extraction ────────────────────────────────────────────────

  /**
   * Extracts lines surrounding a matched error for context.
   * @param lines All text lines
   * @param matchText The matched error text
   * @param radius Number of context lines before and after
   * @returns Context string with surrounding lines
   */
  private extractContext(lines: string[], matchText: string, radius: number): string {
    // Find the line containing the match
    const matchLineIdx = lines.findIndex((line) =>
      line.includes(matchText.substring(0, Math.min(40, matchText.length)))
    )

    if (matchLineIdx === -1) {
      // Couldn't locate — return the match itself as context
      return matchText
    }

    const startIdx = Math.max(0, matchLineIdx - radius)
    const endIdx = Math.min(lines.length - 1, matchLineIdx + radius)

    return lines
      .slice(startIdx, endIdx + 1)
      .map((line) => line.trimEnd())
      .join('\n')
  }
}

// ─── Singleton Export ────────────────────────────────────────────────────────

export const errorDetectionEngine = new ErrorDetectionEngine()
export default ErrorDetectionEngine
export type { ErrorAnalysis, DetectedError, ErrorType, ErrorSeverity }
