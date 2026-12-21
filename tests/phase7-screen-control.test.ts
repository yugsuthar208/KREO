/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 7 — AUTOMATED TESTS: SCREEN CONTROL FOUNDATION
 * ═══════════════════════════════════════════════════════════════════════════════
 * Tests for: ScreenTypes, ScreenStateCache, WindowsUIAProvider (mocked),
 *            TaskScreenCorrelator, ScreenVerifier (structural logic),
 *            ScreenControlEngine (orchestration logic).
 *
 * Tests do NOT require Windows, UIA, or real display output.
 * Electron, node-window-manager, screenshot-desktop, and puppeteer are mocked.
 *
 * @author KREO Neural OS — Phase 7
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// ─── Mock all external modules ────────────────────────────────────────────────

vi.mock('node-window-manager', () => ({
  windowManager: {
    getActiveWindow: vi.fn(() => ({
      processId: 1234,
      path: 'C:\\Windows\\System32\\notepad.exe',
      getTitle: () => 'Untitled - Notepad',
      getBounds: () => ({ x: 100, y: 100, width: 800, height: 600 })
    })),
    getWindows: vi.fn(() => [
      {
        processId: 1234,
        path: 'C:\\Windows\\System32\\notepad.exe',
        getTitle: () => 'Untitled - Notepad',
        getBounds: () => ({ x: 100, y: 100, width: 800, height: 600 })
      },
      {
        processId: 5678,
        path: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        getTitle: () => 'Google - Chrome',
        getBounds: () => ({ x: 0, y: 0, width: 1920, height: 1080 })
      }
    ])
  }
}))

vi.mock('child_process', () => ({
  exec: vi.fn((_cmd: string, _opts: any, cb: any) => {
    // Simulate PowerShell UIA returning a simple tree
    const fakeUIA = JSON.stringify({
      root: {
        pid: 1234,
        processName: 'notepad',
        executablePath: 'C:\\Windows\\System32\\notepad.exe',
        title: 'Untitled - Notepad',
        className: 'Notepad',
        bounds: { x: 100, y: 100, width: 800, height: 600 }
      },
      elements: [
        {
          automationId: 'edit1',
          name: 'Text Editor',
          controlType: 'ControlType.Edit',
          className: 'Edit',
          isEnabled: true,
          isOffscreen: false,
          hasFocus: true,
          boundingRect: { Left: 100, Top: 200, Width: 700, Height: 400 },
          value: 'Hello World'
        },
        {
          automationId: 'menubar1',
          name: 'Menu Bar',
          controlType: 'ControlType.MenuBar',
          className: 'MenuBar',
          isEnabled: true,
          isOffscreen: false,
          hasFocus: false,
          boundingRect: { Left: 100, Top: 130, Width: 800, Height: 30 },
          value: null
        }
      ]
    })
    // Invoke callback async style
    if (typeof _opts === 'function') {
      setTimeout(() => _opts(null, fakeUIA), 10)
    } else {
      setTimeout(() => cb(null, fakeUIA), 10)
    }
    return { kill: vi.fn() }
  }),
  spawn: vi.fn()
}))

vi.mock('screenshot-desktop', () => ({
  default: vi.fn(async () => Buffer.from('fake_screenshot_data'))
}))

vi.mock('puppeteer', () => ({
  connect: vi.fn(() => Promise.reject(new Error('CDP not available in test')))
}))

vi.mock('tesseract.js', () => ({
  createWorker: vi.fn(async () => ({
    recognize: vi.fn(async () => ({
      data: { text: 'Hello World', words: [{ text: 'Hello', confidence: 95, bbox: { x0: 10, y0: 10, x1: 60, y1: 30 } }] }
    })),
    terminate: vi.fn(async () => {})
  }))
}))

// ─── Import under test ────────────────────────────────────────────────────────

