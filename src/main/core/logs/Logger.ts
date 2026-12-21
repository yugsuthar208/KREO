/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * SYSTEM LOGGING & MONITORING ENGINE
 * ═══════════════════════════════════════════════════════════════════════════════
 * Purpose: Centralized, typed logging for all core KREO modules. Intercepts
 * EventBus telemetry to write logs to disk (for auditing) and broadcasts them
 * to the Dashboard for live viewing.
 *
 * Dependencies: EventBus
 * ═══════════════════════════════════════════════════════════════════════════════
 */

import { eventBus } from '../events/EventBus';
import * as fs from 'fs';
import * as path from 'path';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'fatal';

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  module: string;
  message: string;
  data?: any;
}

export class SystemLogger {
  private static instance: SystemLogger | null = null;
  private logDirectory: string = path.join(__dirname, '..', '..', '..', 'logs');
  private logStream: fs.WriteStream | null = null;

  private constructor() {
    this.initializeFileLogger();
    this.subscribeToTelemetry();
  }

  public static getInstance(): SystemLogger {
    if (!this.instance) {
      this.instance = new SystemLogger();
    }
    return this.instance;
  }

  private initializeFileLogger() {
    try {
      if (!fs.existsSync(this.logDirectory)) {
        fs.mkdirSync(this.logDirectory, { recursive: true });
      }
      
      const dateStr = new Date().toISOString().split('T')[0];
      const logFile = path.join(this.logDirectory, `kreo-system-${dateStr}.log`);
      
      this.logStream = fs.createWriteStream(logFile, { flags: 'a' });
    } catch (err) {
      console.error('[Logger] Failed to initialize file stream:', err);
    }
  }

  private subscribeToTelemetry() {
    eventBus.subscribe('system-log', (payload: any) => {
      this.writeLog(payload.level, payload.module, payload.message, payload.data);
    });

    eventBus.subscribe('telemetry-updated', (payload: any) => {
      this.writeLog('info', 'Telemetry', `Telemetry Event: ${payload.type}`, payload);
    });
  }

  public writeLog(level: LogLevel, module: string, message: string, data?: any) {
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      module,
      message,
      data
    };

    const formattedLog = `[${entry.timestamp}] [${entry.level.toUpperCase()}] [${entry.module}] ${entry.message}`;
    
    // Console output for dev
    if (level === 'error' || level === 'fatal') {
      console.error(formattedLog, data ? data : '');
    } else if (level === 'warn') {
      console.warn(formattedLog, data ? data : '');
    } else {
      console.log(formattedLog);
    }

    // Write to file
    if (this.logStream) {
      const fileData = data ? `${formattedLog} | Data: ${JSON.stringify(data)}\n` : `${formattedLog}\n`;
      this.logStream.write(fileData);
    }
  }
}

export const systemLogger = SystemLogger.getInstance();
