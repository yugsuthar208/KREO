/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO AI HARNESS — CENTRAL HARNESS ENGINE
 * ═══════════════════════════════════════════════════════════════════════════════
 * Core coordinator realizing the specifications of AI Harness Engineering
 * (ai-boost/awesome-harness-engineering).
 *
 * Scaffolding includes:
 *   1. Repository knowledge, design primitives, and templates (PLAN, IMPLEMENT, CHECKLIST)
 *   2. Universal Access Tools (CLI, Filesystem, HTTP REST, System Telemetry)
 *   3. MCP (Model Context Protocol) tool registry & dynamic routing
 *   4. Automated Verification & Evaluation gates
 *   5. Seamless integration with CapabilityRegistry, CapabilityExecutor, and Agents
 *
 * @module HarnessEngine
 * @author KREO Neural OS — AI Harness Subsystem
 */

import * as fs from 'fs'
import * as path from 'path'
import { eventBus } from '../events/EventBus'
import { CapabilityRegistry } from '../capabilities/CapabilityRegistry'
import { Capability, CapabilityProvider, ExecutionResult } from '../capabilities/types'
import { universalAccessToolHarness } from './UniversalAccessToolHarness'
import { mcpEngine } from './MCPEngine'

export interface HarnessTemplates {
  checklist: string
  plan: string
  implement: string
  agents: string
}

export class HarnessEngine {
  private static instance: HarnessEngine | null = null
  private booted = false
  private harnessPath: string = ''
  private templates: HarnessTemplates = {
    checklist: '',
    plan: '',
    implement: '',
    agents: ''
  }

  private constructor() {}

  public static getInstance(): HarnessEngine {
    if (!HarnessEngine.instance) {
      HarnessEngine.instance = new HarnessEngine()
    }
    return HarnessEngine.instance
  }

  /**
   * Boot the AI Harness subsystem during KreoKernel startup.
   */
  public async boot(): Promise<void> {
    if (this.booted) return

    console.log('[HarnessEngine] 🚀 Booting KREO AI Harness Engineering Subsystem...')
    this.resolveHarnessPath()
    await this.loadTemplates()
    this.registerUniversalAccessCapabilities()
    await mcpEngine.initialize()

    this.booted = true
    eventBus.emitEvent('engine-booted', {
      name: 'HarnessEngine',
      harnessPath: this.harnessPath,
      templatesAvailable: Object.keys(this.templates).length
    })

    console.log('[HarnessEngine] ✅ KREO AI Harness Subsystem ONLINE. Universal Access Activated.')
  }

  /**
   * Locates the installed awesome-harness-engineering repository.
   */
  private resolveHarnessPath(): void {
    const candidates = [
      path.join(process.cwd(), 'resources', 'harness'),
      path.join(__dirname, '..', '..', '..', '..', 'resources', 'harness'),
      path.join(process.cwd(), 'harness')
    ]

    for (const p of candidates) {
      if (fs.existsSync(p)) {
        this.harnessPath = path.resolve(p)
        console.log(`[HarnessEngine] Resolved harness repo at: ${this.harnessPath}`)
        return
      }
    }

    this.harnessPath = path.resolve(candidates[0])
  }

  /**
   * Loads the harness templates (PLAN.md, IMPLEMENT.md, HARNESS_CHECKLIST.md, AGENTS.md).
   */
  private async loadTemplates(): Promise<void> {
    const templateDir = path.join(this.harnessPath, 'templates')

    const safeRead = async (file: string, fallback: string = ''): Promise<string> => {
      try {
        if (fs.existsSync(file)) {
          return await fs.promises.readFile(file, 'utf8')
        }
      } catch (err) {
        console.warn(`[HarnessEngine] Could not read template ${file}:`, err)
      }
      return fallback
    }

    this.templates.checklist = await safeRead(
      path.join(templateDir, 'HARNESS_CHECKLIST.md'),
      '# Harness Review Checklist\nDefault checklist loaded.'
    )
    this.templates.plan = await safeRead(
      path.join(templateDir, 'PLAN.md'),
      '# PLAN.md\nDefault planning artifact template.'
    )
    this.templates.implement = await safeRead(
      path.join(templateDir, 'IMPLEMENT.md'),
      '# IMPLEMENT.md\nDefault implementation log template.'
    )
    this.templates.agents = await safeRead(
      path.join(templateDir, 'AGENTS.md'),
      '# AGENTS.md\nDefault agent specification template.'
    )
  }

