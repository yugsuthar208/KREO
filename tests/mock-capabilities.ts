import { Capability } from '../src/main/core/capabilities/types';

export const CalculatorMock: Capability = {
  id: 'mock-calculator',
  name: 'Calculator Plugin',
  description: 'Basic math operations',
  provider: 'NATIVE' as any,
  supportedIntents: ['calculate', 'math', 'add', 'subtract'],
  inputSchema: { type: 'object' },
  outputSchema: { type: 'object' },
  requiredPermissions: [],
  requiresConfirmation: false,
  enabled: true,
  reliabilityScore: 99,
  latencyMs: 5,
  availability: true,
  authenticationStatus: 'NotRequired'
};

export const WeatherMock: Capability = {
  id: 'mock-weather',
  name: 'Weather Plugin',
  description: 'Get weather forecast',
  provider: 'RESTAPI' as any,
  supportedIntents: ['weather', 'forecast', 'temperature'],
  inputSchema: { type: 'object' },
  outputSchema: { type: 'object' },
  requiredPermissions: [],
  requiresConfirmation: false,
  enabled: true,
  reliabilityScore: 85,
  latencyMs: 400,
  availability: true,
  authenticationStatus: 'NotRequired'
};

export const GitMock: Capability = {
  id: 'mock-git',
  name: 'Git Plugin',
  description: 'Execute git commands',
  provider: 'CLICommand' as any,
  supportedIntents: ['git commit', 'git pull', 'git push', 'source control'],
  inputSchema: { type: 'object' },
  outputSchema: { type: 'object' },
  requiredPermissions: ['fs:write'],
  requiresConfirmation: true, // Needs confirmation
  enabled: true,
  reliabilityScore: 90,
  latencyMs: 1500,
  availability: true,
  authenticationStatus: 'NotRequired'
};

export const FileSystemMock: Capability = {
  id: 'mock-fs',
  name: 'File System Plugin',
  description: 'Read and write local files',
  provider: 'NATIVE' as any,
  supportedIntents: ['read file', 'write file', 'delete file'],
  inputSchema: { type: 'object' },
  outputSchema: { type: 'object' },
  requiredPermissions: ['fs:read', 'fs:write'],
  requiresConfirmation: false,
  enabled: true,
  reliabilityScore: 100,
  latencyMs: 20,
  availability: true,
  authenticationStatus: 'NotRequired'
};

export const DummyMock: Capability = {
  id: 'mock-dummy',
  name: 'Dummy Plugin',
  description: 'Does nothing',
  provider: 'NATIVE' as any,
  supportedIntents: ['do nothing'],
  inputSchema: { type: 'object' },
  outputSchema: { type: 'object' },
  requiredPermissions: [],
  requiresConfirmation: false,
  enabled: false, // Disabled by default
  reliabilityScore: 50,
  latencyMs: 10,
  availability: true,
  authenticationStatus: 'NotRequired'
};
