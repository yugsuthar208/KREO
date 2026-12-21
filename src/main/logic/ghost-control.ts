import { IpcMain, app, shell, clipboard, screen } from 'electron'
import { keyboard, Key, mouse, Point, Button } from '@nut-tree-fork/nut-js'
import screenshot from 'screenshot-desktop'
import loudness from 'loudness'
import path from 'path'
import { exec } from 'child_process'
import { windowManager } from 'node-window-manager'
import { activeTaskManager } from '../core/tasks/ActiveTaskManager'
import { ActionValidator, StructuredAction } from '../core/actions/StructuredAction'
import { screenControlEngine } from '../core/screen/ScreenControlEngine'

keyboard.config.autoDelayMs = 0

const KEY_MAP: Record<string, Key> = {
  enter: Key.Enter,
  return: Key.Enter,
  space: Key.Space,
  tab: Key.Tab,
  escape: Key.Escape,
  esc: Key.Escape,
  backspace: Key.Backspace,
  delete: Key.Delete,
  del: Key.Delete,
  home: Key.Home,
  end: Key.End,
  shift: Key.LeftShift,
  control: Key.LeftControl,
  ctrl: Key.LeftControl,
  alt: Key.LeftAlt,
  command: Key.LeftSuper,
  win: Key.LeftSuper,
  super: Key.LeftSuper,
  up: Key.Up,
  down: Key.Down,
  left: Key.Left,
  right: Key.Right,
  pageup: Key.PageUp,
  pagedown: Key.PageDown,
  '0': Key.Num0,
  '1': Key.Num1,
  '2': Key.Num2,
  '3': Key.Num3,
  '4': Key.Num4,
  '5': Key.Num5,
  '6': Key.Num6,
  '7': Key.Num7,
  '8': Key.Num8,
  '9': Key.Num9,
  a: Key.A,
  b: Key.B,
  c: Key.C,
  d: Key.D,
  e: Key.E,
  f: Key.F,
  g: Key.G,
  h: Key.H,
  i: Key.I,
  j: Key.J,
  k: Key.K,
  l: Key.L,
  m: Key.M,
  n: Key.N,
  o: Key.O,
  p: Key.P,
  q: Key.Q,
  r: Key.R,
  s: Key.S,
  t: Key.T,
  u: Key.U,
  v: Key.V,
  w: Key.W,
  x: Key.X,
  y: Key.Y,
  z: Key.Z,
  f1: Key.F1,
  f2: Key.F2,
  f3: Key.F3,
  f4: Key.F4,
  f5: Key.F5,
  f6: Key.F6,
  f7: Key.F7,
  f8: Key.F8,
  f9: Key.F9,
  f10: Key.F10,
  f11: Key.F11,
  f12: Key.F12
}

function generateHumanPath(start: Point, end: Point): Point[] {
  const steps = 12 
  const pathArray: Point[] = []

  const directionX = end.x > start.x ? 1 : -1
  const directionY = end.y > start.y ? 1 : -1
  const deviation = Math.random() * 80 + 20 

  const controlPoint = new Point(
    start.x +
      (Math.abs(end.x - start.x) / 2) * directionX +
      (Math.random() < 0.5 ? -deviation : deviation),
    start.y +
      (Math.abs(end.y - start.y) / 2) * directionY +
      (Math.random() < 0.5 ? -deviation : deviation)
  )

  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const x = (1 - t) * (1 - t) * start.x + 2 * (1 - t) * t * controlPoint.x + t * t * end.x
    const y = (1 - t) * (1 - t) * start.y + 2 * (1 - t) * t * controlPoint.y + t * t * end.y
    pathArray.push(new Point(x, y))
  }
  return pathArray
}

/**
 * Focus safety checker: ensures target application still has focus.
 * Under strict safety protocols, this NEVER steals focus back (w.bringToTop() removed).
 * If target has lost foreground focus, returns false immediately to trigger FOCUS_LOST.
 */
