/**
 * ═══════════════════════════════════════════════════════════
 *  KREO Context Engine — Context Orchestrator
 *  Master controller that initializes all context sub-systems,
 *  wires them together, auto-updates the context graph on
 *  window focus changes, and registers IPC handlers for the
 *  renderer process.
 * ═══════════════════════════════════════════════════════════
 */

import { app, ipcMain } from 'electron'
import path from 'path'

import { activeWindowTracker, ActiveWindowInfo } from './ActiveWindowTracker'
import { fileContextIndexer, RecentFile, ProjectContext } from './FileContextIndexer'
import { browserContextTracker, BrowserContext } from './BrowserContextTracker'
import { realtimeContextGraph } from './RealtimeContextGraph'

// ── Types ──────────────────────────────────────────────────

/** Aggregated system-wide context snapshot */
export interface SystemContext {
  /** Currently focused window (null if unavailable) */
  activeWindow: ActiveWindowInfo | null
  /** Recently modified files across watched dirs */
  recentFiles: RecentFile[]
  /** Project structure of the user's current project (if detected) */
  projectContext: ProjectContext | null
  /** Browser tab info (if a browser is focused) */
  browserContext: BrowserContext | null
  /** Human-readable context graph summary */
  contextGraph: string
  /** When this snapshot was assembled (Unix ms) */
  timestamp: number
}

// ── Orchestrator Implementation ────────────────────────────

export class ContextOrchestrator {
  /** Whether initialize() has been called */
  private _initialized = false
  /** The most recently inferred project root (deduplication) */
  private _lastProjectRoot: string | null = null
  /** Cached project context */
  private _cachedProjectContext: ProjectContext | null = null

  // ── Lifecycle ──────────────────────────────────────────

  /**
   * Boot every sub-system:
   *  1. Start active-window polling
   *  2. Start browser context listening
   *  3. Start file indexer on common user dirs
   *  4. Wire graph auto-update on window changes
   */
  async initialize(): Promise<void> {
    if (this._initialized) return
    this._initialized = true

    try {
      // 1 — Window tracking (2 s interval)
      activeWindowTracker.startTracking(2000)

      // 2 — Browser context (listens to window-changed)
      browserContextTracker.startListening()

      // 3 — File indexer: watch Desktop + Documents (if they exist)
      const watchDirs = this._getDefaultWatchDirs()
      if (watchDirs.length > 0) {
        fileContextIndexer.startWatching(watchDirs, 5000)
      }

      // 4 — Auto-update graph whenever the focused window changes
      activeWindowTracker.on('window-changed', (info: ActiveWindowInfo) => {
        this._onWindowChanged(info)
      })

      console.log('[ContextOrchestrator] ✓ All sub-systems initialized')
    } catch (err) {
      console.error('[ContextOrchestrator] initialization error:', err)
    }
  }

  /** Gracefully shut down all sub-systems */
  async shutdown(): Promise<void> {
    activeWindowTracker.stopTracking()
    browserContextTracker.stopListening()
    fileContextIndexer.stopWatching()
    this._initialized = false
    console.log('[ContextOrchestrator] ✗ Shutdown complete')
  }

  // ── Context Retrieval ──────────────────────────────────

  /**
   * Aggregate all context sources into a single snapshot.
   */
  async getFullContext(): Promise<SystemContext> {
    try {
      const activeWindow = activeWindowTracker.getActiveWindow()
      const recentFiles = fileContextIndexer.getRecentFiles(15)
      const browserContext = await browserContextTracker.getActiveBrowserContext()
      const contextGraph = realtimeContextGraph.getContextSummary()

      // Try to infer project context from the active window's path
      const projectContext = this._inferProjectContext(activeWindow)

      return {
        activeWindow,
        recentFiles,
        projectContext,
        browserContext,
        contextGraph,
        timestamp: Date.now()
      }
    } catch (err) {
      console.error('[ContextOrchestrator] getFullContext error:', err)
      return {
        activeWindow: null,
        recentFiles: [],
        projectContext: null,
        browserContext: null,
        contextGraph: 'CONTEXT GRAPH: [ERROR — FAILED TO RETRIEVE]',
        timestamp: Date.now()
      }
    }
  }

