/**
 * ═══════════════════════════════════════════════════════════
 *  KREO Context Engine — File Context Indexer
 *  Periodically scans watched directories for recently
 *  modified files. Provides project structure analysis with
 *  language and framework detection.
 * ═══════════════════════════════════════════════════════════
 */

import fs from 'fs'
import path from 'path'

// ── Types ──────────────────────────────────────────────────

/** A single recently-observed file */
export interface RecentFile {
  /** Absolute file path */
  path: string
  /** Basename (e.g. "index.ts") */
  name: string
  /** Extension without dot (e.g. "ts") */
  extension: string
  /** Size in bytes */
  size: number
  /** Last-modified timestamp (Unix ms) */
  modifiedAt: number
}

/** High-level snapshot of a project directory */
export interface ProjectContext {
  /** Root path of the project */
  rootPath: string
  /** Primary detected language */
  language: string
  /** Detected framework / toolchain */
  framework: string
  /** Total file count (excluding ignored dirs) */
  totalFiles: number
  /** Recently modified files inside this project */
  recentFiles: RecentFile[]
}

// ── Constants ──────────────────────────────────────────────

/** Directories to always skip during recursive walks */
const IGNORED_DIRS = new Set<string>([
  'node_modules',
  '.git',
  'dist',
  'out',
  'build',
  '.next',
  '__pycache__',
  '.venv',
  'venv',
  'target',
  '.idea',
  '.vscode',
  'coverage'
])

/** Maximum number of recent files to retain */
const MAX_RECENT_FILES = 200

/** Framework detection manifests (file → language, framework) */
interface ManifestSignature {
  file: string
  language: string
  framework: string
}

const MANIFEST_SIGNATURES: ManifestSignature[] = [
  { file: 'package.json', language: 'TypeScript/JavaScript', framework: 'Node.js' },
  { file: 'tsconfig.json', language: 'TypeScript', framework: 'TypeScript' },
  { file: 'requirements.txt', language: 'Python', framework: 'Python' },
  { file: 'pyproject.toml', language: 'Python', framework: 'Python' },
  { file: 'Pipfile', language: 'Python', framework: 'Pipenv' },
  { file: 'Cargo.toml', language: 'Rust', framework: 'Cargo' },
  { file: 'go.mod', language: 'Go', framework: 'Go Modules' },
  { file: 'pom.xml', language: 'Java', framework: 'Maven' },
  { file: 'build.gradle', language: 'Java/Kotlin', framework: 'Gradle' },
  { file: 'Gemfile', language: 'Ruby', framework: 'Bundler' },
  { file: 'composer.json', language: 'PHP', framework: 'Composer' },
  { file: 'CMakeLists.txt', language: 'C/C++', framework: 'CMake' },
  { file: 'Makefile', language: 'C/C++', framework: 'Make' },
  { file: '.csproj', language: 'C#', framework: '.NET' },
  { file: 'pubspec.yaml', language: 'Dart', framework: 'Flutter' }
]

/** Refinement: if package.json contains these deps → override framework */
interface FrameworkHint {
  key: string
  framework: string
}

const PACKAGE_JSON_HINTS: FrameworkHint[] = [
  { key: 'electron', framework: 'Electron' },
  { key: 'next', framework: 'Next.js' },
  { key: 'react', framework: 'React' },
  { key: 'vue', framework: 'Vue' },
  { key: 'angular', framework: 'Angular' },
  { key: 'svelte', framework: 'Svelte' },
  { key: 'express', framework: 'Express' },
  { key: 'fastify', framework: 'Fastify' },
  { key: 'nuxt', framework: 'Nuxt' },
  { key: 'remix', framework: 'Remix' },
  { key: 'vite', framework: 'Vite' }
]

// ── Indexer Implementation ─────────────────────────────────

export class FileContextIndexer {
  /** Recently-modified files across all watched dirs */
  private _recentFiles: RecentFile[] = []
  /** Directories currently being watched */
  private _watchedDirs: string[] = []
  /** Polling interval handle */
  private _intervalHandle: ReturnType<typeof setInterval> | null = null

  // ── Public API ─────────────────────────────────────────

  /**
   * Start periodically scanning directories for recently modified files.
   * @param directories  Array of absolute directory paths
   * @param intervalMs   Polling interval (default 5 000 ms)
   */
  startWatching(directories: string[], intervalMs: number = 5000): void {
    this._watchedDirs = directories.filter((d) => {
      try {
        return fs.existsSync(d) && fs.statSync(d).isDirectory()
      } catch {
        return false
      }
    })

    if (this._intervalHandle) clearInterval(this._intervalHandle)

    // Immediate first scan
    this._scan()
    this._intervalHandle = setInterval(() => this._scan(), intervalMs)
  }