export function verifyAndEnsureTargetFocus(
  targetApp?: string,
  lockedPid?: number | null,
  lockedTitle?: string | null
): boolean {
  if (!targetApp && !lockedPid && !lockedTitle) return true
  try {
    const active = windowManager.getActiveWindow()
    const hasActiveWindow = !!(active && active.id && active.id !== 0 && active.processId && active.processId !== 0)

    if (hasActiveWindow) {
      const activeTitle = (active.getTitle() || '').toLowerCase()
      const activePath = (active.path || '').toLowerCase()
      const activeProc = activePath.split('\\').pop() || ''
      const activePid = active.processId

      if (targetApp) {
        const lower = targetApp.toLowerCase().trim()
        if (activeTitle.includes(lower) || activePath.includes(lower) || activeProc.includes(lower)) {
          return true
        }
        if (lower === 'calculator' || lower === 'calc') {
          if (activeProc.includes('calculator') || activeProc.includes('calc') || activeTitle.includes('calculator')) return true
        } else if (lower === 'notepad') {
          if (activeProc.includes('notepad') || activeTitle.includes('notepad')) return true
        } else if (lower === 'chrome') {
          if (activeProc.includes('chrome') || activeTitle.includes('chrome')) return true
        }
        // Genuine foreground window belongs to ANOTHER application.
        // User switched apps! NEVER steal focus back with w.bringToTop(). Return false immediately.
        return false
      }

      if (lockedPid && activePid && activePid === lockedPid) {
        return true
      }
      if (lockedTitle && activeTitle && (activeTitle === lockedTitle.toLowerCase() || activeTitle.includes(lockedTitle.toLowerCase()))) {
        return true
      }
      if (lockedPid && activePid && activePid !== lockedPid) {
        return false
      }
      return true
    }

    // In environments where GetForegroundWindow() is null (e.g. non-interactive subshell or lock screen):
    if (targetApp) {
      const lower = targetApp.toLowerCase().trim()
      const all = windowManager.getWindows()
      const exists = all.some((w) => {
        const t = (w.getTitle() || '').toLowerCase()
        const p = (w.path || '').toLowerCase()
        const proc = p.split('\\').pop() || ''
        if (t.includes(lower) || p.includes(lower) || proc.includes(lower)) return true
        if (lower === 'calculator' || lower === 'calc') return proc.includes('calculator') || proc.includes('calc')
        if (lower === 'notepad') return proc.includes('notepad')
        if (lower === 'chrome') return proc.includes('chrome')
        return false
      })
      // If targetApp doesn't exist anywhere on the system (e.g. FictitiousNonexistentWindow), return false!
      // NOTE: We NEVER call w.bringToTop() here!
      return exists
    }

    return true
  } catch {
    return true
  }
}

/**
 * Executes a sequence of desktop actions with strict task ownership, validation,
 * focus verification, high-speed text entry, and live cancellation.
 */
