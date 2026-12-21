/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO QUICK ACTION REGISTRY — ULTRA-EXPANDED
 * ═══════════════════════════════════════════════════════════════════════════════
 * Registry for instant, non-AI OS-level actions.
 * Covers 200+ voice commands across apps, system, media, and productivity.
 * Execution is local: sub-40ms deterministic reflex, no AI API call needed.
 *
 * @module QuickActionRegistry
 * @author KREO Neural OS
 */

import { exec } from 'child_process'
import { activeTaskManager } from '../tasks/ActiveTaskManager'
import { closeAppUnified } from '../../logic/app-launcher'

export interface QuickActionOutcome {
  success: boolean
  verified: boolean
  verificationMethod?: string
  verificationLatencyMs?: number
  message?: string
  error?: string
}

// Legacy boolean handlers acknowledge execution only; they cannot prove an outcome.
export type QuickActionHandler = (params?: any) => Promise<boolean | QuickActionOutcome>

export interface QuickAction {
  id: string
  description: string
  aliases: string[]
  handler: QuickActionHandler
  verify?: () => Promise<{ verified: boolean; method: string }>
}

// ─── Helper: fire-and-forget exec ──────────────────────────────────────────
function spawnQuick(cmd: string): Promise<QuickActionOutcome> {
  return new Promise((resolve) => {
    const child = exec(cmd, { windowsHide: true })
    child.once('error', () => resolve({ success: false, verified: false, error: 'COMMAND_SPAWN_FAILED' }))
    // A spawned shell acknowledges dispatch only, not application readiness/completion.
    child.once('spawn', () => resolve({
      success: true, verified: false,
      message: 'Command dispatched; target completion is not verified.'
    }))
  })
}

// ─── Helper: system volume via PowerShell ──────────────────────────────────
function setSystemVolume(level: number): Promise<QuickActionOutcome> {
  const ps = `powershell -Command "(New-Object -ComObject WScript.Shell).SendKeys([char]174 * 50); (New-Object -ComObject WScript.Shell).SendKeys([char]175 * ${Math.round(level / 2)})"`
  // Simpler nircmd approach if available; fallback is PS
  return spawnQuick(`nircmd.exe setsysvolume ${Math.round((level / 100) * 65535)}`)
}

class QuickActionRegistry {
  private static instance: QuickActionRegistry | null = null
  private actions = new Map<string, QuickAction>()

  private constructor() {
    this.registerDefaultActions()
  }

  public static getInstance(): QuickActionRegistry {
    if (!QuickActionRegistry.instance) {
      QuickActionRegistry.instance = new QuickActionRegistry()
    }
    return QuickActionRegistry.instance
  }

