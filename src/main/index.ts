import {
  app,
  shell,
  BrowserWindow,
  ipcMain,
  desktopCapturer,
  globalShortcut,
  screen,
  session,
  safeStorage,
  systemPreferences,
  dialog
} from 'electron'
import path, { join } from 'path'
import fs from 'fs'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'

import registerIpcHandlers from './logic/kreo-memory-save'
import registerSystemHandlers from './logic/get-system-info'
import registerFileSearch from './logic/file-search'
import registerFileOps from './logic/file-ops'
import registerFileWrite from './logic/file-write'
import registerFileRead from './logic/file-read'
import registerFileOpen from './logic/file-open'
import registerDirLoader from './logic/dir-load'
import registerFileScanner from './logic/file-launcher'
import registerAppLauncher from './logic/app-launcher'
import registerNotesHandlers from './logic/notes-manager'
import registerWebAgent from './logic/web-agent'
import { userChromeBridge } from './core/browser/UserChromeBridge'
import registerGhostControl from './logic/ghost-control'
import registerterminalControl from './logic/terminal-control'
import registerGalleryHandlers from './logic/gallery-manager'
import registerGmailHandlers from './logic/gmail-manager'
import registerLocationHandlers from './logic/live-location'
import registerAdbHandlers from './logic/adb-manager'
import registerRealityHacker from './logic/reality-hacker'
import registerKreoCoder from './services/kreo-coder'
import registerTelekinesis from './logic/telekinesis'
import registerPermanentMemory from './logic/permanent-memory'
import registerWormhole from './services/wormhole'
import registerOracle from './services/RAG-oracle'
import registerDeepResearch from './services/deep-research'
import registerWidgetMaker from './auto/widget-manager'
import registerWebsiteBuilder from './auto/website-builder'
import registerWorkflowManager from './workflow/workflow-manager'
import registerDropZoneControl from './handlers/SmartDropZone-Handler'
import registerScreenPeeler from './handlers/ScreenPeeler-handler'
import { registerScreenControlHandler } from './handlers/ScreenControl-handler'
import registerPhantomKeyboard from './handlers/PhantomControl-handler'
import registerSecurityVault from './security/Security'
import registerLockSystem from './security/lock-system'

import { registerKreoMultiModel } from './kreo/kreo-multi-model'
import { registerDocumentGenerators } from './core/tools/DocumentGenerators'

// ═══════════════════════════════════════════════════════════════════════════════
// KREO CORE AI OS ENGINES
// ═══════════════════════════════════════════════════════════════════════════════
import { kreoKernel } from './core/KreoKernel'
import eventBus from './core/events/EventBus'
import { harnessEngine } from './core/harness/HarnessEngine'
import { mcpEngine } from './core/harness/MCPEngine'

app.commandLine.appendSwitch('use-fake-ui-for-media-stream')
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
app.commandLine.appendSwitch('disable-web-security')

if (process.defaultApp) {
  if (process.argv.length >= 2) {
    app.setAsDefaultProtocolClient('kreo', process.execPath, [path.resolve(process.argv[1])])
  }
} else {
  app.setAsDefaultProtocolClient('kreo')
}

const gotTheLock = app.requestSingleInstanceLock()
if (!gotTheLock) {
  app.quit()
}

let mainWindow: BrowserWindow | null = null
let isOverlayMode = false

const secureConfigPath = join(app.getPath('userData'), 'kreo_secure_vault.json')

