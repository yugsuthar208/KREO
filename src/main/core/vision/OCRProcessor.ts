/**
 * OCRProcessor — KREO Vision Subsystem
 *
 * Local optical character recognition using tesseract.js.
 * Lazy-loads a persistent worker, caches it for reuse, and provides
 * block-level bounding box data for downstream UI element detection.
 */

// tesseract.js v7 ships as ESM-friendly but we use require for Electron main process compat
const Tesseract = require('tesseract.js')

// ─── Types ───────────────────────────────────────────────────────────────────

/** Bounding box for a detected text region */
interface BoundingBox {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** A single recognized text block with spatial data */
interface OCRBlock {
  readonly text: string
  readonly bbox: BoundingBox
  readonly confidence: number
}

/** Full OCR extraction result */
interface OCRResult {
  readonly text: string
  readonly confidence: number
  readonly blocks: OCRBlock[]
  readonly timestamp: number
  readonly processingTimeMs: number
}

// ─── Engine ──────────────────────────────────────────────────────────────────

class OCRProcessor {
  private worker: any = null
  private isInitializing = false
  private initPromise: Promise<void> | null = null

  // ─── Lifecycle ─────────────────────────────────────────────────────────

  /**
   * Lazy-loads and initializes the tesseract worker.
   * Safe to call multiple times — subsequent calls are no-ops.
   * The worker is cached for reuse across OCR operations.
   */
  async initialize(): Promise<void> {
    // Already initialized
    if (this.worker) return

    // Another call is already initializing — piggyback on it
    if (this.isInitializing && this.initPromise) {
      return this.initPromise
    }

    this.isInitializing = true

    this.initPromise = (async () => {
      try {
        console.log('[OCRProcessor] INITIALIZING TESSERACT WORKER...')
        const startTime = Date.now()

        this.worker = await Tesseract.createWorker('eng', 1, {
          logger: () => {} // Suppress verbose tesseract logging
        })

        const elapsed = Date.now() - startTime
        console.log(`[OCRProcessor] WORKER ONLINE — initialized in ${elapsed}ms`)
      } catch (error: any) {
        this.worker = null
        const msg = error?.message || 'Unknown initialization error'
        console.error(`[OCRProcessor] Worker initialization failed: ${msg}`)
        throw new Error(`OCR_INIT_FAIL: ${msg}`)
      } finally {
        this.isInitializing = false
      }
    })()

    return this.initPromise
  }

  /**
   * Ensures the worker is ready before any OCR operation.
   */
  private async ensureWorker(): Promise<void> {
    if (!this.worker) {
      await this.initialize()
    }
  }

  // ─── Core OCR ──────────────────────────────────────────────────────────

  /**
   * Runs OCR on a screenshot buffer (PNG/JPEG).
   * Extracts full text, confidence score, and block-level bounding boxes.
   * @param imageBuffer Raw image buffer (PNG or JPEG)
   * @returns Structured OCR result with blocks and spatial data
   */
  async extractText(imageBuffer: Buffer): Promise<OCRResult> {
    await this.ensureWorker()

    const startTime = Date.now()

    try {
      const result = await this.worker.recognize(imageBuffer)
      const processingTimeMs = Date.now() - startTime

      const blocks: OCRBlock[] = this.extractBlocks(result)

      const ocrResult: OCRResult = {
        text: result.data.text || '',
        confidence: result.data.confidence || 0,
        blocks,
        timestamp: Date.now(),
        processingTimeMs
      }

      console.log(
        `[OCRProcessor] Extracted ${blocks.length} blocks, ` +
          `confidence: ${ocrResult.confidence.toFixed(1)}%, ` +
          `time: ${processingTimeMs}ms`
      )

      return ocrResult
    } catch (error: any) {
      const msg = error?.message || 'Unknown OCR error'
      console.error(`[OCRProcessor] extractText failed: ${msg}`)
      throw new Error(`OCR_EXTRACT_FAIL: ${msg}`)
    }
  }

  /**
   * Runs OCR on a base64-encoded image string.
   * @param base64 Base64 image string (no data URI prefix)
   * @returns Structured OCR result
   */
  async extractTextFromBase64(base64: string): Promise<OCRResult> {
    try {
      // Strip data URI prefix if present
      const cleanBase64 = base64.replace(/^data:image\/\w+;base64,/, '')
      const imageBuffer = Buffer.from(cleanBase64, 'base64')
      return this.extractText(imageBuffer)
    } catch (error: any) {
      const msg = error?.message || 'Unknown base64 OCR error'
      console.error(`[OCRProcessor] extractTextFromBase64 failed: ${msg}`)
      throw new Error(`OCR_BASE64_FAIL: ${msg}`)
    }
  }

  // ─── Block Extraction ─────────────────────────────────────────────────

  /**
   * Parses tesseract recognition data into structured OCR blocks.
   * Falls back to word-level data if block/paragraph data is unavailable.
   */
  private extractBlocks(result: any): OCRBlock[] {
    const blocks: OCRBlock[] = []

    try {
      // tesseract.js v7 provides data.words with bounding boxes
      const words: any[] = result.data.words || []

      if (words.length === 0) {
        // Fallback: treat entire text as one block
        if (result.data.text && result.data.text.trim().length > 0) {
          blocks.push({
            text: result.data.text.trim(),
            bbox: { x: 0, y: 0, width: 0, height: 0 },
            confidence: result.data.confidence || 0
          })
        }
        return blocks
      }

      // Group words into lines using line-level data if available
      const lines: any[] = result.data.lines || []

      if (lines.length > 0) {
        for (const line of lines) {
          const lineText = (line.text || '').trim()
          if (lineText.length === 0) continue

          const bbox: BoundingBox = {
            x: line.bbox?.x0 ?? 0,
            y: line.bbox?.y0 ?? 0,
            width: (line.bbox?.x1 ?? 0) - (line.bbox?.x0 ?? 0),
            height: (line.bbox?.y1 ?? 0) - (line.bbox?.y0 ?? 0)
          }

          blocks.push({
            text: lineText,
            bbox,
            confidence: line.confidence ?? 0
          })
        }
      } else {
        // Fallback to word-level blocks
        for (const word of words) {
          const wordText = (word.text || '').trim()
          if (wordText.length === 0) continue

          const bbox: BoundingBox = {
            x: word.bbox?.x0 ?? 0,
            y: word.bbox?.y0 ?? 0,
            width: (word.bbox?.x1 ?? 0) - (word.bbox?.x0 ?? 0),
            height: (word.bbox?.y1 ?? 0) - (word.bbox?.y0 ?? 0)
          }

          blocks.push({
            text: wordText,
            bbox,
            confidence: word.confidence ?? 0
          })
        }
      }
    } catch (error: any) {
      console.warn(`[OCRProcessor] Block extraction warning: ${error?.message}`)
    }

    return blocks
  }

  // ─── Cleanup ───────────────────────────────────────────────────────────

  /**
   * Terminates the tesseract worker and releases all resources.
   * The processor can be re-initialized after termination.
   */
  async terminate(): Promise<void> {
    if (this.worker) {
      try {
        await this.worker.terminate()
        console.log('[OCRProcessor] WORKER TERMINATED')
      } catch (error: any) {
        console.error(`[OCRProcessor] Terminate warning: ${error?.message}`)
      } finally {
        this.worker = null
        this.initPromise = null
      }
    }
  }
}

// ─── Singleton Export ────────────────────────────────────────────────────────

export const ocrProcessor = new OCRProcessor()
export default OCRProcessor
export type { OCRResult, OCRBlock, BoundingBox }
