import { afterEach, describe, expect, it, vi } from 'vitest'
import { permissionManager } from '../src/main/core/security/PermissionManager'

describe('production permission truth', () => {
  afterEach(() => vi.unstubAllEnvs())
  it('does not authorize a prompted action because its text contains test', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    expect(await permissionManager.requestPermission('command_execution', 'fixture-test-command')).toBe(false)
  })
  it('does not auto-authorize a prompted action when no owner window exists', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    expect(await permissionManager.requestPermission('file_write', 'fixture-document')).toBe(false)
  })
})
