/**
 * ComputerControlEngine — KREO Desktop Control Subsystem
 *
 * Direct mouse/keyboard automation using @nut-tree-fork/nut-js.
 * Provides move, click, double-click, right-click, type, hotkey, and scroll
 * operations. Registers dedicated IPC handlers for renderer-process access.
 */

import { ipcMain, screen as electronScreen } from 'electron'

// nut-js ships as CommonJS — require for Electron main process compatibility
const { mouse, keyboard, Key, Button, Point } = require('@nut-tree-fork/nut-js')

// ─── Key Mapping ─────────────────────────────────────────────────────────────

/**
 * Comprehensive string → nut.js Key enum mapping.
 * Supports all standard keyboard keys for hotkey composition.
 */
const KEY_MAP: Record<string, any> = {
  // Modifiers
  control: Key.LeftControl,
  ctrl: Key.LeftControl,
  shift: Key.LeftShift,
  alt: Key.LeftAlt,
  command: Key.LeftSuper,
  super: Key.LeftSuper,
  win: Key.LeftSuper,
  meta: Key.LeftSuper,

  // Navigation
  enter: Key.Enter,
  return: Key.Enter,
  space: Key.Space,
  tab: Key.Tab,
  escape: Key.Escape,
  esc: Key.Escape,
  backspace: Key.Backspace,
  delete: Key.Delete,
  insert: Key.Insert,
  home: Key.Home,
  end: Key.End,
  pageup: Key.PageUp,
  pagedown: Key.PageDown,

  // Arrows
  up: Key.Up,
  down: Key.Down,
  left: Key.Left,
  right: Key.Right,

  // Function keys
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
  f12: Key.F12,

  // Letters
  a: Key.A, b: Key.B, c: Key.C, d: Key.D, e: Key.E,
  f: Key.F, g: Key.G, h: Key.H, i: Key.I, j: Key.J,
  k: Key.K, l: Key.L, m: Key.M, n: Key.N, o: Key.O,
  p: Key.P, q: Key.Q, r: Key.R, s: Key.S, t: Key.T,
  u: Key.U, v: Key.V, w: Key.W, x: Key.X, y: Key.Y,
  z: Key.Z,

  // Numbers
  '0': Key.Num0, '1': Key.Num1, '2': Key.Num2, '3': Key.Num3,
  '4': Key.Num4, '5': Key.Num5, '6': Key.Num6, '7': Key.Num7,
  '8': Key.Num8, '9': Key.Num9,

  // Symbols
  minus: Key.Minus,
  equal: Key.Equal,
  equals: Key.Equal,
  plus: Key.Equal,  // Shift+Equal
  bracketleft: Key.LeftBracket,
  bracketright: Key.RightBracket,
  backslash: Key.Backslash,
  semicolon: Key.Semicolon,
  quote: Key.Quote,
  comma: Key.Comma,
  period: Key.Period,
  dot: Key.Period,
  slash: Key.Slash,
  grave: Key.Grave,
  tilde: Key.Grave,

  // Special
  printscreen: Key.Print,
  scrolllock: Key.ScrollLock,
  pause: Key.Pause,
  capslock: Key.CapsLock,
  numlock: Key.NumLock
}

// ─── Configuration ───────────────────────────────────────────────────────────

// Set keyboard auto-delay for human-like typing speed
keyboard.config.autoDelayMs = 20

// ─── Engine ──────────────────────────────────────────────────────────────────

class ComputerControlEngine {
  // ─── Mouse Operations ──────────────────────────────────────────────────

  /**
   * Moves the mouse cursor to the specified screen coordinates.
   * @param x Target X coordinate (pixels)
   * @param y Target Y coordinate (pixels)
   */
  async moveMouse(x: number, y: number): Promise<void> {
    try {
      await mouse.setPosition(new Point(x, y))
    } catch (error: any) {
      console.error(`[ComputerControl] moveMouse(${x}, ${y}) failed: ${error?.message}`)
      throw error
    }
  }

