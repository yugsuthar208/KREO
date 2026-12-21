/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO AI HARNESS — UNIVERSAL ACCESS TOOL HARNESS
 * ═══════════════════════════════════════════════════════════════════════════════
 * Grounded in the principles of AI Harness Engineering (ai-boost/awesome-harness-engineering).
 *
 * Provides KREO with universal access scaffolding across:
 *   1. CLI / Shell / PowerShell execution (system commands, scripts, compilers)
 *   2. File System operations (read, write, append, search, list, stat, delete)
 *   3. Network & REST API interaction (HTTP methods, headers, payload dispatch)
 *   4. System & Process Telemetry (active processes, CPU/memory, environment)
 *   5. Clipboard & OS Bridge
 *
 * Implements strict error surfaces, timeout guards, and security validation
 * following the "Writing Effective Tools for Agents" harness paradigm.
 *
 * @module UniversalAccessToolHarness
 * @author KREO Neural OS — AI Harness Subsystem
 */

import { spawn } from 'child_process'
import * as fs from 'fs'
import * as path from 'path'
import * as os from 'os'
import axios, { AxiosRequestConfig, Method } from 'axios'
import { permissionManager } from '../security/PermissionManager'
import { ExecutionResult } from '../capabilities/types'

export interface CommandOptions {
  verify?: () => Promise<boolean>
  signal?: AbortSignal
  cwd?: string
  timeout?: number
  shell?: string | boolean
  env?: Record<string, string>
}

export interface FileReadOptions {
  encoding?: BufferEncoding
  maxBytes?: number
}

export interface FileWriteOptions {
  overwrite?: boolean
  append?: boolean
}

export interface DirectoryListOptions {
  recursive?: boolean
  maxDepth?: number
}

export interface HttpRequestOptions {
  verify?: () => Promise<boolean>
  signal?: AbortSignal
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH' | 'HEAD'
  data?: any
  headers?: Record<string, string>
  params?: Record<string, any>
  timeout?: number
}

export class UniversalAccessToolHarness {
  private static instance: UniversalAccessToolHarness | null = null

  private constructor() {}

