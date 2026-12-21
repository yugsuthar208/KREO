import { describe, expect, it } from 'vitest'
import { localComplexityGate } from '../src/main/core/performance/LocalComplexityGate'
import { mcpEngine } from '../src/main/core/harness/MCPEngine'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

describe('local automation baseline (not desktop completion latency)', () => {
  it('measures real classification and unavailable-tool rejection', async () => {
    const samples: number[] = []
    const cpuStart = process.cpuUsage()
    const memoryStart = process.memoryUsage().rss
    const queries = ['Open Notepad', 'Open Calculator', 'Type ABCD', 'What is 2+2?']
    for (let i = 0; i < 100; i++) localComplexityGate.classify(queries[i % queries.length])
    for (let i = 0; i < 1000; i++) {
      const start = performance.now()
      const classification = localComplexityGate.classify(queries[i % queries.length])
      samples.push(performance.now() - start)
      expect(classification.requiresPlanner).toBe(false)
    }
    samples.sort((a, b) => a - b)
    const rejectionStart = performance.now()
    for (let i = 0; i < 100; i++) {
      const result = await mcpEngine.callTool('kreo-baseline-unavailable')
      expect(result.success).toBe(false)
      expect(result.verified).toBe(false)
    }
    const measurements = {
      scope: 'Vitest process; Electron mocked; classifier/MCP rejection code real; no desktop action',
      samples: samples.length, classificationP50Ms: samples[499], classificationP95Ms: samples[949],
      classificationP99Ms: samples[989], unavailableToolMeanMs: (performance.now() - rejectionStart) / 100,
      cpuMicroseconds: process.cpuUsage(cpuStart), rssDeltaBytes: process.memoryUsage().rss - memoryStart,
      llmCalls: 0, screenshots: 0
    }
    await mkdir(resolve('mock_data'), { recursive: true })
    await writeFile(resolve('mock_data/automation-baseline.json'), JSON.stringify(measurements, null, 2))
    expect(samples.every(Number.isFinite)).toBe(true)
  })
})
