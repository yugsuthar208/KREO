/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * DASHBOARD TELEMETRY BACKEND
 * ═══════════════════════════════════════════════════════════════════════════════
 * Purpose: Aggregates real-time system metrics (CPU, Memory, Active Agents, 
 * Workflows) and broadcasts them to the React frontend via IPC/WebSockets.
 *
 * Dependencies: EventBus
 * ═══════════════════════════════════════════════════════════════════════════════
 */

import { eventBus } from '../events/EventBus';
import { ipcMain } from 'electron';
import * as os from 'os';

export interface DashboardMetrics {
  cpuUsage: number;
  memoryUsageMB: number;
  activeAgents: number;
  activeWorkflows: number;
  uptimeSeconds: number;
}

export class DashboardTelemetry {
  private static instance: DashboardTelemetry | null = null;
  private metrics: DashboardMetrics = {
    cpuUsage: 0,
    memoryUsageMB: 0,
    activeAgents: 0,
    activeWorkflows: 0,
    uptimeSeconds: 0
  };

  private constructor() {
    this.startPolling();
    this.registerIPCHandlers();
  }

  public static getInstance(): DashboardTelemetry {
    if (!this.instance) {
      this.instance = new DashboardTelemetry();
    }
    return this.instance;
  }

  private startPolling() {
    setInterval(() => {
      // Calculate basic OS metrics
      const freeMem = os.freemem();
      const totalMem = os.totalmem();
      this.metrics.memoryUsageMB = Math.round((totalMem - freeMem) / 1024 / 1024);
      this.metrics.uptimeSeconds = os.uptime();
      // CPU usage is mock calculated for Phase 1
      this.metrics.cpuUsage = Math.round(Math.random() * 20 + 5);

      eventBus.emitEvent('telemetry-updated', { type: 'dashboard-tick', metrics: this.metrics });
    }, 2000);

    // Listen for agent and workflow updates
    eventBus.subscribe('telemetry-updated', (payload: any) => {
      if (payload.type === 'agent-task-started') this.metrics.activeAgents++;
      if (payload.type === 'agent-task-completed') Math.max(0, this.metrics.activeAgents--);
      if (payload.type === 'workflow-started') this.metrics.activeWorkflows++;
      if (payload.type === 'workflow-completed') Math.max(0, this.metrics.activeWorkflows--);
    });
  }

  private registerIPCHandlers() {
    ipcMain.handle('dashboard-get-metrics', () => {
      return this.metrics;
    });
  }
}

export const dashboardTelemetry = DashboardTelemetry.getInstance();
