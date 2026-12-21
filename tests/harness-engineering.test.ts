import { describe, it, expect, beforeAll } from 'vitest'
import * as path from 'path'
import * as fs from 'fs'
import { harnessEngine } from '../src/main/core/harness/HarnessEngine'
import { universalAccessToolHarness } from '../src/main/core/harness/UniversalAccessToolHarness'
import { CapabilityRegistry } from '../src/main/core/capabilities/CapabilityRegistry'
import { CapabilityExecutor } from '../src/main/core/capabilities/CapabilityExecutor'
import { agentOrchestrator } from '../src/main/core/agents/AgentOrchestrator'
import { KreoKernel } from '../src/main/core/KreoKernel'

describe('KREO AI Harness Engineering Subsystem', () => {
  beforeAll(async () => {
    await harnessEngine.boot()
  })

  describe('1. Harness Repository & Template Scaffolding', () => {
    it('should have awesome-harness-engineering installed in resources/harness', () => {
      const harnessDir = path.resolve(process.cwd(), 'resources', 'harness')
      expect(fs.existsSync(harnessDir)).toBe(true)

      const readmePath = path.join(harnessDir, 'README.md')
      expect(fs.existsSync(readmePath)).toBe(true)
      const readmeContent = fs.readFileSync(readmePath, 'utf8')
      expect(readmeContent).toContain('Awesome Harness Engineering')
    })

    it('should load all canonical harness templates into memory', () => {
      const templates = harnessEngine.getTemplates()
      expect(templates.checklist).toContain('Harness Review Checklist')
      expect(templates.plan).toContain('PLAN.md')
      expect(templates.implement).toContain('IMPLEMENT.md')
      expect(templates.agents).toContain('AGENTS.md')
    })

    it('should generate a valid PLAN.md artifact with milestones and verification commands', () => {
      const plan = harnessEngine.generatePlanArtifact(
        'Setup AI Harness in KREO',
        'User requested universal access and harness engineering integration',
        'Install repository, build universal access tool harness, wire into kernel',
        [
          { name: 'Install repo', verify: 'ls resources/harness' },
          { name: 'Universal Access Tools', verify: 'npm run typecheck:node' }
        ]
      )

      expect(plan).toContain('# PLAN.md')
      expect(plan).toContain('Setup AI Harness in KREO')
      expect(plan).toContain('M1: Install repo')
      expect(plan).toContain('verify: `ls resources/harness`')
    })

    it('should score and verify workflows against the 7-pillar harness checklist', () => {
      const evaluation = harnessEngine.verifyAgainstChecklist({
        agentInstructions: true,
        toolDesign: true,
        contextDelivery: true,
        planningArtifacts: true,
        permissions: true,
        verificationLoop: true
      })

      expect(evaluation.passed).toBe(true)
      expect(evaluation.score).toBe(100)
    })
  })

  describe('2. Universal Access Tool Harness Execution', () => {
    it('should execute shell / CLI commands with exit code and stdout capture', async () => {
      const res = await universalAccessToolHarness.executeCommand('node -e "console.log(\'HARNESS_ONLINE\')"', {
        timeout: 5000
      })

      expect(res.success).toBe(true)
      expect(res.verified).toBe(false)
      expect(res.data?.stdout).toContain('HARNESS_ONLINE')
      expect(res.data?.exitCode).toBe(0)
    })

    it('should read, write, list, and delete files with safety verification', async () => {
      const testFile = path.resolve(process.cwd(), 'mock_data', 'test_harness_artifact.txt')

      // 1. Write file
      const writeRes = await universalAccessToolHarness.writeFile(testFile, 'KREO_HARNESS_DATA_TEST_OK')
      expect(writeRes.success).toBe(true)
      expect(writeRes.verified).toBe(true)

      // 2. Read file
      const readRes = await universalAccessToolHarness.readFile(testFile)
      expect(readRes.success).toBe(true)
      expect(readRes.data?.content).toBe('KREO_HARNESS_DATA_TEST_OK')

      // 3. List directory
      const listRes = await universalAccessToolHarness.listDirectory(path.dirname(testFile))
      expect(listRes.success).toBe(true)
      expect(listRes.data?.entries.some((e: any) => e.name === 'test_harness_artifact.txt')).toBe(true)

      // 4. Delete file
      const delRes = await universalAccessToolHarness.deleteFile(testFile)
      expect(delRes.success).toBe(true)
      expect(fs.existsSync(testFile)).toBe(false)
    })

    it('should gather host system and hardware telemetry', async () => {
      const sysRes = await universalAccessToolHarness.getSystemInfo()
      expect(sysRes.success).toBe(true)
      expect(sysRes.data?.platform).toBeDefined()
      expect(sysRes.data?.cpuCores).toBeGreaterThan(0)
      expect(sysRes.data?.memory?.totalMB).toBeGreaterThan(0)
    })
  })

  describe('3. Capability Registry & Provider Dispatching', () => {
    it('should have Universal Access capabilities registered in CapabilityRegistry', () => {
      const caps = CapabilityRegistry.getAllCapabilities()
      expect(caps.some((c) => c.id === 'universal_cli_exec')).toBe(true)
      expect(caps.some((c) => c.id === 'universal_fs_read')).toBe(true)
      expect(caps.some((c) => c.id === 'universal_fs_write')).toBe(true)
      expect(caps.some((c) => c.id === 'universal_http_request')).toBe(true)
      expect(caps.some((c) => c.id === 'universal_system_telemetry')).toBe(true)
    })

    it('should dispatch system info intent through CapabilityExecutor', async () => {
      const res = await CapabilityExecutor.executeIntent('system info')
      expect(res.success).toBe(true)
      expect(res.verified).toBe(true)
      expect(res.data?.platform).toBeDefined()
    })

    it('should fail truthfully when an unrecognized intent is executed', async () => {
      const res = await CapabilityExecutor.executeIntent('completely_unrecognized_fake_intent_xyz')
      expect(res.success).toBe(false)
      expect(res.verified).toBe(false)
      expect(res.error).toBeDefined()
    })
  })

  describe('4. Agent Orchestrator Harness Integration', () => {
    it('should execute real CLI actions via Coding Agent using the AI Harness', async () => {
      const result = await agentOrchestrator.delegateTask({
        id: 'test-harness-task-1',
        description: 'node -e "console.log(\'AGENT_HARNESS_DISPATCH_' + Date.now() + '\')"',
        requiredCapabilities: ['code_generation'],
        priority: 'high'
      })

      expect(result.status).toBe('failed')
      expect((result.result as any)?.executedVia).toBe('AI_HARNESS_CLI')
      expect((result.result as any)?.result?.stdout).toContain('AGENT_HARNESS_DISPATCH')
    })
  })

  describe('5. KreoKernel Diagnostics', () => {
    it('should include HarnessEngine in kernel diagnostics', async () => {
      const kernel = KreoKernel.getInstance()
      await kernel.boot()
      const telemetry = kernel.getTelemetry()

      expect(telemetry.engineRegistrationOrder).toContain('HarnessEngine')
      expect(telemetry.engineStatus['HarnessEngine']).toBe('ONLINE')
    })
  })
})
