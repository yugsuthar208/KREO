import { afterEach, describe, expect, it, vi } from 'vitest'
import { windowsUIAProvider } from '../src/main/core/screen/WindowsUIAProvider'

describe('UIA target and generation cache identity', () => {
  afterEach(() => { vi.restoreAllMocks(); windowsUIAProvider.invalidate() })

  it('does not reuse another window from the same process', async () => {
    const internals = windowsUIAProvider as any
    const nativeWorker = internals.nativeWorker
    internals.nativeWorker = undefined
    try {
      vi.spyOn(windowsUIAProvider, 'getActiveWindow').mockReturnValue({ pid: 42, hwnd: 2, title: 'Fixture B' })
      internals.uiaCache = { data: { pid: 42, hwnd: 1, elements: [] }, capturedAt: Date.now(), generation: windowsUIAProvider.getGeneration() }
      vi.spyOn(internals, 'executeUIAQuery').mockResolvedValue(null)
      expect(await windowsUIAProvider.getUIATree()).toBeNull()
    } finally { internals.nativeWorker = nativeWorker }
  })

  it('rejects a result invalidated while inspection was running', async () => {
    const internals = windowsUIAProvider as any
    const nativeWorker = internals.nativeWorker
    internals.nativeWorker = undefined
    let resolveQuery!: (value: any) => void
    try {
      windowsUIAProvider.invalidate()
      vi.spyOn(windowsUIAProvider, 'getActiveWindow').mockReturnValue({ pid: 42, hwnd: 2, title: 'Fixture B' })
      vi.spyOn(internals, 'executeUIAQuery').mockReturnValue(new Promise(resolve => { resolveQuery = resolve }))
      const promise = windowsUIAProvider.getUIATree()
      windowsUIAProvider.invalidate()
      resolveQuery({ pid: 42, hwnd: 2, elements: [] })
      expect(await promise).toBeNull()
      expect(internals.uiaCache).toBeNull()
    } finally { internals.nativeWorker = nativeWorker }
  })
})
