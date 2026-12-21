import { describe, it, expect } from 'vitest';
import { CapabilityRegistry } from '../src/main/core/capabilities/CapabilityRegistry';

describe('Production Hardening: Hot Reloading', () => {

  it('Should successfully register, disable, enable, and remove a capability dynamically', () => {
    
    // 1. Register
    CapabilityRegistry.registerCapability({
      id: 'hot-reload-cap',
      name: 'Hot Reload Target',
      description: 'Testing hot reloads',
      provider: 'NATIVE' as any,
      supportedIntents: ['reload'],
      inputSchema: { type: 'object' },
      outputSchema: { type: 'object' },
      requiredPermissions: [],
      requiresConfirmation: false,
      enabled: true,
      reliabilityScore: 100,
      latencyMs: 10,
      availability: true,
      authenticationStatus: 'NotRequired'
    });

    let cap = CapabilityRegistry.getCapability('hot-reload-cap');
    expect(cap).toBeDefined();
    expect(cap?.enabled).toBe(true);

    // 2. Disable
    CapabilityRegistry.updateCapabilityStatus('hot-reload-cap', false);
    cap = CapabilityRegistry.getCapability('hot-reload-cap');
    expect(cap?.enabled).toBe(false);

    // 3. Enable
    CapabilityRegistry.updateCapabilityStatus('hot-reload-cap', true);
    cap = CapabilityRegistry.getCapability('hot-reload-cap');
    expect(cap?.enabled).toBe(true);

    // 4. Remove (Unregister)
    CapabilityRegistry.unregisterCapability('hot-reload-cap');
    const removedCap = CapabilityRegistry.getCapability('hot-reload-cap');
    expect(removedCap).toBeUndefined();
  });

});