  private async verifyEffect(verify?: () => Promise<boolean>, signal?: AbortSignal): Promise<boolean> {
    if (!verify || signal?.aborted) return false
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      return await Promise.race([
        Promise.resolve().then(verify).then(result => result === true, () => false),
        new Promise<false>(resolve => { timer = setTimeout(() => resolve(false), 2500) })
      ])
    } finally { clearTimeout(timer) }
  }

  public static getInstance(): UniversalAccessToolHarness {
    if (!UniversalAccessToolHarness.instance) {
      UniversalAccessToolHarness.instance = new UniversalAccessToolHarness()
    }
    return UniversalAccessToolHarness.instance
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. CLI & SHELL EXECUTION HARNESS
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Executes any shell, PowerShell, or command-line program with streaming buffers,
   * deterministic timeouts, and return code verification.
   */
  public async executeCommand(command: string, options: CommandOptions = {}): Promise<ExecutionResult> {
    const startTime = Date.now()
    const timeoutMs = options.timeout ?? 30000

    try {
      if (!command || !command.trim()) {
        return {
          success: false,
          verified: false,
          error: 'EMPTY_COMMAND: No command string provided to execution harness.',
          executionTimeMs: 0
        }
      }

      // Security Clearance Gate
      if (options.signal?.aborted) return { success: false, verified: false, status: 'cancelled', error: 'EXECUTION_CANCELLED_BEFORE_DISPATCH' }
      const allowed = await permissionManager.checkPermission('command_execution', command)
      if (options.signal?.aborted) return { success: false, verified: false, status: 'cancelled', error: 'EXECUTION_CANCELLED_BEFORE_DISPATCH' }
      if (!allowed) {
        return {
          success: false,
          verified: false,
          error: `SECURITY_BLOCKED: Command "${command}" was rejected by KREO PermissionManager.`,
          executionTimeMs: Date.now() - startTime
        }
      }

      const isWin = os.platform() === 'win32'
      const cwd = options.cwd || process.cwd()

      // On Windows, prefer PowerShell execution for rich script support
      const shellCmd = isWin ? 'powershell.exe' : '/bin/bash'
      const shellArgs = isWin
        ? ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command]
        : ['-c', command]

      return new Promise<ExecutionResult>((resolve) => {
        let stdout = ''
        let stderr = ''
        let killed = false

        const proc = spawn(shellCmd, shellArgs, {
          cwd,
          env: { ...process.env, ...options.env },
          windowsHide: true
        })

        const terminate = () => {
          if (killed) return
          killed = true
          try {
            if (isWin && proc.pid) {
              // Kill the owned shell and its descendants, not just the shell wrapper.
              const killer = spawn('taskkill.exe', ['/PID', String(proc.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
              killer.on('error', () => proc.kill())
            } else {
              proc.kill('SIGKILL')
            }
          } catch {
            // Ignore kill errors
          }
        }
        const timer = setTimeout(terminate, timeoutMs)
        options.signal?.addEventListener('abort', terminate, { once: true })
        if (options.signal?.aborted) terminate()

        proc.stdout?.on('data', (chunk) => {
          stdout += chunk.toString()
          if (stdout.length > 5 * 1024 * 1024) {
            stdout = stdout.slice(0, 5 * 1024 * 1024) + '\n[OUTPUT TRUNCATED AT 5MB]'
          }
        })

        proc.stderr?.on('data', (chunk) => {
          stderr += chunk.toString()
          if (stderr.length > 2 * 1024 * 1024) {
            stderr = stderr.slice(0, 2 * 1024 * 1024) + '\n[ERRORS TRUNCATED AT 2MB]'
          }
        })

        proc.on('error', (err) => {
          clearTimeout(timer)
          options.signal?.removeEventListener('abort', terminate)
          resolve({
            success: false,
            verified: false,
            error: `EXECUTION_SPAWN_ERROR: ${err.message}`,
            executionTimeMs: Date.now() - startTime,
            processId: proc.pid
          })
        })

        proc.on('close', async (code) => {
          clearTimeout(timer)
          options.signal?.removeEventListener('abort', terminate)
          const duration = Date.now() - startTime

          if (killed) {
            resolve({
              success: false,
              verified: false,
              status: 'unknown',
              error: 'EXECUTION_INTERRUPTED: Termination requested; prior side effects require independent reconciliation.',
              executionTimeMs: duration,
              processId: proc.pid
            })
            return
          }

          const success = code === 0
          let verified = false
          verified = success && await this.verifyEffect(options.verify, options.signal)
          if (options.signal?.aborted) {
            resolve({ success: false, verified: false, status: 'unknown', error: 'EXECUTION_CANCELLED_AFTER_DISPATCH', executionTimeMs: duration })
            return
          }
          resolve({
            success,
            verified,
            status: success ? (verified ? 'COMPLETED' : 'accepted') : 'FAILED',
            errorCode: success ? undefined : `EXIT_CODE_${code}`,
            data: {
              stdout: stdout.trim(),
              stderr: stderr.trim(),
              exitCode: code,
              command
            },
            logs: stdout ? [stdout.trim()] : undefined,
            executionTimeMs: duration,
            processId: proc.pid
          })
        })
      })
    } catch (err: any) {
      return {
        success: false,
        verified: false,
        error: `EXECUTION_EXCEPTION: ${err?.message || String(err)}`,
        executionTimeMs: Date.now() - startTime
      }
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. FILE SYSTEM ACCESS HARNESS
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Reads file contents safely with optional byte slicing and encoding.
   */
  public async readFile(filePath: string, options: FileReadOptions = {}): Promise<ExecutionResult> {
    const startTime = Date.now()
    try {
      const resolved = path.resolve(filePath)
      const allowed = await permissionManager.checkPermission('file_read', resolved)
      if (!allowed) {
        return {
          success: false,
          verified: false,
          error: `SECURITY_BLOCKED: Access to read "${resolved}" denied by PermissionManager.`,
          executionTimeMs: Date.now() - startTime
        }
      }

      if (!fs.existsSync(resolved)) {
        return {
          success: false,
          verified: false,
          error: `FILE_NOT_FOUND: Target file does not exist at "${resolved}".`,
          executionTimeMs: Date.now() - startTime
        }
      }

      const stat = await fs.promises.stat(resolved)
      if (stat.isDirectory()) {
        return {
          success: false,
          verified: false,
          error: `TARGET_IS_DIRECTORY: Path "${resolved}" is a directory, not a file. Use listDirectory.`,
          executionTimeMs: Date.now() - startTime
        }
      }

      const maxBytes = options.maxBytes ?? 5 * 1024 * 1024 // 5MB cap default
      const encoding = options.encoding ?? 'utf8'

      if (stat.size > maxBytes) {
        const handle = await fs.promises.open(resolved, 'r')
        const buffer = Buffer.alloc(maxBytes)
        await handle.read(buffer, 0, maxBytes, 0)
        await handle.close()
        const content = buffer.toString(encoding)
        return {
          success: true,
          verified: true,
          data: {
            path: resolved,
            size: stat.size,
            truncated: true,
            maxBytes,
            content
          },
          executionTimeMs: Date.now() - startTime
        }
      }

      const content = await fs.promises.readFile(resolved, { encoding })
      return {
        success: true,
        verified: true,
        data: {
          path: resolved,
          size: stat.size,
          truncated: false,
          content
        },
        executionTimeMs: Date.now() - startTime
      }
    } catch (err: any) {
      return {
        success: false,
        verified: false,
        error: `FILE_READ_ERROR: ${err?.message || String(err)}`,
        executionTimeMs: Date.now() - startTime
      }
    }
  }

  /**
   * Writes or appends content to any file, automatically creating parent directories.
   */
  public async writeFile(
    filePath: string,
    content: string,
    options: FileWriteOptions = {}
  ): Promise<ExecutionResult> {
    const startTime = Date.now()
    try {
      const resolved = path.resolve(filePath)
      const allowed = await permissionManager.checkPermission('file_write', resolved)
      if (!allowed) {
        return {
          success: false,
          verified: false,
          error: `SECURITY_BLOCKED: Access to write "${resolved}" denied by PermissionManager.`,
          executionTimeMs: Date.now() - startTime
        }
      }

      const parentDir = path.dirname(resolved)
      if (!fs.existsSync(parentDir)) {
        await fs.promises.mkdir(parentDir, { recursive: true })
      }

      if (options.append) {
        await fs.promises.appendFile(resolved, content, 'utf8')
      } else {
        await fs.promises.writeFile(resolved, content, 'utf8')
      }

      const stat = await fs.promises.stat(resolved)

      return {
        success: true,
        verified: true,
        data: {
          path: resolved,
          bytesWritten: Buffer.byteLength(content, 'utf8'),
          totalSize: stat.size,
          mode: options.append ? 'append' : 'overwrite'
        },
        executionTimeMs: Date.now() - startTime
      }
    } catch (err: any) {
      return {
        success: false,
        verified: false,
        error: `FILE_WRITE_ERROR: ${err?.message || String(err)}`,
        executionTimeMs: Date.now() - startTime
      }
    }
  }

  /**
   * Lists contents of a directory with detailed file metadata.
   */
  public async listDirectory(
    dirPath: string,
    options: DirectoryListOptions = {}
  ): Promise<ExecutionResult> {
    const startTime = Date.now()
    try {
      const resolved = path.resolve(dirPath)
      const allowed = await permissionManager.checkPermission('file_read', resolved)
      if (!allowed) {
        return {
          success: false,
          verified: false,
          error: `SECURITY_BLOCKED: Access to list "${resolved}" denied by PermissionManager.`,
          executionTimeMs: Date.now() - startTime
        }
      }

      if (!fs.existsSync(resolved)) {
        return {
          success: false,
          verified: false,
          error: `DIRECTORY_NOT_FOUND: Directory does not exist at "${resolved}".`,
          executionTimeMs: Date.now() - startTime
        }
      }

      const entries = await fs.promises.readdir(resolved, { withFileTypes: true })
      const items = entries.map((entry) => ({
        name: entry.name,
        isDirectory: entry.isDirectory(),
        isFile: entry.isFile(),
        isSymbolicLink: entry.isSymbolicLink(),
        fullPath: path.join(resolved, entry.name)
      }))

      return {
        success: true,
        verified: true,
        data: {
          directory: resolved,
          count: items.length,
          entries: items
        },
        executionTimeMs: Date.now() - startTime
      }
    } catch (err: any) {
      return {
        success: false,
        verified: false,
        error: `DIR_LIST_ERROR: ${err?.message || String(err)}`,
        executionTimeMs: Date.now() - startTime
      }
    }
  }

  /**
   * Searches for files matching a filename keyword or regex within a root directory.
   */
  public async searchFiles(keyword: string, rootDir: string = process.cwd()): Promise<ExecutionResult> {
    const startTime = Date.now()
    try {
      const resolved = path.resolve(rootDir)
      const results: string[] = []
      const maxResults = 100

      const searchDir = async (dir: string, depth: number) => {
        if (depth > 5 || results.length >= maxResults) return
        try {
          const entries = await fs.promises.readdir(dir, { withFileTypes: true })
          for (const entry of entries) {
            if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') {
              continue
            }
            const full = path.join(dir, entry.name)
            if (entry.name.toLowerCase().includes(keyword.toLowerCase())) {
              results.push(full)
            }
            if (entry.isDirectory() && results.length < maxResults) {
              await searchDir(full, depth + 1)
            }
          }
        } catch {
          // Skip inaccessible directories
        }
      }

      await searchDir(resolved, 0)

      return {
        success: true,
        verified: true,
        data: {
          keyword,
          rootDir: resolved,
          matchesCount: results.length,
          matches: results
        },
        executionTimeMs: Date.now() - startTime
      }
    } catch (err: any) {
      return {
        success: false,
        verified: false,
        error: `SEARCH_ERROR: ${err?.message || String(err)}`,
        executionTimeMs: Date.now() - startTime
      }
    }
  }

  /**
   * Deletes a file safely.
   */
  public async deleteFile(filePath: string): Promise<ExecutionResult> {
    const startTime = Date.now()
    try {
      const resolved = path.resolve(filePath)
      const allowed = await permissionManager.checkPermission('file_write', resolved)
      if (!allowed) {
        return {
          success: false,
          verified: false,
          error: `SECURITY_BLOCKED: Deletion of "${resolved}" denied by PermissionManager.`,
          executionTimeMs: Date.now() - startTime
        }
      }

      if (!fs.existsSync(resolved)) {
        return {
          success: false,
          verified: false,
          error: `FILE_NOT_FOUND: Cannot delete non-existent file "${resolved}".`,
          executionTimeMs: Date.now() - startTime
        }
      }

      await fs.promises.unlink(resolved)
      return {
        success: true,
        verified: true,
        data: { deletedPath: resolved },
        executionTimeMs: Date.now() - startTime
      }
    } catch (err: any) {
      return {
        success: false,
        verified: false,
        error: `DELETE_ERROR: ${err?.message || String(err)}`,
        executionTimeMs: Date.now() - startTime
      }
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 3. REST & HTTP API HARNESS
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Executes HTTP/REST API calls with full header, body, status, and payload capture.
   */
  public async httpRequest(
    url: string,
    options: HttpRequestOptions = {}
  ): Promise<ExecutionResult> {
    const startTime = Date.now()
    try {
      if (!url) {
        return {
          success: false,
          verified: false,
          error: 'MISSING_URL: No destination URL specified for HTTP harness.',
          executionTimeMs: 0
        }
      }

      if (options.signal?.aborted) return { success: false, verified: false, status: 'cancelled', error: 'EXECUTION_CANCELLED_BEFORE_DISPATCH' }
      const allowed = await permissionManager.checkPermission('url_request', url)
      if (options.signal?.aborted) return { success: false, verified: false, status: 'cancelled', error: 'EXECUTION_CANCELLED_BEFORE_DISPATCH' }
      if (!allowed) {
        return {
          success: false,
          verified: false,
          error: `SECURITY_BLOCKED: HTTP request to "${url}" denied by PermissionManager.`,
          executionTimeMs: Date.now() - startTime
        }
      }

      const config: AxiosRequestConfig = {
        url,
        method: (options.method ?? 'GET') as Method,
        data: options.data,
        headers: options.headers,
        params: options.params,
        timeout: options.timeout ?? 15000,
        signal: options.signal,
        maxContentLength: 5 * 1024 * 1024,
        maxBodyLength: 5 * 1024 * 1024,
        maxRedirects: 0,
        validateStatus: () => true // Allow handling non-2xx status codes without throwing
      }

      const response = await axios(config)
      const success = response.status >= 200 && response.status < 400
      let verified = false
      verified = success && await this.verifyEffect(options.verify, options.signal)
      if (options.signal?.aborted) return { success: false, verified: false, status: 'unknown', error: 'EXECUTION_CANCELLED_AFTER_DISPATCH' }

      return {
        success,
        verified,
        status: String(response.status),
        data: {
          statusCode: response.status,
          statusText: response.statusText,
          headers: response.headers,
          data: response.data
        },
        executionTimeMs: Date.now() - startTime
      }
    } catch (err: any) {
      return {
        success: false,
        verified: false,
        error: `HTTP_ERROR: ${err?.message || String(err)}`,
        status: 'unknown',
        executionTimeMs: Date.now() - startTime
      }
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 4. SYSTEM & PROCESS TELEMETRY
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Gathers comprehensive hardware, OS, and memory environment information.
   */
  public async getSystemInfo(): Promise<ExecutionResult> {
    const startTime = Date.now()
    try {
      const cpus = os.cpus()
      const totalMem = os.totalmem()
      const freeMem = os.freemem()

      return {
        success: true,
        verified: true,
        data: {
          platform: os.platform(),
          release: os.release(),
          arch: os.arch(),
          hostname: os.hostname(),
          uptimeSeconds: os.uptime(),
          cpuModel: cpus.length > 0 ? cpus[0].model : 'Unknown',
          cpuCores: cpus.length,
          memory: {
            totalMB: Math.round(totalMem / (1024 * 1024)),
            freeMB: Math.round(freeMem / (1024 * 1024)),
            usedMB: Math.round((totalMem - freeMem) / (1024 * 1024)),
            usagePercentage: Math.round(((totalMem - freeMem) / totalMem) * 100)
          },
          nodeVersion: process.version,
          pid: process.pid
        },
        executionTimeMs: Date.now() - startTime
      }
    } catch (err: any) {
      return {
        success: false,
        verified: false,
        error: `SYSTEM_INFO_ERROR: ${err?.message || String(err)}`,
        executionTimeMs: Date.now() - startTime
      }
    }
  }

  /**
   * Retrieves active operating system processes.
   */
  public async listProcesses(): Promise<ExecutionResult> {
    const startTime = Date.now()
    try {
      const isWin = os.platform() === 'win32'
      const cmd = isWin ? 'tasklist /FO CSV' : 'ps aux'

      const result = await this.executeCommand(cmd, { timeout: 10000 })
      if (!result.success) return result

      const raw = result.data?.stdout || ''
      return {
        success: true,
        verified: true,
        data: {
          platform: os.platform(),
          rawOutput: raw.slice(0, 50000)
        },
        executionTimeMs: Date.now() - startTime
      }
    } catch (err: any) {
      return {
        success: false,
        verified: false,
        error: `PROCESS_LIST_ERROR: ${err?.message || String(err)}`,
        executionTimeMs: Date.now() - startTime
      }
    }
  }
}

export const universalAccessToolHarness = UniversalAccessToolHarness.getInstance()
