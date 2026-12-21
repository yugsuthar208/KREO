// Owned transport fault fixture, not a UIA implementation or business-success substitute.
const net = require('node:net')
const fs = require('node:fs')
const crypto = require('node:crypto')
const pipe = `kreo-uia-${process.pid}-${crypto.randomBytes(16).toString('hex')}`
const server = net.createServer(socket => {
  let buffer = ''
  socket.on('error', () => {})
  socket.on('data', bytes => {
    buffer += bytes.toString()
    let end
    while ((end = buffer.indexOf('\n')) >= 0) {
      const request = JSON.parse(buffer.slice(0, end)); buffer = buffer.slice(end + 1)
      if (request.token !== process.env.KREO_WORKER_TOKEN) return
      if (request.operation === 'health') {
        socket.write(JSON.stringify({ id: request.id, success: true, verified: false, data: { pid: process.pid } }) + '\n')
        continue
      }
      fs.appendFileSync(request.effect, 'dispatch\n')
      if (request.fault === 'crash') process.exit(7)
      else if (request.fault === 'malformed') socket.write('invalid json\n')
      else if (request.fault === 'oversized') socket.write('x'.repeat(1024 * 1024 + 1))
      // hang/abort intentionally emits no result. No delayed effects or replay.
    }
  })
})
server.listen(`\\\\.\\pipe\\${pipe}`, () => console.log(JSON.stringify({ pipe, protocol: 1 })))
