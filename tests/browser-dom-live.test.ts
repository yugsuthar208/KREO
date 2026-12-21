import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import puppeteer, { type Browser, type Page } from 'puppeteer'
import { existsSync, readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { browserActionEngine } from '../src/main/core/browser/BrowserActionEngine'
import { browserConnectionManager } from '../src/main/core/browser/BrowserConnectionManager'
import { userChromeBridge } from '../src/main/core/browser/UserChromeBridge'
import { createServer } from 'node:http'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

describe('real isolated Chrome DOM acceptance', () => {
  let browser: Browser
  let page: Page
  let profile: string
  beforeAll(async () => {
    profile = await mkdtemp(resolve('mock_data/kreo-dom-fixture-'))
    const executablePath = [process.env.KREO_BROWSER_TEST_EXECUTABLE, puppeteer.executablePath(), 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((candidate): candidate is string => !!candidate && existsSync(candidate))
    if (!executablePath) throw new Error('No installed browser available for real verification')
    browser = await puppeteer.launch({ executablePath, headless: true, userDataDir: profile, args: ['--autoplay-policy=no-user-gesture-required'] })
    page = await browser.newPage()
    vi.spyOn(userChromeBridge, 'getMode').mockReturnValue('KREO_ISOLATED')
    vi.spyOn(browserConnectionManager, 'ensureConnected').mockResolvedValue(page)
    vi.spyOn(browserConnectionManager, 'getActivePage').mockReturnValue(page)
  }, 20000)
  afterAll(async () => {
    vi.restoreAllMocks()
    await browser?.close()
    if (profile) await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }, 30000)
  beforeEach(async () => {
    await page.evaluate(() => { delete (window as any).fixtureClicks; delete (window as any).replacementClicked })
  })

  it('does not verify a no-op click', async () => {
    await page.setContent('<button id="noop">No effect</button>')
    await browserActionEngine.getState(true)
    const result = await browserActionEngine.click('No effect')
    expect(result.success).toBe(true)
    expect(result.verified).toBe(false)
  })

  it('preserves active tab identity when a background tab loads or closes', async () => {
    const manager = browserConnectionManager as any
    const savedPage = manager.activePage
    const background = await browser.newPage()
    try {
      manager.activePage = page
      manager.attachPageListeners(background)
      const generation = browserConnectionManager.getGeneration()
      await background.goto('data:text/html,<title>Background</title>')
      expect(browserConnectionManager.getGeneration()).toBe(generation)
      await background.close()
      expect(manager.activePage).toBe(page)
      expect(browserConnectionManager.getGeneration()).toBe(generation)
    } finally {
      manager.activePage = savedPage
      if (!background.isClosed()) await background.close()
    }
  })

  it('runs extension DOM functions against real ambiguous, rejecting and scrolling pages', async () => {
    let debuggerSession: any
    // Only the Chrome API transport is substituted; injected functions execute in the real browser.
    const handler = runInNewContext(readFileSync(resolve('chrome-extension/background.js'), 'utf8') + '\nhandleBridgeRequest', {
      console: { log() {}, warn() {}, error() {} }, setTimeout() {}, clearTimeout() {},
      WebSocket: class { constructor() { throw new Error('Fixture owns no user transport') } },
      chrome: {
        runtime: { connectNative() { throw new Error('Fixture owns no native transport') } },
        storage: { local: { set() {} } },
        tabs: {}, debugger: {
          attach: async () => { debuggerSession = await page.createCDPSession() },
          detach: async () => { await debuggerSession.detach() },
          sendCommand: async (_target: unknown, method: any, params: any) => debuggerSession.send(method, params)
        },
        scripting: { executeScript: async ({ func, args = [] }: any) => [{ result: await page.evaluate(`(${func.toString()})(...${JSON.stringify(args)})`) }] }
      }
    })
    const run = async (request: object) => {
      let reply: any
      await handler({ tabId: 1, ...request }, (value: any) => { reply = value })
      return reply
    }
    await page.setContent('<button onclick="window.fixtureClicks=1">Save</button><button onclick="window.fixtureClicks=2">Save</button>')
    expect((await run({ type: 'CLICK', text: 'Save' })).success).toBe(false)
    expect(await page.evaluate(() => (window as any).fixtureClicks)).toBeUndefined()
    expect((await run({ type: 'CLICK', text: 'Sav' })).success).toBe(false)
    await page.setContent('<input oninput="this.value=\'Rejected\'">')
    expect((await run({ type: 'TYPE', selector: 'input', text: 'Exact' })).verified).toBe(false)
    expect(await page.$eval('input', el => (el as HTMLInputElement).value)).toBe('Rejected')
    await page.setContent('<div style="height:5000px">Scroll</div>')
    await page.evaluate(() => window.scrollTo(0, 800))
    const result = await run({ type: 'SCROLL', direction: 'up', amount: 200 })
    expect(result.verified).toBe(true)
    expect(await page.evaluate(() => window.scrollY)).toBe(600)
    await page.setContent('<select aria-label="Choice"><option value="a">Alpha</option><option value="b">Beta</option></select>')
    expect((await run({ type: 'SELECT', ariaLabel: 'Choice', value: 'b' })).verified).toBe(true)
    expect(await page.$eval('select', el => (el as HTMLSelectElement).value)).toBe('b')
    await page.setContent('<select onchange="this.value=\'a\'"><option value="a">Alpha</option><option value="b">Beta</option></select>')
    expect((await run({ type: 'SELECT', selector: 'select', value: 'b' })).verified).toBe(false)
    await page.setContent('<input>')
    await page.focus('input')
    const press = await run({ type: 'PRESS', key: 'x' })
    expect(press.success).toBe(true)
    expect(press.verified).toBe(false)
    expect(await page.$eval('input', el => (el as HTMLInputElement).value)).toBe('x')
  })

  it('grounds compound CSS selectors and exact names without fuzzy substitution', async () => {
    await page.setContent('<section><button class="primary" data-action="save">Save all</button><button>Save</button><input name="subject" placeholder="Subject line"></section>')
    await browserActionEngine.getState(true)
    expect((await browserActionEngine.findElement({ selector: 'section > button.primary[data-action="save"]' }))?.text).toBe('Save all')
    expect((await browserActionEngine.findElement({ name: 'subject' }))?.placeholder).toBe('Subject line')
    expect(await browserActionEngine.findElement({ text: 'Sav' })).toBeNull()
    expect(await browserActionEngine.findElement({ placeholder: 'Subject' })).toBeNull()
    await expect(browserActionEngine.findElement({ selector: 'button' })).rejects.toThrow('ELEMENT_AMBIGUOUS')
  })

  it('targets a frame explicitly and rejects its replaced document', async () => {
    await page.setContent('<button>Frame action</button><iframe srcdoc="<button onclick=\'document.body.dataset.done=1\'>Frame action</button><input name=\'field\'>"></iframe>')
    const state = await browserActionEngine.getState(true)
    const inside = state.elements.find(element => element.text === 'Frame action' && (element as any).frameId !== 'main')!
    expect(inside).toBeDefined()
    await expect(browserActionEngine.findElement({ text: 'Frame action' })).rejects.toThrow('ELEMENT_AMBIGUOUS')
    expect((await browserActionEngine.click(inside)).success).toBe(true)
    const frame = page.frames().find(candidate => candidate !== page.mainFrame())!
    expect(await frame.evaluate(() => document.body.dataset.done)).toBe('1')
    const field = (await browserActionEngine.getState(true)).elements.find(element => (element as any).name === 'field')!
    await frame.setContent('<input name="field">')
    expect((await browserActionEngine.type(field, 'WRONG DOCUMENT')).success).toBe(false)
    expect(await frame.$eval('input', el => (el as HTMLInputElement).value)).toBe('')
  })

  it('bounds a hung verifier and never repeats a click', async () => {
    await page.setContent('<button onclick="window.fixtureClicks=(window.fixtureClicks||0)+1">Timeout</button>')
    await browserActionEngine.getState(true)
    const start = performance.now()
    const result = await browserActionEngine.click('Timeout', () => new Promise<boolean>(() => {}))
    expect(result.verified).toBe(false)
    expect(performance.now() - start).toBeLessThan(1800)
    expect(await page.evaluate(() => (window as any).fixtureClicks)).toBe(1)
  })

  it('waits for an asynchronous keyboard business effect', async () => {
    await page.setContent('<input onkeydown="if(event.key===\'Enter\')setTimeout(()=>document.querySelector(\'output\').textContent=\'Submitted\',120)"><output></output>')
    await page.focus('input')
    expect((await browserActionEngine.press('Enter', async () => await page.$eval('output', el => el.textContent) === 'Submitted')).verified).toBe(true)
  })

  it('waits for an asynchronous click effect without repeating the mutation', async () => {
    await page.setContent('<button onclick="window.asyncClickCount=(window.asyncClickCount||0)+1;setTimeout(()=>document.querySelector(\'output\').textContent=\'Saved\',160)">Save later</button><output></output>')
    await browserActionEngine.getState(true)
    const started = performance.now()
    const result = await browserActionEngine.click('Save later', async () =>
      await page.$eval('output', element => element.textContent) === 'Saved')
    expect(result.verified).toBe(true)
    expect(await page.evaluate(() => (window as any).asyncClickCount)).toBe(1)
    expect(performance.now() - started).toBeGreaterThanOrEqual(150)
  })

  it('rejects a stale generation rather than clicking a replacement with matching text', async () => {
    await page.setContent('<button>Original target</button>')
    const original = (await browserActionEngine.getState(true)).elements.find(element => element.text === 'Original target')!
    browserConnectionManager.bumpGeneration()
    await page.setContent('<button onclick="window.replacementClicked=true">Original target</button>')
    expect((await browserActionEngine.click(original)).success).toBe(false)
    expect(await page.evaluate(() => (window as any).replacementClicked)).toBeUndefined()
  })

  it('rejects a removed input reference even when replacement observations reuse its position', async () => {
    await page.setContent('<input placeholder="Original field">')
    const original = (await browserActionEngine.getState(true)).elements.find(element => element.placeholder === 'Original field')!
    await page.setContent('<input placeholder="Replacement field">')
    await browserActionEngine.getState(true)
    expect((await browserActionEngine.type(original, 'MUST NOT WRITE')).success).toBe(false)
    expect(await page.$eval('input', element => (element as HTMLInputElement).value)).toBe('')
  })

  it('rejects cloned DOM references before dispatching a click', async () => {
    await page.setContent('<button onclick="window.fixtureClicks=(window.fixtureClicks||0)+1">Clone target</button>')
    const original = (await browserActionEngine.getState(true)).elements.find(element => element.text === 'Clone target')!
    await page.evaluate(() => { const button = document.querySelector('button')!; button.after(button.cloneNode(true)) })
    expect((await browserActionEngine.click(original)).success).toBe(false)
    expect(await page.evaluate(() => (window as any).fixtureClicks)).toBeUndefined()
  })

  it('detects application code rejecting typed text', async () => {
    await page.setContent('<input id="reject" placeholder="Rejected field" oninput="this.value = \'REJECTED\'">')
    await browserActionEngine.getState(true)
    const result = await browserActionEngine.type({ placeholder: 'Rejected field' }, 'EXACT')
    expect(await page.$eval('#reject', element => (element as HTMLInputElement).value)).toBe('REJECTED')
    expect(result.verified).toBe(false)
  })

  it('types and independently verifies exact text in an idless field', async () => {
    await page.setContent('<input placeholder="Exact field">')
    await browserActionEngine.getState(true)
    const start = performance.now()
    const result = await browserActionEngine.type({ placeholder: 'Exact field' }, 'KREO exact: Ω & 123')
    expect(result.verified).toBe(true)
    expect(await page.$eval('input', element => (element as HTMLInputElement).value)).toBe('KREO exact: Ω & 123')
    await writeFile(resolve('mock_data/browser-dom-baseline.json'), JSON.stringify({
      scope: 'Real isolated headless browser, fixture input and independent value readback',
      exactTypeAndReadbackMs: performance.now() - start, pageMetrics: await page.metrics(), llmCalls: 0, screenshots: 0
    }, null, 2))
  })

  it('rejects an ambiguous target before clicking either button', async () => {
    await page.setContent('<button onclick="window.fixtureClicks = 1">Send</button><button onclick="window.fixtureClicks = 2">Send</button>')
    await browserActionEngine.getState(true)
    const result = await browserActionEngine.click('Send')
    expect(result.failureReason).toBe('ELEMENT_AMBIGUOUS')
    expect(await page.evaluate(() => (window as any).fixtureClicks)).toBeUndefined()
  })

  it('verifies an explicit click postcondition through independent DOM readback', async () => {
    await page.setContent('<button id="increment" onclick="document.getElementById(\'counter\').textContent = \'1\'">Increment</button><output id="counter">0</output>')
    await browserActionEngine.getState(true)
    const result = await browserActionEngine.click('Increment', async () => {
      return await page.$eval('#counter', element => element.textContent) === '1'
    })
    expect(result.verified).toBe(true)
  })

  it('does not count a stationary paused video as verified playback', async () => {
    await page.setContent('<video></video>')
    await page.evaluate(() => { document.querySelector('video')!.currentTime = 10 })
    expect(await page.evaluate(() => document.querySelector('video')!.paused)).toBe(true)
    await browserActionEngine.getState(true)
    const result = await browserActionEngine.playMedia()
    expect(result.verified).toBe(false)
  }, 10000)

  it('verifies genuinely advancing decoded media', async () => {
    await page.setContent('<video muted playsinline></video><canvas width="32" height="32"></canvas>')
    await page.evaluate(async () => {
      const canvas = document.querySelector('canvas')!
      const context = canvas.getContext('2d')!
      context.fillStyle = 'red'
      context.fillRect(0, 0, 32, 32)
      const stream = canvas.captureStream(25)
      ;(window as any).__videoStream = stream
      let count = 0
      ;(window as any).__videoTimer = setInterval(() => {
        context.fillStyle = ++count % 2 ? 'green' : 'blue'
        context.fillRect(0, 0, 32, 32)
      }, 40)
      const video = document.querySelector('video')!
      video.muted = true
      video.playsInline = true
      video.srcObject = stream
      await video.play()
    })
    const result = await browserActionEngine.playMedia()
    expect(result.verified).toBe(true)
    const first = await page.$eval('video', el => el.currentTime)
    await new Promise(r => setTimeout(r, 100))
    expect(await page.$eval('video', el => el.currentTime)).toBeGreaterThan(first)
    await page.evaluate(() => {
      clearInterval((window as any).__videoTimer)
      ;(window as any).__videoStream?.getTracks().forEach((t: any) => t.stop())
      const v = document.querySelector('video')
      if (v) {
        v.pause()
        v.srcObject = null
      }
    })
  })

  it('updates real React controlled state and waits for its asynchronous effect', async () => {
    await page.goto('about:blank')
    const entry = resolve(profile, 'react-fixture.js')
    const source = `import React from 'react'; import {createRoot} from 'react-dom/client';
      function Fixture(){const [text,setText]=React.useState('');const [done,setDone]=React.useState('');
      return React.createElement('section',null,React.createElement('input',{placeholder:'Controlled field',value:text,onChange:e=>setText(e.target.value)}),
      React.createElement('output',{id:'state'},text),React.createElement('button',{onClick:()=>setTimeout(()=>setDone(text),120)},'Commit controlled'),React.createElement('output',{id:'done'},done));}
      createRoot(document.getElementById('root')).render(React.createElement(Fixture));`
    await writeFile(entry, source)
    const output = resolve(profile, 'react-bundle.js')
    await promisify(execFile)(process.execPath, ['-e', `Promise.all([import('vite'),import('node:fs/promises')]).then(async ([v,fs])=>{const r=await v.build({configFile:false,logLevel:'silent',define:{'process.env.NODE_ENV':JSON.stringify('production')},build:{write:false,lib:{entry:${JSON.stringify(entry)},name:'KreoFixture',formats:['iife']}}});await fs.writeFile(${JSON.stringify(output)},(Array.isArray(r)?r[0]:r).output.find(x=>x.type==='chunk').code)})`], { timeout: 15000 })
    const bundle = readFileSync(output, 'utf8')
    await page.setContent('<div id="root"></div>')
    await page.addScriptTag({ content: bundle })
    await page.waitForSelector('input', { timeout: 3000 })
    const typeRes = await browserActionEngine.type({ placeholder: 'Controlled field' }, 'Exact React Ω')
    expect(typeRes.verified).toBe(true)
    expect(await page.$eval('#state', el => el.textContent)).toBe('Exact React Ω')
    expect((await browserActionEngine.click('Commit controlled', async () => await page.$eval('#done', el => el.textContent) === 'Exact React Ω')).verified).toBe(true)
  }, 20000)

  it('targets a real cross-origin iframe without substituting the main document', async () => {
    const child = createServer((_req, res) => res.end('<button onclick="document.body.dataset.done=1">Cross origin</button><input name="cross">'))
    const parent = createServer((_req, res) => res.end(`<button>Cross origin</button><iframe src="http://127.0.0.1:${(child.address() as any).port}/"></iframe>`))
    try {
      await new Promise<void>(r => child.listen(0, '127.0.0.1', r))
      await new Promise<void>(r => parent.listen(0, '127.0.0.1', r))
      await page.goto(`http://127.0.0.1:${(parent.address() as any).port}/`)
      const state = await browserActionEngine.getState(true)
      const target = state.elements.find(el => el.text === 'Cross origin' && el.frameId !== 'main')!
      expect(target).toBeDefined()
      expect((await browserActionEngine.click(target)).success).toBe(true)
      const frame = page.frames().find(frame => frame !== page.mainFrame())!
      expect(await frame.evaluate(() => document.body.dataset.done)).toBe('1')
      expect((await browserActionEngine.type({ name: 'cross', frameId: target.frameId }, 'Frame exact Ω')).verified).toBe(true)
      expect(await frame.$eval('input', el => (el as HTMLInputElement).value)).toBe('Frame exact Ω')
    } finally {
      await page.goto('about:blank')
      for (const server of [parent, child]) { server.closeAllConnections(); await new Promise<void>(r => server.close(() => r())) }
    }
  })

  it('does not verify a scroll when scrolling is blocked', async () => {
    await page.setContent('<style>html,body {margin:0;height:100%;overflow:hidden}</style><div>Fixed view</div>')
    expect((await browserActionEngine.scroll('down')).verified).toBe(false)
  })

  it('verifies actual scroll position and the top boundary', async () => {
    await page.setContent('<div style="height:5000px">Scrollable view</div>')
    expect((await browserActionEngine.scroll('down', 500)).verified).toBe(true)
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
    expect((await browserActionEngine.scroll('top')).verified).toBe(true)
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
  })

  it('rejects an application reverting selection and accepts an exact idless option', async () => {
    await page.setContent('<select aria-label="Fixture choice" onchange="this.value=\'a\'"><option value="a">Alpha</option><option value="b">Beta</option></select>')
    await browserActionEngine.getState(true)
    expect((await browserActionEngine.select({ ariaLabel: 'Fixture choice' }, 'b')).verified).toBe(false)
    await page.setContent('<select aria-label="Fixture choice"><option value="a">Alpha</option><option value="b">Beta</option></select>')
    await browserActionEngine.getState(true)
    expect((await browserActionEngine.select({ ariaLabel: 'Fixture choice' }, 'b')).verified).toBe(true)
    expect(await page.$eval('select', element => (element as HTMLSelectElement).value)).toBe('b')
  })

  it('requires an explicit business postcondition for a key press', async () => {
    await page.setContent('<input id="keyfield">')
    await page.focus('#keyfield')
    expect((await browserActionEngine.press('a')).verified).toBe(false)
    expect((await browserActionEngine.press('b', async () => await page.$eval('#keyfield', element => (element as HTMLInputElement).value) === 'ab')).verified).toBe(true)
  })
})

