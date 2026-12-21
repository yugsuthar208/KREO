/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * CAPABILITY SDK
 * ═══════════════════════════════════════════════════════════════════════════════
 * Purpose: Provides standard interfaces for external developers to build KREO
 * plugins. Exposes hooks to the EventBus, Logger, and Memory Manager.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

import { eventBus, SystemEventType } from '../events/EventBus';
import { systemLogger } from '../logs/Logger';

export interface SDKContext {
  emitEvent: (topic: SystemEventType, payload: any) => void;
  logInfo: (message: string, data?: any) => void;
  logError: (message: string, error?: any) => void;
}

export abstract class BaseCapability {
  public abstract readonly id: string;
  public abstract readonly name: string;
  public abstract readonly version: string;

  protected context: SDKContext;

  constructor() {
    this.context = {
      emitEvent: (topic: SystemEventType, payload: any) => eventBus.emitEvent(topic, payload),
      logInfo: (message: string, data?: any) => systemLogger.writeLog('info', this.id, message, data),
      logError: (message: string, error?: any) => systemLogger.writeLog('error', this.id, message, error)
    };
  }

  /**
   * Called automatically when KREO mounts the capability.
   */
  public abstract onMount(): Promise<void>;

  /**
   * The core execution logic for the capability.
   */
  public abstract execute(args: Record<string, any>): Promise<any>;

  /**
   * Called when KREO unmounts or disables the capability.
   */
  public abstract onUnmount(): Promise<void>;
}
