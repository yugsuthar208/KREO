import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import puppeteer, { type Browser, type Page } from 'puppeteer'
import { WebSocketServer, WebSocket } from 'ws'
import { mkdtemp, readFile, writeFile, cp, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createServer, type Server } from 'node:http'

describe('actual unpacked Chrome extension acceptance', () => {
  let browser: Browser
  let page: Page
  let profile: string
  let server: WebSocketServer
  let client: WebSocket
  let requestId = 0
  let fixture: Server
  let fixtureUrl: string
  beforeAll(async () => {
    fixture = createServer((_req, res) => { res.setHeader('Content-Type', 'text/html'); res.end('<title>Owned extension fixture</title>') })
    await new Promise<void>(r => fixture.listen(0, '127.0.0.1', r))
    fixtureUrl = `http://127.0.0.1:${(fixture.address() as {port: number}).port}/`
    profile = await mkdtemp(resolve('mock_data/kreo-extension-fixture-'))
    const extension = resolve(profile, 'extension')
    await cp(resolve('chrome-extension'), extension, { recursive: true })
    server = new WebSocketServer({ port: 0, host: '127.0.0.1' })
    await new Promise<void>(r => server.once('listening', r))
    const port = (server.address() as { port: number }).port
    const source = await readFile(resolve(extension, 'background.js'), 'utf8')
    await writeFile(resolve(extension, 'background.js'), source.replace('ws://127.0.0.1:9333', `ws://127.0.0.1:${port}`).replace('com.kreo.browser.bridge', 'com.kreo.owned.fixture'))
    const connected = new Promise<WebSocket>(r => server.once('connection', socket => socket.once('message', () => r(socket))))
    browser = await puppeteer.launch({ executablePath: process.env.KREO_BROWSER_TEST_EXECUTABLE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', pipe: true, headless: process.env.KREO_BROWSER_TEST_HEADFUL !== '1', userDataDir: resolve(profile, 'profile'), enableExtensions: [extension] })
    client = await connected
    page = await browser.newPage()
  }, 30000)
  afterAll(async () => {
    await browser?.close()
    fixture?.closeAllConnections()
    if (fixture) await new Promise<void>(r => fixture.close(() => r()))
    for (const socket of server?.clients || []) socket.terminate()
    if (server) await new Promise<void>(r => server.close(() => r()))
    if (profile) await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }, 30000)
  const command = async (type: string, payload: object = {}): Promise<any> => {
    const id = `owned_${++requestId}`
    return new Promise((resolveReply, reject) => {
      const listener = (data: unknown) => {
        const response = JSON.parse(String(data))
        if (response.id !== id) return
        clearTimeout(timer); client.off('message', listener); resolveReply(response)
      }
      const timer = setTimeout(() => { client.off('message', listener); reject(new Error(`Actual extension ${type} timed out`)) }, 8000)
      client.on('message', listener)
      client.send(JSON.stringify({ id, type, ...payload }))
    })
  }
  it('dispatches trusted keyboard events and preserves dispatch-only truth', async () => {
    await page.goto(fixtureUrl)
    // The owned page uses real Chrome APIs; no Chrome API or outcome is substituted.
    await page.setContent('<input id="exact" onkeyup="document.body.dataset.key = event.key; document.body.dataset.trusted = event.isTrusted">')
    const tabs = await command('GET_TABS')
    const tabId = tabs.result.find((tab: any) => tab.url === page.url()).id
    expect((await command('TYPE', { tabId, selector: '#exact', text: 'KREO' })).verified).toBe(true)
    const result = await command('PRESS', { tabId, key: 'x' })
    expect(result.success).toBe(true)
    expect(result.verified).toBe(false)
    expect(await page.$eval('input', el => (el as HTMLInputElement).value)).toBe('KREOx')
    expect(await page.evaluate(() => document.body.dataset.key)).toBe('x')
    expect(await page.evaluate(() => document.body.dataset.trusted)).toBe('true')
  })

  it('grounds exact unique targets and rejects readonly fields', async () => {
    await page.goto(fixtureUrl)
    await page.setContent('<button onclick="document.body.dataset.clicked=1">Save all</button><button>Save</button><input placeholder="Subject line" readonly>')
    const tabId = (await command('GET_TABS')).result.find((tab: any) => tab.url === fixtureUrl).id
    expect((await command('CLICK', { tabId, text: 'Sav' })).success).toBe(false)
    expect((await command('CLICK', { tabId, selector: 'button' })).error.code).toBe('ELEMENT_AMBIGUOUS')
    expect((await command('CLICK', { tabId, selector: 'button:first-child', text: 'Save' })).success).toBe(false)
    expect((await command('TYPE', { tabId, placeholder: 'Subject', text: 'WRONG' })).success).toBe(false)
    expect((await command('TYPE', { tabId, placeholder: 'Subject line', text: 'WRONG' })).success).toBe(false)
    expect(await page.$eval('input', el => (el as HTMLInputElement).value)).toBe('')
    const click = await command('CLICK', { tabId, text: 'Save all' })
    expect(click.success).toBe(true); expect(click.verified).toBe(false)
    expect(await page.evaluate(() => document.body.dataset.clicked)).toBe('1')
  })

  it('pins cross-origin frame documents and rejects replacement document identity', async () => {
    const child = createServer((_req, res) => { res.setHeader('Content-Type', 'text/html'); res.end('<input placeholder="Frame field"><button onclick="document.body.dataset.clicked=1">Frame action</button>') })
    await new Promise<void>(r => child.listen(0, '127.0.0.1', r))
    const url = `http://127.0.0.1:${(child.address() as {port:number}).port}/`
    try {
      await page.goto(fixtureUrl)
      await page.setContent(`<input placeholder="Frame field"><iframe src="${url}"></iframe>`)
      await page.waitForFunction(() => document.querySelector('iframe')?.contentWindow !== null)
      const frame = await page.waitForFrame(frame => frame.url() === url)
      await frame.waitForSelector('input')
      const tabId = (await command('GET_TABS')).result.find((tab: any) => tab.url === fixtureUrl).id
      const frames = await command('GET_FRAMES', { tabId })
      const identity = frames.result.find((candidate: any) => candidate.url === url)
      expect(identity.documentId).toBeTruthy()
      const typed = await command('TYPE', { tabId, documentId: identity.documentId, placeholder: 'Frame field', text: 'Exact Ω' })
      expect(typed.verified, JSON.stringify(typed)).toBe(true)
      expect(await frame.$eval('input', el => (el as HTMLInputElement).value)).toBe('Exact Ω')
      expect(await page.$eval('input', el => (el as HTMLInputElement).value)).toBe('')
      await frame.goto(url)
      expect((await command('TYPE', { tabId, documentId: identity.documentId, placeholder: 'Frame field', text: 'STALE' })).success).toBe(false)
      expect(await frame.$eval('input', el => (el as HTMLInputElement).value)).toBe('')
    } finally {
      await page.goto(fixtureUrl); child.closeAllConnections(); await new Promise<void>(r => child.close(() => r()))
    }
  })

  it('independently verifies select and scroll effects including rejected outcomes', async () => {
    await page.goto(fixtureUrl)
    await page.setContent('<select aria-label="Choice" onchange="this.value=\'a\'"><option value="a">Alpha</option><option value="b">Beta</option></select><div style="height:5000px"></div>')
    const tabId = (await command('GET_TABS')).result.find((tab: any) => tab.url === fixtureUrl).id
    expect((await command('SELECT', { tabId, ariaLabel: 'Choice', value: 'b' })).verified).toBe(false)
    await page.$eval('select', el => el.removeAttribute('onchange'))
    expect((await command('SELECT', { tabId, ariaLabel: 'Choice', value: 'b' })).verified).toBe(true)
    expect(await page.$eval('select', el => (el as HTMLSelectElement).value)).toBe('b')
    expect((await command('SCROLL', { tabId, direction: 'down', amount: 500 })).verified).toBe(true)
    expect(await page.evaluate(() => window.scrollY)).toBe(500)
    expect((await command('SCROLL', { tabId, direction: 'up', amount: 500 })).verified).toBe(true)
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
    expect((await command('SCROLL', { tabId, direction: 'up', amount: 500 })).verified).toBe(false)
  })

  it('rejects a closed tab instead of acting on a different active tab', async () => {
    await page.goto(fixtureUrl)
    await page.setContent('<button onclick="document.body.dataset.wrong=1">Shared action</button>')
    const removed = await browser.newPage()
    await removed.goto(fixtureUrl + 'removed')
    const tabId = (await command('GET_TABS')).result.find((tab: any) => tab.url === fixtureUrl + 'removed').id
    await removed.close()
    expect((await command('CLICK', { tabId, text: 'Shared action' })).success).toBe(false)
    expect(await page.evaluate(() => document.body.dataset.wrong)).toBeUndefined()
  })

  it('creates and closes only an explicitly requested owned tab', async () => {
    const original = await command('GET_TABS')
    const created = await command('NAVIGATE', { newTab: true, url: fixtureUrl + 'owned' })
    expect(created.verified).toBe(true)
    const tabId = created.result.tabId
    const target = (await browser.pages()).find(candidate => candidate.url() === fixtureUrl + 'owned')!
    await target.setContent('<input id="fresh">')
    expect((await command('TYPE', { tabId, selector: '#fresh', text: 'KREO' })).verified).toBe(true)
    expect((await command('PRESS', { tabId, key: 'x' })).success).toBe(true)
    expect(await target.$eval('input', el => (el as HTMLInputElement).value)).toBe('KREOx')
    expect((await command('CLOSE_TAB', { tabId })).verified).toBe(true)
    const remaining = (await command('GET_TABS')).result
    for (const tab of original.result) expect(remaining.some((candidate: any) => candidate.id === tab.id)).toBe(true)
    expect((await command('CLOSE_TAB')).success).toBe(false)
  })

  it('requires real playhead advancement for extension playback verification', async () => {
    await page.goto(fixtureUrl)
    await page.setContent('<video muted></video><canvas width="32" height="32"></canvas>')
    await page.evaluate(async () => {
      const canvas = document.querySelector('canvas')!
      const stream = canvas.captureStream(20)
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' })
      const chunks: Blob[] = []
      recorder.ondataavailable = event => chunks.push(event.data)
      const stopped = new Promise<void>(r => { recorder.onstop = () => r() })
      const timer = setInterval(() => { const context = canvas.getContext('2d')!; context.fillStyle = Date.now() % 2 ? 'green' : 'blue'; context.fillRect(0, 0, 32, 32) }, 40)
      recorder.start(); await new Promise(r => setTimeout(r, 1600)); recorder.stop(); await stopped
      clearInterval(timer); stream.getTracks().forEach(track => track.stop())
      const video = document.querySelector('video')!
      video.src = URL.createObjectURL(new Blob(chunks, { type: 'video/webm' }))
      await new Promise<void>((r, j) => { video.onloadeddata = () => r(); video.onerror = () => j(new Error('Recorded media failed to decode')) })
    })
    const tabId = (await command('GET_TABS')).result.find((tab: any) => tab.url === fixtureUrl).id
    const result = await command('PLAY_MEDIA', { tabId })
    expect(result.verified).toBe(true)
    expect(result.result.timeAdvanced).toBe(true)
    expect(await page.$eval('video', el => el.currentTime)).toBeGreaterThan(0)
    await page.$eval('video', el => el.pause())
    await page.setContent('<video></video>')
    expect((await command('PLAY_MEDIA', { tabId })).verified).toBe(false)
  }, 10000)

  it('benchmarks actual extension typing with independent readback and browser resource metrics', async () => {
    await page.goto(fixtureUrl)
    await page.setContent('<input id="benchmark">')
    const tabId = (await command('GET_TABS')).result.find((tab: any) => tab.url === fixtureUrl).id
    const samples: number[] = []
    for (let index = 0; index < 30; index++) {
      const expected = `KREO measured ${index} Ω`
      const started = performance.now()
      expect((await command('TYPE', { tabId, selector: '#benchmark', text: expected })).verified).toBe(true)
      expect(await page.$eval('input', el => (el as HTMLInputElement).value)).toBe(expected)
      samples.push(performance.now() - started)
    }
    samples.sort((a, b) => a - b)
    await writeFile(resolve(`mock_data/phase2-extension-${process.env.KREO_BROWSER_TEST_EXECUTABLE?.includes('Chrome') ? 'chrome' : 'edge'}-baseline.json`), JSON.stringify({ scope: 'Actual extension WebSocket + Chrome APIs + independent DOM readback; owned profile', sampleCount: samples.length, p50Ms: samples[14], p95Ms: samples[28], p99Ms: samples[29], pageMetrics: await page.metrics(), llmCalls: 0, screenshots: 0 }, null, 2))
  })
})
