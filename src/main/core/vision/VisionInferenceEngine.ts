/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO HYBRID VISION INFERENCE ENGINE
 * ═══════════════════════════════════════════════════════════════════════════════
 * Handles multi-modal image analysis by intelligently routing between local
 * fast-path OCR/element detection and cloud-based Gemini Vision APIs.
 * Utilizes SmartCacheEngine to prevent redundant API calls for unchanged screen regions.
 *
 * @module VisionInferenceEngine
 * @author KREO Neural OS
 */

import crypto from 'crypto'
import { ocrProcessor } from './OCRProcessor'
import { smartCacheEngine } from '../performance/SmartCacheEngine'
import { latencyProfiler } from '../performance/LatencyProfiler'

export interface VisionResult {
  text: string
  confidence: number
  source: 'local_ocr' | 'gemini_vision' | 'cache'
  processingTimeMs: number
}

class VisionInferenceEngine {
  private static instance: VisionInferenceEngine | null = null

  private constructor() {}

  public static getInstance(): VisionInferenceEngine {
    if (!VisionInferenceEngine.instance) {
      VisionInferenceEngine.instance = new VisionInferenceEngine()
    }
    return VisionInferenceEngine.instance
  }

  /**
   * Initializes the hybrid vision pipeline (pre-warms OCR worker).
   */
  public async initialize(): Promise<void> {
    const endTimer = latencyProfiler.startTimer('vision', 'initialize')
    try {
      await ocrProcessor.initialize()
      endTimer(true)
    } catch (err) {
      endTimer(false)
      throw err
    }
  }

  /**
   * Analyzes an image buffer using the hybrid pipeline.
   * Escalates to cloud vision ONLY if the task is deemed complex.
   *
   * @param imageBuffer Raw PNG/JPEG buffer
   * @param complexity 'low' = OCR only, 'high' = Gemini Vision
   * @returns Structured VisionResult
   */
  public async analyzeImage(imageBuffer: Buffer, complexity: 'low' | 'high' = 'low'): Promise<VisionResult> {
    const startTime = Date.now()
    const endTimer = latencyProfiler.startTimer('vision', 'analyzeImage')

    try {
      // 1. Check Cache (using SHA-256 hash of the image buffer)
      const hash = crypto.createHash('sha256').update(imageBuffer).digest('hex')
      const cacheKey = `${hash}_${complexity}`
      const cached = smartCacheEngine.get<VisionResult>('ocr', cacheKey)

      if (cached) {
        endTimer(true)
        return {
          ...cached,
          source: 'cache',
          processingTimeMs: Date.now() - startTime
        }
      }

      // 2. Execute local OCR for low complexity
      if (complexity === 'low') {
        const ocrResult = await ocrProcessor.extractText(imageBuffer)
        
        const result: VisionResult = {
          text: ocrResult.text,
          confidence: ocrResult.confidence,
          source: 'local_ocr',
          processingTimeMs: Date.now() - startTime
        }

        // Cache the result for 5 minutes
        smartCacheEngine.set('ocr', cacheKey, result, 300000)
        endTimer(true)
        return result
      }

      // 3. Escalate to Gemini Vision (Simulated for Phase 1)
      const result = await this.escalateToGemini(imageBuffer)
      smartCacheEngine.set('ocr', cacheKey, result, 600000) // Cache longer for expensive calls
      endTimer(true)
      return result

    } catch (error) {
      endTimer(false)
      throw error
    }
  }

  /**
   * Simulated escalation to Gemini Vision API.
   */
  private async escalateToGemini(imageBuffer: Buffer): Promise<VisionResult> {
    const start = Date.now()
    // Simulate network latency (200-800ms)
    const latency = 200 + Math.random() * 600
    await new Promise(resolve => setTimeout(resolve, latency))

    return {
      text: "[SIMULATED GEMINI VISION] Detected complex UI structure with 3 buttons and 2 input fields.",
      confidence: 95.5,
      source: 'gemini_vision',
      processingTimeMs: Date.now() - start
    }
  }
}

export const visionInferenceEngine = VisionInferenceEngine.getInstance()
export default visionInferenceEngine
