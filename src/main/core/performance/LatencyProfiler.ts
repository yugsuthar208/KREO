/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO LATENCY PROFILER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Telemetry engine for tracking bottlenecks in API, OCR, and IPC calls.
 * Records high-precision timings and exposes metrics to IRISKernel for the
 * Diagnostics dashboard.
 *
 * @module LatencyProfiler
 * @author KREO Neural OS
 */

export interface LatencyMetric {
  subsystem: string
  operation: string
  durationMs: number
  timestamp: number
  success: boolean
}

export interface ProfilerSummary {
  averageMs: number
  p95Ms: number
  maxMs: number
  totalCalls: number
}

class LatencyProfiler {
  private static instance: LatencyProfiler | null = null
  private metrics: LatencyMetric[] = []
  private readonly MAX_HISTORY = 1000

  private constructor() {}

  public static getInstance(): LatencyProfiler {
    if (!LatencyProfiler.instance) {
      LatencyProfiler.instance = new LatencyProfiler()
    }
    return LatencyProfiler.instance
  }

  /**
   * Records a single latency measurement.
   */
  public record(subsystem: string, operation: string, durationMs: number, success: boolean = true): void {
    if (this.metrics.length >= this.MAX_HISTORY) {
      this.metrics.shift() // Maintain bounded array
    }

    this.metrics.push({
      subsystem,
      operation,
      durationMs,
      timestamp: Date.now(),
      success
    })
  }

  /**
   * Creates a timer that returns a function to stop and record the latency.
   * Usage: const endTimer = profiler.startTimer('vision', 'ocrScan')
   *        ... do work ...
   *        endTimer(true)
   */
  public startTimer(subsystem: string, operation: string): (success?: boolean) => void {
    const start = process.hrtime.bigint()
    
    return (success: boolean = true) => {
      const end = process.hrtime.bigint()
      const durationMs = Number(end - start) / 1e6
      this.record(subsystem, operation, durationMs, success)
    }
  }

  /**
   * Generates a statistical summary for a specific subsystem or overall.
   */
  public getSummary(subsystem?: string): ProfilerSummary {
    const filtered = subsystem
      ? this.metrics.filter((m) => m.subsystem === subsystem)
      : this.metrics

    if (filtered.length === 0) {
      return { averageMs: 0, p95Ms: 0, maxMs: 0, totalCalls: 0 }
    }

    const durations = filtered.map((m) => m.durationMs).sort((a, b) => a - b)
    const sum = durations.reduce((a, b) => a + b, 0)
    
    const p95Index = Math.floor(durations.length * 0.95)

    return {
      averageMs: sum / durations.length,
      p95Ms: durations[p95Index],
      maxMs: durations[durations.length - 1],
      totalCalls: durations.length
    }
  }

  /**
   * Gets recent metrics for the Diagnostics dashboard.
   */
  public getRecentMetrics(count: number = 50): LatencyMetric[] {
    return this.metrics.slice(-count)
  }
  
  public clear(): void {
      this.metrics = []
  }
}

export const latencyProfiler = LatencyProfiler.getInstance()
export default latencyProfiler