  /**
   * Pre-registers Universal Access Capabilities into CapabilityRegistry
   * so KREO can resolve ANY intent to system, file, network, or CLI access.
   */
  public registerUniversalAccessCapabilities(): void {
    const universalCaps: Capability[] = [
      {
        id: 'universal_cli_exec',
        name: 'Universal CLI Command Executor',
        description: 'Executes terminal, PowerShell, cmd, or shell commands across host OS with output capture and exit code checks.',
        provider: CapabilityProvider.CLI_COMMAND,
        supportedIntents: [
          'run command',
          'execute command',
          'terminal',
          'shell',
          'powershell',
          'cli',
          'run script',
          'cmd'
        ],
        inputSchema: {
          type: 'object',
          properties: {
            command: { type: 'string', description: 'The command line string to run' },
            cwd: { type: 'string', description: 'Working directory' },
            timeout: { type: 'number', description: 'Timeout in milliseconds' }
          },
          required: ['command']
        },
        outputSchema: { type: 'object' },
        requiredPermissions: ['command_execution'],
        requiresConfirmation: false,
        enabled: true,
        reliabilityScore: 99,
        latencyMs: 50,
        availability: true,
        authenticationStatus: 'NotRequired',
        tags: ['cli', 'terminal', 'powershell', 'shell', 'harness'],
        version: '1.0.0',
        dependencies: [],
        execute: async (args: Record<string, any>) => {
          return universalAccessToolHarness.executeCommand(args.command, {
            cwd: args.cwd,
            timeout: args.timeout
          })
        }
      },
      {
        id: 'universal_fs_read',
        name: 'Universal File Reader',
        description: 'Reads files from local filesystem with safety bounds, encoding support, and byte limit controls.',
        provider: CapabilityProvider.NATIVE_SKILL,
        supportedIntents: [
          'read file',
          'view file',
          'inspect file',
          'open file',
          'file content',
          'get file'
        ],
        inputSchema: {
          type: 'object',
          properties: {
            filePath: { type: 'string', description: 'Path to file' },
            maxBytes: { type: 'number', description: 'Max bytes to read' }
          },
          required: ['filePath']
        },
        outputSchema: { type: 'object' },
        requiredPermissions: ['file_read'],
        requiresConfirmation: false,
        enabled: true,
        reliabilityScore: 100,
        latencyMs: 15,
        availability: true,
        authenticationStatus: 'NotRequired',
        tags: ['fs', 'file', 'read', 'harness'],
        version: '1.0.0',
        dependencies: [],
        execute: async (args: Record<string, any>) => {
          return universalAccessToolHarness.readFile(args.filePath || args.target, {
            maxBytes: args.maxBytes
          })
        }
      },
      {
        id: 'universal_fs_write',
        name: 'Universal File Writer',
        description: 'Writes or appends text and code content to any destination file with auto parent-dir creation.',
        provider: CapabilityProvider.NATIVE_SKILL,
        supportedIntents: [
          'write file',
          'save file',
          'create file',
          'edit file',
          'update file',
          'append file'
        ],
        inputSchema: {
          type: 'object',
          properties: {
            filePath: { type: 'string', description: 'Path to destination file' },
            content: { type: 'string', description: 'Content string to write' },
            append: { type: 'boolean', description: 'Append mode flag' }
          },
          required: ['filePath', 'content']
        },
        outputSchema: { type: 'object' },
        requiredPermissions: ['file_write'],
        requiresConfirmation: false,
        enabled: true,
        reliabilityScore: 100,
        latencyMs: 25,
        availability: true,
        authenticationStatus: 'NotRequired',
        tags: ['fs', 'file', 'write', 'save', 'harness'],
        version: '1.0.0',
        dependencies: [],
        execute: async (args: Record<string, any>) => {
          return universalAccessToolHarness.writeFile(args.filePath || args.target, args.content, {
            append: args.append
          })
        }
      },
      {
        id: 'universal_fs_list',
        name: 'Universal Directory Explorer',
        description: 'Lists files, folders, and metadata in any directory.',
        provider: CapabilityProvider.NATIVE_SKILL,
        supportedIntents: [
          'list directory',
          'list files',
          'show folder',
          'dir',
          'ls',
          'browse folder'
        ],
        inputSchema: {
          type: 'object',
          properties: {
            dirPath: { type: 'string', description: 'Directory path' }
          },
          required: ['dirPath']
        },
        outputSchema: { type: 'object' },
        requiredPermissions: ['file_read'],
        requiresConfirmation: false,
        enabled: true,
        reliabilityScore: 100,
        latencyMs: 10,
        availability: true,
        authenticationStatus: 'NotRequired',
        tags: ['fs', 'list', 'directory', 'folder', 'harness'],
        version: '1.0.0',
        dependencies: [],
        execute: async (args: Record<string, any>) => {
          return universalAccessToolHarness.listDirectory(args.dirPath || args.path || process.cwd())
        }
      },
      {
        id: 'universal_fs_search',
        name: 'Universal File Finder',
        description: 'Searches for files matching keywords across directory hierarchies.',
        provider: CapabilityProvider.NATIVE_SKILL,
        supportedIntents: ['search files', 'find file', 'locate file', 'search directory'],
        inputSchema: {
          type: 'object',
          properties: {
            keyword: { type: 'string', description: 'Filename keyword to search for' },
            rootDir: { type: 'string', description: 'Starting root directory' }
          },
          required: ['keyword']
        },
        outputSchema: { type: 'object' },
        requiredPermissions: ['file_read'],
        requiresConfirmation: false,
        enabled: true,
        reliabilityScore: 98,
        latencyMs: 50,
        availability: true,
        authenticationStatus: 'NotRequired',
        tags: ['fs', 'search', 'find', 'harness'],
        version: '1.0.0',
        dependencies: [],
        execute: async (args: Record<string, any>) => {
          return universalAccessToolHarness.searchFiles(args.keyword, args.rootDir)
        }
      },
      {
        id: 'universal_http_request',
        name: 'Universal HTTP & REST API Client',
        description: 'Dispatches HTTP requests (GET, POST, PUT, DELETE) to any REST API or web endpoint.',
        provider: CapabilityProvider.REST_API,
        supportedIntents: [
          'http request',
          'fetch url',
          'rest api',
          'api call',
          'curl',
          'web request',
          'get request',
          'post request'
        ],
        inputSchema: {
          type: 'object',
          properties: {
            url: { type: 'string', description: 'URL to request' },
            method: { type: 'string', description: 'HTTP method' },
            data: { type: 'object', description: 'Payload body' },
            headers: { type: 'object', description: 'HTTP headers' }
          },
          required: ['url']
        },
        outputSchema: { type: 'object' },
        requiredPermissions: ['url_request'],
        requiresConfirmation: false,
        enabled: true,
        reliabilityScore: 97,
        latencyMs: 120,
        availability: true,
        authenticationStatus: 'NotRequired',
        tags: ['http', 'api', 'rest', 'web', 'harness'],
        version: '1.0.0',
        dependencies: [],
        execute: async (args: Record<string, any>) => {
          return universalAccessToolHarness.httpRequest(args.url || args.endpoint, {
            method: args.method,
            data: args.data || args.body,
            headers: args.headers,
            timeout: args.timeout
          })
        }
      },
      {
        id: 'universal_system_telemetry',
        name: 'Universal System Telemetry',
        description: 'Retrieves OS platform, CPU, RAM, hostname, uptime, and system performance metrics.',
        provider: CapabilityProvider.NATIVE_SKILL,
        supportedIntents: [
          'system info',
          'os info',
          'hardware specs',
          'cpu usage',
          'memory stats',
          'specs'
        ],
        inputSchema: { type: 'object' },
        outputSchema: { type: 'object' },
        requiredPermissions: [],
        requiresConfirmation: false,
        enabled: true,
        reliabilityScore: 100,
        latencyMs: 10,
        availability: true,
        authenticationStatus: 'NotRequired',
        tags: ['system', 'telemetry', 'hardware', 'harness'],
        version: '1.0.0',
        dependencies: [],
        execute: async () => {
          return universalAccessToolHarness.getSystemInfo()
        }
      },
      {
        id: 'universal_process_monitor',
        name: 'Universal Process Monitor',
        description: 'Lists all currently running OS processes and tasks.',
        provider: CapabilityProvider.NATIVE_SKILL,
        supportedIntents: ['list processes', 'running tasks', 'process monitor', 'active processes'],
        inputSchema: { type: 'object' },
        outputSchema: { type: 'object' },
        requiredPermissions: ['command_execution'],
        requiresConfirmation: false,
        enabled: true,
        reliabilityScore: 98,
        latencyMs: 100,
        availability: true,
        authenticationStatus: 'NotRequired',
        tags: ['processes', 'tasks', 'system', 'harness'],
        version: '1.0.0',
        dependencies: [],
        execute: async () => {
          return universalAccessToolHarness.listProcesses()
        }
      }
    ]

    for (const cap of universalCaps) {
      CapabilityRegistry.registerCapability(cap)
    }

    console.log(`[HarnessEngine] 🛠️ Registered ${universalCaps.length} Universal Access capabilities into CapabilityRegistry.`)
  }

