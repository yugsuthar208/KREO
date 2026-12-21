/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * SELF-IMPROVEMENT ENGINE
 * ═══════════════════════════════════════════════════════════════════════════════
 * Purpose: Analyzes task execution metrics after each completion to evaluate:
 * - Better workflows
 * - Better capability assignments
 * - Execution speed
 * - User corrections
 * Generates optimization suggestions and updates registry rankings.
 *
 * Dependencies: EventBus, CapabilityRegistry
 * ═══════════════════════════════════════════════════════════════════════════════
 */

import { eventBus } from '../events/EventBus';
import { CapabilityRegistry } from '../capabilities/CapabilityRegistry';

export interface OptimizationReport {
  taskId: string;
  suggestedWorkflowId?: string;
  betterCapabilityId?: string;
  latencyImprovementMs?: number;
  confidenceScore: number;
}

export class OptimizationEngine {
  private static instance: OptimizationEngine | null = null;

  private constructor() {
    eventBus.emitEvent('system-log', { level: 'info', module: 'OptimizationEngine', message: 'Self-Improvement Engine Initialized' });
    this.listenToExecutionTelemetry();
  }

  public static getInstance(): OptimizationEngine {
    if (!this.instance) {
      this.instance = new OptimizationEngine();
    }
    return this.instance;
  }

  private listenToExecutionTelemetry() {
    // When a capability finishes executing, analyze it
    eventBus.subscribe('telemetry-updated', (payload: any) => {
      if (payload.type === 'capability-executed') {
        this.evaluateExecution(payload);
      }
    });
  }

  private evaluateExecution(payload: any) {
    const { capabilityId, latencyMs, success, taskId } = payload;
    
    eventBus.emitEvent('system-log', { 
      level: 'debug', 
      module: 'OptimizationEngine', 
      message: `Evaluating execution of ${capabilityId} (${latencyMs}ms, success: ${success})` 
    });

    // Heuristics for improvement
    if (!success) {
      // Penalize capability reliability
      const cap = CapabilityRegistry.getCapability(capabilityId);
      if (cap) {
        cap.reliabilityScore = Math.max(0, cap.reliabilityScore - 5);
        CapabilityRegistry.registerCapability(cap);
        eventBus.emitEvent('system-log', { 
          level: 'warn', 
          module: 'OptimizationEngine', 
          message: `Decreased reliability score for ${capabilityId}` 
        });
      }
    } else if (latencyMs > 2000) {
      // Optimization report for slow tasks
      const report: OptimizationReport = {
        taskId: taskId || 'unknown',
        confidenceScore: 0.85,
        latencyImprovementMs: latencyMs - 1000 // Target 1s
      };
      
      eventBus.emitEvent('telemetry-updated', { type: 'optimization-suggested', report });
    }
  }
}

export const optimizationEngine = OptimizationEngine.getInstance();
