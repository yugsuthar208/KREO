/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO PHASE 7 — VISION FALLBACK PROVIDER
 * ═══════════════════════════════════════════════════════════════════════════════
 * LAST RESORT perception layer: screenshot + Tesseract.js OCR.
 * Only used when UIA returns null (e.g., elevated apps, game overlays, legacy apps).
 *
 * PRIORITY: Called only if WindowsUIAProvider.getUIATree() returns null AND
 * BrowserStateProvider returns null.
 *
 * Performance characteristics:
 *   - Screenshot capture: ~30-60ms (screenshot-desktop, native API)
 *   - OCR (Tesseract worker): 800-2000ms (pre-initialized worker pool)
 *   - Do NOT send entire screenshot to cloud. Only send if Gemini Vision is
 *     explicitly required and user has consented. Default: local OCR only.
 *
 * @module VisionFallbackProvider
 * @author KREO Neural OS — Phase 7
 */

import screenshot from 'screenshot-desktop'
import type { ScreenElement, ScreenState, ActiveWindowInfo } from './ScreenTypes'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface VisionResult {
  imageBase64: string       // PNG base64 for optional Gemini Vision call
  ocrText: string           // Raw OCR text (local only)
  elements: ScreenElement[] // Normalized from OCR word bounding boxes
  timestamp: number
  captureLatencyMs: number
  ocrLatencyMs: number
}

// ─── Constants ────────────────────────────────────────────────────────────────

const SCREENSHOT_CACHE_TTL_MS = 500  // Don't take more than 2 screenshots/sec
const OCR_CACHE_TTL_MS = 2000        // OCR results are expensive, cache 2s

// ─── VisionFallbackProvider ───────────────────────────────────────────────────

export class VisionFallbackProvider {
  private static instance: VisionFallbackProvider | null = null

  private screenshotCache: { data: Buffer; capturedAt: number } | null = null
  private ocrCache: { result: VisionResult; capturedAt: number } | null = null
  private tesseractWorker: any = null
  private workerReady = false
  private workerInitializing = false

  private constructor() {}

  public static getInstance(): VisionFallbackProvider {
    if (!VisionFallbackProvider.instance) {
      VisionFallbackProvider.instance = new VisionFallbackProvider()
    }
    return VisionFallbackProvider.instance
  }

  // ─── Screenshot (no OCR — fast path for UI observation) ──────────────────

  /**
   * Takes a screenshot and returns base64 PNG. Cached 500ms.
   * Use for Gemini Vision calls or quick visual comparison.
   */
  public async captureScreenshot(): Promise<{ imageBase64: string; latencyMs: number } | null> {
    const now = Date.now()

    if (this.screenshotCache && now - this.screenshotCache.capturedAt < SCREENSHOT_CACHE_TTL_MS) {
      return {
        imageBase64: this.screenshotCache.data.toString('base64'),
        latencyMs: 0
      }
    }

    try {
      const start = Date.now()
      const buffer: Buffer = await screenshot({ format: 'png' })
      const latencyMs = Date.now() - start

      this.screenshotCache = { data: buffer, capturedAt: now }
      console.log(`[SCREEN] Screenshot captured in ${latencyMs}ms`)

      return { imageBase64: buffer.toString('base64'), latencyMs }
    } catch (err: any) {
      console.error('[SCREEN] Screenshot failed:', err?.message)
      return null
    }
  }

  // ─── Full OCR + Element Extraction ────────────────────────────────────────

  /**
   * Runs OCR on the current screenshot. Cached 2s (expensive).
   * Elements extracted from word-level bounding boxes.
   */
  public async runOCR(): Promise<VisionResult | null> {
    const now = Date.now()

    if (this.ocrCache && now - this.ocrCache.capturedAt < OCR_CACHE_TTL_MS) {
      return this.ocrCache.result
    }

    const screenshotResult = await this.captureScreenshot()
    if (!screenshotResult) return null

    try {
      const worker = await this.getWorker()
      if (!worker) {
        // Tesseract not available, return screenshot-only result
        return {
          imageBase64: screenshotResult.imageBase64,
          ocrText: '',
          elements: [],
          timestamp: now,
          captureLatencyMs: screenshotResult.latencyMs,
          ocrLatencyMs: 0
        }
      }

      const ocrStart = Date.now()
      const { data } = await worker.recognize(screenshotResult.imageBase64)
      const ocrLatencyMs = Date.now() - ocrStart

      const elements = this.buildElementsFromOCR(data)

      const result: VisionResult = {
        imageBase64: screenshotResult.imageBase64,
        ocrText: data.text || '',
        elements,
        timestamp: now,
        captureLatencyMs: screenshotResult.latencyMs,
        ocrLatencyMs
      }

      this.ocrCache = { result, capturedAt: now }
      console.log(`[SCREEN] OCR complete: ${elements.length} text elements, ${ocrLatencyMs}ms`)
      return result
    } catch (err: any) {
      console.error('[SCREEN] OCR failed:', err?.message)
      return null
    }
  }

  /**
   * Invalidates screenshot and OCR caches.
   */
  public invalidate(): void {
    this.screenshotCache = null
    this.ocrCache = null
  }

  // ─── Tesseract Worker Pool ────────────────────────────────────────────────

  private async getWorker(): Promise<any> {
    if (this.workerReady && this.tesseractWorker) return this.tesseractWorker
    if (this.workerInitializing) return null

    this.workerInitializing = true
    try {
      const Tesseract = await import('tesseract.js')
      const workerFn: any = (Tesseract as any).createWorker || (Tesseract as any).default?.createWorker
      if (!workerFn) return null

      this.tesseractWorker = await workerFn('eng')
      this.workerReady = true
      console.log('[SCREEN] Tesseract OCR worker initialized.')
      return this.tesseractWorker
    } catch (err: any) {
      console.warn('[SCREEN] Tesseract init failed:', err?.message)
      return null
    } finally {
      this.workerInitializing = false
    }
  }

  // ─── Element extraction from OCR word boxes ───────────────────────────────

  private buildElementsFromOCR(data: any): ScreenElement[] {
    const elements: ScreenElement[] = []
    const words = data?.words || []

    for (let i = 0; i < words.length && i < 100; i++) {
      const word = words[i]
      if (!word?.text?.trim()) continue
      if (word.confidence < 60) continue // Ignore low-confidence detections

      const box = word.bbox
      elements.push({
        id: `ocr_word_${i}`,
        role: 'text',
        name: word.text,
        visible: true,
        bounds: box
          ? { x: box.x0, y: box.y0, width: box.x1 - box.x0, height: box.y1 - box.y0 }
          : undefined
      })
    }

    return elements
  }

  // ─── Cleanup ──────────────────────────────────────────────────────────────

  public async terminate(): Promise<void> {
    if (this.tesseractWorker) {
      try {
        await this.tesseractWorker.terminate()
      } catch {}
      this.tesseractWorker = null
      this.workerReady = false
    }
  }
}

export const visionFallbackProvider = VisionFallbackProvider.getInstance()
