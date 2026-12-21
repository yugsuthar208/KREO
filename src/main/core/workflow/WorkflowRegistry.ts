import Store from 'electron-store';
import { WorkflowDefinition } from './WorkflowEngine';
import { eventBus } from '../events/EventBus';

const store = new Store();
const WORKFLOWS_CACHE_KEY = 'kreo_workflows_registry';

export class WorkflowRegistryService {
  private workflows: Map<string, WorkflowDefinition> = new Map();

  constructor() {
    this.loadFromCache();
  }

  private loadFromCache() {
    try {
      const cached = store.get(WORKFLOWS_CACHE_KEY) as WorkflowDefinition[];
      if (cached && Array.isArray(cached)) {
        cached.forEach(wf => this.workflows.set(wf.id, wf));
      }
    } catch (error) {
      console.error('[WorkflowRegistry] Failed to load workflows cache:', error);
    }
  }

  private saveToCache(): boolean {
    try {
      const serializableWorkflows = Array.from(this.workflows.values());
      store.set(WORKFLOWS_CACHE_KEY, serializableWorkflows);
      return true;
    } catch (error) {
      console.error('[WorkflowRegistry] Failed to save workflows cache:', error);
      return false;
    }
  }

  public registerWorkflow(workflow: WorkflowDefinition): { success: boolean; verified: boolean; error?: string } {
    try {
      this.workflows.set(workflow.id, workflow);
      const saved = this.saveToCache();
      
      if (!saved) {
        return { success: false, verified: false, error: 'Persistence failed to write to disk' };
      }

      eventBus.emitEvent('telemetry-updated', { type: 'workflow-registered', workflowId: workflow.id });
      
      return { success: true, verified: true };
    } catch (err: any) {
      return { success: false, verified: false, error: err.message };
    }
  }

  public deleteWorkflow(id: string): boolean {
    if (this.workflows.has(id)) {
      this.workflows.delete(id);
      return this.saveToCache();
    }
    return false;
  }

  public getWorkflow(id: string): WorkflowDefinition | undefined {
    return this.workflows.get(id);
  }

  public getAllWorkflows(): WorkflowDefinition[] {
    return Array.from(this.workflows.values());
  }
}

export const WorkflowRegistry = new WorkflowRegistryService();
