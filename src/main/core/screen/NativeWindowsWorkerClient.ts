import { spawn, type ChildProcess } from 'node:child_process'
import { connect, type Socket } from 'node:net'
import { randomBytes, randomUUID } from 'node:crypto'

export interface NativeWorkerResult {
  id?: string
  success: boolean
  verified: boolean
  data?: any
  error?: string
  status?: 'unknown' | 'failed'
  durationMs?: number
}

/** Supervised, single-request UIA transport. A deadline kills the worker rather
 * than leaving an abandoned provider call that can later mutate the desktop. */
export class NativeWindowsWorkerClient {
  private child?: ChildProcess
  private socket?: Socket
  private starting?: Promise<void>
  private token = ''
  private buffer = ''
  private pending?: { id: string; resolve: (result: NativeWorkerResult) => void; timer: ReturnType<typeof setTimeout>; cleanup?: () => void }
  private eventTimer?: ReturnType<typeof setTimeout>
  private watchedIdentity?: string

  isWatching(identity: string): boolean { return this.watchedIdentity === identity }

  async watch(target: { hwnd: number; pid: number; identity: string }, onChange: () => void): Promise<boolean> {
    const result = await this.request('watch', target)
    if (!result.success) return false
    if (this.eventTimer) clearTimeout(this.eventTimer)
    this.watchedIdentity = target.identity
    const poll = async () => {
      if (this.watchedIdentity !== target.identity || !this.socket) return
      const events = await this.request('getEvents')
      if (events.success && events.data?.identity === target.identity && events.data.changed === true) onChange()
      if (this.watchedIdentity === target.identity && this.socket) this.eventTimer = setTimeout(() => void poll(), 200)
    }
    this.eventTimer = setTimeout(() => void poll(), 200)
    return true
  }

  constructor(private readonly executable: string, private readonly runtimeRoot?: string,
    private readonly deadlineMs = 5000, private readonly ownedDataRoot?: string, private readonly launchArgs: readonly string[] = []) {}

  async request(operation: 'health' | 'inspect' | 'invoke' | 'getValue' | 'setValue' | 'getState' | 'focus' | 'select' | 'expand' | 'collapse' | 'toggle' | 'watch' | 'getEvents' | 'officeHealth' | 'officeWrite' | 'officeRead', args: Record<string, unknown> = {}, signal?: AbortSignal): Promise<NativeWorkerResult> {
    if (signal?.aborted) return { success: false, verified: false, status: 'failed', error: 'WORKER_CANCELLED_BEFORE_DISPATCH' }
    try { await this.start() } catch (error) {
      const known = ['Readiness deadline', 'Worker exited', 'Pipe unavailable', 'Retired connection', 'Invalid worker identity', 'Invalid readiness frame']
      const reason = error instanceof Error && known.includes(error.message) ? error.message : 'Launch failed'
      return { success: false, verified: false, error: 'WORKER_UNAVAILABLE', status: 'failed', data: { reason } }
    }
    if (this.pending) return { success: false, verified: false, error: 'WORKER_BUSY', status: 'failed' }
    if (signal?.aborted) return { success: false, verified: false, status: 'failed', error: 'WORKER_CANCELLED_BEFORE_DISPATCH' }
    const id = randomUUID()
    return new Promise(resolve => {
      const timer = setTimeout(() => this.stop('WORKER_DEADLINE'), this.deadlineMs)
      const abort = () => this.stop('WORKER_CANCELLED')
      this.pending = { id, resolve, timer, cleanup: () => signal?.removeEventListener('abort', abort) }
      signal?.addEventListener('abort', abort, { once: true })
      this.socket!.write(JSON.stringify({ ...args, id, operation, token: this.token }) + '\n', error => {
        if (error) this.stop('WORKER_TRANSPORT_LOST')
      })
    })
  }