function bridgeTelemetryToRenderer(win: BrowserWindow): void {
  const telemetryEvents = [

    'system-toast'
  ]
  for (const event of telemetryEvents) {
    eventBus.on(event, (data) => {
      if (!win.isDestroyed()) {
        win.webContents.send(event, data)
      }
    })
  }
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 720,
    show: false,
    fullscreen: true,
    autoHideMenuBar: true,
    frame: false,
    transparent: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      backgroundThrottling: false,
      webSecurity: false
    }
  })

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isVisible()) {
      mainWindow.show()
      bridgeTelemetryToRenderer(mainWindow)
    }
  })

  mainWindow.webContents.once('did-finish-load', () => {
    if (mainWindow && !mainWindow.isVisible()) {
      mainWindow.show()
      bridgeTelemetryToRenderer(mainWindow)
    }
  })

  setTimeout(() => {
    if (mainWindow && !mainWindow.isVisible()) {
      console.log('[MAIN] Window visibility safety fallback triggered')
      mainWindow.show()
      bridgeTelemetryToRenderer(mainWindow)
    }
  }, 2500)

  ipcMain.on('window-min', () => mainWindow?.minimize())
  ipcMain.on('window-close', () => mainWindow?.close())
  ipcMain.on('window-max', () => {
    if (mainWindow?.isMaximized()) mainWindow.unmaximize()
    else mainWindow?.maximize()
  })

  mainWindow.webContents.on('console-message', (_event, _level, message) => {
    console.log(`[RENDERER] ${message}`)
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.on('second-instance', (event, commandLine) => {
  if (!event) {}
  if (mainWindow) {
    if (!mainWindow.isVisible()) mainWindow.show()
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
    const url = commandLine.find((arg) => arg.startsWith('kreo://'))
    if (url) {
      mainWindow.webContents.send('oauth-callback', url)
    }
  }
})

function toggleOverlayMode() {
  if (!mainWindow) return

  const primaryDisplay = screen.getPrimaryDisplay()
  const { width, height } = primaryDisplay.workAreaSize

  if (isOverlayMode) {
    mainWindow.setResizable(true)
    mainWindow.setAlwaysOnTop(false)
    mainWindow.setBounds({ width: 950, height: 670 })
    mainWindow.center()
    mainWindow.webContents.send('overlay-mode', false)
  } else {
    const w = 340
    const h = 70
    mainWindow.setBounds({
      width: w,
      height: h,
      x: Math.floor(width / 2 - w / 2),
      y: height - h - 50
    })
    mainWindow.setAlwaysOnTop(true, 'screen-saver')
    mainWindow.setResizable(false)
    mainWindow.webContents.send('overlay-mode', true)
  }
  isOverlayMode = !isOverlayMode
}

app.whenReady().then(async () => {
  electronApp.setAppUserModelId('com.kreo.ai')



  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    const allowedPermissions = [
      'media',
      'audioCapture',
      'videoCapture',
      'desktopVideoCapture',
      'microphone',
      'camera'
    ]
    if (allowedPermissions.includes(permission)) {
      callback(true)
    } else {
      callback(false)
    }
  })

  session.defaultSession.setPermissionCheckHandler((_webContents, permission) => {
    const allowedPermissions = [
      'media',
      'audioCapture',
      'videoCapture',
      'desktopVideoCapture',
      'microphone',
      'camera'
    ]
    return allowedPermissions.includes(permission)
  })

  if (process.platform === 'darwin') {
    if (systemPreferences.getMediaAccessStatus('microphone') !== 'granted') {
      systemPreferences.askForMediaAccess('microphone')
    }
    if (systemPreferences.getMediaAccessStatus('camera') !== 'granted') {
      systemPreferences.askForMediaAccess('camera')
    }
  }

  ipcMain.handle('secure-save-keys', async (_, { groqKey, geminiKey }) => {
    try {
      const cleanGroq = typeof groqKey === 'string' ? groqKey.trim() : (groqKey || '')
      const cleanGemini = typeof geminiKey === 'string' ? geminiKey.trim() : (geminiKey || '')
      let groqEncrypted = ''
      let geminiEncrypted = ''

      if (safeStorage.isEncryptionAvailable()) {
        groqEncrypted = safeStorage.encryptString(cleanGroq).toString('base64')
        geminiEncrypted = safeStorage.encryptString(cleanGemini).toString('base64')
      } else {
        groqEncrypted = Buffer.from(cleanGroq).toString('base64')
        geminiEncrypted = Buffer.from(cleanGemini).toString('base64')
      }

      let existing: Record<string, string> = {}
      if (fs.existsSync(secureConfigPath)) {
        try {
          existing = JSON.parse(fs.readFileSync(secureConfigPath, 'utf8'))
        } catch {}
      }

      if (groqKey !== undefined) {
        existing.groq = groqEncrypted
      }
      if (geminiKey !== undefined) {
        existing.gemini = geminiEncrypted
        existing.gemini1 = geminiEncrypted
      }

      fs.writeFileSync(secureConfigPath, JSON.stringify(existing, null, 2))
      return { success: true }
    } catch (error: any) {
      return { success: false, error: error.message }
    }
  })

  ipcMain.handle('secure-get-keys', async () => {
    if (!fs.existsSync(secureConfigPath)) return null
    try {
      const data = JSON.parse(fs.readFileSync(secureConfigPath, 'utf8'))
      let groqKey = ''
      let geminiKey = ''

      const gVal = data.groq || ''
      const gemVal = data.gemini || data.gemini1 || ''

      if (safeStorage.isEncryptionAvailable()) {
        groqKey = gVal ? safeStorage.decryptString(Buffer.from(gVal, 'base64')) : ''
        geminiKey = gemVal ? safeStorage.decryptString(Buffer.from(gemVal, 'base64')) : ''
      } else {
        groqKey = gVal ? Buffer.from(gVal, 'base64').toString('utf8') : ''
        geminiKey = gemVal ? Buffer.from(gemVal, 'base64').toString('utf8') : ''
      }

      return { groqKey, geminiKey }
    } catch (err) {
      return null
    }
  })

  ipcMain.handle('check-keys-exist', () => {
    return fs.existsSync(secureConfigPath)
  })

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const responseHeaders = { ...details.responseHeaders }
    delete responseHeaders['content-security-policy']
    delete responseHeaders['x-content-security-policy']
    
    responseHeaders['access-control-allow-origin'] = ['*']
    responseHeaders['access-control-allow-headers'] = ['*']
    responseHeaders['access-control-allow-methods'] = ['*']

    callback({
      responseHeaders,
      statusLine: details.statusLine
    })
  })

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  app.on('open-url', (event, url) => {
    event.preventDefault()
    if (mainWindow && url.startsWith('kreo://')) {
      mainWindow.webContents.send('oauth-callback', url)
    }
  })

  registerLockSystem()
  registerSecurityVault()
  registerDocumentGenerators() // Phase 3: PPTX, XLSX, PDF generation
  registerKreoMultiModel() // Register multi-model IPC handlers
  registerPhantomKeyboard()
  registerScreenPeeler()
  registerScreenControlHandler() // Phase 7: Screen perception & verification IPC
  registerDropZoneControl(ipcMain)
  registerWorkflowManager()

  // Boot KREO Neural OS Backbone
  kreoKernel.boot().catch((err) => {
    console.error('[KERNEL] Boot Failure:', err)
  })

  // ⚡ FAST-PATH & COMMAND OWNERSHIP: Enforce single-ownership and prevent duplicate tool executions
  const { quickActionRegistry } = await import('./core/performance/QuickActionRegistry')
  const { fastPathExecutionLayer } = await import('./core/performance/FastPathExecutionLayer')
  const { commandOwnershipManager } = await import('./core/ownership/CommandOwnershipManager')
  await fastPathExecutionLayer.boot()

  ipcMain.handle('fast-path-check', async (_event, payload: any) => {
    try {
      if (typeof payload === 'string') {
        const res = await fastPathExecutionLayer.executeWithOwnership(payload)
        return res.handled && res.success
      } else if (payload && typeof payload === 'object') {
        const { query, utteranceId, commandId } = payload
        const res = await fastPathExecutionLayer.executeWithOwnership(query, utteranceId, commandId)
        return res
      }
      return false
    } catch (err) {
      console.error('[FastPath] IPC handler error:', err)
      return false
    }
  })

  // Gemini Tool Call Race Protection: verify if FastPath has already claimed/executed this turn
  ipcMain.handle('command-check-gemini-tool', async (_event, payload: any) => {
    try {
      const { utteranceId, toolName, toolArgs, commandId } = payload || {}
      return commandOwnershipManager.shouldSuppressGeminiTool(utteranceId, toolName, toolArgs, commandId)
    } catch (err) {
      console.error('[CommandOwnership] command-check-gemini-tool error:', err)
      return { suppressed: false }
    }
  })

  // Explicit Gemini claim
  ipcMain.handle('command-claim-gemini', async (_event, payload: any) => {
    try {
      const { commandId, utteranceId, toolName } = payload || {}
      const cId = commandId || commandOwnershipManager.generateId('cmd')
      const uId = utteranceId || commandOwnershipManager.generateId('utt')
      return commandOwnershipManager.claimCommand(cId, uId, 'GEMINI', toolName)
    } catch (err) {
      console.error('[CommandOwnership] command-claim-gemini error:', err)
      return { success: false, reason: String(err) }
    }
  })

  // Reset ownership session
  ipcMain.handle('command-reset-session', async () => {
    commandOwnershipManager.resetSession()
    return true
  })

  // Retrieve command ownership metrics
  ipcMain.handle('command-get-metrics', async (_event, commandId?: string) => {
    if (commandId) {
      return commandOwnershipManager.getCommand(commandId)
    }
    return commandOwnershipManager.getAllRecords()
  })

  // Expose fast-path action list for diagnostics
  ipcMain.handle('fast-path-list', () => {
    return quickActionRegistry.getAllActions().map(a => ({ id: a.id, description: a.description, aliases: a.aliases }))
  })

  // ═════════════════════════════════════════════════════════════════════════════
  // PHASE 8: FASTPATH-FIRST / PLANNER-ONLY-WHEN-NECESSARY IPC
  // ═════════════════════════════════════════════════════════════════════════════
  const { executionRouter } = await import('./core/performance/ExecutionRouter')
  const { localComplexityGate, ExecutionTier } = await import('./core/performance/LocalComplexityGate')
  const { planningEngine } = await import('./core/PlanningEngine')

  ipcMain.handle('fast-path-claim-check', async (_event, payload: any) => {
    try {
      const { query, utteranceId, commandId } = (typeof payload === 'string' ? { query: payload } : payload) || {}
      if (!query || typeof query !== 'string') return { claimed: false }

      const classification = localComplexityGate.classify(query)
      if (
        classification.tier === ExecutionTier.TIER_1_DIRECT_ACTION ||
        classification.tier === ExecutionTier.TIER_2_ACTION_SEQUENCE
      ) {
        const cId = commandId || commandOwnershipManager.generateId('cmd')
        const uId = utteranceId || commandOwnershipManager.generateId('utt')
        const claimResult = commandOwnershipManager.claimCommand(
          cId,
          uId,
          'FASTPATH',
          classification.actionId || 'fast_path',
          query
        )
        return {
          claimed: claimResult.success,
          tier: classification.tier,
          actionId: classification.actionId,
          commandId: cId,
          utteranceId: uId
        }
      }
      return { claimed: false, tier: classification.tier }
    } catch (err) {
      console.error('[FastPath] fast-path-claim-check error:', err)
      return { claimed: false }
    }
  })

  ipcMain.handle('execution-route-check', (_event, query: string) => {
    return localComplexityGate.classify(query)
  })

  ipcMain.handle('execution-route-and-run', async (_event, payload: any) => {
    try {
      if (typeof payload === 'string') {
        return executionRouter.routeAndExecute(payload)
      } else if (payload && typeof payload === 'object') {
        const { query, utteranceId, commandId } = payload
        return executionRouter.routeAndExecute(query, utteranceId, commandId)
      }
      return { handled: false, success: false, error: 'INVALID_PAYLOAD' }
    } catch (err: any) {
      console.error('[ExecutionRouter] IPC error:', err)
      return { handled: false, success: false, error: err?.message || String(err) }
    }
  })

  ipcMain.handle('planner-get-invocation-count', () => {
    return planningEngine.getPlannerInvocationCount()
  })

  ipcMain.handle('planner-get-runtime-state', () => {
    return planningEngine.getRuntimeState()
  })

  ipcMain.handle('planner-cancel-plan', (_event, payload: any) => {
    const { planId, reason } = payload || {}
    return planningEngine.cancelPlan(planId, reason)
  })

  ipcMain.handle('planner-reset-metrics', () => {
    planningEngine.resetMetrics()
    return true
  })

  // ═════════════════════════════════════════════════════════════════════════════
  // PHASE 5: ACTIVE WORK AWARENESS, WATCHDOG & CANCELLATION IPC
  // ═════════════════════════════════════════════════════════════════════════════
  const { activeTaskManager } = await import('./core/tasks/ActiveTaskManager')
  const { commandWatchdog } = await import('./core/tasks/CommandWatchdog')
  commandWatchdog.start()

  ipcMain.handle('task-get-active-work', () => {
    return activeTaskManager.getActiveWorkSummary()
  })
  const { intentReconciliationEngine } = await import('./core/system/IntentReconciliationEngine')
  ipcMain.handle('task-get-interrupted-intents', () => intentReconciliationEngine.getPendingIntents())
  ipcMain.handle('task-reconcile-intent', (_event, intent: string) => {
    if (typeof intent !== 'string' || intent.length > 8192) return { verified: false, error: 'INVALID_INTENT' }
    return intentReconciliationEngine.reconcile(intent)
  })

  ipcMain.handle('task-get-active', () => {
    return activeTaskManager.getActiveTasks().map((t) => ({
      taskId: t.taskId,
      commandId: t.commandId,
      utteranceId: t.utteranceId,
      type: t.type,
      target: t.target,
      state: t.state,
      startedAt: t.startedAt,
      currentAction: t.currentAction,
      progress: t.progress,
      cancellable: t.cancellable
    }))
  })

  ipcMain.handle('task-stop-typing', (_event, reason?: string) => {
    const cancelledCount = activeTaskManager.cancelTypingTasks(reason || 'Stop typing requested')
    return { success: true, cancelledCount, message: cancelledCount > 0 ? 'Typing stopped.' : 'No active typing task.' }
  })

  ipcMain.handle('task-stop-all', (_event, reason?: string) => {
    const cancelledCount = activeTaskManager.stopAllKreoAutomation(reason || 'Stop all requested')
    return { success: true, cancelledCount, message: `Stopped ${cancelledCount} task(s).` }
  })

  ipcMain.handle('task-cancel', (_event, taskId: string, reason?: string) => {
    const success = activeTaskManager.cancelTask(taskId, reason)
    return { success, taskId }
  })

  ipcMain.handle('task-is-busy', () => {
    return activeTaskManager.isBusy()
  })

  // ═════════════════════════════════════════════════════════════════════════════
  // PHASE 10: SECURITY HARDENING, SPORTS, INTERNET DATA & SUBSYSTEM HEALTH IPC
  // ═════════════════════════════════════════════════════════════════════════════
  const { sportsIntentParser } = await import('./core/sports/SportsIntentParser')
  const { sportsDataProvider } = await import('./core/sports/SportsDataProvider')
  const { internetQueryRouter } = await import('./core/internet/InternetQueryRouter')
  const { internetDataProvider } = await import('./core/internet/InternetDataProvider')
  const { securityAuditor } = await import('./core/security/SecurityAuditor')
  const { subsystemHealthTracker } = await import('./core/system/SubsystemHealthTracker')

  ipcMain.handle('task-verify-cancellation', (_event, taskId: string) => {
    return activeTaskManager.verifyCancellation(taskId)
  })

  ipcMain.handle('sports-query', async (_event, query: string) => {
    let parsed = sportsIntentParser.parse(query)
    if (!parsed) {
      const { SportType, SportsIntentCategory } = await import('./core/sports/SportsTypes')
      parsed = {
        sport: SportType.CRICKET,
        category: SportsIntentCategory.SPORTS_SCHEDULE,
        rawQuery: query,
        isLive: true,
        confidence: 0.8
      }
    }
    return sportsDataProvider.getSportsData(parsed)
  })

  ipcMain.handle('internet-query', async (_event, query: string) => {
    let parsed = internetQueryRouter.route(query)
    if (!parsed) {
      const { InternetCategory, InternetSubCategory } = await import('./core/internet/InternetTypes')
      parsed = {
        category: InternetCategory.WEB_SEARCH,
        subCategory: InternetSubCategory.SEARCH,
        rawQuery: query,
        entity: query,
        isTimeSensitive: false,
        confidence: 0.8
      }
    }
    return internetDataProvider.fetch(parsed)
  })

  ipcMain.handle('security-validate-command', (_event, command: string) => {
    return securityAuditor.validateShellCommand(command)
  })

  ipcMain.handle('security-validate-path', (_event, targetPath: string) => {
    return securityAuditor.validatePath(targetPath)
  })

  ipcMain.handle('system-get-health', () => {
    return subsystemHealthTracker.getSystemSummary()
  })

  // ═══════════════════════════════════════════════════════════════════════════════
  // KREO AI HARNESS IPC BRIDGES (awesome-harness-engineering)
  // ═══════════════════════════════════════════════════════════════════════════════
  ipcMain.handle('harness-get-status', () => {
    return harnessEngine.getHealth()
  })

  ipcMain.handle('harness-get-spec', () => {
    return harnessEngine.getTemplates()
  })

  ipcMain.handle('harness-get-checklist', () => {
    return harnessEngine.getChecklist()
  })

  ipcMain.handle('harness-execute-action', async (_event, payload: { actionType: string; params?: Record<string, any> }) => {
    return harnessEngine.executeAction(payload.actionType, payload.params)
  })

  ipcMain.handle('harness-generate-plan', async (_event, payload: { task: string; context: string; approach: string; milestones: Array<{ name: string; verify: string }> }) => {
    return harnessEngine.generatePlanArtifact(payload.task, payload.context, payload.approach, payload.milestones || [])
  })

  ipcMain.handle('harness-verify-checklist', async (_event, criteria: any) => {
    return harnessEngine.verifyAgainstChecklist(criteria || {})
  })

  ipcMain.handle('mcp-list-servers', () => {
    return mcpEngine.getServers()
  })

  ipcMain.handle('mcp-list-tools', () => {
    return mcpEngine.getTools()
  })

  ipcMain.handle('mcp-call-tool', async (_event, payload: { toolName: string; args?: Record<string, any>; serverName?: string }) => {
    return mcpEngine.callTool(payload.toolName, payload.args || {}, payload.serverName)
  })

  registerWebsiteBuilder()
  registerWidgetMaker()
  registerDeepResearch({ ipcMain })
  registerOracle({ ipcMain })
  registerWormhole({ ipcMain })
  registerPermanentMemory({ ipcMain, app })
  registerTelekinesis({ ipcMain })
  registerKreoCoder({ ipcMain, app })
  registerRealityHacker(ipcMain)
  registerAdbHandlers(ipcMain)
  registerLocationHandlers(ipcMain)
  registerGmailHandlers(ipcMain)
  registerGalleryHandlers(ipcMain)
  registerterminalControl(ipcMain)
  registerGhostControl(ipcMain)
  registerWebAgent(ipcMain)
  // Phase 9C: Initialize user's normal Chrome Bridge and auto-register native host in HKCU
  userChromeBridge.boot().catch((err) => {
    console.warn('[UserChromeBridge] Startup initialization note:', err?.message || err)
  })
  registerNotesHandlers(ipcMain)
  registerAppLauncher(ipcMain)
  registerDirLoader(ipcMain)
  registerFileOpen(ipcMain)
  registerFileSearch(ipcMain)
  registerFileRead(ipcMain)
  registerFileWrite(ipcMain)
  registerFileOps(ipcMain)
  registerFileScanner(ipcMain)
  registerSystemHandlers(ipcMain)
  registerIpcHandlers({ ipcMain, app })



  ipcMain.handle('get-screen-source', async () => {
    const sources = await desktopCapturer.getSources({ types: ['screen'] })
    return sources[0]?.id
  })

  createWindow()

  globalShortcut.register('CommandOrControl+Shift+I', () => toggleOverlayMode())
  ipcMain.on('toggle-overlay', () => toggleOverlayMode())

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('will-quit', () => {
  globalShortcut.unregisterAll()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