  /** Stop the scanning interval. */
  stopWatching(): void {
    if (this._intervalHandle) {
      clearInterval(this._intervalHandle)
      this._intervalHandle = null
    }
  }

  /**
   * Return the N most-recently modified files across all watched dirs.
   * @param limit  Max files to return
   */
  getRecentFiles(limit: number = 20): RecentFile[] {
    return this._recentFiles.slice(0, Math.min(limit, this._recentFiles.length))
  }

  /**
   * Analyse a project directory to infer language, framework, and
   * structure metadata.
   * @param projectPath  Absolute path to the project root
   */
  getProjectContext(projectPath: string): ProjectContext {
    const ctx: ProjectContext = {
      rootPath: projectPath,
      language: 'unknown',
      framework: 'unknown',
      totalFiles: 0,
      recentFiles: []
    }

    try {
      if (!fs.existsSync(projectPath)) return ctx

      // Detect language + framework from manifest files
      const detected = this._detectProjectStack(projectPath)
      ctx.language = detected.language
      ctx.framework = detected.framework

      // Walk project tree, counting files and collecting recent ones
      const allFiles: RecentFile[] = []
      this._walkDir(projectPath, allFiles, 5) // max depth 5

      ctx.totalFiles = allFiles.length

      // Sort by modification time descending
      allFiles.sort((a, b) => b.modifiedAt - a.modifiedAt)
      ctx.recentFiles = allFiles.slice(0, 20)
    } catch (err) {
      console.error('[FileContextIndexer] getProjectContext error:', err)
    }

    return ctx
  }

  /** Whether the indexer is currently scanning */
  get isWatching(): boolean {
    return this._intervalHandle !== null
  }

  // ── Internals ──────────────────────────────────────────

  /** Run a full scan of all watched directories */
  private _scan(): void {
    try {
      const collected: RecentFile[] = []

      for (const dir of this._watchedDirs) {
        this._walkDir(dir, collected, 3) // shallow depth for perf
      }

      // Sort newest-first and clamp
      collected.sort((a, b) => b.modifiedAt - a.modifiedAt)
      this._recentFiles = collected.slice(0, MAX_RECENT_FILES)
    } catch (err) {
      console.error('[FileContextIndexer] scan error:', err)
    }
  }

  /**
   * Recursively walk a directory, pushing file entries into `out`.
   * Skips ignored directories and respects a max depth.
   */
  private _walkDir(dir: string, out: RecentFile[], maxDepth: number, currentDepth = 0): void {
    if (currentDepth > maxDepth) return

    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return // permission denied, symlink loop, etc.
    }

    for (const entry of entries) {
      try {
        if (IGNORED_DIRS.has(entry.name)) continue

        const fullPath = path.join(dir, entry.name)

        if (entry.isDirectory()) {
          this._walkDir(fullPath, out, maxDepth, currentDepth + 1)
        } else if (entry.isFile()) {
          const stat = fs.statSync(fullPath)
          const ext = path.extname(entry.name).slice(1) // remove leading dot
          out.push({
            path: fullPath,
            name: entry.name,
            extension: ext,
            size: stat.size,
            modifiedAt: stat.mtimeMs
          })
        }
      } catch {
        // Individual entry error — skip and continue
      }
    }
  }

  /** Detect language + framework from known manifest files */
  private _detectProjectStack(
    projectRoot: string
  ): { language: string; framework: string } {
    let language = 'unknown'
    let framework = 'unknown'

    for (const sig of MANIFEST_SIGNATURES) {
      try {
        const manifestPath = path.join(projectRoot, sig.file)
        if (fs.existsSync(manifestPath)) {
          language = sig.language
          framework = sig.framework
          break
        }
      } catch {
        // ignore
      }
    }

    // Refine with package.json dependency inspection
    try {
      const pkgPath = path.join(projectRoot, 'package.json')
      if (fs.existsSync(pkgPath)) {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
        const allDeps = {
          ...(pkg.dependencies || {}),
          ...(pkg.devDependencies || {})
        }
        const depKeys = Object.keys(allDeps).map((k) => k.toLowerCase())

        for (const hint of PACKAGE_JSON_HINTS) {
          if (depKeys.some((k) => k.includes(hint.key))) {
            framework = hint.framework
            break // first match wins (priority order)
          }
        }

        // TypeScript refinement
        if (depKeys.includes('typescript')) {
          language = 'TypeScript'
        }
      }
    } catch {
      // package.json unreadable — keep previous detection
    }

    return { language, framework }
  }
}

// ── Singleton Export ────────────────────────────────────────

export const fileContextIndexer = new FileContextIndexer()
