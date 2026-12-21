/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO ACTION TARGET CLASSIFIER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Deterministically categorizes user targets and commands into:
 *   - NATIVE_APP: Local Windows desktop applications (Notepad, Calculator, VS Code...)
 *   - WEBSITE: Known or explicit URLs (YouTube, Gmail, GitHub, https://...)
 *   - BROWSER_SEARCH: Web searches (search for weather, google query...)
 *   - WINDOW: Existing open window focus or switching
 *   - FILE: Local file opening
 *   - UNKNOWN: Unclassified target
 *
 * Prevents false classifications (e.g. treating YouTube as a native desktop app).
 *
 * @module ActionTargetClassifier
 * @author KREO Neural OS - Phase 4
 */

export type TargetCategory =
  | 'NATIVE_APP'
  | 'WEBSITE'
  | 'BROWSER_SEARCH'
  | 'WINDOW'
  | 'FILE'
  | 'UNKNOWN'

export interface ClassificationResult {
  category: TargetCategory
  target: string
  normalizedName: string
  resolvedUrl?: string
  appCommand?: string
  processName?: string
  searchQuery?: string
  confidence: number
}

// ─── Known Deterministic Websites ──────────────────────────────────────────
export const KNOWN_WEBSITES: Record<string, string> = {
  youtube: 'https://www.youtube.com',
  'you tube': 'https://www.youtube.com',
  yt: 'https://www.youtube.com',
  gmail: 'https://mail.google.com',
  'google mail': 'https://mail.google.com',
  github: 'https://github.com',
  'git hub': 'https://github.com',
  google: 'https://www.google.com',
  'google search': 'https://www.google.com',
  chatgpt: 'https://chat.openai.com',
  'chat gpt': 'https://chat.openai.com',
  openai: 'https://chat.openai.com',
  gemini: 'https://gemini.google.com',
  'google gemini': 'https://gemini.google.com',
  notion: 'https://notion.so',
  figma: 'https://figma.com',
  twitter: 'https://x.com',
  x: 'https://x.com',
  instagram: 'https://instagram.com',
  insta: 'https://instagram.com',
  linkedin: 'https://linkedin.com',
  reddit: 'https://reddit.com',
  amazon: 'https://amazon.com',
  flipkart: 'https://flipkart.com',
  stackoverflow: 'https://stackoverflow.com',
  'stack overflow': 'https://stackoverflow.com',
  netflix: 'https://netflix.com',
  wikipedia: 'https://wikipedia.org',
  'google docs': 'https://docs.google.com',
  docs: 'https://docs.google.com',
  'google sheets': 'https://sheets.google.com',
  sheets: 'https://sheets.google.com',
  'google slides': 'https://slides.google.com',
  slides: 'https://slides.google.com',
  'google drive': 'https://drive.google.com',
  drive: 'https://drive.google.com',
  'google maps': 'https://maps.google.com',
  maps: 'https://maps.google.com'
}

// ─── Known Native Applications ─────────────────────────────────────────────
export const KNOWN_APPS: Record<string, { command: string; processName: string }> = {
  notepad: { command: 'start notepad', processName: 'notepad.exe' },
  calculator: { command: 'start calc', processName: 'CalculatorApp.exe' },
  calc: { command: 'start calc', processName: 'CalculatorApp.exe' },
  'task manager': { command: 'start taskmgr', processName: 'Taskmgr.exe' },
  taskmgr: { command: 'start taskmgr', processName: 'Taskmgr.exe' },
  settings: { command: 'start ms-settings:', processName: 'SystemSettings.exe' },
  'windows settings': { command: 'start ms-settings:', processName: 'SystemSettings.exe' },
  explorer: { command: 'start explorer', processName: 'explorer.exe' },
  'file explorer': { command: 'start explorer', processName: 'explorer.exe' },
  files: { command: 'start explorer', processName: 'explorer.exe' },
  camera: { command: 'start microsoft.windows.camera:', processName: 'WindowsCamera.exe' },
  photos: { command: 'start microsoft.windows.photos:', processName: 'Microsoft.Photos.exe' },
  paint: { command: 'start mspaint', processName: 'mspaint.exe' },
  mspaint: { command: 'start mspaint', processName: 'mspaint.exe' },
  cmd: { command: 'start cmd', processName: 'cmd.exe' },
  'command prompt': { command: 'start cmd', processName: 'cmd.exe' },
  powershell: { command: 'start powershell', processName: 'powershell.exe' },
  terminal: { command: 'wt', processName: 'WindowsTerminal.exe' },
  'windows terminal': { command: 'wt', processName: 'WindowsTerminal.exe' },
  wordpad: { command: 'start wordpad', processName: 'wordpad.exe' },
  'snipping tool': { command: 'start snippingtool', processName: 'SnippingTool.exe' },
  'control panel': { command: 'start control', processName: 'control.exe' },
  'device manager': { command: 'start devmgmt.msc', processName: 'mmc.exe' },
  'disk management': { command: 'start diskmgmt.msc', processName: 'mmc.exe' },
  regedit: { command: 'start regedit', processName: 'regedit.exe' },

  // Browsers
  chrome: { command: 'start chrome', processName: 'chrome.exe' },
  'google chrome': { command: 'start chrome', processName: 'chrome.exe' },
  edge: { command: 'start msedge', processName: 'msedge.exe' },
  'microsoft edge': { command: 'start msedge', processName: 'msedge.exe' },
  brave: { command: 'start brave', processName: 'brave.exe' },
  firefox: { command: 'start firefox', processName: 'firefox.exe' },

  // Developer Tools
  vscode: { command: 'code', processName: 'Code.exe' },
  code: { command: 'code', processName: 'Code.exe' },
  'visual studio code': { command: 'code', processName: 'Code.exe' },
  'git bash': { command: 'start git-bash', processName: 'mintty.exe' },
  git: { command: 'start git-bash', processName: 'mintty.exe' },
  postman: { command: 'postman', processName: 'Postman.exe' },
  mongodb: { command: 'mongodbcompass', processName: 'MongoDBCompass.exe' },
  'mongo compass': { command: 'mongodbcompass', processName: 'MongoDBCompass.exe' },
  'android studio': { command: 'studio64.exe', processName: 'studio64.exe' },

  // Social & Productivity Desktop Apps
  whatsapp: { command: 'start whatsapp:', processName: 'WhatsApp.exe' },
  discord: { command: 'Update.exe --processStart Discord.exe', processName: 'Discord.exe' },
  spotify: { command: 'start spotify:', processName: 'Spotify.exe' },
  telegram: { command: 'start telegram:', processName: 'Telegram.exe' },
  vlc: { command: '"C:\\Program Files\\VideoLAN\\VLC\\vlc.exe"', processName: 'vlc.exe' },
  steam: { command: 'start steam:', processName: 'steam.exe' },
  'epic games': { command: 'start com.epicgames.launcher:', processName: 'EpicGamesLauncher.exe' }
}

export class ActionTargetClassifier {
  /**
   * Classifies a target string (e.g. from open_app args or raw user voice prompt).
   */
  public static classify(targetInput: string): ClassificationResult {
    if (!targetInput || typeof targetInput !== 'string') {
      return {
        category: 'UNKNOWN',
        target: '',
        normalizedName: '',
        confidence: 0
      }
    }

    const raw = targetInput.trim()
    let normalized = raw.toLowerCase().trim()

    // Strip leading command prefixes if passed as full prompt
    normalized = normalized
      .replace(/^(open|launch|start|run|go to|search for|search google for|search)\s+/i, '')
      .replace(/\s+(app|application|website|site|page)$/i, '')
      .trim()

    // ─── 1. BROWSER SEARCH DETECTION ──────────────────────────────────────
    const searchMatch = raw.match(/^(?:search(?:\s+for|\s+google\s+for|\s+in\s+google)?|google)\s+(.+)$/i)
    if (searchMatch) {
      const query = searchMatch[1].trim()
      return {
        category: 'BROWSER_SEARCH',
        target: raw,
        normalizedName: query,
        searchQuery: query,
        resolvedUrl: `https://www.google.com/search?q=${encodeURIComponent(query)}`,
        confidence: 0.95
      }
    }

    // ─── 2. EXPLICIT URL DETECTION ────────────────────────────────────────
    if (
      normalized.startsWith('http://') ||
      normalized.startsWith('https://') ||
      normalized.startsWith('www.') ||
      /\.(com|org|net|io|app|gov|edu|dev|in|co|ai)(\/|$)/i.test(normalized)
    ) {
      const url = normalized.startsWith('http://') || normalized.startsWith('https://')
        ? normalized
        : `https://${normalized}`

      return {
        category: 'WEBSITE',
        target: raw,
        normalizedName: normalized,
        resolvedUrl: url,
        confidence: 1.0
      }
    }

    // ─── 3. KNOWN DETERMINISTIC WEBSITE ───────────────────────────────────
    if (KNOWN_WEBSITES[normalized]) {
      return {
        category: 'WEBSITE',
        target: raw,
        normalizedName: normalized,
        resolvedUrl: KNOWN_WEBSITES[normalized],
        confidence: 1.0
      }
    }

    // ─── 4. KNOWN NATIVE APPLICATION ──────────────────────────────────────
    if (KNOWN_APPS[normalized]) {
      const app = KNOWN_APPS[normalized]
      return {
        category: 'NATIVE_APP',
        target: raw,
        normalizedName: normalized,
        appCommand: app.command,
        processName: app.processName,
        confidence: 0.95
      }
    }

    // Check if target ends with .exe (explicit executable)
    if (normalized.endsWith('.exe')) {
      return {
        category: 'NATIVE_APP',
        target: raw,
        normalizedName: normalized,
        appCommand: normalized,
        processName: normalized,
        confidence: 0.9
      }
    }

    // ─── 5. FILE PATH DETECTION ───────────────────────────────────────────
    if (
      /^[a-zA-Z]:[\\/]/.test(raw) ||
      /\.(txt|pdf|docx|xlsx|pptx|csv|json|png|jpg|jpeg|gif|zip|tar|gz|mp4|mp3)$/i.test(normalized)
    ) {
      return {
        category: 'FILE',
        target: raw,
        normalizedName: normalized,
        confidence: 0.9
      }
    }

    // ─── 6. WINDOW MANAGEMENT DETECTION ───────────────────────────────────
    if (
      /^(switch\s+to|focus|bring\s+to\s+front|minimize|maximize)\s+/i.test(raw)
    ) {
      return {
        category: 'WINDOW',
        target: raw,
        normalizedName: normalized,
        confidence: 0.85
      }
    }

    // ─── 7. UNKNOWN TARGET ────────────────────────────────────────────────
    return {
      category: 'UNKNOWN',
      target: raw,
      normalizedName: normalized,
      confidence: 0.2
    }
  }
}
