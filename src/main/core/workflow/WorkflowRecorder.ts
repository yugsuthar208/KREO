/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * WORKFLOW RECORDER
 * ═══════════════════════════════════════════════════════════════════════════════
 * Purpose: Observes user actions via the EventBus and stores semantic intent 
 * instead of mouse coordinates. Converts repeated tasks into reusable automations.
 *
 * Dependencies: EventBus, WorkflowEngine
 * ═══════════════════════════════════════════════════════════════════════════════
 */

import { eventBus } from '../events/EventBus';
import { WorkflowDefinition, workflowEngine } from './WorkflowEngine';
import * as crypto from 'crypto';

export class WorkflowRecorder {
  private static instance: WorkflowRecorder | null = null;
  private isRecording = false;
  private currentSessionIntents: string[] = [];

  private constructor() {
    eventBus.emitEvent('system-log', { level: 'info', module: 'WorkflowRecorder', message: 'Workflow Recorder Initialized' });
    this.listenToUserActions();
  }

  public static getInstance(): WorkflowRecorder {
    if (!this.instance) {
      this.instance = new WorkflowRecorder();
    }
    return this.instance;
  }

  public startRecording() {
    this.isRecording = true;
    this.currentSessionIntents = [];
    eventBus.emitEvent('system-log', { level: 'info', module: 'WorkflowRecorder', message: 'Recording started' });
  }

  public stopRecording(name: string): { success: boolean; verified: boolean; error?: string; workflow?: WorkflowDefinition } {
    this.isRecording = false;
    
    if (this.currentSessionIntents.length === 0) {
        return { success: false, verified: false, error: 'No intents recorded in session' };
    }

    const workflow: WorkflowDefinition = {
      id: crypto.randomUUID(),
      name,
      semanticIntent: `Automated recording of ${name}`,
      version: '1.0.0',
      steps: this.currentSessionIntents.map(intent => ({
        id: crypto.randomUUID(),
        intent
      }))
    };

    const result = workflowEngine.registerWorkflow(workflow);
    
    if (!result || !result.verified) {
      eventBus.emitEvent('system-log', { 
        level: 'error', 
        module: 'WorkflowRecorder', 
        message: `Failed to save recorded workflow: ${name}. ${result?.error || ''}` 
      });
      return { success: false, verified: false, error: result?.error || 'Registry persistence failed' };
    }

    eventBus.emitEvent('system-log', { 
      level: 'info', 
      module: 'WorkflowRecorder', 
      message: `Saved recorded workflow: ${name} with ${workflow.steps.length} steps` 
    });

    return { success: true, verified: true, workflow };
  }

  private listenToUserActions() {
    eventBus.subscribe('user-action-captured', (payload: any) => {
      if (this.isRecording && payload.semanticIntent) {
        this.currentSessionIntents.push(payload.semanticIntent);
      }
    });
  }
}

export const workflowRecorder = WorkflowRecorder.getInstance();
