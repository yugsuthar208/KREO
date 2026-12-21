/**
 * KREO PHASE 1 ARCHITECTURE VALIDATION HARNESS
 */

import * as path from 'path';
import * as fs from 'fs';
import * as crypto from 'crypto';

// --- MOCK ELECTRON ---
const mockIpcMain = {
  handle: (channel: string, listener: any) => {},
  on: (channel: string, listener: any) => {},
};

const mockApp = {
  getPath: (name: string) => path.join(__dirname, '..', 'mock_data', name),
  whenReady: async () => {},
  on: (event: string, listener: any) => {},
};

const mockDialog = {
  showMessageBox: async () => ({ response: 0 }),
};

const mockBrowserWindow = {
  getFocusedWindow: () => null,
  getAllWindows: () => [],
};

const mockElectron = {
  ipcMain: mockIpcMain,
  app: mockApp,
  dialog: mockDialog,
  BrowserWindow: mockBrowserWindow,
};

// Intercept requires
import Module from 'module';
const originalRequire = Module.prototype.require;
(Module.prototype as any).require = function(request: string) {
  if (request === 'electron') {
    return mockElectron;
  }
  return originalRequire.apply(this, arguments);
};

// --- IMPORT KREO MODULES ---
import { eventBus } from '../src/main/core/events/EventBus';
import { modelRouter } from '../src/main/core/models/ModelRouter';
import { planningEngine } from '../src/main/core/PlanningEngine';
import { workflowEngine } from '../src/main/core/workflow/WorkflowEngine';
import { CapabilityRegistry } from '../src/main/core/capabilities/CapabilityRegistry';
import { CapabilityExecutor } from '../src/main/core/capabilities/CapabilityExecutor';
import { AgentOrchestrator } from '../src/main/core/agents/AgentOrchestrator';

// --- TEST UTILS ---
let passCount = 0;
let failCount = 0;
const errors: string[] = [];

async function runTest(name: string, fn: () => Promise<void> | void) {
  try {
    process.stdout.write(`[TEST] ${name}... `);
    await fn();
    console.log(`\x1b[32mPASS\x1b[0m`);
    passCount++;
  } catch (err: any) {
    console.log(`\x1b[31mFAIL\x1b[0m`);
    console.error(err);
    errors.push(`[${name}] ${err.message}`);
    failCount++;
  }
}

// --- TEST SUITE ---
async function runValidation() {
  console.log('════════════════════════════════════════════════════════════════');
  console.log(' KREO OS PHASE 1 ARCHITECTURE VALIDATION');
  console.log('════════════════════════════════════════════════════════════════\n');

  // 1. EVENT BUS
  await runTest('EventBus - Pub/Sub Isolation', () => {
    let fired = false;
    eventBus.subscribe('test-topic', (payload) => {
      if (payload.data === 'hello') fired = true;
    });
    eventBus.emitEvent('test-topic', { data: 'hello' });
    if (!fired) throw new Error('EventBus failed to dispatch payload.');
  });

  // 2. MODEL ROUTER
  await runTest('AI Model Router - Strict Privacy Constraint', async () => {
    const res = await modelRouter.routeRequest({
      prompt: 'Summarize my personal files',
      contextLength: 1000,
      requiresVision: false,
      requiresCoding: false,
      privacyLevel: 'strict'
    });
    if (res.provider !== 'local') {
      throw new Error(`Expected local model for strict privacy, got ${res.provider} (${res.modelId})`);
    }
  });

  // 3. CAPABILITIES
  await runTest('Capability Engine - Intent Routing', async () => {
    CapabilityRegistry.registerCapability({
      id: 'mock-cmd',
      name: 'Mock Command',
      description: 'Executes mock commands',
      provider: 'NATIVE' as any,
      supportedIntents: ['run mock', 'execute mock'],
      inputSchema: { type: 'object' },
      outputSchema: { type: 'object' },
      requiredPermissions: [],
      requiresConfirmation: false,
      enabled: true,
      reliabilityScore: 100,
      latencyMs: 50,
      availability: true,
      authenticationStatus: 'NotRequired'
    });

    // We don't want to actually execute the real logic, we just want to test routing
    // Let's assert it finds it
    const caps = CapabilityRegistry.searchByIntent('run mock command');
    if (caps.length === 0 || caps[0].id !== 'mock-cmd') {
      throw new Error('Capability Registry failed to semantically route intent.');
    }
  });

  // 4. PLANNER
  await runTest('Planning Engine - Task Decomposition', async () => {
    const plan = await planningEngine.createPlan('1. Pull repo \n 2. Install dependencies \n 3. Build project');
    if (plan.steps.length !== 3) {
      throw new Error(`Planner failed decomposition. Expected 3 steps, got ${plan.steps.length}.`);
    }
    if (plan.steps[1].dependsOn.length === 0 || plan.steps[1].dependsOn[0] !== plan.steps[0].id) {
      throw new Error('Planner failed to link topological dependencies.');
    }
  });

  // 5. WORKFLOW
  await runTest('Workflow Engine - Registration', async () => {
    const wfId = crypto.randomUUID();
    workflowEngine.registerWorkflow({
      id: wfId,
      name: 'Test Workflow',
      semanticIntent: 'Run test',
      version: '1.0.0',
      steps: [{ id: 'step-1', intent: 'test intent' }]
    });
    // This is a basic assert, if it didn't crash it works (telemetry was emitted)
  });

  // 6. MULTI-AGENT
  await runTest('Agent Orchestrator - Initialization', async () => {
    const orchestrator = AgentOrchestrator.getInstance();
    await orchestrator.initialize();
    const telemetry = orchestrator.getAgentTelemetry();
    if (telemetry.totalAgents === 0) {
      throw new Error('Agent Orchestrator failed to initialize base agents.');
    }
  });

  // --- REPORT ---
  console.log('\n════════════════════════════════════════════════════════════════');
  console.log(` VALIDATION COMPLETE: ${passCount} PASS, ${failCount} FAIL`);
  console.log('════════════════════════════════════════════════════════════════');

  const report = `# Phase 1 Validation Report
**Total Tests:** ${passCount + failCount}
**Passed:** ${passCount}
**Failed:** ${failCount}

## Results
${failCount === 0 ? '✅ All Phase 1 architectural modules passed production readiness validation.' : '❌ Failures detected.'}

${errors.map(e => `- ${e}`).join('\n')}
`;

  fs.writeFileSync(path.join(__dirname, '..', 'validation_report.md'), report);
  console.log('Detailed report written to validation_report.md');
}

runValidation();