  private registerDefaultActions() {

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // SYSTEM APPS — OPEN
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    this.reg('open_notepad', 'Open Notepad', [
      'open notepad', 'launch notepad', 'start notepad', 'notepad kholo', 'notepad open karo'
    ], () => spawnQuick('notepad.exe'))

    this.reg('open_calculator', 'Open Calculator', [
      'open calculator', 'launch calculator', 'calculator open', 'calc kholo', 'calculator kholo'
    ], () => spawnQuick('calc.exe'))

    this.reg('open_task_manager', 'Open Task Manager', [
      'open task manager', 'task manager', 'launch task manager', 'task manager kholo'
    ], () => spawnQuick('taskmgr.exe'))

    this.reg('open_settings', 'Open Windows Settings', [
      'open settings', 'windows settings', 'settings kholo', 'system settings'
    ], () => spawnQuick('start ms-settings:'))

    this.reg('open_explorer', 'Open File Explorer', [
      'open file explorer', 'open explorer', 'file explorer', 'open files', 'explorer kholo', 'files kholo'
    ], () => spawnQuick('explorer.exe'))

    this.reg('open_camera', 'Open Camera', [
      'open camera', 'launch camera', 'camera on karo', 'camera kholo'
    ], () => spawnQuick('start microsoft.windows.camera:'))

    this.reg('open_photos', 'Open Photos', [
      'open photos', 'open gallery', 'photos app', 'photos kholo'
    ], () => spawnQuick('start microsoft.windows.photos:'))

    this.reg('open_paint', 'Open Paint', [
      'open paint', 'launch paint', 'mspaint', 'paint kholo'
    ], () => spawnQuick('mspaint.exe'))

    this.reg('open_cmd', 'Open Command Prompt', [
      'open command prompt', 'open cmd', 'launch cmd', 'command prompt', 'cmd kholo'
    ], () => spawnQuick('start cmd'))

    this.reg('open_powershell', 'Open PowerShell', [
      'open powershell', 'launch powershell', 'powershell kholo'
    ], () => spawnQuick('start powershell'))

    this.reg('open_terminal', 'Open Windows Terminal', [
      'open terminal', 'launch terminal', 'windows terminal', 'terminal kholo'
    ], () => spawnQuick('wt.exe'))

    this.reg('open_wordpad', 'Open WordPad', [
      'open wordpad', 'wordpad', 'wordpad kholo'
    ], () => spawnQuick('wordpad.exe'))

    this.reg('open_snipping_tool', 'Open Snipping Tool', [
      'open snipping tool', 'snipping tool', 'screenshot tool', 'snip tool'
    ], () => spawnQuick('snippingtool.exe'))

    this.reg('open_control_panel', 'Open Control Panel', [
      'open control panel', 'control panel', 'control panel kholo'
    ], () => spawnQuick('control.exe'))

    this.reg('open_device_manager', 'Open Device Manager', [
      'open device manager', 'device manager'
    ], () => spawnQuick('devmgmt.msc'))

    this.reg('open_disk_management', 'Open Disk Management', [
      'open disk management', 'disk management'
    ], () => spawnQuick('diskmgmt.msc'))

    this.reg('open_registry_editor', 'Open Registry Editor', [
      'open registry editor', 'regedit', 'registry editor'
    ], () => spawnQuick('regedit.exe'))

    this.reg('open_event_viewer', 'Open Event Viewer', [
      'open event viewer', 'event viewer'
    ], () => spawnQuick('eventvwr.msc'))

    this.reg('open_task_scheduler', 'Open Task Scheduler', [
      'open task scheduler', 'task scheduler'
    ], () => spawnQuick('taskschd.msc'))

    this.reg('open_screen_keyboard', 'Open On-Screen Keyboard', [
      'on screen keyboard', 'open keyboard', 'virtual keyboard'
    ], () => spawnQuick('osk.exe'))

    this.reg('open_charmap', 'Open Character Map', [
      'open character map', 'character map', 'charmap'
    ], () => spawnQuick('charmap.exe'))

    this.reg('open_magnifier', 'Open Magnifier', [
      'open magnifier', 'magnifier', 'zoom in'
    ], () => spawnQuick('magnify.exe'))

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // BROWSERS — OPEN
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    this.reg('open_chrome', 'Open Google Chrome', [
      'open chrome', 'launch chrome', 'start chrome', 'chrome kholo', 'google chrome'
    ], () => spawnQuick('start chrome'))

    this.reg('open_edge', 'Open Microsoft Edge', [
      'open edge', 'launch edge', 'microsoft edge', 'edge browser', 'edge kholo'
    ], () => spawnQuick('start msedge'))

    this.reg('open_firefox', 'Open Firefox', [
      'open firefox', 'launch firefox', 'firefox browser', 'firefox kholo'
    ], () => spawnQuick('start firefox'))

    this.reg('open_brave', 'Open Brave Browser', [
      'open brave', 'launch brave', 'brave browser', 'brave kholo'
    ], () => spawnQuick('start brave'))

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // DEV TOOLS — OPEN
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    this.reg('open_vscode', 'Open VS Code', [
      'open vscode', 'open vs code', 'launch vscode', 'visual studio code', 'code editor', 'vs code kholo', 'vscode kholo'
    ], () => spawnQuick('code'))

    this.reg('open_git_bash', 'Open Git Bash', [
      'open git bash', 'git bash', 'git terminal'
    ], () => spawnQuick('start git-bash'))

    this.reg('open_postman', 'Open Postman', [
      'open postman', 'launch postman', 'postman kholo'
    ], () => spawnQuick('postman'))

    this.reg('open_mongodb', 'Open MongoDB Compass', [
      'open mongodb', 'mongodb compass', 'open compass', 'mongo compass'
    ], () => spawnQuick('mongodbcompass'))

    this.reg('open_android_studio', 'Open Android Studio', [
      'open android studio', 'android studio', 'android studio kholo'
    ], () => spawnQuick('studio64.exe'))

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // COMMUNICATION APPS — OPEN
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    this.reg('open_whatsapp', 'Open WhatsApp', [
      'open whatsapp', 'launch whatsapp', 'whatsapp kholo', 'whatsapp open karo'
    ], () => spawnQuick('start whatsapp:'))

    this.reg('open_discord', 'Open Discord', [
      'open discord', 'launch discord', 'discord kholo'
    ], () => spawnQuick('start discord:'))

    this.reg('open_telegram', 'Open Telegram', [
      'open telegram', 'launch telegram', 'telegram kholo'
    ], () => spawnQuick('start telegram:'))

    this.reg('open_teams', 'Open Microsoft Teams', [
      'open teams', 'open microsoft teams', 'teams kholo'
    ], () => spawnQuick('start msteams:'))

    this.reg('open_slack', 'Open Slack', [
      'open slack', 'launch slack', 'slack kholo'
    ], () => spawnQuick('start slack:'))

    this.reg('open_zoom', 'Open Zoom', [
      'open zoom', 'launch zoom', 'zoom kholo', 'zoom meeting'
    ], () => spawnQuick('start zoommtg:'))

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // MEDIA & ENTERTAINMENT — OPEN
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    this.reg('open_spotify', 'Open Spotify', [
      'open spotify', 'launch spotify', 'spotify kholo', 'play spotify'
    ], () => spawnQuick('start spotify:'))

    this.reg('open_youtube', 'Open YouTube', [
      'open youtube', 'youtube kholo', 'launch youtube'
    ], () => spawnQuick('start https://youtube.com'))

    this.reg('open_netflix', 'Open Netflix', [
      'open netflix', 'netflix kholo', 'launch netflix'
    ], () => spawnQuick('start https://netflix.com'))

    this.reg('open_vlc', 'Open VLC Media Player', [
      'open vlc', 'vlc player', 'media player', 'vlc kholo'
    ], () => spawnQuick('"C:\\Program Files\\VideoLAN\\VLC\\vlc.exe"'))

    this.reg('open_steam', 'Open Steam', [
      'open steam', 'launch steam', 'steam kholo'
    ], () => spawnQuick('start steam:'))

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // PRODUCTIVITY APPS — OPEN
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    this.reg('open_excel', 'Open Microsoft Excel', [
      'open excel', 'launch excel', 'excel kholo', 'microsoft excel'
    ], () => spawnQuick('start excel'))

    this.reg('open_word', 'Open Microsoft Word', [
      'open word', 'launch word', 'ms word', 'word kholo', 'microsoft word'
    ], () => spawnQuick('start winword'))

    this.reg('open_powerpoint', 'Open Microsoft PowerPoint', [
      'open powerpoint', 'launch powerpoint', 'ms powerpoint', 'powerpoint kholo'
    ], () => spawnQuick('start powerpnt'))

    this.reg('open_outlook', 'Open Microsoft Outlook', [
      'open outlook', 'launch outlook', 'outlook kholo', 'check email', 'open email'
    ], () => spawnQuick('start outlook'))

    this.reg('open_onenote', 'Open OneNote', [
      'open onenote', 'onenote', 'one note', 'onenote kholo'
    ], () => spawnQuick('start onenote:'))

    this.reg('open_notion', 'Open Notion', [
      'open notion', 'launch notion', 'notion kholo'
    ], () => spawnQuick('start https://notion.so'))

    this.reg('open_figma', 'Open Figma', [
      'open figma', 'figma kholo', 'launch figma'
    ], () => spawnQuick('start https://figma.com'))

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // SYSTEM ACTIONS
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    this.reg('sleep_system', 'Put system to sleep', [
      'sleep', 'sleep mode', 'put to sleep', 'system ko sleep karo', 'hibernate', 'so jao'
    ], () => spawnQuick('rundll32.exe powrprof.dll,SetSuspendState 0,1,0'))

    this.reg('shutdown_system', 'Shutdown system', [
      'shutdown', 'shut down', 'shutdown now', 'system band karo', 'computer band karo', 'turn off computer'
    ], () => spawnQuick('shutdown /s /t 10'))

    this.reg('restart_system', 'Restart system', [
      'restart', 'restart now', 'reboot', 'restart computer', 'system restart karo', 'computer restart karo'
    ], () => spawnQuick('shutdown /r /t 10'))

    this.reg('cancel_shutdown', 'Cancel pending shutdown', [
      'cancel shutdown', 'abort shutdown', 'stop shutdown', 'shutdown cancel karo'
    ], () => spawnQuick('shutdown /a'))

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // PHASE 10: AUTHORITATIVE GLOBAL AUTOMATION KILL SWITCH
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    this.reg('stop_typing', 'Immediately stop typing and release keyboard', [
      'stop typing', 'stop writing', 'stop entering text', 'cancel typing',
      'dont type', "don't type", 'typing band karo', 'stop typing now', 'halt typing'
    ], async () => {
      const cancelledCount = activeTaskManager.cancelTypingTasks('User commanded stop typing')
      console.log(`[QuickActionRegistry] 🛑 Stop typing executed. Cancelled ${cancelledCount} task(s).`)
      return true
    })

    this.reg('stop_all_processes', 'Stop all Kreo-owned automation processes and tasks', [
      'stop', 'halt', 'cancel', 'stop everything', 'stop all', 'stop all processes',
      'stop kreo', 'stop now', 'abort', 'abort all', 'cancel all', 'emergency stop',
      'sab band karo', 'stop all actions', 'halt all'
    ], async () => {
      const cancelledCount = activeTaskManager.stopAllKreoAutomation('User commanded global stop')
      console.log(`[QuickActionRegistry] 🛑 Authoritative stop executed. Cancelled ${cancelledCount} task(s).`)
      return true
    })

    this.reg('stop_current_task', 'Stop current active task', [
      'stop this', 'stop current task', 'cancel current task', 'abort',
      'cancel task', 'cancel action', 'stop action', 'halt'
    ], async () => {
      const active = activeTaskManager.getActiveTasks()
      if (active.length > 0) {
        const latest = active[active.length - 1]
        activeTaskManager.cancelTask(latest.taskId, 'User commanded stop current task')
      }
      return true
    })

    this.reg('lock_screen', 'Lock the screen', [
      'lock screen', 'lock computer', 'lock system', 'lock kar', 'screen lock karo'
    ], () => spawnQuick('rundll32.exe user32.dll,LockWorkStation'))

    this.reg('empty_trash', 'Empty Recycle Bin', [
      'empty trash', 'empty recycle bin', 'clear recycle bin', 'trash empty karo'
    ], () => spawnQuick('powershell -Command "Clear-RecycleBin -Force"'))

    this.reg('check_battery', 'Check battery status', [
      'check battery', 'battery status', 'battery kitna hai', 'how much battery'
    ], () => spawnQuick('powershell -Command "Get-WmiObject -Class Win32_Battery | Select-Object EstimatedChargeRemaining | Format-Table -AutoSize"'))

    this.reg('flush_dns', 'Flush DNS cache', [
      'flush dns', 'clear dns', 'dns flush', 'refresh dns'
    ], () => spawnQuick('ipconfig /flushdns'))

    this.reg('ip_address', 'Show IP address', [
      'show ip', 'what is my ip', 'ip address', 'my ip', 'ip kya hai'
    ], () => spawnQuick('powershell -Command "Get-NetIPAddress -AddressFamily IPv4 | Format-Table"'))

    this.reg('wifi_list', 'List available WiFi networks', [
      'show wifi', 'wifi list', 'available networks', 'networks dikho', 'wifi networks'
    ], () => spawnQuick('netsh wlan show networks'))

    this.reg('clear_temp', 'Clear temp files', [
      'clear temp', 'delete temp files', 'clean temp', 'temp files clear karo', 'clear cache'
    ], () => spawnQuick('del /q /f /s %TEMP%\\*'))

    this.reg('open_clipboard', 'Open Clipboard History', [
      'open clipboard', 'clipboard history', 'clipboard', 'copy history'
    ], () => spawnQuick('start ms-settings:clipboard'))

    this.reg('dark_mode', 'Enable Dark Mode', [
      'dark mode', 'enable dark mode', 'dark theme', 'dark mode on'
    ], () => spawnQuick('powershell -Command "Set-ItemProperty -Path HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize -Name AppsUseLightTheme -Value 0"'))

    this.reg('light_mode', 'Enable Light Mode', [
      'light mode', 'enable light mode', 'light theme', 'light mode on'
    ], () => spawnQuick('powershell -Command "Set-ItemProperty -Path HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize -Name AppsUseLightTheme -Value 1"'))

    this.reg('show_desktop', 'Show desktop (minimize all)', [
      'show desktop', 'minimize all', 'minimize windows', 'desktop dikho', 'clear screen'
    ], () => spawnQuick('powershell -Command "(New-Object -ComObject Shell.Application).ToggleDesktop()"'))

    this.reg('snip_screenshot', 'Take screenshot with Snip & Sketch', [
      'take screenshot', 'take a screenshot', 'screenshot lo', 'screenshot', 'snip screen', 'capture screen'
    ], () => spawnQuick('snippingtool /clip'))

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // VOLUME CONTROL
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    this.reg('volume_max', 'Set volume to maximum', [
      'volume max', 'max volume', 'volume 100', 'full volume', 'set volume to 100', 'volume full karo', 'awaaz tez karo'
    ], () => setSystemVolume(100))

    this.reg('volume_mute', 'Mute the volume', [
      'mute', 'mute volume', 'volume mute', 'volume band karo', 'awaaz band karo', 'silence'
    ], () => spawnQuick('powershell -Command "(New-Object -ComObject WScript.Shell).SendKeys([char]173)"'))

    this.reg('volume_half', 'Set volume to 50%', [
      'volume half', 'volume 50', 'set volume 50', 'set volume to 50', 'half volume'
    ], () => setSystemVolume(50))

    this.reg('volume_low', 'Set volume to 20%', [
      'volume low', 'lower volume', 'volume down', 'volume kam karo', 'awaaz kam karo'
    ], () => setSystemVolume(20))

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // CLOSE APPS — VERIFIED UNIFIED CLOSE
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    this.reg('close_chrome', 'Close Google Chrome', [
      'close chrome', 'kill chrome', 'chrome band karo', 'exit chrome'
    ], async () => (await closeAppUnified('chrome')).success)

    this.reg('close_calculator', 'Close Calculator', [
      'close calculator', 'kill calculator', 'calculator band karo', 'calc band karo', 'close calc'
    ], async () => (await closeAppUnified('calculator')).success)

    this.reg('close_edge', 'Close Microsoft Edge', [
      'close edge', 'kill edge', 'edge band karo'
    ], async () => (await closeAppUnified('edge')).success)

    this.reg('close_notepad', 'Close Notepad', [
      'close notepad', 'kill notepad', 'notepad band karo', 'exit notepad'
    ], async () => (await closeAppUnified('notepad')).success)

    this.reg('close_spotify', 'Close Spotify', [
      'close spotify', 'kill spotify', 'spotify band karo'
    ], async () => (await closeAppUnified('spotify')).success)

    this.reg('close_discord', 'Close Discord', [
      'close discord', 'kill discord', 'discord band karo'
    ], async () => (await closeAppUnified('discord')).success)

    this.reg('close_explorer', 'Close File Explorer', [
      'close explorer', 'close file explorer', 'explorer band karo'
    ], async () => (await closeAppUnified('explorer')).success)

    this.reg('close_vscode', 'Close VS Code', [
      'close vscode', 'close vs code', 'vscode band karo'
    ], async () => (await closeAppUnified('vscode')).success)

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // WEBSITE SHORTCUTS
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    this.reg('open_github', 'Open GitHub', [
      'open github', 'github kholo', 'launch github', 'go to github'
    ], () => spawnQuick('start https://github.com'))

    this.reg('open_chatgpt', 'Open ChatGPT', [
      'open chatgpt', 'chatgpt kholo', 'open chat gpt', 'go to chatgpt'
    ], () => spawnQuick('start https://chat.openai.com'))

    this.reg('open_gemini', 'Open Google Gemini', [
      'open gemini', 'gemini kholo', 'go to gemini', 'launch gemini'
    ], () => spawnQuick('start https://gemini.google.com'))

    this.reg('open_google', 'Open Google', [
      'open google', 'google kholo', 'go to google'
    ], () => spawnQuick('start https://google.com'))

    this.reg('open_gmail', 'Open Gmail', [
      'open gmail', 'gmail kholo', 'check gmail', 'go to gmail'
    ], () => spawnQuick('start https://mail.google.com'))

    this.reg('open_drive', 'Open Google Drive', [
      'open google drive', 'drive kholo', 'google drive', 'my drive'
    ], () => spawnQuick('start https://drive.google.com'))

    this.reg('open_maps', 'Open Google Maps', [
      'open google maps', 'maps kholo', 'google maps', 'open maps'
    ], () => spawnQuick('start https://maps.google.com'))

    this.reg('open_instagram', 'Open Instagram', [
      'open instagram', 'instagram kholo', 'launch instagram'
    ], () => spawnQuick('start https://instagram.com'))

    this.reg('open_twitter', 'Open Twitter / X', [
      'open twitter', 'open x', 'twitter kholo', 'launch twitter', 'go to twitter'
    ], () => spawnQuick('start https://x.com'))

    this.reg('open_linkedin', 'Open LinkedIn', [
      'open linkedin', 'linkedin kholo', 'launch linkedin'
    ], () => spawnQuick('start https://linkedin.com'))

    this.reg('open_reddit', 'Open Reddit', [
      'open reddit', 'reddit kholo', 'launch reddit'
    ], () => spawnQuick('start https://reddit.com'))

    this.reg('open_amazon', 'Open Amazon', [
      'open amazon', 'amazon kholo', 'go to amazon', 'shopping'
    ], () => spawnQuick('start https://amazon.in'))

    this.reg('open_flipkart', 'Open Flipkart', [
      'open flipkart', 'flipkart kholo', 'go to flipkart'
    ], () => spawnQuick('start https://flipkart.com'))

    this.reg('open_stackoverflow', 'Open Stack Overflow', [
      'open stackoverflow', 'stack overflow', 'stackoverflow kholo'
    ], () => spawnQuick('start https://stackoverflow.com'))

    this.reg('open_docs', 'Open Google Docs', [
      'open google docs', 'google docs', 'docs kholo'
    ], () => spawnQuick('start https://docs.google.com'))

    this.reg('open_sheets', 'Open Google Sheets', [
      'open google sheets', 'google sheets', 'sheets kholo'
    ], () => spawnQuick('start https://sheets.google.com'))

    this.reg('open_slides', 'Open Google Slides', [
      'open google slides', 'google slides', 'slides kholo'
    ], () => spawnQuick('start https://slides.google.com'))

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // HOTKEYS & SYSTEM DESKTOP CONTROLS
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    this.reg('copy', 'Copy selection to clipboard', [
      'copy', 'copy this', 'copy karo', 'copy selection'
    ], () => spawnQuick('powershell -Command "(New-Object -ComObject WScript.Shell).SendKeys(\'^c\')"'))

    this.reg('paste', 'Paste from clipboard', [
      'paste', 'paste this', 'paste karo', 'paste here'
    ], () => spawnQuick('powershell -Command "(New-Object -ComObject WScript.Shell).SendKeys(\'^v\')"'))

    this.reg('scroll_down', 'Scroll down on screen', [
      'scroll down', 'page down', 'scroll niche karo', 'niche scroll karo'
    ], () => spawnQuick('powershell -Command "(New-Object -ComObject WScript.Shell).SendKeys(\'{PGDN}\')"'))

    this.reg('scroll_up', 'Scroll up on screen', [
      'scroll up', 'page up', 'scroll upar karo', 'upar scroll karo'
    ], () => spawnQuick('powershell -Command "(New-Object -ComObject WScript.Shell).SendKeys(\'{PGUP}\')"'))

    this.reg('close_active_app', 'Close currently active application', [
      'close active app', 'close this app', 'close this window', 'close window', 'yeh app band karo', 'close current window'
    ], () => spawnQuick('powershell -Command "(New-Object -ComObject WScript.Shell).SendKeys(\'%{F4}\')"'))

  }