  /**
   * Left-clicks at the specified screen coordinates.
   * Moves the mouse to position then performs a click.
   * @param x Target X coordinate
   * @param y Target Y coordinate
   */
  async click(x: number, y: number): Promise<void> {
    try {
      await mouse.setPosition(new Point(x, y))
      await mouse.leftClick()
    } catch (error: any) {
      console.error(`[ComputerControl] click(${x}, ${y}) failed: ${error?.message}`)
      throw error
    }
  }

  /**
   * Double-clicks at the specified screen coordinates.
   * @param x Target X coordinate
   * @param y Target Y coordinate
   */
  async doubleClick(x: number, y: number): Promise<void> {
    try {
      await mouse.setPosition(new Point(x, y))
      await mouse.doubleClick(Button.LEFT)
    } catch (error: any) {
      console.error(`[ComputerControl] doubleClick(${x}, ${y}) failed: ${error?.message}`)
      throw error
    }
  }

  /**
   * Right-clicks at the specified screen coordinates.
   * @param x Target X coordinate
   * @param y Target Y coordinate
   */
  async rightClick(x: number, y: number): Promise<void> {
    try {
      await mouse.setPosition(new Point(x, y))
      await mouse.rightClick()
    } catch (error: any) {
      console.error(`[ComputerControl] rightClick(${x}, ${y}) failed: ${error?.message}`)
      throw error
    }
  }

  // ─── Keyboard Operations ───────────────────────────────────────────────

  /**
   * Types a text string using keyboard simulation.
   * Characters are typed sequentially with auto-delay.
   * @param text Text string to type
   */
  async typeText(text: string): Promise<void> {
    try {
      await keyboard.type(text)
    } catch (error: any) {
      console.error(`[ComputerControl] typeText failed: ${error?.message}`)
      throw error
    }
  }

  /**
   * Presses a single key by string name.
   * @param key Key name (e.g., 'enter', 'tab', 'f5')
   */
  async pressKey(key: string): Promise<void> {
    try {
      const keyCode = this.resolveKey(key)
      if (keyCode === undefined) {
        throw new Error(`Unknown key: "${key}"`)
      }

      await keyboard.pressKey(keyCode)
      await keyboard.releaseKey(keyCode)
    } catch (error: any) {
      console.error(`[ComputerControl] pressKey("${key}") failed: ${error?.message}`)
      throw error
    }
  }

  /**
   * Presses a key combination (hotkey).
   * Keys are pressed in order, then released in reverse order.
   * @param keys Array of key names (e.g., ['control', 'c'] for Ctrl+C)
   */
  async hotkey(keys: string[]): Promise<void> {
    try {
      const resolvedKeys = keys
        .map((k) => this.resolveKey(k))
        .filter((k): k is any => k !== undefined)

      if (resolvedKeys.length === 0) {
        throw new Error(`No valid keys in hotkey: [${keys.join(', ')}]`)
      }

      // Press all keys in order
      for (const key of resolvedKeys) {
        await keyboard.pressKey(key)
      }

      // Release in reverse order
      for (const key of resolvedKeys.reverse()) {
        await keyboard.releaseKey(key)
      }
    } catch (error: any) {
      console.error(`[ComputerControl] hotkey([${keys.join(', ')}]) failed: ${error?.message}`)
      throw error
    }
  }

  // ─── Scroll Operations ─────────────────────────────────────────────────

  /**
   * Scrolls the mouse wheel up or down by the specified amount.
   * @param direction 'up' or 'down'
   * @param amount Scroll amount in pixels (default: 500)
   */
  async scroll(direction: 'up' | 'down', amount: number = 500): Promise<void> {
    try {
      const scrollAmount = Math.max(1, Math.abs(amount))

      if (direction === 'up') {
        await mouse.scrollUp(scrollAmount)
      } else {
        await mouse.scrollDown(scrollAmount)
      }
    } catch (error: any) {
      console.error(`[ComputerControl] scroll("${direction}", ${amount}) failed: ${error?.message}`)
      throw error
    }
  }