  /**
   * Generate a formatted text block suitable for injecting
   * into an LLM system prompt.
   */
  async getContextForPrompt(): Promise<string> {
    const ctx = await this.getFullContext()
    const sections: string[] = []

    sections.push('╔═══════════════════════════════════════╗')
    sections.push('║   KREO CONTEXT ENGINE — LIVE STATE    ║')
    sections.push('╚═══════════════════════════════════════╝')

    // Active Window
    if (ctx.activeWindow) {
      sections.push(`\n▸ ACTIVE WINDOW`)
      sections.push(`  Process : ${ctx.activeWindow.processName}`)
      sections.push(`  Title   : ${ctx.activeWindow.title}`)
      sections.push(`  Path    : ${ctx.activeWindow.path}`)
    }

    // Browser
    if (ctx.browserContext) {
      sections.push(`\n▸ BROWSER`)
      sections.push(`  ${ctx.browserContext.browser}: "${ctx.browserContext.pageTitle}"`)
    }

    // Project Context
    if (ctx.projectContext) {
      sections.push(`\n▸ PROJECT`)
      sections.push(`  Root      : ${ctx.projectContext.rootPath}`)
      sections.push(`  Language  : ${ctx.projectContext.language}`)
      sections.push(`  Framework : ${ctx.projectContext.framework}`)
      sections.push(`  Files     : ${ctx.projectContext.totalFiles}`)
    }

    // Recent Files
    if (ctx.recentFiles.length > 0) {
      sections.push(`\n▸ RECENT FILES (${ctx.recentFiles.length})`)
      for (const f of ctx.recentFiles.slice(0, 8)) {
        const age = this._humanizeAge(Date.now() - f.modifiedAt)
        sections.push(`  • ${f.name} (${f.extension}) — ${age} ago`)
      }
    }

    // Graph summary
    if (ctx.contextGraph) {
      sections.push(`\n${ctx.contextGraph}`)
    }

    return sections.join('\n')
  }

  // ── IPC Registration ───────────────────────────────────

  /**
   * Register all context-engine IPC handlers on `ipcMain`.
   * Should be called once during app startup.
   */
  registerIPCHandlers(): void {
    ipcMain.handle('context-get-full', async () => {
      try {
        return await this.getFullContext()
      } catch (err: any) {
        return { error: err.message }
      }
    })

    ipcMain.handle('context-get-active-window', () => {
      try {
        return activeWindowTracker.getActiveWindow()
      } catch (err: any) {
        return { error: err.message }
      }
    })

    ipcMain.handle('context-get-recent-files', (_, args?: { limit?: number }) => {
      try {
        const limit = args?.limit ?? 20
        return fileContextIndexer.getRecentFiles(limit)
      } catch (err: any) {
        return { error: err.message }
      }
    })

    ipcMain.handle('context-get-project', (_, args: { path: string }) => {
      try {
        return fileContextIndexer.getProjectContext(args.path)
      } catch (err: any) {
        return { error: err.message }
      }
    })

    ipcMain.handle('context-get-graph-summary', () => {
      try {
        return realtimeContextGraph.getContextSummary()
      } catch (err: any) {
        return { error: err.message }
      }
    })
  }

  // ── Internals ──────────────────────────────────────────

  /** Auto-update the context graph when the focused window changes */
  private _onWindowChanged(info: ActiveWindowInfo): void {
    try {
      // Upsert an 'app' node for the process
      const nodeId = `app:${info.processName}`
      realtimeContextGraph.addNode(nodeId, 'app', {
        name: info.processName,
        title: info.title,
        path: info.path
      })

      // If the window looks like it's editing a file (e.g. VS Code title),
      // try to create a file node and edge
      const filePath = this._extractFileFromTitle(info.title)
      if (filePath) {
        const fileNodeId = `file:${filePath}`
        realtimeContextGraph.addNode(fileNodeId, 'file', {
          name: path.basename(filePath),
          path: filePath
        })
        realtimeContextGraph.addEdge(nodeId, fileNodeId, 'editing')
      }

      // If this is a browser, upsert a browser_tab node
      const browserName = this._detectBrowserFromProcess(info.processName)
      if (browserName) {
        const tabId = `tab:${browserName}:${info.title.slice(0, 60)}`
        realtimeContextGraph.addNode(tabId, 'browser_tab', {
          browser: browserName,
          title: info.title
        })
        realtimeContextGraph.addEdge(nodeId, tabId, 'viewing')
      }
    } catch (err) {
      console.error('[ContextOrchestrator] graph update error:', err)
    }
  }

