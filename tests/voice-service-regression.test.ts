import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { resolveObjectURL } from 'buffer'
import { runInNewContext } from 'vm'
let workletSource = ''
vi.mock('../src/renderer/src/config/AxiosInstance', () => ({ default: { get: vi.fn() } }))
let Service: typeof import('../src/renderer/src/services/Kreo-voice-ai').GeminiLiveService
const invoke = vi.fn(async (channel: string) => {
  if (channel === 'kreo-get-secure-gemini-key') return { key: 'test-key' }
  if (channel === 'fast-path-claim-check') return { claimed: true }
  if (channel === 'execution-route-and-run')
    return { handled: true, success: true, message: 'Opened' }
  return null
})
class Socket {
  static OPEN = 1
  static instances: Socket[] = []
  readyState = 1
  onopen: any
  onmessage: any
  onclose: any
  onerror: any
  send = vi.fn()
  close = vi.fn()
  constructor() {
    Socket.instances.push(this)
  }
}
const node = () => ({ connect: vi.fn(), disconnect: vi.fn(), fftSize: 0 })
class AudioContextMock {
  state = 'running'
  sampleRate = 16000
  currentTime = 0
  destination = {}
  audioWorklet = {
    addModule: vi.fn(async (url: string) => {
      workletSource = await resolveObjectURL(url)!.text()
    })
  }
  createAnalyser = node
  createMediaStreamSource = node
  close = vi.fn(async () => {})
}
describe('voice service lifecycle and latency', () => {
  beforeAll(async () => {
    const windowMock = Object.assign(new EventTarget(), {
      electron: { ipcRenderer: { invoke } },
      AudioContext: AudioContextMock,
      speechSynthesis: { cancel: vi.fn(), speak: vi.fn() }
    })
    vi.stubGlobal('window', windowMock)
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() })
    vi.stubGlobal('WebSocket', Socket)
    vi.stubGlobal(
      'AudioWorkletNode',
      class {
        port = { onmessage: null }
        disconnect = vi.fn()
      }
    )
    vi.stubGlobal('navigator', {
      mediaDevices: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: vi.fn() }] })) }
    })
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        constructor(public text: string) {}
      }
    )
    Service = (await import('../src/renderer/src/services/Kreo-voice-ai')).GeminiLiveService
  })
  afterAll(() => vi.unstubAllGlobals())

  it('shares a connection, waits for setup, and dispatches before model turn completion', async () => {
    invoke.mockClear()
    const service = new Service()
    const first = service.connect()
    expect(service.connect()).toBe(first)
    await vi.waitFor(() => expect(Socket.instances.length).toBeGreaterThan(0))
    const socket = Socket.instances.at(-1)!
    await socket.onopen()
    expect(service.isConnected).toBe(false)
    await socket.onmessage({ data: JSON.stringify({ setupComplete: {} }) })
    await first
    expect(service.isConnected).toBe(true)
    await socket.onmessage({
      data: JSON.stringify({
        serverContent: { inputTranscription: { text: 'open Notepad', finished: false } }
      })
    })
    expect(invoke.mock.calls.some(([channel]) => channel === 'execution-route-and-run')).toBe(false)
    await socket.onmessage({
      data: JSON.stringify({ serverContent: { inputTranscription: { finished: true } } })
    })
    expect(
      invoke.mock.calls.filter(([channel]) => channel === 'execution-route-and-run')
    ).toHaveLength(1)
    await socket.onmessage({ data: JSON.stringify({ serverContent: { turnComplete: true } }) })
    expect(
      invoke.mock.calls.filter(([channel]) => channel === 'execution-route-and-run')
    ).toHaveLength(1)
    service.disconnect()
    expect(service.isConnected).toBe(false)
    expect(socket.close).toHaveBeenCalled()
  })

  it('does not dispatch a partial legacy input while microphone speech continues', async () => {
    invoke.mockClear()
    const service = new Service()
    const before = Socket.instances.length
    const connecting = service.connect()
    await vi.waitFor(() => expect(Socket.instances.length).toBeGreaterThan(before))
    const socket = Socket.instances.at(-1)!
    await socket.onopen()
    await socket.onmessage({ data: JSON.stringify({ setupComplete: {} }) })
    await connecting
    try {
      ;(service as any).isSpeaking = true
      await socket.onmessage({ data: JSON.stringify({ serverContent: { inputTranscription: { text: 'open Calculator' } } }) })
      expect(invoke.mock.calls.filter(([channel]) => channel === 'execution-route-and-run')).toHaveLength(0)
      await socket.onmessage({ data: JSON.stringify({ serverContent: { turnComplete: true } }) })
      expect(invoke.mock.calls.filter(([channel]) => channel === 'execution-route-and-run')).toHaveLength(0)
      await socket.onmessage({ data: JSON.stringify({ serverContent: { inputTranscription: { text: ' and search for a formula' } } }) })
      expect(invoke.mock.calls.filter(([channel]) => channel === 'execution-route-and-run')).toHaveLength(0)
    } finally { service.disconnect() }
  })

  it('cancels a connect during optional context loading without opening a socket', async () => {
    const service = new Service()
    const before = Socket.instances.length
    const connecting = service.connect()
    service.disconnect()
    await expect(connecting).rejects.toThrow('VOICE_CONNECTION_CANCELLED')
    expect(Socket.instances).toHaveLength(before)
  })

  it('posts one transferable 4096-frame worklet batch per 32 audio render quanta', () => {
    let Processor: any
    const postMessage = vi.fn()
    runInNewContext(workletSource, {
      Float32Array,
      AudioWorkletProcessor: class {
        port = { postMessage }
      },
      registerProcessor: (_name: string, constructor: any) => {
        Processor = constructor
      }
    })
    const processor = new Processor()
    for (let i = 0; i < 31; i++) processor.process([[new Float32Array(128).fill(i)]])
    expect(postMessage).not.toHaveBeenCalled()
    processor.process([[new Float32Array(128).fill(31)]])
    expect(postMessage).toHaveBeenCalledOnce()
    const [samples, transfers] = postMessage.mock.calls[0]
    expect(samples).toHaveLength(4096)
    expect(samples[0]).toBe(0)
    expect(samples[4095]).toBe(31)
    expect(transfers[0]).toBe(samples.buffer)
  })

  it('buffers speech, preserves a short pause and explicitly flushes the end of speech', async () => {
    const service = new Service()
    const connecting = service.connect()
    const before = Socket.instances.length
    await vi.waitFor(() => expect(Socket.instances.length).toBeGreaterThan(before))
    const socket = Socket.instances.at(-1)!
    await socket.onopen()
    await socket.onmessage({ data: JSON.stringify({ setupComplete: {} }) })
    await connecting
    const microphone = (service as any).workletNode.port.onmessage
    socket.send.mockClear()
    const speech = () => microphone({ data: new Float32Array(4096).fill(0.02) })
    const silence = () => microphone({ data: new Float32Array(4096) })
    speech()
    const command = (service as any).currentCommandId
    silence()
    speech()
    expect((service as any).currentCommandId).toBe(command)
    silence()
    silence()
    const frames = socket.send.mock.calls.map(([message]) => JSON.parse(message))
    expect(frames.filter((frame) => frame.realtimeInput?.audioStreamEnd)).toHaveLength(1)
    const audio = frames.find((frame) => frame.realtimeInput?.audio)
    expect(Buffer.from(audio.realtimeInput.audio.data, 'base64')).toHaveLength(4096 * 2)
    ;(service as any).userInputBuffer = 'new interrupted command'
    await socket.onmessage({ data: JSON.stringify({ serverContent: { interrupted: true } }) })
    expect((service as any).userInputBuffer).toBe('new interrupted command')
    service.disconnect()
  })

  it('stops microphone tracks when permission resolves after disconnect', async () => {
    let grant!: (stream: unknown) => void
    const stop = vi.fn()
    vi.mocked(navigator.mediaDevices.getUserMedia).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          grant = resolve
        })
    )
    const service = new Service()
    ;(service as any).audioContext = new AudioContextMock()
    const microphone = service.startMicrophone()
    service.disconnect()
    grant({ getTracks: () => [{ stop }] })
    await microphone
    expect(stop).toHaveBeenCalledOnce()
    expect((service as any).mediaStream).toBeNull()
  })
})
