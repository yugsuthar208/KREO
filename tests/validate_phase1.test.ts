import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as crypto from 'crypto';

// Import KREO modules
import { eventBus } from '../src/main/core/events/EventBus';
import { modelRouter } from '../src/main/core/models/ModelRouter';
import { planningEngine } from '../src/main/core/PlanningEngine';
import { workflowEngine } from '../src/main/core/workflow/WorkflowEngine';
import { CapabilityRegistry } from '../src/main/core/capabilities/CapabilityRegistry';
import { CapabilityRouter } from '../src/main/core/capabilities/CapabilityRouter';
import { AgentOrchestrator } from '../src/main/core/agents/AgentOrchestrator';
import { CapabilityExecutor } from '../src/main/core/capabilities/CapabilityExecutor';

describe('Phase 1 Architecture Validation', () => {

  describe('EventBus - Pub/Sub Isolation', () => {
    it('should successfully dispatch and receive an event payload', () => {
      let received = false;
      let data = '';

      eventBus.subscribe('test-isolation', (payload) => {
        received = true;
        data = payload.data;
      });

      eventBus.emitEvent('test-isolation', { data: 'kreo-sys' });

      expect(received).toBe(true);
      expect(data).toBe('kreo-sys');
    });
  });

  describe('AI Model Router - Strict Privacy Constraint', () => {
    it('should route to a local model if strict privacy is requested', async () => {
      const res = await modelRouter.routeRequest({
        prompt: 'Secret company data',
        contextLength: 1000,
        requiresVision: false,
        requiresCoding: false,
        privacyLevel: 'strict'
      });

      expect(res.provider).toBe('local');
    });

    it('should route to gemini-1.5-pro or sonnet-3.5 for high complexity code tasks', async () => {
      const res = await modelRouter.routeRequest({
        prompt: 'Build a react app',
        contextLength: 5000,
        requiresVision: false,
        requiresCoding: true,
        privacyLevel: 'standard'
      });

      expect(res.provider).toBe('cloud');
    });
  });

  describe('Capability Engine - Intent Routing & Registration', () => {
    beforeEach(() => {
      CapabilityRegistry.registerCapability({
        id: 'test-cap',
        name: 'Test Capability',
        description: 'For testing',
        provider: 'NATIVE' as any,
        supportedIntents: ['run testing task'],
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
    });

    it('should semantically route a raw intent to the correct capability', async () => {
      const caps = await CapabilityRouter.routeIntent('please run testing task now');
      expect(caps.length).toBeGreaterThan(0);
      expect(caps[0].id).toBe('test-cap');
    });

    it('CapabilityExecutor should return a missing error for an unknown intent', async () => {
      const res = await CapabilityExecutor.executeIntent('do some unknown magic');
      expect(res.success).toBe(false);
      expect(res.error).toContain('No capability found');
    });
  });

  describe('Planning Engine - Task Decomposition', () => {
    it('should decompose string block into atomic steps and link topological dependencies', async () => {
      const planString = '1. Open browser \n 2. Navigate to Google \n 3. Take screenshot';
      const plan = await planningEngine.createPlan(planString);

      expect(plan.steps.length).toBe(3);
      // Step 2 should depend on Step 1
      expect(plan.steps[1].dependsOn[0]).toBe(plan.steps[0].id);
      // Step 3 should depend on Step 2
      expect(plan.steps[2].dependsOn[0]).toBe(plan.steps[1].id);
    });
  });

  describe('Workflow Engine - Error Recovery & Execution', () => {
    it('should successfully register a semantic workflow', () => {
      const wfId = crypto.randomUUID();
      workflowEngine.registerWorkflow({
        id: wfId,
        name: 'Failure Test',
        semanticIntent: 'Fail intentionally',
        version: '1.0.0',
        steps: [{ id: 'step-1', intent: 'unknown intent' }]
      });

      expect(true).toBe(true); // If it didn't throw, registration works.
    });

    it('should fail execution when capability execution fails', async () => {
      const wfId = crypto.randomUUID();
      workflowEngine.registerWorkflow({
        id: wfId,
        name: 'Failure Test',
        semanticIntent: 'Fail intentionally',
        version: '1.0.0',
        steps: [{ 
          id: 'step-1', 
          intent: 'unknown intent',
          retryPolicy: { maxRetries: 1, backoffMs: 10 } // Short backoff for test speed
        }]
      });

      const result = await workflowEngine.executeWorkflow(wfId);
      expect(result).toBe(false);
    });
  });

  describe('Agent Orchestrator - Lifecycle', () => {
    it('should initialize and register base agents', async () => {
      const orchestrator = AgentOrchestrator.getInstance();
      await orchestrator.initialize();
      const telemetry = orchestrator.getAgentTelemetry();
      
      expect(telemetry.totalAgents).toBeGreaterThan(0);
      expect(telemetry.idleAgents).toBeGreaterThan(0);
    });
  });

});
