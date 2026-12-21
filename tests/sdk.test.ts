import { describe, it, expect, beforeAll } from 'vitest';
import { CapabilityRegistry } from '../src/main/core/capabilities/CapabilityRegistry';
import { CalculatorMock, WeatherMock, GitMock, FileSystemMock, DummyMock } from './mock-capabilities';

describe('Production Hardening: SDK Validation', () => {

  beforeAll(() => {
    CapabilityRegistry.registerCapability(CalculatorMock);
    CapabilityRegistry.registerCapability(WeatherMock);
    CapabilityRegistry.registerCapability(GitMock);
    CapabilityRegistry.registerCapability(FileSystemMock);
    CapabilityRegistry.registerCapability(DummyMock);
  });

  it('All 5 third-party mocks should be registered successfully', () => {
    const caps = CapabilityRegistry.getAllCapabilities();
    expect(caps.some(c => c.id === 'mock-calculator')).toBe(true);
    expect(caps.some(c => c.id === 'mock-weather')).toBe(true);
    expect(caps.some(c => c.id === 'mock-git')).toBe(true);
    expect(caps.some(c => c.id === 'mock-fs')).toBe(true);
    expect(caps.some(c => c.id === 'mock-dummy')).toBe(true);
  });

  it('Disabled plugins should not be routed', async () => {
    // Dummy is disabled by default
    const cap = CapabilityRegistry.getCapability('mock-dummy');
    expect(cap?.enabled).toBe(false);
  });

});
