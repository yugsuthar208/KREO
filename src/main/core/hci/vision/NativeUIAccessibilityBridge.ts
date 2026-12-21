/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO NATIVE UI ACCESSIBILITY BRIDGE
 * ═══════════════════════════════════════════════════════════════════════════════
 * Primary sensing engine using Windows UI Automation, Electron accessibility tree,
 * and DOM extraction. Fast and reliable. Native APIs FIRST approach.
 *
 * @module NativeUIAccessibilityBridge
 * @author KREO Neural OS
 */

import { WindowsUIAProvider } from '../../screen/WindowsUIAProvider'

export interface UIElementNode {
  id: string
  name: string
  role: string
  bounds: { x: number, y: number, width: number, height: number }
  isClickable: boolean
  value?: string
  children: UIElementNode[]
  windowIdentity?: string
  observationComplete?: boolean
  pid?: number
  hwnd?: number
  automationId?: string
  identity?: string
}

class NativeUIAccessibilityBridge {
  private static instance: NativeUIAccessibilityBridge | null = null
  
  private constructor() {}

  public static getInstance(): NativeUIAccessibilityBridge {
    if (!NativeUIAccessibilityBridge.instance) {
      NativeUIAccessibilityBridge.instance = new NativeUIAccessibilityBridge()
    }
    return NativeUIAccessibilityBridge.instance
  }

  /**
   * Attempts to extract the structured UI tree of the active window using native APIs.
   * This is much faster and more accurate than OCR.
   */
  public async getActiveWindowUITree(forceRefresh = false): Promise<UIElementNode | null> {
    try {
      const observation = await WindowsUIAProvider.getInstance().getUIATree(forceRefresh)
      if (!observation || typeof observation.title !== 'string' || !observation.bounds
        || !Array.isArray(observation.elements)) return null
      const windowIdentity = observation.elements[0]?.identity
      return {
        id: `window:${observation.pid}:${observation.hwnd || 0}`,
        name: observation.title,
        role: 'window',
        windowIdentity,
        pid: observation.pid,
        hwnd: observation.hwnd,
        bounds: { ...observation.bounds },
        isClickable: false,
        // The provider supplies a bounded flat tree; do not invent parent relationships.
        children: observation.elements.filter((_, index) => !(windowIdentity && index === 0)).map((element, index) => ({
          id: element.identity || element.automationId || `observed:${index}`,
          name: element.name, role: element.controlType.replace(/^ControlType\./, '').toLowerCase(),
          bounds: { x: element.boundingRect.Left, y: element.boundingRect.Top, width: element.boundingRect.Width, height: element.boundingRect.Height },
          isClickable: element.isEnabled && !element.isOffscreen && /\.(Button|Hyperlink|MenuItem)$/.test(element.controlType),
          value: element.value, children: [],
          pid: observation.pid,
          hwnd: observation.hwnd,
          automationId: element.automationId,
          identity: element.identity
        }))
      }
    } catch (err) {
      console.error('[NativeUIAccessibilityBridge] Failed to extract UI tree natively.', err)
      return null // Fallback to Vision/OCR
    }
  }

  public async findElementByName(name: string): Promise<UIElementNode | null> {
    const tree = await this.getActiveWindowUITree()
    if (!tree) return null
    const matches = this.findMatches(tree, name.trim().toLowerCase())
    return matches.length === 1 ? matches[0] : null
  }

  private findMatches(node: UIElementNode, searchName: string): UIElementNode[] {
    if (typeof node.name !== 'string' || !Array.isArray(node.children)) return []
    return [...(searchName && node.name.trim().toLowerCase() === searchName ? [node] : []),
      ...node.children.flatMap(child => this.findMatches(child, searchName))]
  }
}

export const nativeUIAccessibilityBridge = NativeUIAccessibilityBridge.getInstance()