  /** Try to infer a project root from the active window */
  private _inferProjectContext(activeWindow: ActiveWindowInfo | null): ProjectContext | null {
    if (!activeWindow) return this._cachedProjectContext

    // For editors (VS Code, Cursor, etc.), the window title often contains a folder path
    const projectRoot = this._extractProjectRoot(activeWindow.title, activeWindow.path)
    if (!projectRoot) return this._cachedProjectContext

    // Only re-analyze if the root changed
    if (projectRoot !== this._lastProjectRoot) {
      this._lastProjectRoot = projectRoot
      this._cachedProjectContext = fileContextIndexer.getProjectContext(projectRoot)

      // Add project node to the graph
      realtimeContextGraph.addNode(`project:${projectRoot}`, 'project', {
        path: projectRoot,
        language: this._cachedProjectContext.language,
        framework: this._cachedProjectContext.framework,
        totalFiles: this._cachedProjectContext.totalFiles
      })
    }

    return this._cachedProjectContext
  }

  /** Extract a file path from an editor window title (heuristic) */
  private _extractFileFromTitle(title: string): string | null {
    if (!title) return null

    // VS Code pattern: "filename.ext — FolderName — Visual Studio Code"
    // or "filename.ext - FolderName - Visual Studio Code"
    const vsCodeMatch = title.match(/^(.+?)(?:\s[—-]\s.+)?(?:\s[—-]\s(?:Visual Studio Code|Code|Cursor))$/i)
    if (vsCodeMatch) {
      const candidate = vsCodeMatch[1].trim()
      // Only return if it looks like a filename
      if (candidate.includes('.') && !candidate.includes('  ')) {
        return candidate
      }
    }

    return null
  }

  /** Extract a project root directory from an editor window title */
  private _extractProjectRoot(title: string, processPath: string): string | null {
    const processLower = processPath.toLowerCase()
    const isEditor =
      processLower.includes('code') ||
      processLower.includes('cursor') ||
      processLower.includes('sublime') ||
      processLower.includes('idea') ||
      processLower.includes('webstorm') ||
      processLower.includes('pycharm')

    if (!isEditor) return null

    // VS Code: "file — ProjectFolder — Visual Studio Code"
    const parts = title.split(/\s[—-]\s/)
    if (parts.length >= 2) {
      // The second-to-last part is typically the project folder name
      const folderName = parts[parts.length - 2]?.trim()
      if (folderName && !folderName.includes('Visual Studio') && !folderName.includes('Code')) {
        // This is just a folder name, not a full path — return as-is for matching
        return folderName
      }
    }

    return null
  }

  /** Detect if a process is a browser */
  private _detectBrowserFromProcess(processName: string): string | null {
    const lower = processName.toLowerCase()
    if (lower.includes('chrome')) return 'Chrome'
    if (lower.includes('msedge')) return 'Edge'
    if (lower.includes('firefox')) return 'Firefox'
    if (lower.includes('brave')) return 'Brave'
    if (lower.includes('opera')) return 'Opera'
    if (lower.includes('vivaldi')) return 'Vivaldi'
    if (lower.includes('arc')) return 'Arc'
    return null
  }

  /** Build the list of default directories to watch */
  private _getDefaultWatchDirs(): string[] {
    const dirs: string[] = []
    try {
      const desktop = app.getPath('desktop')
      if (desktop) dirs.push(desktop)
    } catch {
      // Path not available
    }
    try {
      const documents = app.getPath('documents')
      if (documents) dirs.push(documents)
    } catch {
      // Path not available
    }
    try {
      const downloads = app.getPath('downloads')
      if (downloads) dirs.push(downloads)
    } catch {
      // Path not available
    }
    return dirs
  }

  /** Convert a millisecond duration into a human-friendly string */
  private _humanizeAge(ms: number): string {
    const seconds = Math.floor(ms / 1000)
    if (seconds < 60) return `${seconds}s`
    const minutes = Math.floor(seconds / 60)
    if (minutes < 60) return `${minutes}m`
    const hours = Math.floor(minutes / 60)
    if (hours < 24) return `${hours}h`
    const days = Math.floor(hours / 24)
    return `${days}d`
  }
}

// ── Singleton Export ────────────────────────────────────────

export const contextOrchestrator = new ContextOrchestrator()

// ── Registration Function (matches project pattern) ────────

/**
 * Boot the entire KREO Context Engine.
 * Call this once from `app.whenReady()` in the main index.ts.
 *
 * Initializes all sub-systems and registers IPC handlers:
 *  - `context-get-full`
 *  - `context-get-active-window`
 *  - `context-get-recent-files`
 *  - `context-get-project`
 *  - `context-get-graph-summary`
 */
export function registerContextEngine(): void {
  contextOrchestrator.registerIPCHandlers()
  contextOrchestrator.initialize().catch((err) => {
    console.error('[registerContextEngine] failed to initialize:', err)
  })
}
