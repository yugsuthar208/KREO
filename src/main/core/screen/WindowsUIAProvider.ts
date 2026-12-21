/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 7 — WINDOWS UI AUTOMATION PROVIDER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Provides structured Windows UI Automation data through a persistent UIA3 worker.
 *
 * node-window-manager detects the active window. NativeWindowsWorkerClient uses
 * an authenticated, current-user named pipe and supervises a dedicated MTA UIA3
 * process. The legacy managed UIAutomation PowerShell script remains a read-only
 * fallback during rollout. Cache entries require matching PID and generation.
 * Native fixture measurements are recorded in docs/codebase/KREO_IMPLEMENTATION.md;
 * historical latency targets here are not measurements of arbitrary applications.
 *
 * @module WindowsUIAProvider
 * @author KREO Neural OS — Phase 7
 */

import { exec } from 'child_process'
import { app } from 'electron'
import { existsSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { NativeWindowsWorkerClient, type NativeWorkerResult } from './NativeWindowsWorkerClient'
import { windowManager } from 'node-window-manager'
import type { ActiveWindowInfo, ScreenElement, UIAWindowInfo, UIAElement } from './ScreenTypes'

// ─── Constants ────────────────────────────────────────────────────────────────

const UIA_CACHE_TTL_MS = 800      // Cached UIA results expire after 800ms
const FAST_WINDOW_TTL_MS = 80     // Fast window detection cache TTL
const MAX_UIA_ELEMENTS = 150      // Prevent sending huge trees to Gemini
const POWERSHELL_TIMEOUT_MS = 5000 // Hard kill for PS if it hangs

// ─── Sensitive field patterns (redact before logging/sending to cloud) ────────
const SENSITIVE_PATTERNS = [
  /password/i, /passwd/i, /secret/i, /token/i, /api.?key/i,
  /credit.?card/i, /ssn/i, /social.?security/i
]

function redactSensitive(value: string): string {
  // Redact anything typed in a password field
  return '[REDACTED]'
}

// ─── PowerShell UIA Script ────────────────────────────────────────────────────
// Reads UIAutomation COM from the currently active foreground window.
// Returns a JSON array of UIAElement objects, capped at MAX_UIA_ELEMENTS.
const UIA_PS_SCRIPT = `
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

$targetPid = \${TARGET_PID}
$automation = $null

if ($targetPid -gt 0) {
  $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty, $targetPid)
  $candidates = [System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, $cond)
  foreach ($c in $candidates) {
    if (-not [string]::IsNullOrWhiteSpace($c.Current.Name)) {
      $automation = $c
      break
    }
  }
}

if ($null -eq $automation) {
  $windows = [System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)
  foreach ($w in $windows) {
    if (-not [string]::IsNullOrWhiteSpace($w.Current.Name) -and $w.Current.ClassName -ne 'Shell_TrayWnd' -and $w.Current.ClassName -ne 'Progman' -and $w.Current.ClassName -ne 'WorkerW') {
      $automation = $w
      break
    }
  }
}

if ($null -eq $automation) {
  Write-Output '[]'
  exit
}

$processId = $automation.Current.ProcessId
$processName = (Get-Process -Id $processId -ErrorAction SilentlyContinue).Name
if (-not $processName) { $processName = 'unknown' }

$exe = (Get-Process -Id $processId -ErrorAction SilentlyContinue).MainModule.FileName
if (-not $exe) { $exe = '' }

$rootBounds = $automation.Current.BoundingRectangle
$rootInfo = @{
  pid = $processId
  processName = $processName
  executablePath = $exe
  title = $automation.Current.Name
  className = $automation.Current.ClassName
  bounds = @{
    x = [int]$rootBounds.X; y = [int]$rootBounds.Y;
    width = [int]$rootBounds.Width; height = [int]$rootBounds.Height
  }
}

$scope = [System.Windows.Automation.TreeScope]::Descendants
$condition = [System.Windows.Automation.Condition]::TrueCondition
$elements = $automation.FindAll($scope, $condition)

$result = @()
$count = 0
foreach ($el in $elements) {
  if ($count -ge ${MAX_UIA_ELEMENTS}) { break }
  try {
    $bounds = $el.Current.BoundingRectangle
    if ($bounds.Width -le 0 -or $bounds.Height -le 0) { continue }
    
    $val = $null
    try {
      $vp = $el.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
      $val = $vp.Current.Value
    } catch {}
    
    $isPassword = $false
    try {
      $pt = $el.GetSupportedPatterns()
      $isPassword = ($pt -contains [System.Windows.Automation.TextPattern]::Pattern) -and
                    ($el.Current.ControlType -eq [System.Windows.Automation.ControlType]::Edit) -and
                    ($el.Current.ClassName -match 'password|pwd' -or $el.Current.AutomationId -match 'password|pwd')
    } catch {}
    
    if ($isPassword -and $val) { $val = '[REDACTED]' }
    
    $result += @{
      automationId = $el.Current.AutomationId
      name = $el.Current.Name
      controlType = $el.Current.ControlType.ProgrammaticName
      className = $el.Current.ClassName
      isEnabled = $el.Current.IsEnabled
      isOffscreen = $el.Current.IsOffscreen
      hasFocus = $el.Current.HasKeyboardFocus
      boundingRect = @{
        Left = [int]$bounds.X; Top = [int]$bounds.Y;
        Width = [int]$bounds.Width; Height = [int]$bounds.Height
      }
      value = $val
    }
    $count++
  } catch {}
}

$output = @{ root = $rootInfo; elements = $result }
$output | ConvertTo-Json -Depth 5 -Compress
`

// ─── Cache Structures ─────────────────────────────────────────────────────────

interface FastWindowCache {
  info: ActiveWindowInfo
  capturedAt: number
}

interface UIACacheEntry {
  data: UIAWindowInfo
  capturedAt: number
  generation: number
}

// ─── WindowsUIAProvider ───────────────────────────────────────────────────────

export class WindowsUIAProvider {
  private static instance: WindowsUIAProvider | null = null

  private fastWindowCache: FastWindowCache | null = null
  private uiaCache: UIACacheEntry | null = null
  private uiaGeneration = 0
  private inflightUIA: Promise<UIAWindowInfo | null> | null = null
  private nativeWorker?: NativeWindowsWorkerClient
  private nativeRetryAfter = 0

  private constructor() {
    if (process.platform !== 'win32') return
    const executable = app.isPackaged
      ? join(process.resourcesPath, 'windows-worker', 'Kreo.WindowsWorker.exe')
      : resolve('native/Kreo.WindowsWorker/bin/Release/net10.0-windows/Kreo.WindowsWorker.exe')
    if (existsSync(executable)) {
      const runtime = !app.isPackaged && existsSync(resolve('.tools/dotnet/dotnet.exe')) ? resolve('.tools/dotnet') : undefined
      this.nativeWorker = new NativeWindowsWorkerClient(executable, runtime)
      app.on('before-quit', () => this.nativeWorker?.stop())
    }
  }

  public static getInstance(): WindowsUIAProvider {
    if (!WindowsUIAProvider.instance) {
      WindowsUIAProvider.instance = new WindowsUIAProvider()
    }
    return WindowsUIAProvider.instance
  }

  // ─── Fast Active Window (HOT PATH ≤5ms) ────────────────────────────────────

  /**
   * Returns active window info via node-window-manager.
   * Always run this FIRST before considering UIA.
   * Target latency: ≤5ms. Cached 80ms.
   */
  public getActiveWindow(forceRefresh = false): ActiveWindowInfo | null {
    const startTime = Date.now()

    // Serve from cache if fresh
    if (!forceRefresh && this.fastWindowCache && startTime - this.fastWindowCache.capturedAt < FAST_WINDOW_TTL_MS) {
      return this.fastWindowCache.info
    }

    try {
      let win = windowManager.getActiveWindow()
      let title = win?.getTitle?.() || ''
      let pid = win?.processId ?? 0

      const helperTitles = ['Tooltip', 'Default IME', 'GDI+ Window', 'MSCTFIME UI', 'CiceroUIWndFrame', 'TF_FloatingLangBar_WndTitle']

      // If active window is 0 or has helper/empty title, resolve top application window from getWindows()
      if (!win || pid === 0 || !title || helperTitles.some(h => title.includes(h))) {
        const allWins = windowManager.getWindows()
        const candidate = allWins.find(w => {
          const t = w.getTitle?.() || ''
          return w.processId > 0 && t && !helperTitles.some(h => t.includes(h))
        })
        if (candidate) {
          win = candidate
          title = candidate.getTitle?.() || ''
          pid = candidate.processId ?? 0
        }
      }

      if (!win || pid === 0) return null

      let procName = win.path ? win.path.split('\\').pop() || '' : ''
      if (!procName && pid > 0) {
        try {
          const { execSync } = require('child_process')
          const out = execSync(`tasklist /FI "PID eq ${pid}" /FO CSV /NH`, { encoding: 'utf8', timeout: 400 })
          const match = out.match(/^"([^"]+)"/i)
          if (match && match[1]) procName = match[1]
        } catch {}
      }

      const bounds = win.getBounds?.()
      const latencyMs = Date.now() - startTime

      const info: ActiveWindowInfo = {
        hwnd: win.id || undefined,
        pid,
        processName: procName,
        executablePath: win.path || undefined,
        title,
        bounds: bounds
          ? {
              x: bounds.x ?? 0,
              y: bounds.y ?? 0,
              width: bounds.width ?? 0,
              height: bounds.height ?? 0
            }
          : undefined,
        timestamp: startTime,
        source: 'NODE_WINDOW_MGR',
        latencyMs
      }

      this.fastWindowCache = { info, capturedAt: startTime }
      console.log(`[SCREEN] SCREEN_ACTIVE_WINDOW: "${info.title}" (${info.processName}) PID: ${info.pid} [HWND: ${info.hwnd || 0}, ${latencyMs}ms]`)
      return info
    } catch (err) {
      console.warn('[UIA] Fast window detection failed:', err)
      return null
    }
  }

  /**
   * Returns all visible windows via node-window-manager.
   * Used for window-switching and task correlation.
   */
  public getAllWindows(): ActiveWindowInfo[] {
    try {
      const wins = windowManager.getWindows()
      return wins
        .map((w) => {
          try {
            const title = w.getTitle?.() || ''
            const bounds = w.getBounds?.()
            return {
              pid: w.processId,
              processName: w.path ? w.path.split('\\').pop() || '' : '',
              executablePath: w.path || undefined,
              title,
              bounds: bounds
                ? { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height }
                : undefined
            } as ActiveWindowInfo
          } catch {
            return null
          }
        })
        .filter((w): w is ActiveWindowInfo => w !== null && !!w.pid)
    } catch {
      return []
    }
  }

  // ─── Invalidation ──────────────────────────────────────────────────────────

  /**
   * Invalidates all caches. Call when focus changes or after an action.
   */
  public invalidate(): void {
    this.fastWindowCache = null
    this.uiaCache = null
    this.inflightUIA = null
    this.uiaGeneration++
    console.log(`[UIA] Cache invalidated. Generation: ${this.uiaGeneration}`)
  }

  /**
   * Returns current generation number. Used for stale-element rejection.
   */
  public getGeneration(): number {
    return this.uiaGeneration
  }

  /** Exact native target from a fresh worker inspection. Never fall back after a mutation. */
  public async setElementValue(target: { hwnd: number; pid: number; automationId: string; identity: string }, value: string): Promise<NativeWorkerResult> {
    if (!this.nativeWorker) return { success: false, verified: false, status: 'failed', error: 'WORKER_UNAVAILABLE' }
    this.invalidate()
    try {
      const dispatched = await this.nativeWorker.request('setValue', { ...target, value })
      if (!dispatched.success) return dispatched
      // A separate UIA read is required; accepted SetValue does not establish the result.
      const observed = await this.nativeWorker.request('getValue', target)
      const verified = observed.success && observed.data?.value === value
      return { success: verified, verified, data: verified ? { value } : undefined,
        error: verified ? undefined : 'VALUE_POSTCONDITION_NOT_ESTABLISHED', status: verified ? undefined : 'unknown' }
    } finally { this.invalidate() }
  }

  public async invokeElement(target: { hwnd: number; pid: number; automationId: string; identity: string }): Promise<NativeWorkerResult> {
    if (!this.nativeWorker) return { success: false, verified: false, status: 'failed', error: 'WORKER_UNAVAILABLE' }
    this.invalidate()
    try {
      return await this.nativeWorker.request('invoke', target)
    } finally { this.invalidate() }
  }

  public async performSemanticAction(target: { hwnd: number; pid: number; automationId: string; identity: string },
    action: 'focus' | 'select' | 'expand' | 'collapse' | 'toggle', expectedToggle?: 'On' | 'Off'): Promise<NativeWorkerResult> {
    if (!this.nativeWorker) return { success: false, verified: false, status: 'failed', error: 'WORKER_UNAVAILABLE' }
    if (action === 'toggle' && !expectedToggle) return { success: false, verified: false, status: 'failed', error: 'POSTCONDITION_REQUIRED' }
    this.invalidate()
    try {
      if (action === 'toggle') {
        const before = await this.nativeWorker.request('getState', target)
        if (!before.success) return before
        if (before.data?.toggle === expectedToggle) return { success: true, verified: true, data: before.data }
      }
      const sent = await this.nativeWorker.request(action, target)
      if (!sent.success) return sent
      const observed = await this.nativeWorker.request('getState', target)
      const verified = observed.success && (action === 'focus' ? observed.data?.focused === true
        : action === 'select' ? observed.data?.selected === true
        : action === 'expand' ? observed.data?.expanded === 'Expanded'
        : action === 'collapse' ? observed.data?.expanded === 'Collapsed' : observed.data?.toggle === expectedToggle)
      return { success: verified, verified, data: observed.data, status: verified ? undefined : 'unknown',
        error: verified ? undefined : 'SEMANTIC_POSTCONDITION_NOT_ESTABLISHED' }
    } finally { this.invalidate() }
  }

  // ─── Deep UIA Tree (native worker with legacy fallback) ───────────────────

  /**
   * Returns full UIA element tree for the active window.
   * Results cached 800ms. Concurrent calls share one inflight promise.
   * Each provider has a 5000ms supervision deadline.
   */
  public async getUIATree(forceRefresh = false): Promise<UIAWindowInfo | null> {
    if (forceRefresh) this.invalidate()
    const now = Date.now()
    const target = this.getActiveWindow()
    if (!target) return null

    // Cache hit
    if (
      this.uiaCache &&
      this.uiaCache.data.pid === target.pid &&
      this.uiaCache.data.hwnd === target.hwnd &&
      now - this.uiaCache.capturedAt < UIA_CACHE_TTL_MS &&
      this.uiaCache.generation === this.uiaGeneration
    ) {
      return this.uiaCache.data
    }

    // Share single inflight query
    if (this.inflightUIA) {
      return this.inflightUIA
    }

    const generation = this.uiaGeneration
    const query = this.queryStructuredTree(target)
      .then((result) => {
        const current = this.getActiveWindow(true)
        if (generation !== this.uiaGeneration || current?.pid !== target.pid || current?.hwnd !== target.hwnd) return null
        if (result) {
          this.uiaCache = { data: result, capturedAt: Date.now(), generation }
        }
        return result
      })
      .catch((err) => {
        console.error('[UIA] UIA query failed:', err)
        return null
      })
    this.inflightUIA = query
    try { return await query } finally { if (this.inflightUIA === query) this.inflightUIA = null }
  }

  private async queryStructuredTree(target: ActiveWindowInfo): Promise<UIAWindowInfo | null> {
    if (this.nativeWorker && target.hwnd && Date.now() >= this.nativeRetryAfter) {
      const response = await this.nativeWorker.request('inspect', { hwnd: target.hwnd, pid: target.pid })
      if (response.success && response.data?.root?.pid === target.pid && Array.isArray(response.data.elements)) {
        const identity = response.data.elements[0]?.identity
        if (typeof identity === 'string' && typeof target.pid === 'number' && !this.nativeWorker.isWatching(identity)) {
          await this.nativeWorker.watch({ hwnd: target.hwnd, pid: target.pid, identity }, () => this.invalidate())
        }
        return { ...response.data.root, hwnd: target.hwnd, elements: response.data.elements }
      }
      this.nativeRetryAfter = Date.now() + 30000
    }
    // Preserve the existing read-only provider while native deployment is phased in.
    const legacy = await this.executeUIAQuery()
    return legacy && legacy.pid === target.pid ? { ...legacy, hwnd: target.hwnd } : null
  }

  private executeUIAQuery(): Promise<UIAWindowInfo | null> {
    return new Promise(async (resolve) => {
      const start = Date.now()

      // Write script to temp file to preserve newlines and avoid shell escaping issues
      const os = await import('os')
      const fsPromises = await import('fs/promises')
      const tmpFile = `${os.tmpdir()}\\kreo_uia_${Date.now()}.ps1`

      let killed = false
      let childProcess: ReturnType<typeof exec> | null = null

      const killTimer = setTimeout(() => {
        killed = true
        try { childProcess?.kill?.() } catch {}
        console.warn(`[UIA] PowerShell UIA query timed out after ${POWERSHELL_TIMEOUT_MS}ms`)
        fsPromises.unlink(tmpFile).catch(() => {})
        resolve(null)
      }, POWERSHELL_TIMEOUT_MS)

      try {
        const targetPid = this.getActiveWindow()?.pid || 0
        const script = UIA_PS_SCRIPT
          .replace('${MAX_UIA_ELEMENTS}', String(MAX_UIA_ELEMENTS))
          .replace('${TARGET_PID}', String(targetPid))
        await fsPromises.writeFile(tmpFile, script, 'utf-8')
      } catch (writeErr) {
        clearTimeout(killTimer)
        console.error('[UIA] Failed to write PS1 temp file:', writeErr)
        resolve(null)
        return
      }

      childProcess = exec(
        `powershell -NonInteractive -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "${tmpFile}"`,
        { maxBuffer: 1024 * 512 },
        (error, stdout) => {
          clearTimeout(killTimer)
          fsPromises.unlink(tmpFile).catch(() => {})
          if (killed) return

          const latency = Date.now() - start
          if (error) {
            const isElevationError =
              error.message.includes('Access is denied') ||
              error.message.includes('0x80070005')
            if (isElevationError) {
              console.warn('[UIA] Elevation-blocked application detected')
              const activeWin = this.getActiveWindow()
              if (activeWin) {
                resolve({
                  pid: activeWin.pid ?? 0,
                  processName: activeWin.processName ?? '',
                  executablePath: activeWin.executablePath ?? '',
                  title: activeWin.title ?? '',
                  className: '',
                  bounds: activeWin.bounds ?? { x: 0, y: 0, width: 0, height: 0 },
                  isElevated: true,
                  elements: []
                })
                return
              }
            }
            console.error('[UIA] PowerShell error:', error.message)
            resolve(null)
            return
          }

          try {
            const trimmed = stdout.trim()
            if (!trimmed || trimmed === '[]') {
              resolve(null)
              return
            }

            const parsed = JSON.parse(trimmed)
            if (!parsed?.root) {
              resolve(null)
              return
            }

            const elements: UIAElement[] = (parsed.elements || []).map((el: any) => ({
              automationId: el.automationId || '',
              name: el.name || '',
              controlType: el.controlType || '',
              className: el.className || '',
              isEnabled: !!el.isEnabled,
              isOffscreen: !!el.isOffscreen,
              hasFocus: !!el.hasFocus,
              boundingRect: el.boundingRect || { Left: 0, Top: 0, Width: 0, Height: 0 },
              value: el.value ?? undefined
            }))

            const root = parsed.root
            const result: UIAWindowInfo = {
              pid: root.pid || 0,
              processName: root.processName || '',
              executablePath: root.executablePath || '',
              title: root.title || '',
              className: root.className || '',
              bounds: root.bounds || { x: 0, y: 0, width: 0, height: 0 },
              isElevated: false,
              elements
            }

            console.log(
              `[UIA] UIA tree: ${elements.length} elements for "${result.title}" (${latency}ms)`
            )
            resolve(result)
          } catch (parseErr) {
            console.error('[UIA] Failed to parse UIA JSON:', parseErr)
            resolve(null)
          }
        }
      )
    })
  }

  // ─── UIA → ScreenElement normalization ───────────────────────────────────

  /**
   * Converts raw UIAElements into normalized ScreenElements.
   * Applies sensitive field redaction for password elements.
   */
  public normalizeElements(uiaElements: UIAElement[]): ScreenElement[] {
    return uiaElements
      .filter((el) => !el.isOffscreen)
      .map((el, idx) => {
        const isPasswordLike =
          /password|pwd|passcode/i.test(el.automationId + el.name + el.className)

        const capabilities: string[] = []
        if (/button|menuitem|hyperlink/i.test(el.controlType)) capabilities.push('clickable')
        if (/edit|combobox/i.test(el.controlType)) capabilities.push('typeable')
        if (/list|tree|scrollbar/i.test(el.controlType)) capabilities.push('scrollable')

        const value = isPasswordLike && el.value ? redactSensitive(el.value) : el.value

        return {
          id: el.automationId || `uia_el_${idx}`,
          role: el.controlType.replace('ControlType.', '').toLowerCase(),
          name: el.name || undefined,
          value: value || undefined,
          automationId: el.automationId || undefined,
          className: el.className || undefined,
          enabled: el.isEnabled,
          visible: !el.isOffscreen,
          focused: el.hasFocus,
          bounds: {
            x: el.boundingRect.Left,
            y: el.boundingRect.Top,
            width: el.boundingRect.Width,
            height: el.boundingRect.Height
          },
          capabilities: capabilities.length > 0 ? capabilities : undefined
        } as ScreenElement
      })
  }
}

export const windowsUIAProvider = WindowsUIAProvider.getInstance()