  // ─── Screen / Position Queries ─────────────────────────────────────────

  /**
   * Returns the current mouse cursor position.
   * @returns {x, y} coordinates
   */
  async getMousePosition(): Promise<{ x: number; y: number }> {
    try {
      const pos = await mouse.getPosition()
      return { x: pos.x, y: pos.y }
    } catch (error: any) {
      console.error(`[ComputerControl] getMousePosition failed: ${error?.message}`)
      throw error
    }
  }

  /**
   * Returns the primary display size in physical pixels.
   * Accounts for display scale factor.
   * @returns {width, height} in physical pixels
   */
  async getScreenSize(): Promise<{ width: number; height: number }> {
    try {
      const primaryDisplay = electronScreen.getPrimaryDisplay()
      const scaleFactor = primaryDisplay.scaleFactor

      return {
        width: primaryDisplay.size.width * scaleFactor,
        height: primaryDisplay.size.height * scaleFactor
      }
    } catch (error: any) {
      console.error(`[ComputerControl] getScreenSize failed: ${error?.message}`)
      throw error
    }
  }

  // ─── Key Resolution ────────────────────────────────────────────────────

  /**
   * Resolves a string key name to its nut.js Key enum value.
   * Case-insensitive lookup.
   * @param key Key name string
   * @returns nut.js Key value or undefined if not found
   */
  private resolveKey(key: string): any {
    return KEY_MAP[key.toLowerCase().trim()]
  }

  // ─── IPC Registration ─────────────────────────────────────────────────

  /**
   * Registers all desktop control IPC handlers.
   * Call once during app.whenReady() bootstrap.
   */
  registerIPCHandlers(): void {
    ipcMain.handle('desktop-mouse-move', async (_event, { x, y }) => {
      try {
        await this.moveMouse(x, y)
        return { success: true }
      } catch (error: any) {
        return { success: false, error: error?.message || 'Mouse move failed' }
      }
    })

    ipcMain.handle('desktop-click', async (_event, { x, y, button, doubleClick: dbl }) => {
      try {
        if (dbl) {
          await this.doubleClick(x, y)
        } else if (button === 'right') {
          await this.rightClick(x, y)
        } else {
          await this.click(x, y)
        }
        return { success: true }
      } catch (error: any) {
        return { success: false, error: error?.message || 'Click failed' }
      }
    })

    ipcMain.handle('desktop-type', async (_event, { text }) => {
      try {
        await this.typeText(text)
        return { success: true }
      } catch (error: any) {
        return { success: false, error: error?.message || 'Type failed' }
      }
    })

    ipcMain.handle('desktop-hotkey', async (_event, { keys }) => {
      try {
        await this.hotkey(keys)
        return { success: true }
      } catch (error: any) {
        return { success: false, error: error?.message || 'Hotkey failed' }
      }
    })

    ipcMain.handle('desktop-scroll', async (_event, { direction, amount }) => {
      try {
        await this.scroll(direction, amount)
        return { success: true }
      } catch (error: any) {
        return { success: false, error: error?.message || 'Scroll failed' }
      }
    })

    ipcMain.handle('desktop-screen-size', async () => {
      try {
        return { success: true, ...(await this.getScreenSize()) }
      } catch (error: any) {
        return { success: false, error: error?.message || 'Screen size query failed' }
      }
    })

    console.log('[ComputerControlEngine] IPC HANDLERS REGISTERED')
  }
}

// ─── Singleton & Registration ────────────────────────────────────────────────

export const computerControlEngine = new ComputerControlEngine()

/**
 * Bootstrap function for the main process.
 * Registers all desktop control IPC handlers.
 */
export function registerComputerControl(): void {
  computerControlEngine.registerIPCHandlers()
  console.log('[registerComputerControl] DESKTOP CONTROL ENGINE ONLINE')
}

export default ComputerControlEngine
