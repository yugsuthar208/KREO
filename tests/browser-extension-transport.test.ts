import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'

describe('extension reconnect races', () => {
  it('coalesces attempts and rejects callbacks from retired sockets', () => {
    const sockets: Socket[] = []
    class Socket {
      static CONNECTING = 0
      static OPEN = 1
      readyState = 0
      onopen?: () => void
      onclose?: () => void
      sent: string[] = []
      constructor() { sockets.push(this) }
      send(value: string) {
        if (this.readyState !== 1) throw new Error('CONNECTING_SEND')
        this.sent.push(value)
      }
      close() { this.readyState = 3; this.onclose?.() }
    }
    const state = runInNewContext(readFileSync(resolve('chrome-extension/background.js'), 'utf8') +
      '\n({initWebSocket, current: () => wsSocket})', {
      WebSocket: Socket, setTimeout() {}, clearTimeout() {},
      console: { log() {}, warn() {}, error() {} },
      chrome: { runtime: { id: 'fixture', connectNative() { throw new Error('No native transport') } },
        storage: { local: { set() {} } }, tabs: {}, debugger: {} }
    })
    state.initWebSocket()
    state.initWebSocket()
    expect(sockets).toHaveLength(1)
    sockets[0].readyState = 1
    sockets[0].onopen?.()
    expect(sockets[0].sent).toHaveLength(1)
    sockets[0].close()
    state.initWebSocket()
    expect(sockets).toHaveLength(2)
    expect(() => sockets[0].onopen?.()).not.toThrow()
    sockets[0].onclose?.()
    expect(state.current()).toBe(sockets[1])
    expect(sockets[1].sent).toHaveLength(0)
  })
})