export async function executeCancellableSequence(
  rawActions: any[],
  existingTaskId?: string,
  targetApp?: string
): Promise<{ success: boolean; status: string; message?: string; typedChars?: number }> {
  // 1. Strict Structured Action Validation
  const validation = ActionValidator.validateSequence(rawActions)
  if (!validation.valid || !validation.normalized) {
    console.error(`[GhostControl] ❌ Action validation failed: ${validation.error}`)
    return { success: false, status: 'INVALID_ACTION', message: validation.error }
  }

  const actions = validation.normalized
  const taskId = existingTaskId || activeTaskManager.generateTaskId('typing')
  let task = activeTaskManager.getTask(taskId)

  if (!task) {
    task = activeTaskManager.createTask({
      taskId,
      type: 'TYPING',
      target: targetApp || 'Active Desktop Window',
      currentAction: 'Executing keyboard sequence',
      cancellable: true,
      maxDurationMs: 45000
    })
    activeTaskManager.startTask(taskId)
  } else if (task.state === 'CREATED' || task.state === 'QUEUED') {
    activeTaskManager.startTask(taskId)
  }

  const hasKeyboard = activeTaskManager.acquireKeyboard(taskId)
  if (!hasKeyboard) {
    activeTaskManager.failTask(taskId, 'Could not acquire keyboard ownership (device busy)')
    return { success: false, status: 'FAILED', message: 'Keyboard busy or owned by another task' }
  }

  try {
    let totalTyped = 0

    // Capture initial foreground window if targetApp is not specified
    let lockedPid: number | null = null
    let lockedTitle: string | null = null
    try {
      const initWin = windowManager.getActiveWindow()
      if (initWin) {
        lockedPid = initWin.processId || null
        lockedTitle = initWin.getTitle() || null
      }
    } catch {}

    const checkFocus = (): boolean => {
      const ok = verifyAndEnsureTargetFocus(targetApp, lockedPid, lockedTitle)
      if (!ok) {
        console.warn(
          `[FOCUS] FOCUS_LOST / TARGET_MISMATCH: Foreground window mismatch for target "${targetApp || lockedTitle || 'Initial Window'}". Aborting immediately.`
        )
      }
      return ok
    }

    // Focus safety check before starting
    if (!checkFocus()) {
      activeTaskManager.releaseKeyboard(taskId)
      activeTaskManager.failTask(taskId, `Target window "${targetApp || lockedTitle || 'Initial'}" lost focus`)
      return { success: false, status: 'FOCUS_LOST', message: `Target "${targetApp || lockedTitle || 'Initial'}" lost focus` }
    }

    for (let stepIdx = 0; stepIdx < actions.length; stepIdx++) {
      const action = actions[stepIdx]

      // Check cancellation before each action
      if (!activeTaskManager.canUseKeyboard(taskId, task.generation)) {
        console.log(`[GhostControl] 🛑 Action sequence cancelled at action ${stepIdx} (${action.type})`)
        activeTaskManager.releaseKeyboard(taskId)
        return { success: false, status: 'CANCELLED', message: 'Sequence cancelled', typedChars: totalTyped }
      }

      // Re-verify focus before action
      if (!checkFocus()) {
        activeTaskManager.releaseKeyboard(taskId)
        activeTaskManager.failTask(taskId, `Target window "${targetApp || lockedTitle || 'Initial'}" lost focus`)
        return {
          success: false,
          status: 'FOCUS_LOST',
          message: `Target "${targetApp || lockedTitle || 'Initial'}" lost focus`,
          typedChars: totalTyped
        }
      }

      if (action.type === 'key') {
        const k = KEY_MAP[action.key.toLowerCase()]
        if (k !== undefined) {
          await keyboard.pressKey(k)
          await keyboard.releaseKey(k)
        } else {
          console.warn(`[GhostControl] Key "${action.key}" not found in KEY_MAP`)
        }

      } else if (action.type === 'hotkey') {
        const mods = action.keys
          .slice(0, -1)
          .map((m) => KEY_MAP[m.toLowerCase()])
          .filter(Boolean)
        const mainKeyName = action.keys[action.keys.length - 1]
        const mainKey = KEY_MAP[mainKeyName.toLowerCase()]

        if (mainKey !== undefined) {
          for (const mod of mods) await keyboard.pressKey(mod)
          await keyboard.pressKey(mainKey)
          await keyboard.releaseKey(mainKey)
          for (const mod of [...mods].reverse()) await keyboard.releaseKey(mod)
        }

      } else if (action.type === 'paste') {
        clipboard.writeText(action.text)
        await new Promise((r) => setTimeout(r, 20))
        if (!activeTaskManager.canUseKeyboard(taskId, task.generation)) {
          activeTaskManager.releaseKeyboard(taskId)
          return { success: false, status: 'CANCELLED', typedChars: totalTyped }
        }
        await keyboard.pressKey(Key.LeftControl, Key.V)
        await keyboard.releaseKey(Key.V, Key.LeftControl)
        totalTyped += action.text.length

      } else if (action.type === 'wait') {
        const totalWait = action.ms || 500
        const startWait = Date.now()
        while (Date.now() - startWait < totalWait) {
          if (!activeTaskManager.canUseKeyboard(taskId, task.generation)) {
            activeTaskManager.releaseKeyboard(taskId)
            return { success: false, status: 'CANCELLED', typedChars: totalTyped }
          }
          await new Promise((r) => setTimeout(r, Math.min(20, totalWait - (Date.now() - startWait))))
        }

      } else if (action.type === 'type') {
        const text = String(action.text || '')
        const strategy = action.strategy || 'auto'

        // HIGH SPEED TEXT ENTRY:
        // Automatically use clipboard acceleration for strings >25 chars, newlines, or when explicitly requested.
        const useClipboard =
          strategy === 'clipboard' ||
          (strategy === 'auto' && (text.length > 25 || text.includes('\n') || text.includes('\r')))

        console.log(
          `[GhostControl:Telemetry] TASK_ID: ${taskId} | TARGET_APP: ${targetApp || 'N/A'} | TEXT_LENGTH: ${text.length} | SELECTED_STRATEGY: ${useClipboard ? 'clipboard' : strategy} | RAW_STRATEGY: ${strategy}`
        )

        if (useClipboard) {
          if (!checkFocus()) {
            console.warn(`[GhostControl:Telemetry] FOCUS_STATUS: LOST before clipboard paste`)
            activeTaskManager.releaseKeyboard(taskId)
            activeTaskManager.failTask(taskId, `Target window "${targetApp || lockedTitle || 'Initial'}" lost focus`)
            return {
              success: false,
              status: 'FOCUS_LOST',
              message: `Target "${targetApp || lockedTitle || 'Initial'}" lost focus`,
              typedChars: totalTyped
            }
          }
          console.log(`[GhostControl:Telemetry] FOCUS_STATUS: OK | TARGET_APP: ${targetApp || lockedTitle || 'ACTIVE_WINDOW'}`)

          if (!activeTaskManager.canUseKeyboard(taskId, task.generation)) {
            console.log(`[GhostControl:Telemetry] CANCELLATION: Before clipboard write`)
            activeTaskManager.releaseKeyboard(taskId)
            return { success: false, status: 'CANCELLED', typedChars: totalTyped }
          }

          let oldClipboard = ''
          try {
            oldClipboard = clipboard.readText()
          } catch {}

          const tWriteStart = performance.now()
          clipboard.writeText(text)
          const tWriteEnd = performance.now()
          console.log(
            `[GhostControl:Telemetry] CLIPBOARD_WRITE_START: ${tWriteStart.toFixed(1)}ms | CLIPBOARD_WRITE_END: ${tWriteEnd.toFixed(1)}ms (${(tWriteEnd - tWriteStart).toFixed(2)}ms)`
          )

          await new Promise((r) => setTimeout(r, 20))

          if (!activeTaskManager.canUseKeyboard(taskId, task.generation)) {
            console.log(`[GhostControl:Telemetry] CANCELLATION: Before paste keypress`)
            activeTaskManager.releaseKeyboard(taskId)
            return { success: false, status: 'CANCELLED', typedChars: totalTyped }
          }

          keyboard.config.autoDelayMs = 0
          const tPasteStart = performance.now()
          await keyboard.pressKey(Key.LeftControl, Key.V)
          await keyboard.releaseKey(Key.V, Key.LeftControl)
          const tPasteEnd = performance.now()
          console.log(
            `[GhostControl:Telemetry] PASTE_START: ${tPasteStart.toFixed(1)}ms | PASTE_END: ${tPasteEnd.toFixed(1)}ms (${(tPasteEnd - tPasteStart).toFixed(2)}ms)`
          )

          totalTyped += text.length
          activeTaskManager.updateProgress(taskId, 100)

          // Bounded restoration of original clipboard after target app has read it
          await new Promise((r) => setTimeout(r, 80))
          try {
            if (oldClipboard && oldClipboard !== text) {
              clipboard.writeText(oldClipboard)
            }
          } catch {}

        } else {
          // DIRECT FAST TYPING (Keystroke by keystroke for short exact text <=25 chars)
          keyboard.config.autoDelayMs = 0
          const chunkSize = strategy === 'fast' ? 12 : 8

          for (let i = 0; i < text.length; i += chunkSize) {
            if (!activeTaskManager.canUseKeyboard(taskId, task.generation)) {
              console.log(`[GhostControl:Telemetry] CANCELLATION: at index ${i}/${text.length}`)
              activeTaskManager.releaseKeyboard(taskId)
              return { success: false, status: 'CANCELLED', message: 'Typing cancelled', typedChars: totalTyped }
            }

            if (!checkFocus()) {
              console.warn(`[GhostControl:Telemetry] FOCUS_STATUS: LOST during typing at index ${i}/${text.length}`)
              activeTaskManager.releaseKeyboard(taskId)
              activeTaskManager.failTask(taskId, `Target window "${targetApp || lockedTitle || 'Initial'}" lost focus`)
              return {
                success: false,
                status: 'FOCUS_LOST',
                message: `Target "${targetApp || lockedTitle || 'Initial'}" lost focus`,
                typedChars: totalTyped
              }
            }

            const chunk = text.slice(i, i + chunkSize)
            await keyboard.type(chunk)
            totalTyped += chunk.length
            activeTaskManager.updateProgress(taskId, Math.round(((i + chunk.length) / text.length) * 100))

            await new Promise((r) => setTimeout(r, 2))
          }
        }

      } else if (action.type === 'click') {
        if (activeTaskManager.canUseMouse(taskId) || activeTaskManager.acquireMouse(taskId)) {
          await mouse.leftClick()
          activeTaskManager.releaseMouse(taskId)
        }
      }
    }

    activeTaskManager.releaseKeyboard(taskId)
    activeTaskManager.completeTask(taskId, 'Sequence completed successfully')
    const totalDuration = Date.now() - task.startedAt
    // Phase 7: Trigger deferred screen state refresh post-typing
    screenControlEngine.invalidateAfterAction(`typing-complete:${targetApp ?? 'active-window'}`, 300)
    console.log(
      `[GhostControl:Telemetry] COMPLETION: ${totalDuration}ms (Status: SUCCESS, Chars: ${totalTyped})`
    )
    return { success: true, status: 'SUCCESS', typedChars: totalTyped }
  } catch (err: any) {
    activeTaskManager.releaseKeyboard(taskId)
    activeTaskManager.failTask(taskId, err?.message || String(err))
    console.error(`[GhostControl:Telemetry] COMPLETION: FAILED (${err?.message || String(err)})`)
    return { success: false, status: 'FAILED', message: err?.message || String(err) }
  }
}

