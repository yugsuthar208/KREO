import { CapabilityRouter } from './CapabilityRouter';
import { CapabilityRegistry } from './CapabilityRegistry';
import { Capability, CapabilityProvider, ExecutionContext, ExecutionResult } from './types';
import { universalAccessToolHarness } from '../harness/UniversalAccessToolHarness';
import { mcpEngine } from '../harness/MCPEngine';
import { dialog } from 'electron';

export class CapabilityExecutorService {
  /**
   * Main entry point for the autonomous execution pipeline.
   * 1. Routes intent to find capabilities.
   * 2. Iterates through fallbacks if the primary capability fails.
   */
  public async executeIntent(intent: string, args: Record<string, any> = {}, context: ExecutionContext = {}): Promise<ExecutionResult> {
    const cancelled = (): ExecutionResult => ({ success: false, verified: false, status: 'cancelled', error: 'EXECUTION_CANCELLED_BEFORE_DISPATCH' });
    if (context.signal?.aborted) return cancelled();
    const candidates = await CapabilityRouter.routeIntent(intent);
    if (context.signal?.aborted) return cancelled();

    if (candidates.length === 0) {
      return {
        success: false,
        verified: false,
        error: `No capability found for intent: "${intent}". Please install a plugin or MCP server that supports this.`
      };
    }

    // Try executing capabilities in rank order (Automatic Fallback Strategy)
    for (let i = 0; i < candidates.length; i++) {
      if (context.signal?.aborted) return cancelled();
      const cap = candidates[i];
      console.log(`[CapabilityExecutor] Attempting execution with: ${cap.name} (${cap.provider})`);

      try {
        if (cap.requiresConfirmation) {
          // Fire confirmation event, block execution until approved
          const approved = await this.requestUserConfirmation(cap, intent);
          if (!approved) {
            console.log(`[CapabilityExecutor] User denied execution for ${cap.name}`);
            return { success: false, verified: false, error: 'PERMISSION_DENIED', status: 'failed' };
          }
        }

        if (context.signal?.aborted) return cancelled();

        const startTime = Date.now();
        
        // Dynamic dispatch based on provider type
        let result: ExecutionResult;
        if (cap.execute) {
           result = await cap.execute(args, context);
        } else {
           result = await this.dispatchToProvider(cap, args, context);
        }

        if (context.signal?.aborted) {
          return { success: false, verified: false, status: 'unknown', error: 'EXECUTION_CANCELLED_AFTER_DISPATCH: Independent reconciliation required.' };
        }

        const executionTime = Date.now() - startTime;
        result.executionTimeMs = executionTime;

        // Capability Learning: Update metrics for future routing
        CapabilityRegistry.updateMetrics(cap.id, result.success, executionTime);

        if (result.success || result.status === 'unknown' || result.status === 'pending' || result.status === 'accepted') {
          return result; // Successful execution, stop fallback loop
        } else {
          console.warn(`[CapabilityExecutor] Capability ${cap.name} failed: ${result.error}. Trying next fallback...`);
        }
      } catch (err: any) {
        console.error(`[CapabilityExecutor] Capability ${cap.name} crashed: ${err.message}`);
        CapabilityRegistry.updateMetrics(cap.id, false, 0); // Update metrics on crash
        return { success: false, verified: false, status: 'unknown', error: err.message || 'EXECUTION_INTERRUPTED' };
      }
    }

    return {
      success: false,
      verified: false,
      error: `All applicable capabilities failed for intent: "${intent}".`
    };
  }

  /**
   * Dispatches the execution payload to the underlying provider if not a direct function call.
   */
  private async dispatchToProvider(cap: Capability, args: Record<string, any>, context: ExecutionContext): Promise<ExecutionResult> {
    switch (cap.provider) {
      case 'MCP':
      case CapabilityProvider.MCP:
        // Persisted capabilities have no closure; preserve the selected namespace.
        if (cap.tags[0] === 'mcp' && cap.tags[1] && cap.tags[2]) {
          return mcpEngine.callTool(cap.tags[2], args, cap.tags[1], context.signal);
        }
        return mcpEngine.callTool(args.toolName || cap.id, args, args.serverName, context.signal);
      case 'RESTAPI':
      case CapabilityProvider.REST_API:
        return universalAccessToolHarness.httpRequest(args.url || args.endpoint || args.target, {
          method: args.method || 'GET',
          data: args.data || args.body,
          headers: args.headers,
          timeout: args.timeout,
          signal: context.signal
        });
      case 'CLICommand':
      case CapabilityProvider.CLI_COMMAND:
      case 'ShellScript':
      case CapabilityProvider.SHELL_SCRIPT:
      case 'PowerShell':
      case CapabilityProvider.POWERSHELL:
        return universalAccessToolHarness.executeCommand(args.command || args.cmd || cap.id, {
          cwd: args.cwd,
          timeout: args.timeout,
          signal: context.signal
        });
      default:
        return { success: false, verified: false, error: `Dispatcher for provider ${cap.provider} is missing.` };
    }
  }

  /**
   * High-Risk Action Confirmation Policy
   */
  private async requestUserConfirmation(cap: Capability, intent: string): Promise<boolean> {
    const result = await dialog.showMessageBox({
      type: 'question', title: 'KREO action approval',
      message: `Allow ${cap.name}?`, detail: intent,
      buttons: ['Cancel', 'Allow'], defaultId: 0, cancelId: 0,
      noLink: true
    });
    return result.response === 1;
  }
}

export const CapabilityExecutor = new CapabilityExecutorService();
