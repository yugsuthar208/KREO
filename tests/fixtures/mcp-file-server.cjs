// Owned protocol fixture: real file effects, no account or application simulation.
const fs = require('node:fs')
const readline = require('node:readline')
const [file, mode] = process.argv.slice(2)
let initialized = false
const reply = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n')
readline.createInterface({ input: process.stdin }).on('line', line => {
  const request = JSON.parse(line)
  if (request.method === 'initialize') {
    if (mode === 'handshake-hang') return
    const result = {
      protocolVersion: mode === 'bad-version' ? '1900-01-01' : request.params.protocolVersion,
      capabilities: { tools: {} }, serverInfo: { name: 'kreo-file-fixture', version: '1' }
    }
    if (mode.startsWith('startup-delay')) setTimeout(() => reply(request.id, result), 350)
    else reply(request.id, result)
  } else if (request.method === 'notifications/initialized') initialized = true
  else if (request.method === 'tools/list') {
    if (!initialized) throw new Error('Tool discovery before negotiation')
    reply(request.id, { tools: mode === 'empty' ? [] : [{ name: 'increment', inputSchema: { type: 'object' } }] })
  } else if (request.method === 'tools/call') {
    if (!initialized || request.params.name !== 'increment') throw new Error('Unvalidated call')
    const count = fs.existsSync(file) ? Number(fs.readFileSync(file, 'utf8')) + 1 : 1
    fs.writeFileSync(file, String(count))
    if (mode === 'crash') return process.exit(0)
    if (mode === 'hang' || mode === 'startup-delay-hang') return
    reply(request.id, { content: [{ type: 'text', text: JSON.stringify({
      pid: process.pid, count, rssBytes: process.memoryUsage().rss, cpuMicros: process.cpuUsage(),
      argument: process.argv[4], marker: process.env.KREO_FIXTURE_MARKER, cwd: process.cwd()
    }) }] })
  }
})
