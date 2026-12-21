import Store from 'electron-store';
import { Capability } from './types';

const store = new Store();
const REGISTRY_CACHE_KEY = 'kreo_capability_registry';

export class CapabilityRegistryService {
  private capabilities: Map<string, Capability> = new Map();

  constructor() {
    this.loadFromCache();
  }

  private loadFromCache() {
    try {
      const cached = store.get(REGISTRY_CACHE_KEY) as Capability[];
      if (cached && Array.isArray(cached)) {
        cached.forEach(cap => this.capabilities.set(cap.id, cap));
      }
    } catch (error) {
      console.error('[CapabilityRegistry] Failed to load registry cache:', error);
    }
  }

  private saveToCache() {
    try {
      // Don't serialize the execute function
      const serializableCaps = Array.from(this.capabilities.values()).map(cap => {
        const { execute, ...rest } = cap;
        return rest;
      });
      store.set(REGISTRY_CACHE_KEY, serializableCaps);
    } catch (error) {
      console.error('[CapabilityRegistry] Failed to save registry cache:', error);
    }
  }

  /**
   * Registers a new capability dynamically.
   */
  public registerCapability(capability: Capability) {
    // Merge existing metrics if overwriting
    if (this.capabilities.has(capability.id)) {
      const existing = this.capabilities.get(capability.id)!;
      capability.reliabilityScore = existing.reliabilityScore;
      capability.latencyMs = existing.latencyMs;
    }

    this.capabilities.set(capability.id, capability);
    this.saveToCache();
    console.log(`[CapabilityRegistry] Registered capability: ${capability.name} (${capability.provider})`);
  }

  /**
   * Removes a capability from the registry.
   */
  public unregisterCapability(id: string) {
    if (this.capabilities.has(id)) {
      this.capabilities.delete(id);
      this.saveToCache();
      console.log(`[CapabilityRegistry] Unregistered capability: ${id}`);
    }
  }

  /**
   * Updates the enabled status of a capability.
   */
  public updateCapabilityStatus(id: string, enabled: boolean) {
    const cap = this.capabilities.get(id);
    if (cap) {
      cap.enabled = enabled;
      this.saveToCache();
    }
  }

  /**
   * Retrieves a capability by ID.
   */
  public getCapability(id: string): Capability | undefined {
    return this.capabilities.get(id);
  }

  /**
   * Retrieves all available capabilities.
   */
  public getAllCapabilities(): Capability[] {
    return Array.from(this.capabilities.values());
  }

  /**
   * Retrieves capabilities matching a specific intent (keyword match for basic filtering).
   */
  public getCapabilitiesByIntent(intentKeyword: string): Capability[] {
    const lowerKeyword = intentKeyword.toLowerCase();
    return this.getAllCapabilities().filter(cap => 
      cap.supportedIntents.some(intent => intent.toLowerCase().includes(lowerKeyword)) ||
      cap.name.toLowerCase().includes(lowerKeyword) ||
      cap.tags.some(tag => tag.toLowerCase().includes(lowerKeyword))
    );
  }

  /**
   * Updates capability telemetry (used by the Executor to learn over time).
   */
  public updateMetrics(id: string, success: boolean, executionTimeMs: number) {
    const cap = this.capabilities.get(id);
    if (!cap) return;

    // Moving average for latency
    cap.latencyMs = Math.floor((cap.latencyMs * 0.8) + (executionTimeMs * 0.2));

    // Update reliability score (0-100)
    const successWeight = success ? 100 : 0;
    cap.reliabilityScore = Math.floor((cap.reliabilityScore * 0.9) + (successWeight * 0.1));

    this.saveToCache();
  }

  /**
   * Returns health metrics for observability.
   */
  public getHealth() {
    const caps = this.getAllCapabilities();
    return {
      status: 'healthy',
      totalCapabilities: caps.length,
      activeCapabilities: caps.filter(c => c.enabled).length,
      averageReliability: caps.length > 0 ? caps.reduce((sum, c) => sum + (c.reliabilityScore || 0), 0) / caps.length : 0,
      uptime: process.uptime()
    };
  }
}

export const CapabilityRegistry = new CapabilityRegistryService();
