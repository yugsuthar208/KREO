import { afterEach, describe, expect, it, vi } from 'vitest'
import { nativeUIAccessibilityBridge } from '../src/main/core/hci/vision/NativeUIAccessibilityBridge'
import { WindowsUIAProvider } from '../src/main/core/screen/WindowsUIAProvider'
import { actionVerificationEngine } from '../src/main/core/hci/recovery/ActionVerificationEngine'
import { computerVisionLoop } from '../src/main/core/hci/vision/ComputerVisionLoop'
import { screenDiffEngine } from '../src/main/core/hci/vision/ScreenDiffEngine'

afterEach(() => { computerVisionLoop.stop(); vi.restoreAllMocks() })
describe('HCI observation and verification truth', () => {
  it('diffs actual native observation bytes instead of invented image data', async () => {
    const observation = { id: 'fixture-root', name: 'Owned real-shaped observation', role: 'window',
      bounds: { x: 0, y: 0, width: 10, height: 10 }, isClickable: false, children: [] }
    vi.spyOn(nativeUIAccessibilityBridge, 'getActiveWindowUITree').mockResolvedValue(observation)
    const diff = vi.spyOn(screenDiffEngine, 'hasScreenChanged').mockReturnValue(true)
    computerVisionLoop.start()
    await vi.waitFor(() => expect(diff).toHaveBeenCalled())
    expect(diff.mock.calls[0][0].toString()).toBe(JSON.stringify(observation))
    expect(computerVisionLoop.getLatestObservation()).toEqual(observation)
  })

  it('does not return an invented window when native observation is unavailable', async () => {
    vi.spyOn(WindowsUIAProvider.getInstance(), 'getUIATree').mockResolvedValue(null)
    expect(await nativeUIAccessibilityBridge.getActiveWindowUITree()).toBeNull()
  })

  it('does not verify a click with no postcondition or no observation', async () => {
    vi.spyOn(nativeUIAccessibilityBridge, 'getActiveWindowUITree').mockResolvedValue(null)
    expect(await actionVerificationEngine.verifyClickSuccess()).toBe(false)
    expect(await actionVerificationEngine.verifyClickSuccess('Owned modal')).toBe(false)
  })

  it('requires a prior observation and the same native window for disappearance', async () => {
    const before = { id: 'root', name: 'Owned fixture', role: 'window', windowIdentity: 'native-window-a',
      bounds: { x: 0, y: 0, width: 100, height: 100 }, isClickable: false,
      children: [{ id: 'modal', name: 'Owned modal', role: 'dialog', bounds: { x: 0, y: 0, width: 1, height: 1 }, isClickable: false, children: [] }] }
    vi.spyOn(nativeUIAccessibilityBridge, 'getActiveWindowUITree').mockResolvedValue({ ...before, windowIdentity: 'native-window-b', children: [] })
    expect(await actionVerificationEngine.verifyClickSuccess('Owned modal', before)).toBe(false)
    vi.spyOn(nativeUIAccessibilityBridge, 'getActiveWindowUITree').mockResolvedValue({ ...before, children: [] })
    expect(await actionVerificationEngine.verifyClickSuccess('Owned modal', before)).toBe(false)
    vi.spyOn(nativeUIAccessibilityBridge, 'getActiveWindowUITree').mockResolvedValue({ ...before, observationComplete: true, children: [] })
    expect(await actionVerificationEngine.verifyClickSuccess('Owned modal', before)).toBe(true)
    expect(await actionVerificationEngine.verifyClickSuccess('Never observed', before)).toBe(false)
  })
})