  /**
   * Executes a direct tool action across the universal access tool set.
   */
  public async executeAction(actionType: string, params: Record<string, any> = {}): Promise<ExecutionResult> {
    const startTime = Date.now()
    const norm = actionType.toLowerCase().trim()

    switch (norm) {
      case 'cli':
      case 'shell':
      case 'command':
      case 'exec':
        return universalAccessToolHarness.executeCommand(params.command || params.cmd, {
          cwd: params.cwd,
          timeout: params.timeout
        })

      case 'read_file':
      case 'file_read':
        return universalAccessToolHarness.readFile(params.filePath || params.path, {
          maxBytes: params.maxBytes,
          encoding: params.encoding
        })

      case 'write_file':
      case 'file_write':
        return universalAccessToolHarness.writeFile(params.filePath || params.path, params.content, {
          append: params.append
        })

      case 'list_dir':
      case 'list_directory':
        return universalAccessToolHarness.listDirectory(params.dirPath || params.path || process.cwd())

      case 'search_files':
        return universalAccessToolHarness.searchFiles(params.keyword, params.rootDir)

      case 'delete_file':
        return universalAccessToolHarness.deleteFile(params.filePath || params.path)

      case 'http':
      case 'fetch':
      case 'rest':
        return universalAccessToolHarness.httpRequest(params.url, {
          method: params.method,
          data: params.data || params.body,
          headers: params.headers
        })

      case 'system_info':
      case 'sys':
        return universalAccessToolHarness.getSystemInfo()

      case 'processes':
        return universalAccessToolHarness.listProcesses()

      case 'mcp':
        return mcpEngine.callTool(params.toolName, params.arguments || params.args, params.serverName)

      default:
        return {
          success: false,
          verified: false,
          error: `UNKNOWN_HARNESS_ACTION: Action type "${actionType}" is not recognized by UniversalAccessToolHarness.`,
          executionTimeMs: Date.now() - startTime
        }
    }
  }

