import { describe, it, expect, beforeAll } from 'vitest';
import * as crypto from 'crypto';
import { workflowEngine } from '../src/main/core/workflow/WorkflowEngine';
import { CapabilityRegistry } from '../src/main/core/capabilities/CapabilityRegistry';

describe('Production Hardening: Chaos & Error Recovery', () => {

  beforeAll(() => {
    CapabilityRegistry.registerCapability({
      id: 'chaos-failing-cap',
      name: 'Chaos Failing Cap',
      description: 'Always fails',
      provider: 'NATIVE' as any,
      supportedIntents: ['inject failure'],
      inputSchema: { type: 'object' },
      outputSchema: { type: 'object' },
      requiredPermissions: [],
      requiresConfirmation: false,
      enabled: true,
      reliabilityScore: 100,
      latencyMs: 10,
      availability: true,
      authenticationStatus: 'NotRequired'
    });
  });

  it('WorkflowEngine should respect retry backoffs and gracefully degrade on terminal failure', async () => {
    const wfId = crypto.randomUUID();
    workflowEngine.registerWorkflow({
      id: wfId,
      name: 'Chaos Workflow',
      semanticIntent: 'Fail repeatedly',
      version: '1.0.0',
      steps: [
        { 
          id: 'step-1', 
          intent: 'inject failure', 
          retryPolicy: { maxRetries: 2, backoffMs: 50 } 
        }
      ]
    });

    const start = performance.now();
    const result = await workflowEngine.executeWorkflow(wfId);
    const duration = performance.now() - start;

    // It should retry 2 times + initial run = 3 executions. 
    // Backoff is 50ms. So it should take at least 100ms.
    expect(result).toBe(false);
    expect(duration).toBeGreaterThanOrEqual(100); 
  });

});
