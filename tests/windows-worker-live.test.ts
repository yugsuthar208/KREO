import { afterEach, describe, expect, it, vi } from 'vitest'
import { spawn, ChildProcess } from 'node:child_process'
import { connect, Socket } from 'node:net'
import { randomBytes } from 'node:crypto'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { writeFile } from 'node:fs/promises'
import { NativeWindowsWorkerClient } from '../src/main/core/screen/NativeWindowsWorkerClient'
import { WindowsUIAProvider } from '../src/main/core/screen/WindowsUIAProvider'
import { nativeUIAccessibilityBridge } from '../src/main/core/hci/vision/NativeUIAccessibilityBridge'

// Real native integration. Build native/Kreo.WindowsWorker before running.
describe('Windows worker real UIA and named pipe integration', () => {
  const children: ChildProcess[] = []
  let socket: Socket | undefined
  afterEach(() => { socket?.destroy(); children.forEach(child => child.kill()) })

  it('authenticates, inspects the exact fixture, invokes and reads back its changed state', async () => {
    const publishedExe = resolve('resources/windows-worker/Kreo.WindowsWorker.exe')
    const fallbackExe = resolve('native/Kreo.WindowsWorker/bin/Release/net10.0-windows/Kreo.WindowsWorker.exe')
    const exe = process.env.KREO_WORKER_TEST_EXECUTABLE || (require('node:fs').existsSync(publishedExe) ? publishedExe : fallbackExe)
    const runtime = (process.env.KREO_WORKER_TEST_EXECUTABLE || exe === publishedExe) ? undefined : resolve('.tools/dotnet')
    const token = randomBytes(32).toString('hex')
    const launch = (args: string[], env = process.env, executable = exe): Promise<Record<string, any>> => new Promise((resolveReady, reject) => {
      const child = spawn(executable, args, { env: { ...env, ...(runtime ? { DOTNET_ROOT: runtime } : {}) }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
      children.push(child)
      child.stderr!.on('data', chunk => process.stderr.write(chunk))
      const timer = setTimeout(() => reject(new Error('Native readiness deadline exceeded')), 10000)
      child.once('error', err => { clearTimeout(timer); reject(err) })
      child.once('exit', code => { clearTimeout(timer); reject(new Error(`Native exited before readiness: ${code}`)) })
      createInterface({ input: child.stdout! }).once('line', line => {
        clearTimeout(timer)
        try { resolveReady(JSON.parse(line)) } catch (err) { reject(err) }
      })
    })
    const fixture = await launch(['--fixture'])
    const ready = await launch([], { ...process.env, KREO_WORKER_TOKEN: token })
    socket = connect(`\\\\.\\pipe\\${ready.pipe}`)
    await new Promise<void>((resolveConnected, reject) => { socket!.once('connect', resolveConnected); socket!.once('error', reject) })
    const lines = createInterface({ input: socket })
    let sequence = 0
    const request = (operation: string, args: Record<string, unknown> = {}, credential = token): Promise<any> => new Promise((resolveResult, reject) => {
      const id = String(++sequence)
      const timer = setTimeout(() => reject(new Error(`Native ${operation} deadline exceeded`)), 5000)
      lines.once('line', line => {
        clearTimeout(timer)
        try { const response = JSON.parse(line); expect(response.id).toBe(id); resolveResult(response) } catch (err) { reject(err) }
      })
      socket!.write(JSON.stringify({ id, token: credential, operation, ...args }) + '\n')
    })
    expect((await request('health', {}, 'invalid')).error).toBe('UNAUTHORIZED')
    const health = await request('health')
    expect(health.data.apartment).toBe('MTA')
    const target = { hwnd: fixture.hwnd, pid: fixture.pid }
    const before = await request('inspect', target)
    expect(before.success, JSON.stringify(before)).toBe(true)
    expect(before.data.elements.some((element: any) => element.automationId === 'KreoFixtureState' && element.value === '0')).toBe(true)
    expect((await request('inspect', { ...target, pid: 1 })).error).toBe('TARGET_MISMATCH')
    const identity = (automationId: string, snapshot = before) => snapshot.data.elements.find((element: any) => element.automationId === automationId).identity
    expect((await request('invoke', { ...target, automationId: 'KreoFixtureIncrement', identity: 'stale' })).error).toBe('STALE_ELEMENT_IDENTITY')
    const invoked = await request('invoke', { ...target, automationId: 'KreoFixtureIncrement', identity: identity('KreoFixtureIncrement') })
    expect(invoked.success).toBe(true)
    expect(invoked.verified).toBe(false)
    const after = await request('inspect', target)
    expect(after.data.elements.some((element: any) => element.automationId === 'KreoFixtureState' && element.value === '1')).toBe(true)
    const editable = { ...target, automationId: 'KreoFixtureEditable', identity: identity('KreoFixtureEditable', after) }
    const set = await request('setValue', { ...editable, value: 'KREO native Ω 123' })
    expect(set.success, JSON.stringify(set)).toBe(true)
    expect(set.verified).toBe(false)
    expect((await request('getValue', editable)).data.value).toBe('KREO native Ω 123')
    expect((await request('setValue', { ...target, automationId: 'KreoFixtureState', identity: identity('KreoFixtureState', after), value: 'bad' })).error).toBe('VALUE_NOT_WRITABLE')
    expect((await request('getValue', { ...target, automationId: 'KreoFixtureState', identity: identity('KreoFixtureState', after) })).data.value).toBe('1')
    const samples: number[] = []
    for (let i = 0; i < 30; i++) {
      const start = performance.now()
      expect((await request('inspect', target)).success).toBe(true)
      samples.push(performance.now() - start)
    }
    samples.sort((a, b) => a - b)
    const finalHealth = await request('health')
    expect(finalHealth.data.pid).toBe(health.data.pid)
    await writeFile(resolve('mock_data/windows-worker-baseline.json'), JSON.stringify({
      scope: 'Real named pipe + UIA3; own Windows Forms fixture; 30 warm inspections',
      pid: health.data.pid, p50Ms: samples[14], p95Ms: samples[28], p99Ms: samples[29],
      worker: finalHealth.data, llmCalls: 0, screenshots: 0,
      verification: 'InvokePattern/readback 0 -> 1; identity-gated editable value and read-only rejection'
    }, null, 2))
    lines.close()
    const client = new NativeWindowsWorkerClient(exe, runtime)
    try {
      expect((await client.request('health')).data.apartment).toBe('MTA')
      const inspected = await client.request('inspect', target)
      expect(inspected.success).toBe(true)
      expect(inspected.data.root.pid).toBe(fixture.pid)
      expect(inspected.data.elements.some((element: any) => element.automationId === 'KreoFixtureState' && element.value === '1')).toBe(true)
      const nativeTarget = { ...target, automationId: 'KreoFixtureEditable', identity: inspected.data.elements.find((element: any) => element.automationId === 'KreoFixtureEditable').identity }
      expect((await client.request('focus', nativeTarget)).success).toBe(true)
      expect((await client.request('getState', nativeTarget)).data.focused).toBe(true)
      expect((await client.request('watch', { ...target, identity: inspected.data.elements[0].identity })).success).toBe(true)
      await client.request('getEvents')
      expect((await client.request('setValue', { ...nativeTarget, value: 'actual event change' })).success).toBe(true)
      await vi.waitFor(async () => expect((await client.request('getEvents')).data.changed).toBe(true), { timeout: 2500 })
      const provider = WindowsUIAProvider.getInstance()
      const priorWorker = (provider as any).nativeWorker
      ;(provider as any).nativeWorker = client
      const activeWindow = vi.spyOn(provider, 'getActiveWindow').mockReturnValue({ ...target, title: 'Owned fixture', processName: 'Kreo.WindowsWorker' } as never)
      try {
        const written = await provider.setElementValue(nativeTarget, 'production provider readback Ω')
        expect(written.verified).toBe(true)
        expect((await client.request('getValue', nativeTarget)).data.value).toBe('production provider readback Ω')
        const observation = await nativeUIAccessibilityBridge.getActiveWindowUITree(true)
        expect(observation?.windowIdentity).toBeTruthy()
        expect(observation?.children.some(element => element.value === 'production provider readback Ω')).toBe(true)
        const productionGeneration = provider.getGeneration()
        expect((await client.request('setValue', { ...nativeTarget, value: 'event timer invalidation' })).success).toBe(true)
        await vi.waitFor(() => expect(provider.getGeneration()).toBeGreaterThan(productionGeneration), { timeout: 2500 })
        const selector = (automationId: string) => ({ ...target, automationId,
          identity: inspected.data.elements.find((element: any) => element.automationId === automationId).identity })
        expect((await provider.performSemanticAction(nativeTarget, 'focus')).verified).toBe(true)
        expect((await provider.performSemanticAction(selector('KreoFixtureToggle'), 'toggle', 'On')).verified).toBe(true)
        expect((await provider.performSemanticAction(selector('KreoFixtureToggle'), 'toggle', 'Off')).verified).toBe(true)
        expect((await provider.performSemanticAction(selector('KreoFixtureSelect'), 'select')).verified).toBe(true)
        expect((await provider.performSemanticAction(selector('KreoFixtureExpand'), 'expand')).verified).toBe(true)
        expect((await provider.performSemanticAction(selector('KreoFixtureExpand'), 'collapse')).verified).toBe(true)
      } finally { activeWindow.mockRestore(); provider.invalidate(); (provider as any).nativeWorker = priorWorker }
      const staleField = { ...nativeTarget }
      const recreation = { ...target, automationId: 'KreoFixtureRecreate', identity: inspected.data.elements.find((element: any) => element.automationId === 'KreoFixtureRecreate').identity }
      expect((await client.request('invoke', recreation)).success).toBe(true)
      await vi.waitFor(async () => {
        const snapshot = await client.request('inspect', target)
        expect(snapshot.data.elements.find((element: any) => element.automationId === 'KreoFixtureEditable').value).toBe('replacement')
      })
      expect((await client.request('setValue', { ...staleField, value: 'stale write' })).success).toBe(false)
      const originalPid = (await client.request('health')).data.pid
      const interrupted = client.request('inspect', target)
      await Promise.resolve()
      await Promise.resolve()
      client.stop()
      expect((await interrupted).status).toBe('unknown')
      const restarted = await client.request('health')
      expect(restarted.success, JSON.stringify(restarted)).toBe(true)
      expect(restarted.data.pid).not.toBe(originalPid)
      const recoveredInspection = await client.request('inspect', target)
      expect(recoveredInspection.success, JSON.stringify(recoveredInspection)).toBe(true)
      expect((await client.request('invoke', recreation)).error).toBe('STALE_ELEMENT_IDENTITY')
      const currentField = recoveredInspection.data.elements.find((element: any) => element.automationId === 'KreoFixtureEditable')
      const currentWindowAction = recoveredInspection.data.elements.find((element: any) => element.automationId === 'KreoFixtureRecreateWindow')
      const fixtureLines = createInterface({ input: children[0].stdout! })
      const newWindow = new Promise<any>((resolveWindow, reject) => {
        const timer = setTimeout(() => reject(new Error('Owned window recreation deadline')), 5000)
        fixtureLines.once('line', line => { clearTimeout(timer); resolveWindow(JSON.parse(line)) })
      })
      const recreated = await client.request('invoke', { ...target, automationId: 'KreoFixtureRecreateWindow', identity: currentWindowAction.identity })
      expect(recreated.success, JSON.stringify(recreated)).toBe(true)
      const replacementWindow = await newWindow
      fixtureLines.close()
      const newTarget = { hwnd: replacementWindow.hwnd, pid: replacementWindow.pid }
      const newSnapshot = await client.request('inspect', newTarget)
      expect(newSnapshot.success, JSON.stringify(newSnapshot)).toBe(true)
      expect(newSnapshot.data.elements[0].identity).not.toBe(recoveredInspection.data.elements[0].identity)
      expect((await client.request('setValue', { ...newTarget, automationId: 'KreoFixtureEditable', identity: currentField.identity, value: 'stale window write' })).error).toBe('STALE_ELEMENT_IDENTITY')
      await writeFile(resolve('mock_data/windows-worker-identity.json'), JSON.stringify({ oldHwnd: target.hwnd,
        newHwnd: newTarget.hwnd, actualHwndReuseObserved: target.hwnd === newTarget.hwnd,
        destroyedElementRejected: true, retiredWorkerIdentityRejected: true, recreatedWindowIdentityRejected: true }))
      const slow = newSnapshot.data.elements.find((element: any) => element.automationId === 'KreoFixtureSlow')
      expect(slow?.identity).toBeTruthy()
      const oldState = newSnapshot.data.elements.find((element: any) => element.automationId === 'KreoFixtureState').value
      const priorDeadline = (client as any).deadlineMs
      ;(client as any).deadlineMs = 800
      try {
        const timedOut = await client.request('invoke', { ...newTarget, automationId: 'KreoFixtureSlow', identity: slow.identity })
        expect(timedOut.status).toBe('unknown')
        expect(timedOut.error).toBe('WORKER_DEADLINE')
      } finally {
        ;(client as any).deadlineMs = priorDeadline
      }
      await vi.waitFor(async () => {
        const snapshot = await client.request('inspect', newTarget)
        expect(snapshot.success, JSON.stringify(snapshot)).toBe(true)
        expect(snapshot.data.elements.find((element: any) => element.automationId === 'KreoFixtureState').value).toBe(String(Number(oldState) + 1))
      }, { timeout: 5000 })
    } finally { client.stop() }
  }, 90000)
})