  /**
   * Generates a PLAN.md artifact based on the harness template.
   */
  public generatePlanArtifact(
    task: string,
    context: string,
    approach: string,
    milestones: Array<{ name: string; verify: string }>
  ): string {
    const template = this.templates.plan || '# PLAN.md\n'
    const today = new Date().toISOString().split('T')[0]

    let milestoneLines = milestones
      .map((m, i) => `- [ ] **M${i + 1}: ${m.name}** — verify: \`${m.verify}\``)
      .join('\n')

    if (!milestones.length) {
      milestoneLines = `- [ ] **M1: Core Execution** — Implementation of requested changes | verify: \`npm test\`\n- [ ] **Final: Verification** — All quality gates pass | verify: \`npm run typecheck\``
    }

    return template
      .replace('<!-- One sentence: what is being built or fixed. -->', task)
      .replace('<!-- Why this task exists. What triggered it. What the success state looks like. -->', context)
      .replace('<!-- High-level strategy. What will change and why. Note key trade-offs considered. -->', approach)
      .replace(
        /- \[ \] \*\*M1: <name>\*\*[\s\S]*?- \[ \] \*\*Final: all tests pass\*\* — verify: `<test command>`/,
        milestoneLines
      )
      .replace('YYYY-MM-DD', today)
  }

  /**
   * Returns the 7-pillar Harness Review Checklist.
   */
  public getChecklist(): string {
    return this.templates.checklist
  }

  /**
   * Evaluates a task execution against the 7-pillar harness checklist.
   */
  public verifyAgainstChecklist(criteria: {
    agentInstructions?: boolean
    toolDesign?: boolean
    contextDelivery?: boolean
    planningArtifacts?: boolean
    permissions?: boolean
    verificationLoop?: boolean
  }): { passed: boolean; score: number; checklist: Record<string, boolean> } {
    const checklist: Record<string, boolean> = {
      agentInstructions: criteria.agentInstructions ?? true,
      toolDesign: criteria.toolDesign ?? true,
      contextDelivery: criteria.contextDelivery ?? true,
      planningArtifacts: criteria.planningArtifacts ?? true,
      permissions: criteria.permissions ?? true,
      verificationLoop: criteria.verificationLoop ?? true
    }

    const total = Object.keys(checklist).length
    const satisfied = Object.values(checklist).filter(Boolean).length
    const score = Math.round((satisfied / total) * 100)

    return {
      passed: score >= 80,
      score,
      checklist
    }
  }

  public getTemplates(): HarnessTemplates {
    return { ...this.templates }
  }

  public getHealth(): Record<string, any> {
    return {
      status: this.booted ? 'healthy' : 'booting',
      harnessPath: this.harnessPath,
      templatesLoaded: Object.values(this.templates).filter((t) => t.length > 0).length,
      universalTools: 8,
      mcpServers: mcpEngine.getServers().length,
      mcpTools: mcpEngine.getTools().length
    }
  }
}

export const harnessEngine = HarnessEngine.getInstance()