export default function registerGhostControl(ipcMain: IpcMain) {
  ipcMain.handle('copy-file-to-clipboard', async (_event, filePath: string) => {
    return new Promise((resolve) => {
      const cmd = `powershell -command "Set-Clipboard -Path '${filePath}'"`
      exec(cmd, (error) => {
        if (error) {
          resolve(false)
        } else resolve(true)
      })
    })
  })

  ipcMain.handle('ghost-sequence', async (_event, payload: any) => {
    try {
      const actions = Array.isArray(payload) ? payload : payload?.actions || []
      const taskId = payload?.taskId
      const targetApp = payload?.targetApp
      const result = await executeCancellableSequence(actions, taskId, targetApp)
      return result
    } catch (e: any) {
      return { success: false, status: 'ERROR', error: e?.message || String(e) }
    }
  })

  ipcMain.handle('execute-action-sequence', async (_event, payload: any) => {
    try {
      const actions = Array.isArray(payload) ? payload : payload?.actions || []
      const taskId = payload?.taskId
      const targetApp = payload?.targetApp
      const result = await executeCancellableSequence(actions, taskId, targetApp)
      return result
    } catch (e: any) {
      return { success: false, status: 'ERROR', error: e?.message || String(e) }
    }
  })

  ipcMain.handle('ghost-click', async (_event, coordinates: { x: number; y: number }) => {
    try {
      const currentPos = await mouse.getPosition()
      const targetPos = new Point(coordinates.x, coordinates.y)
      const pathArray = generateHumanPath(currentPos, targetPos)
      for (const point of pathArray) {
        await mouse.setPosition(point)
        await new Promise((resolve) => setTimeout(resolve, 5))
      }
      await mouse.leftClick()
      return true
    } catch (e) {
      return false
    }
  })

  ipcMain.handle('ghost-scroll', async (_event, deltaY: number) => {
    try {
      if (deltaY > 0) {
        await mouse.scrollDown(Math.abs(deltaY))
      } else {
        await mouse.scrollUp(Math.abs(deltaY))
      }
      return true
    } catch (e) {
      return false
    }
  })

  ipcMain.handle('ghost-drag', async (_event, payload: { from: { x: number; y: number }; to: { x: number; y: number } }) => {
    try {
      const startPos = new Point(payload.from.x, payload.from.y)
      const endPos = new Point(payload.to.x, payload.to.y)
      await mouse.setPosition(startPos)
      await mouse.pressButton(Button.LEFT)
      const pathArray = generateHumanPath(startPos, endPos)
      for (const point of pathArray) {
        await mouse.setPosition(point)
        await new Promise((resolve) => setTimeout(resolve, 8))
      }
      await mouse.releaseButton(Button.LEFT)
      return true
    } catch (e) {
      return false
    }
  })

  ipcMain.handle('ghost-press-key', async (_event, payload: { key: string; modifiers?: string[] }) => {
    try {
      const k = KEY_MAP[payload.key.toLowerCase()]
      if (k === undefined) return false
      if (payload.modifiers && payload.modifiers.length > 0) {
        const mods = payload.modifiers.map((m) => KEY_MAP[m.toLowerCase()]).filter(Boolean)
        for (const mod of mods) await keyboard.pressKey(mod)
        await keyboard.pressKey(k)
        await keyboard.releaseKey(k)
        for (const mod of mods.reverse()) await keyboard.releaseKey(mod)
      } else {
        await keyboard.pressKey(k)
        await keyboard.releaseKey(k)
      }
      return true
    } catch (e) {
      return false
    }
  })

  ipcMain.handle('ghost-take-screenshot', async () => {
    try {
      const imgBuffer = await screenshot({ format: 'png' })
      return imgBuffer.toString('base64')
    } catch (e) {
      return null
    }
  })

  ipcMain.handle('ghost-set-volume', async (_event, level: number) => {
    try {
      await loudness.setVolume(level)
      return true
    } catch (e) {
      return false
    }
  })

  ipcMain.handle('ghost-open-file-manager', async (_event, folderPath?: string) => {
    try {
      const targetPath = folderPath || app.getPath('downloads')
      await shell.openPath(targetPath)
      return true
    } catch (e) {
      return false
    }
  })
}
