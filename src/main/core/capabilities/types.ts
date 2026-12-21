export enum CapabilityProvider {
  MCP = 'MCP',
  NATIVE_SKILL = 'NativeSkill',
  PYTHON_FUNCTION = 'PythonFunction',
  JS_MODULE = 'JavaScriptModule',
  BROWSER_AUTOMATION = 'BrowserAutomation',
  REST_API = 'RESTAPI',
  CLI_COMMAND = 'CLICommand',
  WINDOWS_APP = 'WindowsApplication',
  LOCAL_AI = 'LocalAIModel',
  CLOUD_AI = 'CloudAIModel',
  DB_CONNECTOR = 'DatabaseConnector',
  SHELL_SCRIPT = 'ShellScript',
  POWERSHELL = 'PowerShell',
  PLUGIN = 'Plugin'
}

export interface CapabilitySchema {
  type: string;
  properties?: Record<string, any>;
  required?: string[];
}

export interface ExecutionContext {
  signal?: AbortSignal;
}

export interface Capability {
  id: string; // Unique identifier for the capability
  name: string;
  description: string;
  provider: CapabilityProvider;
  supportedIntents: string[];
  
  inputSchema: CapabilitySchema;
  outputSchema: CapabilitySchema;
  
  requiredPermissions: string[];
  requiresConfirmation: boolean; // True for high-risk actions (delete, format, payment, email)
  
  // Metadata for Capability Center
  enabled: boolean;
  icon?: string;
  author?: string;
  downloads?: string;
  popularity?: number;
  category?: string;
  healthStatus?: 'Healthy' | 'Warning' | 'Offline';
  logs?: any[];

  // Metrics
  reliabilityScore: number; // 0-100
  latencyMs: number;
  availability: boolean;
  authenticationStatus: 'Authenticated' | 'Unauthenticated' | 'NotRequired';
  
  version: string;
  dependencies: string[];
  tags: string[];
  
  // The actual execution function or routing payload
  execute?: (args: Record<string, any>, context?: ExecutionContext) => Promise<ExecutionResult>;
}

export interface ExecutionResult {
  success: boolean;
  verified: boolean;
  started?: boolean;
  completed?: boolean;
  executionTimeMs?: number;
  processId?: number | string;
  processName?: string;
  target?: string;
  status?: string;
  errorCode?: string;
  errorMessage?: string;
  verificationMethod?: string;
  logs?: string[];
  timestamp?: number;
  data?: any;
  error?: string;
}
