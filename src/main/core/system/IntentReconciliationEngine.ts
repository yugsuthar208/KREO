import * as fs from 'fs'
import * as path from 'path'
import { app } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { permissionManager } from '../security/PermissionManager'

export interface FilePostcondition { kind: 'file_sha256'; path: string; sha256: string }

export interface InterruptedIntent {
  intent: string
  timestamp: number
  taskId: string
  agentId: string
  status: 'pending_reconciliation' | 'reconciled'
  postcondition?: FilePostcondition
}

export class IntentReconciliationEngine {
  private static instance: IntentReconciliationEngine | null = null
  private storagePath: string
  private intents: Map<string, InterruptedIntent> = new Map()
  private healthy = true
  private running = new Map<string, string>()

  public constructor(storagePath?: string) {
    let userDataPath: string
    try {
      userDataPath = app ? app.getPath('userData') : path.join(process.cwd(), '.kreo')
    } catch {
      userDataPath = path.join(process.cwd(), '.kreo')
    }
    this.storagePath = storagePath || path.join(userDataPath, 'interrupted_intents.json')
    userDataPath = path.dirname(this.storagePath)
    if (!fs.existsSync(userDataPath)) {
      try { fs.mkdirSync(userDataPath, { recursive: true }) } catch {}
    }
    this.load()
  }

  public static getInstance(): IntentReconciliationEngine {
    if (!IntentReconciliationEngine.instance) {
      IntentReconciliationEngine.instance = new IntentReconciliationEngine()
    }
    return IntentReconciliationEngine.instance
  }

  private load(): void {
    try {
      if (fs.existsSync(this.storagePath)) {
        if (fs.statSync(this.storagePath).size > 1024 * 1024) throw new Error('LEDGER_LIMIT')
        const data = fs.readFileSync(this.storagePath, 'utf8')
        if (Buffer.byteLength(data) > 1024 * 1024) throw new Error('LEDGER_LIMIT')
        const parsed = JSON.parse(data)
        if (!Array.isArray(parsed) || parsed.length > 1000) throw new Error('INVALID_LEDGER')
        for (const item of parsed) {
          if (!item || typeof item.intent !== 'string' || typeof item.taskId !== 'string'
            || typeof item.agentId !== 'string' || !Number.isFinite(item.timestamp)
            || !['pending_reconciliation', 'reconciled'].includes(item.status)) throw new Error('INVALID_LEDGER')
          if (item.postcondition) this.validatePostcondition(item.postcondition)
          this.intents.set(item.intent, item)
        }
      }
    } catch (err) {
      this.healthy = false
    }
  }

  private save(): void {
    const temporary = this.storagePath + '.' + randomUUID() + '.tmp'
    try {
      const data = JSON.stringify(Array.from(this.intents.values()))
      if (Buffer.byteLength(data) > 1024 * 1024) throw new Error('LEDGER_LIMIT')
      const fd = fs.openSync(temporary, 'wx', 0o600)
      try { fs.writeFileSync(fd, data); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
      fs.renameSync(temporary, this.storagePath)
    } catch (err) {
      this.healthy = false
      throw new Error('RECONCILIATION_STORAGE_UNAVAILABLE')
    } finally {
      if (fs.existsSync(temporary)) fs.unlinkSync(temporary)
    }
  }

  public registerInterruptedIntent(intent: string, taskId: string, agentId: string, postcondition?: FilePostcondition): void {
    if (!this.healthy) throw new Error('RECONCILIATION_STORAGE_UNAVAILABLE')
    if (postcondition) this.validatePostcondition(postcondition)
    if (this.intents.size >= 1000 && !this.intents.has(intent)) throw new Error('LEDGER_LIMIT')
    this.intents.set(intent, {
      intent,
      timestamp: Date.now(),
      taskId,
      agentId,
      status: 'pending_reconciliation', postcondition: postcondition ? structuredClone(postcondition) : undefined
    })
    this.save()
  }

  public isIntentInterrupted(intent: string): boolean {
    const record = this.intents.get(intent)
    return !this.healthy || record?.status === 'pending_reconciliation'
  }

  public confirmExecution(intent: string, taskId: string, result: { success?: unknown; verified?: unknown }): void {
    const record = this.intents.get(intent)
    if (record?.taskId === taskId && result.success === true && result.verified === true) {
      record.status = 'reconciled'
      this.save()
    }
  }

  public getPendingIntents(): InterruptedIntent[] {
    return structuredClone(Array.from(this.intents.values()).filter(i => i.status === 'pending_reconciliation'))
  }

  private validatePostcondition(value: FilePostcondition): void {
    if (value.kind !== 'file_sha256' || typeof value.path !== 'string' || !path.isAbsolute(value.path)
      || value.path.includes('\0') || !/^[a-f0-9]{64}$/i.test(value.sha256)) throw new Error('INVALID_POSTCONDITION')
  }

  public async reconcile(intent: string): Promise<{ verified: boolean; error?: string }> {
    if (this.running.has(intent)) return { verified: false, error: 'EXECUTION_STILL_RUNNING' }
    return this.verifyRecord(intent, true)
  }

  public async verifyInFlight(intent: string, taskId: string): Promise<{ verified: boolean; error?: string }> {
    if (this.running.get(intent) !== taskId) return { verified: false, error: 'INVALID_EXECUTION_OWNER' }
    return this.verifyRecord(intent, false)
  }

  private async verifyRecord(intent: string, settle: boolean): Promise<{ verified: boolean; error?: string }> {
    const record = this.intents.get(intent)
    if (!this.healthy || !record?.postcondition) return { verified: false, error: 'POSTCONDITION_UNAVAILABLE' }
    try {
      if (!await permissionManager.checkPermission('file_read', record.postcondition.path)) return { verified: false, error: 'PERMISSION_DENIED' }
      const handle = await fs.promises.open(record.postcondition.path, 'r')
      let hash: string
      try {
        const before = await handle.stat()
        if (!before.isFile() || before.size > 32 * 1024 * 1024) return { verified: false, error: 'POSTCONDITION_LIMIT' }
        const digest = createHash('sha256')
        const buffer = Buffer.alloc(65536)
        let total = 0
        while (true) {
          const { bytesRead } = await handle.read(buffer, 0, buffer.length, null)
          if (!bytesRead) break
          total += bytesRead
          if (total > 32 * 1024 * 1024) return { verified: false, error: 'POSTCONDITION_LIMIT' }
          digest.update(buffer.subarray(0, bytesRead))
        }
        const after = await handle.stat()
        if (before.size !== after.size || before.mtimeMs !== after.mtimeMs) return { verified: false, error: 'POSTCONDITION_CHANGED' }
        hash = digest.digest('hex')
      } finally { await handle.close() }
      if (hash !== record.postcondition.sha256.toLowerCase()) return { verified: false, error: 'POSTCONDITION_MISMATCH' }
      if (settle) { record.status = 'reconciled'; this.save() }
      return { verified: true }
    } catch { return { verified: false, error: 'POSTCONDITION_UNAVAILABLE' } }
  }

  public markExecuting(intent: string, taskId: string): void { this.running.set(intent, taskId) }
  public markSettled(intent: string, taskId: string): void {
    if (this.running.get(intent) === taskId) this.running.delete(intent)
  }
}

export const intentReconciliationEngine = IntentReconciliationEngine.getInstance()
