import { describe, it, expect, vi, beforeAll } from 'vitest';
import * as crypto from 'crypto';
import { eventBus } from '../src/main/core/events/EventBus';
import { workflowEngine } from '../src/main/core/workflow/WorkflowEngine';
import { CapabilityRegistry } from '../src/main/core/capabilities/CapabilityRegistry';

describe('Production Hardening: Stress Testing', () => {

  beforeAll(() => {
    // Register a fast dummy capability so workflows don't fail
    CapabilityRegistry.registerCapability({
      id: 'stress-mock',
      name: 'Stress Mock',
      description: 'Mock',
      provider: 'NATIVE' as any,
      supportedIntents: ['stress test'],
      inputSchema: { type: 'object' },
      outputSchema: { type: 'object' },
      requiredPermissions: [],
      requiresConfirmation: false,
      enabled: true,
      reliabilityScore: 100,
      latencyMs: 1, // Extremely fast
      availability: true,
      authenticationStatus: 'NotRequired'
    });
  });

  it('EventBus should handle 10,000 rapid concurrent messages without crashing or lagging', async () => {
    const NUM_MESSAGES = 10000;
    let receivedCount = 0;

    const start = performance.now();

    eventBus.subscribe('stress-test', (payload) => {
      receivedCount++;
    });

    // Fire 10,000 synchronous emits
    for (let i = 0; i < NUM_MESSAGES; i++) {
      eventBus.emitEvent('stress-test', { index: i });
    }

    const duration = performance.now() - start;

    expect(receivedCount).toBe(NUM_MESSAGES);
    
    // 10k synchronous events should process in under 500ms on any modern CPU
    expect(duration).toBeLessThan(500); 
    console.log(`[STRESS] EventBus 10k messages processed in ${duration.toFixed(2)}ms`);
  });

  it('WorkflowEngine should handle 1,000 concurrent workflows without stack overflows', async () => {
    const NUM_WORKFLOWS = 1000;
    const wfId = crypto.randomUUID();

    workflowEngine.registerWorkflow({
      id: wfId,
      name: 'Stress Workflow',
      semanticIntent: 'execute multiple steps',
      version: '1.0.0',
      steps: [
        { id: 's1', intent: 'stress test' }
      ]
    });

    const start = performance.now();
    
    // We execute them asynchronously in parallel
    const promises = [];
    for (let i = 0; i < NUM_WORKFLOWS; i++) {
      promises.push(workflowEngine.executeWorkflow(wfId));
    }

    const results = await Promise.all(promises);
    const duration = performance.now() - start;

    expect(results.length).toBe(NUM_WORKFLOWS);
    
    // It's a mock capability taking 1ms, so 1000 parallel should resolve fast, but we give overhead buffer
    expect(duration).toBeLessThan(3000);
    console.log(`[STRESS] 1,000 concurrent workflows processed in ${duration.toFixed(2)}ms`);
  });

});