  stop(error = 'WORKER_STOPPED'): void {
    if (this.eventTimer) clearTimeout(this.eventTimer)
    this.eventTimer = undefined
    this.watchedIdentity = undefined
    const pending = this.pending
    this.pending = undefined
    if (pending) {
      pending.cleanup?.()
      clearTimeout(pending.timer)
      pending.resolve({ success: false, verified: false, error, status: 'unknown' })
    }
    this.socket?.destroy()
    this.socket = undefined
    const child = this.child
    this.child = undefined
    child?.kill()
    this.buffer = ''
  }

  private async start(): Promise<void> {
    if (this.socket && !this.socket.destroyed) return
    if (this.starting) return this.starting
    this.starting = this.launch()
    try { await this.starting } finally { this.starting = undefined }
  }

  private launch(): Promise<void> {
    this.token = randomBytes(32).toString('hex')
    return new Promise((resolve, reject) => {
      const child = spawn(this.executable, [...this.launchArgs], { windowsHide: true,
        env: { ...process.env, KREO_WORKER_TOKEN: this.token, KREO_WORKER_DATA_ROOT: this.ownedDataRoot || '', ...(this.runtimeRoot ? { DOTNET_ROOT: this.runtimeRoot } : {}) },
        stdio: ['ignore', 'pipe', 'pipe'] })
      this.child = child
      let ready = false
      let readiness = ''
      const fail = (error: Error) => {
        clearTimeout(timer)
        if (this.child === child) this.stop()
        reject(error)
      }
      const timer = setTimeout(() => fail(new Error('Readiness deadline')), this.deadlineMs)
      child.once('error', fail)
      child.stderr?.on('data', d => process.stderr.write(d))
      child.once('exit', () => {
        if (this.child !== child) return
        if (!ready) fail(new Error('Worker exited'))
        else this.stop('WORKER_EXITED')
      })
      child.stdout!.on('data', chunk => {
        if (this.child !== child || ready || this.socket) return
        readiness += chunk.toString()
        if (readiness.length > 4096) return fail(new Error('Invalid readiness frame'))
        if (!readiness.includes('\n')) return
        try {
          const message = JSON.parse(readiness.split('\n')[0])
          if (message.protocol !== 1 || !/^kreo-uia-[0-9]+-[a-f0-9]{32}$/.test(message.pipe)) throw new Error('Invalid worker identity')
          const socket = connect(`\\\\.\\pipe\\${message.pipe}`)
          this.socket = socket
          socket.setEncoding('utf8')
          socket.once('connect', () => {
            if (this.child !== child || this.socket !== socket) return fail(new Error('Retired connection'))
            ready = true; clearTimeout(timer); resolve()
          })
          socket.on('error', () => {
            if (this.socket !== socket) return
            if (!ready) fail(new Error('Pipe unavailable')); else this.stop('WORKER_TRANSPORT_LOST')
          })
          socket.on('close', () => { if (this.socket === socket) this.stop('WORKER_TRANSPORT_LOST') })
          socket.on('data', chunk => { if (this.socket === socket) this.receive(chunk.toString()) })
        } catch (error) { fail(error as Error) }
      })
    })
  }

  private receive(chunk: string): void {
    this.buffer += chunk
    if (Buffer.byteLength(this.buffer) > 1024 * 1024) return this.stop('WORKER_FRAME_LIMIT')
    let end: number
    while ((end = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, end)
      this.buffer = this.buffer.slice(end + 1)
      try {
        const result: NativeWorkerResult = JSON.parse(line)
        if (!this.pending || result.id !== this.pending.id || typeof result.success !== 'boolean' || result.verified !== false) {
          return this.stop('WORKER_INVALID_RESPONSE')
        }
        const pending = this.pending
        this.pending = undefined
        clearTimeout(pending.timer)
        pending.cleanup?.()
        pending.resolve(result)
      } catch { return this.stop('WORKER_INVALID_RESPONSE') }
    }
  }
}
