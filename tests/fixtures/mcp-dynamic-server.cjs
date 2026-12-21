const fs = require('node:fs')
const readline = require('node:readline')
const [effect, control] = process.argv.slice(2)
let initialized = false
let lists = 0
const send = value => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...value }) + '\n')
const state = () => JSON.parse(fs.readFileSync(control, 'utf8'))
fs.watchFile(control, { interval: 20 }, () => {
  if (!initialized) return
  if (state().silent) return
  for (let i = 0; i < (state().notifications || 1); i++) send({ method: 'notifications/tools/list_changed' })
})
const input = readline.createInterface({ input: process.stdin })
input.on('close', () => fs.unwatchFile(control))
input.on('line', line => {
  const request = JSON.parse(line)
  if (request.method === 'initialize') send({ id: request.id, result: {
    protocolVersion: request.params.protocolVersion, capabilities: { tools: { listChanged: true } },
    serverInfo: { name: 'owned-dynamic-file-server', version: '1' }
  } })
  else if (request.method === 'notifications/initialized') initialized = true
  else if (request.method === 'tools/list') {
    const snapshot = state()
    fs.writeFileSync(effect + '.lists', String(++lists))
    if (snapshot.hang) return
    setTimeout(() => send({ id: request.id, result: {
      tools: snapshot.tools.map(name => ({ name, inputSchema: { type: 'object' } }))
    } }), snapshot.delayMs || 0)
  } else if (request.method === 'tools/call') {
    fs.appendFileSync(effect + '.dispatches', request.params.name + '\n')
    if (!state().tools.includes(request.params.name)) return send({ id: request.id, error: { code: -32602, message: 'Removed tool' } })
    const count = fs.existsSync(effect) ? Number(fs.readFileSync(effect, 'utf8')) + 1 : 1
    fs.writeFileSync(effect, String(count))
    send({ id: request.id, result: { content: [{ type: 'text', text: JSON.stringify({ count, pid: process.pid }) }] } })
  }
})