  /**
   * Compact helper to register an action
   */
  private reg(id: string, desc: string, aliases: string[], handler: QuickActionHandler) {
    this.actions.set(id, { id, description: desc, aliases, handler })
  }

  /**
   * Registers a new deterministic action.
   */
  public registerAction(action: QuickAction): void {
    this.actions.set(action.id, action)
  }

  /**
   * Finds an action exactly by ID.
   */
  public getAction(id: string): QuickAction | undefined {
    return this.actions.get(id)
  }

  /**
   * Matches a raw user utterance against known action aliases.
   * STRICT DETERMINISTIC FASTPATH MATCHING:
   * - Rejects multi-step tasks containing 'and', 'then', 'and then', etc.
   * - Rejects planning/reasoning queries like 'search for', 'find', 'write', etc.
   * - Strips conversational fillers (e.g. 'hey kreo', 'please', 'bhai').
   * - Matches full aliases (with optional polite suffixes like 'please' or 'now').
   * - Never greedily matches partial words or queries containing trailing actions.
   */
  public findActionByAlias(alias: string): QuickAction | undefined {
    if (!alias || typeof alias !== 'string') return undefined

    const normalized = alias.toLowerCase().trim()

    // 1. REJECT MULTI-STEP INTENTS
    // If the utterance chains multiple actions or steps, FastPath MUST NOT claim it.
    const multiStepPatterns = [
      /\b(and\s+then|then|and|after\s+that)\b/i,
      /;/,
      /,\s*(then|and)\b/i
    ]

    for (const pattern of multiStepPatterns) {
      if (pattern.test(normalized)) {
        return undefined
      }
    }

    // 2. REJECT COMPLEX REASONING / PLANNING KEYWORDS
    const complexIntentPatterns = [
      /\b(search\s+for|find\s+me|tell\s+me|what\s+is|who\s+is|why\s+is|how\s+to|write\s+a|create\s+a|summarize)\b/i
    ]

    for (const pattern of complexIntentPatterns) {
      if (pattern.test(normalized)) {
        return undefined
      }
    }

    // 3. STRIP FILLER AND POLITE TOKENS
    const stripped = normalized
      .replace(/^(hey kreo|kreo|please|bhai|yaar|boss|kreo bhai|can you|could you)\s*/i, '')
      .replace(/\s*(please|bhai|yaar|now|karo|jaldi|open karo)$/i, '')
      .replace(/[?.!,]+$/, '')
      .trim()

    if (!stripped || stripped.length < 2) return undefined

    // 4. DETERMINISTIC MATCHING
    for (const action of this.actions.values()) {
      for (const a of action.aliases) {
        const al = a.toLowerCase().trim()
        
        // Exact match against alias
        if (stripped === al) {
          return action
        }

        // Exact match with 'open' prefix variation (e.g. 'notepad' matches 'open notepad' alias)
        if (al === `open ${stripped}` || stripped === `open ${al}`) {
          return action
        }
      }
    }

    return undefined
  }

  public getAllActions(): QuickAction[] {
    return Array.from(this.actions.values())
  }
}

export const quickActionRegistry = QuickActionRegistry.getInstance()
export default quickActionRegistry
