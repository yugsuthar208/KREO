/**
 * ScreenCaptureEngine — KREO Vision Subsystem
 *
 * High-frequency screen capture using Electron's native desktopCapturer API.
 * Captures at reduced 1280x720 resolution for LLM-optimized throughput.
 * Stores only the latest frame in memory — zero disk persistence.
 */

import {
  desktopCapturer,
  screen as electronScreen,
  BrowserWindow,
  nativeImage
} from 'electron'

// ─── Types ───────────────────────────────────────────────────────────────────

/** Configuration for capture resolution */
interface CaptureConfig {
  readonly width: number
  readonly height: number
  readonly jpegQuality: number
}

/** Result metadata from a capture operation */
interface CaptureMetadata {
  readonly timestamp: number
  readonly width: number
  readonly height: number
  readonly scaleFactor: number
}

// ─── Constants ───────────────────────────────────────────────────────────────

const DEFAULT_CAPTURE_CONFIG: CaptureConfig = {
  width: 1280,
  height: 720,
  jpegQuality: 70
} as const

const MIN_CAPTURE_INTERVAL_MS = 500
const DEFAULT_CAPTURE_INTERVAL_MS = 5000

// ─── Engine ──────────────────────────────────────────────────────────────────

class ScreenCaptureEngine {
  private latestFrame: Buffer | null = null
  private latestMetadata: CaptureMetadata | null = null
  private periodicTimer: ReturnType<typeof setInterval> | null = null
  private isCapturing = false
  private readonly config: CaptureConfig

  constructor(config?: Partial<CaptureConfig>) {
    this.config = { ...DEFAULT_CAPTURE_CONFIG, ...config }
  }

  // ─── Public API ──────────────────────────────────────────────────────────

  /**
   * Captures the primary display as a PNG buffer at reduced resolution.
   * Uses Electron's desktopCapturer for native-speed screen grabs.
   * @returns PNG image buffer of the current screen
   */
  async captureScreen(): Promise<Buffer> {
    if (this.isCapturing) {
      // If already capturing, return the latest frame or wait
      if (this.latestFrame) return this.latestFrame
    }

    this.isCapturing = true

    try {
      const primaryDisplay = electronScreen.getPrimaryDisplay()
      const scaleFactor = primaryDisplay.scaleFactor
      const { width: nativeW, height: nativeH } = primaryDisplay.size

      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: {
          width: Math.round(nativeW * scaleFactor),
          height: Math.round(nativeH * scaleFactor)
        }
      })

      if (!sources.length) {
        throw new Error('VISION_ERR: No screen sources available for capture')
      }

      const thumbnail = sources[0].thumbnail

      // Resize to target resolution for efficiency
      const resized = thumbnail.resize({
        width: this.config.width,
        height: this.config.height,
        quality: 'good'
      })

      const pngBuffer = resized.toPNG()

      // Cache the latest frame
      this.latestFrame = pngBuffer
      this.latestMetadata = {
        timestamp: Date.now(),
        width: this.config.width,
        height: this.config.height,
        scaleFactor
      }

      return pngBuffer
    } catch (error: any) {
      const msg = error?.message || 'Unknown capture failure'
      console.error(`[ScreenCaptureEngine] captureScreen failed: ${msg}`)
      throw new Error(`VISION_CAPTURE_FAIL: ${msg}`)
    } finally {
      this.isCapturing = false
    }
  }

  /**
   * Captures the screen and returns a base64-encoded JPEG string.
   * Optimized for LLM vision model consumption (smaller payload).
   * @returns Base64-encoded JPEG string (no data URI prefix)
   */
  async captureScreenBase64(): Promise<string> {
    try {
      const primaryDisplay = electronScreen.getPrimaryDisplay()
      const scaleFactor = primaryDisplay.scaleFactor
      const { width: nativeW, height: nativeH } = primaryDisplay.size

      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: {
          width: Math.round(nativeW * scaleFactor),
          height: Math.round(nativeH * scaleFactor)
        }
      })

      if (!sources.length) {
        throw new Error('VISION_ERR: No screen sources for base64 capture')
      }

      const thumbnail = sources[0].thumbnail

      const resized = thumbnail.resize({
        width: this.config.width,
        height: this.config.height,
        quality: 'good'
      })

      // Convert to JPEG for smaller LLM payloads
      const jpegBuffer = resized.toJPEG(this.config.jpegQuality)
      const base64 = jpegBuffer.toString('base64')

      // Also update the PNG cache
      this.latestFrame = resized.toPNG()
      this.latestMetadata = {
        timestamp: Date.now(),
        width: this.config.width,
        height: this.config.height,
        scaleFactor
      }

      return base64
    } catch (error: any) {
      const msg = error?.message || 'Unknown base64 capture failure'
      console.error(`[ScreenCaptureEngine] captureScreenBase64 failed: ${msg}`)
      throw new Error(`VISION_BASE64_FAIL: ${msg}`)
    }
  }

  /**
   * Starts periodic screen capture at the given interval.
   * Only the latest frame is retained in memory.
   * @param intervalMs Capture interval in milliseconds (min 500ms)
   */
  startPeriodicCapture(intervalMs: number = DEFAULT_CAPTURE_INTERVAL_MS): void {
    if (this.periodicTimer) {
      console.warn('[ScreenCaptureEngine] Periodic capture already active — restarting')
      this.stopPeriodicCapture()
    }

    const safeInterval = Math.max(intervalMs, MIN_CAPTURE_INTERVAL_MS)

    console.log(
      `[ScreenCaptureEngine] PERIODIC CAPTURE ENGAGED — interval: ${safeInterval}ms`
    )

    // Capture immediately on start
    this.captureScreen().catch((err) => {
      console.error(`[ScreenCaptureEngine] Initial periodic capture failed: ${err.message}`)
    })

    this.periodicTimer = setInterval(() => {
      this.captureScreen().catch((err) => {
        console.error(`[ScreenCaptureEngine] Periodic capture tick failed: ${err.message}`)
      })
    }, safeInterval)
  }

  /**
   * Stops the periodic capture loop.
   */
  stopPeriodicCapture(): void {
    if (this.periodicTimer) {
      clearInterval(this.periodicTimer)
      this.periodicTimer = null
      console.log('[ScreenCaptureEngine] PERIODIC CAPTURE DISENGAGED')
    }
  }

  /**
   * Returns the last captured frame buffer, or null if no capture has occurred.
   * @returns Latest PNG frame buffer or null
   */
  getLatestFrame(): Buffer | null {
    return this.latestFrame
  }

  /**
   * Returns metadata about the last captured frame.
   * @returns Capture metadata or null
   */
  getLatestMetadata(): CaptureMetadata | null {
    return this.latestMetadata
  }

  /**
   * Checks whether periodic capture is currently running.
   */
  isPeriodicCaptureActive(): boolean {
    return this.periodicTimer !== null
  }

  /**
   * Clears the cached frame from memory.
   */
  clearCache(): void {
    this.latestFrame = null
    this.latestMetadata = null
  }

  /**
   * Full teardown — stops capture and clears memory.
   */
  destroy(): void {
    this.stopPeriodicCapture()
    this.clearCache()
    console.log('[ScreenCaptureEngine] DESTROYED — all resources released')
  }
}

// ─── Singleton Export ────────────────────────────────────────────────────────

export const screenCaptureEngine = new ScreenCaptureEngine()
export default ScreenCaptureEngine
export type { CaptureConfig, CaptureMetadata }
