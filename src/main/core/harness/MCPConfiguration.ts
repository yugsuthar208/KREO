import * as fs from 'fs'
import * as path from 'path'
import type { MCPServerConfig } from './MCPEngine'

export interface MCPConfigurationDiagnostic { errorCode: string; serverName?: string }
export interface MCPConfigurationSnapshot {
  servers: MCPServerConfig[]
  diagnostics: MCPConfigurationDiagnostic[]
}
const MAX_FILE_BYTES = 1024 * 1024
const MAX_SERVERS = 32
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
const text = (value: unknown, max = 65536): value is string =>
  typeof value === 'string' && value.length <= max && !value.includes('\0')

/** KREO configuration, not an instruction to import another host's servers. */
export function validateMCPServer(name: string, value: unknown, baseDirectory: string): MCPServerConfig {
  if (record(value) && value.url !== undefined) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/.test(name) || !text(value.url, 8192) ||
        ['command', 'args', 'env', 'cwd'].some(key => value[key] !== undefined) ||
        (value.disabled !== undefined && typeof value.disabled !== 'boolean') ||
        (value.authTokenEnv !== undefined && (typeof value.authTokenEnv !== 'string' || !/^[a-zA-Z_][a-zA-Z0-9_]{0,127}$/.test(value.authTokenEnv))) ||
        (value.startupTimeoutMs !== undefined && (!Number.isInteger(value.startupTimeoutMs) ||
          (value.startupTimeoutMs as number) < 100 || (value.startupTimeoutMs as number) > 30000))) throw new Error('MCP_CONFIG_INVALID')
    let endpoint: URL
    try { endpoint = new URL(value.url) } catch { throw new Error('MCP_CONFIG_INVALID') }
    if (endpoint.username || endpoint.password || endpoint.hash ||
        (endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname)))) throw new Error('MCP_CONFIG_INVALID')
    return { name, url: endpoint.href, disabled: value.disabled === true,
      ...(value.authTokenEnv === undefined ? {} : { authTokenEnv: value.authTokenEnv as string }),
      ...(value.startupTimeoutMs === undefined ? {} : { startupTimeoutMs: value.startupTimeoutMs as number }) }
  }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/.test(name) || !record(value) ||
      !text(value.command) || !value.command.trim() || value.url !== undefined || value.authTokenEnv !== undefined ||
      (value.disabled !== undefined && typeof value.disabled !== 'boolean') ||
      (value.startupTimeoutMs !== undefined && (!Number.isInteger(value.startupTimeoutMs) ||
        (value.startupTimeoutMs as number) < 100 || (value.startupTimeoutMs as number) > 30000)) ||
      (value.cwd !== undefined && (!text(value.cwd) || !value.cwd.trim())) ||
      (value.args !== undefined && (!Array.isArray(value.args) || value.args.length > 128 || !value.args.every(arg => text(arg)))) ||
      (value.env !== undefined && (!record(value.env) || Object.keys(value.env).length > 128 ||
        !Object.entries(value.env).every(([key, val]) => /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key) && text(val))))) {
    throw new Error('MCP_CONFIG_INVALID')
  }
  const command = value.command
  return {
    name,
    command: command.includes('/') || command.includes('\\') ? path.resolve(baseDirectory, command) : command,
    args: value.args === undefined ? [] : [...value.args as string[]],
    env: value.env === undefined ? {} : { ...value.env as Record<string, string> },
    cwd: path.resolve(baseDirectory, value.cwd as string || '.'),
    disabled: value.disabled === true,
    ...(value.startupTimeoutMs === undefined ? {} : { startupTimeoutMs: value.startupTimeoutMs as number })
  }
}

/** Bounded reads; diagnostics never contain parse errors, command args or env values. */
export async function readMCPConfigurations(files: readonly string[]): Promise<MCPConfigurationSnapshot> {
  const diagnostics: MCPConfigurationDiagnostic[] = []
  const servers = new Map<string, MCPServerConfig>()
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  if (files.length > 8) return { servers: [], diagnostics: [{ errorCode: 'MCP_CONFIG_LIMIT' }] }
  let count = 0
  for (const file of files) {
    let handle: fs.promises.FileHandle | undefined
    try {
      handle = await fs.promises.open(file, 'r')
      const stat = await handle.stat()
      if (!stat.isFile() || stat.size > MAX_FILE_BYTES) throw new Error('MCP_CONFIG_LIMIT')
      const buffer = Buffer.alloc(MAX_FILE_BYTES + 1)
      let size = 0
      while (size < buffer.length) {
        const { bytesRead } = await handle.read(buffer, size, buffer.length - size, null)
        if (!bytesRead) break
        size += bytesRead
      }
      if (size > MAX_FILE_BYTES) throw new Error('MCP_CONFIG_LIMIT')
      const root: unknown = JSON.parse(buffer.toString('utf8', 0, size).replace(/^\uFEFF/, ''))
      if (!record(root) || !record(root.mcpServers)) throw new Error('MCP_CONFIG_INVALID')
      const entries = Object.entries(root.mcpServers)
      count += entries.length
      if (count > MAX_SERVERS) return { servers: [], diagnostics: [...diagnostics, { errorCode: 'MCP_CONFIG_LIMIT' }] }
      for (const [name, value] of entries) {
        if (seen.has(name)) {
          duplicates.add(name); servers.delete(name)
          diagnostics.push({ errorCode: 'MCP_CONFIG_DUPLICATE' })
          continue
        }
        seen.add(name)
        try {
          const server = validateMCPServer(name, value, path.dirname(path.resolve(file)))
          if (!duplicates.has(name)) servers.set(name, server)
        } catch { diagnostics.push({ errorCode: 'MCP_CONFIG_INVALID' }) }
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') diagnostics.push({
        errorCode: error instanceof Error && error.message === 'MCP_CONFIG_LIMIT' ? 'MCP_CONFIG_LIMIT' : 'MCP_CONFIG_INVALID'
      })
    } finally { await handle?.close() }
  }
  return { servers: [...servers.values()], diagnostics }
}
