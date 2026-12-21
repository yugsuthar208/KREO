import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CapabilityExecutor } from '../src/main/core/capabilities/CapabilityExecutor';
import { WorkflowRegistry } from '../src/main/core/workflow/WorkflowRegistry';
import { BrowserCapability } from '../src/main/core/capabilities/BrowserCapability';
import { workflowRecorder } from '../src/main/core/workflow/WorkflowRecorder';

describe('Execution Verification Engine', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return truthful diagnostics on failure (Part 6)', async () => {
    const result = await CapabilityExecutor.executeIntent('do something fake that does not exist');
    expect(result.success).toBe(false);
    expect(result.verified).toBe(false);
    expect(result.error).toBeDefined();
  });

  it('should explicitly fail browser launch if URL is invalid', async () => {
    const result = await BrowserCapability.execute?.({ intent: 'open invalid', url: '' })!;
    expect(result.success).toBe(false);
    expect(result.verified).toBe(false);
    expect(result.errorCode).toBe('ERR_MISSING_URL');
  });

  it('should persist workflows to the registry and verify success (Part 3)', () => {
    workflowRecorder.startRecording();
    // Simulate user action
    (workflowRecorder as any).currentSessionIntents.push('open calculator');
    
    const result = workflowRecorder.stopRecording('Test Workflow');
    expect(result.success).toBe(true);
    expect(result.verified).toBe(true);
    
    const loaded = WorkflowRegistry.getWorkflow(result.workflow!.id);
    expect(loaded).toBeDefined();
    expect(loaded?.name).toBe('Test Workflow');
  });
  
  it('should block workflow save success message if no intent is recorded', () => {
      workflowRecorder.startRecording();
      const result = workflowRecorder.stopRecording('Empty Workflow');
      expect(result.success).toBe(false);
      expect(result.verified).toBe(false);
      expect(result.error).toBe('No intents recorded in session');
  });
});
