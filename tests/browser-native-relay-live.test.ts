import { it, expect } from 'vitest'
import { WebSocketServer } from 'ws'
import { spawn } from 'node:child_process'
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises'
import { resolve, join } from 'node:path'

it('preserves Unicode and unverified outcomes through real native framing and loopback transport', async () => {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  await new Promise<void>(r => server.on('listening', r))
  const port = (server.address() as any).port
  const dir = await mkdtemp(resolve('mock_data/native-relay-'))
  const script = join(dir, 'host.cjs')
  // Test-owned port substitution prevents attaching to or replacing the user's live relay.
  await writeFile(script, (await readFile(resolve('native-host/kreo-bridge-host.js'), 'utf8')).replace('const WS_PORT = 9333', `const WS_PORT = ${port}`))
  const child = spawn(process.execPath, [script], { stdio: ['pipe', 'pipe', 'pipe'] })
  let buffer = Buffer.alloc(0)
  const frames: any[] = []
  child.stdout.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk])
    while (buffer.length >= 4 && buffer.length >= buffer.readUInt32LE(0) + 4) {
      const length = buffer.readUInt32LE(0)
      frames.push(JSON.parse(buffer.subarray(4, 4 + length).toString()))
      buffer = buffer.subarray(4 + length)
    }
  })
  const until = async (check: () => boolean) => {
    const deadline = Date.now() + 3000
    while (!check() && Date.now() < deadline) await new Promise(r => setTimeout(r, 10))
    expect(check()).toBe(true)
  }
  try {
    await until(() => server.clients.size === 1 && frames.some(f => f.type === 'NATIVE_HOST_READY'))
    const socket = [...server.clients][0]
    const request = { id: 'owned-fixture', type: 'TYPE', text: 'Ω exact 文' }
    socket.send(JSON.stringify(request))
    await until(() => frames.some(f => f.id === request.id))
    expect(frames.find(f => f.id === request.id)).toEqual(request)
    let observed: any
    socket.on('message', data => { observed = JSON.parse(data.toString()) })
    const reply = { id: request.id, success: true, verified: false, result: { value: 'Ω exact 文' } }
    const body = Buffer.from(JSON.stringify(reply))
    const header = Buffer.alloc(4); header.writeUInt32LE(body.length)
    child.stdin.write(header.subarray(0, 2))
    child.stdin.write(Buffer.concat([header.subarray(2), body]))
    await until(() => !!observed)
    expect(observed).toEqual(reply)
  } finally {
    child.stdin.end()
    await until(() => child.exitCode !== null)
    for (const socket of server.clients) socket.terminate()
    await new Promise<void>(r => server.close(() => r()))
    await rm(dir, { recursive: true, force: true, maxRetries: 5 })
  }
}, 15000)