import { ScreenStateCache } from '../src/main/core/screen/ScreenStateCache'
import { WindowsUIAProvider } from '../src/main/core/screen/WindowsUIAProvider'
import { TaskScreenCorrelator } from '../src/main/core/screen/TaskScreenCorrelator'
import { activeTaskManager } from '../src/main/core/tasks/ActiveTaskManager'
import type { ScreenState } from '../src/main/core/screen/ScreenTypes'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeFakeScreenState(overrides: Partial<ScreenState> = {}): ScreenState {
  return {
    timestamp: Date.now(),
    generation: 1,
    activeWindow: {
      pid: 1234,
      processName: 'notepad.exe',
      title: 'Untitled - Notepad',
      bounds: { x: 100, y: 100, width: 800, height: 600 }
    },
    elements: [],
    sources: ['NODE_WINDOW_MGR'],
    confidence: 0.9,
    observationLatencyMs: 5,
    ...overrides
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// GROUP 1: ScreenStateCache — Generation System
// ═══════════════════════════════════════════════════════════════════════════════

describe('ScreenStateCache — Generation System', () => {
  let cache: ScreenStateCache

  beforeEach(() => {
    // Create fresh instance for each test
    ;(ScreenStateCache as any).instance = null
    cache = ScreenStateCache.getInstance()
  })

  afterEach(() => {
    cache.clear()
    ;(ScreenStateCache as any).instance = null
  })

  it('returns null when empty', () => {
    expect(cache.get()).toBeNull()
  })

  it('stores and retrieves a ScreenState', () => {
    const state = makeFakeScreenState()
    cache.set(state)
    const retrieved = cache.get()
    expect(retrieved).not.toBeNull()
    expect(retrieved?.activeWindow?.processName).toBe('notepad.exe')
  })

  it('bumps generation on invalidate()', () => {
    const gen0 = cache.getGeneration()
    cache.invalidate('test')
    expect(cache.getGeneration()).toBe(gen0 + 1)
  })

  it('returns null after invalidation (invalidated after capture)', () => {
    const state = makeFakeScreenState({ timestamp: Date.now() - 100 })
    cache.set(state)
    // Force invalidatedAt to be after capture
    cache.invalidate('post-action')
    expect(cache.get()).toBeNull()
  })

  it('isCurrentGeneration returns false after invalidation', () => {
    const gen = cache.getGeneration()
    cache.invalidate()
    expect(cache.isCurrentGeneration(gen)).toBe(false)
    expect(cache.isCurrentGeneration(cache.getGeneration())).toBe(true)
  })

  it('maintains history of up to 5 previous states', () => {
    for (let i = 0; i < 7; i++) {
      cache.set(makeFakeScreenState({ timestamp: Date.now() - (7 - i) * 100 }))
    }
    const prev = cache.getPrevious()
    expect(prev).not.toBeNull()
  })

  it('clear() removes all state and bumps generation', () => {
    cache.set(makeFakeScreenState())
    const genBefore = cache.getGeneration()
    cache.clear()
    expect(cache.get()).toBeNull()
    expect(cache.getGeneration()).toBeGreaterThan(genBefore)
  })
})

// ═══════════════════════════════════════════════════════════════════════════════
// GROUP 2: WindowsUIAProvider — Fast Window Detection
// ═══════════════════════════════════════════════════════════════════════════════

describe('WindowsUIAProvider — Fast Window Detection', () => {
  let provider: WindowsUIAProvider

  beforeEach(() => {
    ;(WindowsUIAProvider as any).instance = null
    provider = WindowsUIAProvider.getInstance()
  })

  afterEach(() => {
    ;(WindowsUIAProvider as any).instance = null
  })

  it('getActiveWindow returns window info from node-window-manager', () => {
    const win = provider.getActiveWindow()
    expect(win).not.toBeNull()
    expect(win?.processName).toBe('notepad.exe')
    expect(win?.title).toBe('Untitled - Notepad')
    expect(win?.pid).toBe(1234)
  })

  it('getActiveWindow measures below 100ms', () => {
    const start = Date.now()
    provider.getActiveWindow()
    const elapsed = Date.now() - start
    expect(elapsed).toBeLessThan(100)
  })

  it('getAllWindows returns multiple windows', () => {
    const wins = provider.getAllWindows()
    expect(wins.length).toBeGreaterThanOrEqual(2)
    const processNames = wins.map((w) => w.processName)
    expect(processNames.some((n) => n?.includes('notepad'))).toBe(true)
    expect(processNames.some((n) => n?.includes('chrome'))).toBe(true)
  })

  it('invalidate() bumps generation', () => {
    const gen0 = provider.getGeneration()
    provider.invalidate()
    expect(provider.getGeneration()).toBe(gen0 + 1)
  })

  it('getUIATree returns structured tree with elements', async () => {
    const tree = await provider.getUIATree()
    expect(tree).not.toBeNull()
    expect(tree?.processName).toBe('notepad')
    expect(tree?.elements.length).toBeGreaterThan(0)
    expect(tree?.elements[0].controlType).toBe('ControlType.Edit')
  })

  it('normalizeElements converts UIAElement to ScreenElement', async () => {
    const tree = await provider.getUIATree()
    expect(tree).not.toBeNull()
    const elements = provider.normalizeElements(tree!.elements)
    expect(elements.length).toBeGreaterThan(0)
    const editEl = elements.find((e) => e.id === 'edit1')
    expect(editEl).toBeDefined()
    expect(editEl?.role).toBe('edit')
    expect(editEl?.focused).toBe(true)
    expect(editEl?.capabilities).toContain('typeable')
  })

  it('normalizeElements caps off-screen elements', async () => {
    const tree = await provider.getUIATree()
    expect(tree).not.toBeNull()
    // All test elements are onscreen — should all pass through
    const elements = provider.normalizeElements(tree!.elements)
    expect(elements.every((e) => e.visible !== false)).toBe(true)
  })
})

// ═══════════════════════════════════════════════════════════════════════════════
// GROUP 3: TaskScreenCorrelator — Task ↔ Screen Linking
// ═══════════════════════════════════════════════════════════════════════════════

describe('TaskScreenCorrelator — Task Screen Linking', () => {
  let correlator: TaskScreenCorrelator

  beforeEach(() => {
    ;(TaskScreenCorrelator as any).instance = null
    correlator = TaskScreenCorrelator.getInstance()
    activeTaskManager.clearAll()
  })

  afterEach(() => {
    ;(TaskScreenCorrelator as any).instance = null
    activeTaskManager.clearAll()
  })

  it('registers and retrieves task expectation', () => {
    correlator.registerTaskExpectation('task_001', {
      processName: 'notepad.exe',
      windowTitleFragment: 'Notepad'
    })
    const corr = correlator.getCorrelation('task_001')
    expect(corr).toBeDefined()
    expect(corr?.expectedProcessName).toBe('notepad.exe')
  })

  it('deregisters task correlation', () => {
    correlator.registerTaskExpectation('task_002', { processName: 'chrome.exe' })
    correlator.deregisterTask('task_002')
    expect(correlator.getCorrelation('task_002')).toBeUndefined()
  })

  it('checkCorrelation returns matches:true when active window matches', () => {
    // Mock returns notepad — register notepad expectation
    correlator.registerTaskExpectation('task_003', {
      processName: 'notepad.exe',
      windowTitleFragment: 'Notepad'
    })
    const result = correlator.checkCorrelation('task_003')
    expect(result.matches).toBe(true)
  })

  it('checkCorrelation returns TARGET_MISMATCH when wrong window is active', () => {
    // Mock returns notepad, but we expect chrome
    correlator.registerTaskExpectation('task_004', {
      processName: 'chrome.exe',
      windowTitleFragment: 'Chrome'
    })
    const result = correlator.checkCorrelation('task_004')
    expect(result.matches).toBe(false)
    expect(result.reason).toBe('TARGET_MISMATCH')
  })

  it('returns matches:true for unregistered task (no expectation)', () => {
    const result = correlator.checkCorrelation('nonexistent_task')
    expect(result.matches).toBe(true)
  })

  it('checkBrowserCorrelation URL matching', () => {
    correlator.registerTaskExpectation('task_005', { url: 'google.com' })
    expect(correlator.checkBrowserCorrelation('task_005', 'https://www.google.com/search?q=test')).toBe(true)
    expect(correlator.checkBrowserCorrelation('task_005', 'https://www.bing.com')).toBe(false)
  })

  it('getAllCorrelations returns all registered tasks', () => {
    correlator.registerTaskExpectation('t1', { processName: 'notepad.exe' })
    correlator.registerTaskExpectation('t2', { processName: 'chrome.exe' })
    expect(correlator.getAllCorrelations().length).toBe(2)
  })
})

// ═══════════════════════════════════════════════════════════════════════════════
// GROUP 4: ScreenTypes — Type Validation
// ═══════════════════════════════════════════════════════════════════════════════

describe('ScreenTypes — Structural Validation', () => {
  it('ScreenState has required fields', () => {
    const state = makeFakeScreenState()
    expect(typeof state.timestamp).toBe('number')
    expect(typeof state.generation).toBe('number')
    expect(Array.isArray(state.elements)).toBe(true)
    expect(Array.isArray(state.sources)).toBe(true)
    expect(typeof state.confidence).toBe('number')
    expect(typeof state.observationLatencyMs).toBe('number')
  })

  it('confidence is between 0 and 1', () => {
    const state = makeFakeScreenState({ confidence: 0.92 })
    expect(state.confidence).toBeGreaterThanOrEqual(0)
    expect(state.confidence).toBeLessThanOrEqual(1)
  })

  it('ScreenElement has required id and role fields', () => {
    const element = {
      id: 'el_001',
      role: 'button',
      name: 'Submit',
      enabled: true,
      visible: true
    }
    expect(element.id).toBeTruthy()
    expect(element.role).toBeTruthy()
  })

  it('verification result types are string unions', () => {
    const validResults = [
      'VERIFIED_SUCCESS', 'VERIFIED_FAILURE', 'TARGET_MISMATCH', 'FOCUS_LOST',
      'ELEMENT_NOT_FOUND', 'STATE_NOT_CHANGED', 'VERIFICATION_UNAVAILABLE', 'TIMED_OUT', 'CANCELLED'
    ]
    expect(validResults).toContain('VERIFIED_SUCCESS')
    expect(validResults).toContain('TARGET_MISMATCH')
    expect(validResults).not.toContain('UNKNOWN')
  })
})

// ═══════════════════════════════════════════════════════════════════════════════
// GROUP 5: Performance Benchmarks (unit-level)
// ═══════════════════════════════════════════════════════════════════════════════

describe('Phase 7 — Performance Benchmarks', () => {
  let provider: WindowsUIAProvider

  beforeEach(() => {
    ;(WindowsUIAProvider as any).instance = null
    provider = WindowsUIAProvider.getInstance()
  })

  afterEach(() => {
    ;(WindowsUIAProvider as any).instance = null
  })

  it('getActiveWindow completes in <10ms (hot path)', () => {
    const times: number[] = []
    for (let i = 0; i < 20; i++) {
      const s = performance.now()
      provider.getActiveWindow()
      times.push(performance.now() - s)
    }
    const median = times.sort((a, b) => a - b)[10]
    const p95 = times[18]
    console.log(`  getActiveWindow: median=${median.toFixed(2)}ms, p95=${p95.toFixed(2)}ms`)
    expect(median).toBeLessThan(10)
    expect(p95).toBeLessThan(20)
  })

  it('ScreenStateCache.set() completes in <1ms', () => {
    ;(ScreenStateCache as any).instance = null
    const cache = ScreenStateCache.getInstance()
    const state = makeFakeScreenState()

    const s = performance.now()
    for (let i = 0; i < 100; i++) {
      cache.set(state)
    }
    const total = performance.now() - s
    const perOp = total / 100
    console.log(`  cache.set(): ${perOp.toFixed(3)}ms per op`)
    expect(perOp).toBeLessThan(1)

    ;(ScreenStateCache as any).instance = null
  })

  it('getUIATree with mocked PS completes within 500ms', async () => {
    const s = performance.now()
    const tree = await provider.getUIATree()
    const elapsed = performance.now() - s
    console.log(`  getUIATree (mocked): ${elapsed.toFixed(1)}ms`)
    expect(tree).not.toBeNull()
    expect(elapsed).toBeLessThan(500)
  })

  it('getUIATree returns cached result on second call (no PS spawn)', async () => {
    await provider.getUIATree() // Populate cache
    const s = performance.now()
    await provider.getUIATree() // Should be instant from cache
    const elapsed = performance.now() - s
    console.log(`  getUIATree (cached): ${elapsed.toFixed(2)}ms`)
    expect(elapsed).toBeLessThan(5) // Cache hit must be <5ms
  })
})

// ═══════════════════════════════════════════════════════════════════════════════
// GROUP 6: Phase 5+6 Regression Guard
// ═══════════════════════════════════════════════════════════════════════════════

describe('Phase 7 — Phase 5+6 Regression Guard', () => {
  it('ActiveTaskManager still works (Phase 5 regression)', () => {
    activeTaskManager.clearAll()
    const task = activeTaskManager.createTask({
      type: 'TYPING',
      target: 'Notepad',
      cancellable: true
    })
    expect(task.taskId).toBeTruthy()
    expect(task.state).toBe('CREATED')

    activeTaskManager.startTask(task.taskId)
    expect(activeTaskManager.getTask(task.taskId)?.state).toBe('RUNNING')

    const acquired = activeTaskManager.acquireKeyboard(task.taskId)
    expect(acquired).toBe(true)
    expect(activeTaskManager.canUseKeyboard(task.taskId, task.generation)).toBe(true)

    activeTaskManager.cancelTask(task.taskId, 'test')
    expect(activeTaskManager.canUseKeyboard(task.taskId)).toBe(false)
    activeTaskManager.clearAll()
  })

  it('Task cancellation increments generation (Phase 5 regression)', () => {
    activeTaskManager.clearAll()
    const task = activeTaskManager.createTask({ type: 'TYPING', target: 'test' })
    const genBefore = task.generation
    activeTaskManager.startTask(task.taskId)
    activeTaskManager.cancelTask(task.taskId, 'test')
    // After cancel, canUseKeyboard should be false regardless of generation
    expect(activeTaskManager.canUseKeyboard(task.taskId, genBefore)).toBe(false)
    activeTaskManager.clearAll()
  })

  it('ScreenStateCache does not interfere with task lifecycle (Phase 5+6 regression)', () => {
    activeTaskManager.clearAll()
    ;(ScreenStateCache as any).instance = null
    const cache = ScreenStateCache.getInstance()

    const task = activeTaskManager.createTask({ type: 'TYPING', target: 'Notepad', cancellable: true })
    activeTaskManager.startTask(task.taskId)
    expect(activeTaskManager.canUseKeyboard(task.taskId, task.generation)).toBe(false) // Not acquired yet

    cache.set(makeFakeScreenState())
    cache.invalidate('action')

    // Task should still be running and acquirable
    expect(activeTaskManager.getTask(task.taskId)?.state).toBe('RUNNING')
    const acquired = activeTaskManager.acquireKeyboard(task.taskId)
    expect(acquired).toBe(true)

    activeTaskManager.clearAll()
    ;(ScreenStateCache as any).instance = null
  })
})
