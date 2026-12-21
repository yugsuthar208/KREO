#!/usr/bin/env node
/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO NATIVE MESSAGING HOST (CHROME <-> KREO ELECTRON BRIDGE)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Standard Chrome Native Messaging stdio relay.
 * Reads length-prefixed JSON from process.stdin and forwards to Kreo Electron.
 * Reads responses from Kreo Electron and outputs length-prefixed JSON to process.stdout.
 */

const WebSocket = require('ws')

const WS_PORT = 9333
const WS_URL = `ws://127.0.0.1:${WS_PORT}/native`

let ws = null
let stdinBuffer = Buffer.alloc(0)

// Helper: send length-prefixed JSON message to Chrome stdout
function sendToChrome(msgObj) {
  try {
    const jsonStr = JSON.stringify(msgObj)
    const bodyBuf = Buffer.from(jsonStr, 'utf8')
    const headerBuf = Buffer.alloc(4)
    headerBuf.writeUInt32LE(bodyBuf.length, 0)
    process.stdout.write(headerBuf)
    process.stdout.write(bodyBuf)
  } catch (err) {
    // Process stdout closed
  }
}

// Connect to Kreo Electron Bridge Server
function connectToKreo() {
  try {
    ws = new WebSocket(WS_URL)

    ws.on('open', () => {
      sendToChrome({ type: 'NATIVE_HOST_READY', status: 'connected' })
    })

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString())
        sendToChrome(msg)
      } catch (e) {}
    })

    ws.on('close', () => {
      ws = null
      setTimeout(connectToKreo, 2000)
    })

    ws.on('error', () => {
      if (ws) ws.close()
    })
  } catch (err) {
    setTimeout(connectToKreo, 3000)
  }
}

connectToKreo()

// Process incoming stdin from Chrome
process.stdin.on('readable', () => {
  let chunk
  while ((chunk = process.stdin.read()) !== null) {
    stdinBuffer = Buffer.concat([stdinBuffer, chunk])

    while (stdinBuffer.length >= 4) {
      const msgLen = stdinBuffer.readUInt32LE(0)
      if (stdinBuffer.length < 4 + msgLen) {
        // Incomplete message, wait for more chunks
        break
      }

      const msgBody = stdinBuffer.slice(4, 4 + msgLen)
      stdinBuffer = stdinBuffer.slice(4 + msgLen)

      try {
        const msgObj = JSON.parse(msgBody.toString('utf8'))
        // Forward to Kreo Electron if connected
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(msgObj))
        } else {
          // If Kreo Electron is still booting, queue or echo
          setTimeout(() => {
            if (ws && ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify(msgObj))
            }
          }, 500)
        }
      } catch (err) {
        sendToChrome({ success: false, error: 'INVALID_JSON_PAYLOAD' })
      }
    }
  }
})

process.stdin.on('end', () => {
  process.exit(0)
})

process.on('uncaughtException', (err) => {
  // Prevent crash
})
