import { useState, useEffect, useRef } from 'react'
import MiniOverlay from './components/MiniOverlay'
import { kreoService } from './services/Kreo-voice-ai'
import { getScreenSourceId } from './hooks/CaptureDesktop'
import KREO from './UI/KREO'
import TerminalOverlay from './components/TerminalOverlay'
import LeafletMapWidget from './Widgets/MapView'
import ImageWidget from './Widgets/ImageWidget'
import EmailWidget from './Widgets/EmailWidget'
import WeatherWidget from './Widgets/WeatherWidget'
import StockWidget from './Widgets/StockWidget'
import LiveCodingWidget from './Widgets/LiveCodingWidget'
import WormholeWidget from './Widgets/WormholeWidget'
import OracleWidget from './Widgets/RagOrcaleWidget'
import ResearchWidget from './Widgets/DeepResearch'
import SemanticWidget from './Widgets/SematicSearch'
import SmartDropZonesWidget from './Widgets/SmartZoneWidget'
import TitleBar from './components/Titlebar'
import WidgetOverlayLayer from './components/WidgetOverlayLayer'

export type VisionMode = 'camera' | 'screen' | 'none'

const IndexRoot = () => {
  const [isOverlay, setIsOverlay] = useState(false)

  const [isSystemActive, setIsSystemActive] = useState(false)
  const [isMicMuted, setIsMicMuted] = useState(true)

  const [isVideoOn, setIsVideoOn] = useState(false)
  const [visionMode, setVisionMode] = useState<VisionMode>('none')

  const processingVideoRef = useRef<HTMLVideoElement>(document.createElement('video'))
  const activeStreamRef = useRef<MediaStream | null>(null)
  const aiIntervalRef = useRef<NodeJS.Timeout | null>(null)

  const [apiError, setApiError] = useState<string | null>(null)

  useEffect(() => {
    window.electron.ipcRenderer.on('overlay-mode', (_e, mode) => setIsOverlay(mode))
    
    const handleApiError = (event: any) => {
      console.error('[KREO API ERROR LISTENER]', event.detail)
      setApiError(JSON.stringify(event.detail, null, 2))
    }

    const handleDisconnect = () => {
      console.log('[KREO] Disconnect event received. Resetting active state.')
      setIsSystemActive(false)
      setIsMicMuted(true)
    }

    window.addEventListener('kreo-api-error', handleApiError)
    window.addEventListener('kreo-disconnect', handleDisconnect)

    // Auto-connect KREO Neural OS voice uplink on startup
    console.log('[KREO] ⚡ Auto-initializing Neural OS voice uplink on boot...')
    setIsSystemActive(true)
    setIsMicMuted(false)
    lastPowerClickAtRef.current = Date.now()
    kreoService.connect().catch((err) => {
      console.error('[KREO] Auto-start connection failed:', err)
      setIsSystemActive(false)
      setIsMicMuted(true)
    })
    
    return () => {
      window.electron.ipcRenderer.removeAllListeners('overlay-mode')
      window.removeEventListener('kreo-api-error', handleApiError)
      window.removeEventListener('kreo-disconnect', handleDisconnect)
    }
  }, [])

  const lastPowerClickAtRef = useRef<number>(0)

  useEffect(() => {
    const graceMs = 25000
    const watchdog = setInterval(() => {
      const msSincePower = Date.now() - lastPowerClickAtRef.current
      const isStillConnecting = (kreoService as any).isConnecting === true
      const isAutoReconnecting = (kreoService as any).isReconnecting === true
      const shouldFailFast = isSystemActive && !kreoService.isConnected && !isStillConnecting && !isAutoReconnecting && msSincePower > graceMs

      if (shouldFailFast) {
        console.error(
          '[KREO] Watchdog disabling system: not connected after grace period.',
          { isSystemActive, isConnected: kreoService.isConnected, isStillConnecting, msSincePower }
        )
        setIsSystemActive(false)
        setIsMicMuted(true)
        stopVision()
      }
    }, 5000)

    return () => clearInterval(watchdog)
  }, [isSystemActive])

  const toggleSystem = () => {
    const nextState = !isSystemActive
    setIsSystemActive(nextState)
    lastPowerClickAtRef.current = Date.now()
    setApiError(null)

    if (nextState) {
      setIsMicMuted(false)
      kreoService.connect().catch((err) => {
        console.error('Failed to connect KREO', err)
        setIsSystemActive(false)
      })
    } else {
      setIsMicMuted(true)
      stopVision()
      kreoService.disconnect()
    }
  }

  const toggleMic = () => {
    if (!isSystemActive) return
    const nextState = !isMicMuted
    setIsMicMuted(nextState)
    kreoService.setMute(nextState)
  }

  const startVision = async (mode: VisionMode) => {
    try {
      if (activeStreamRef.current) {
        activeStreamRef.current.getTracks().forEach((t) => t.stop())
      }

      let stream: MediaStream
      if (mode === 'camera') {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 1280, height: 720, frameRate: 15 }
        })
      } else if (mode === 'screen') {
        const sourceId = await getScreenSourceId()
        if (!sourceId) throw new Error('No screen selected')
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            mandatory: {
              chromeMediaSource: 'desktop',
              chromeMediaSourceId: sourceId,
              minWidth: 1280,
              maxWidth: 1280,
              minHeight: 720,
              maxHeight: 720
            }
          } as any
        })
      } else {
        return
      }

      activeStreamRef.current = stream
      if (processingVideoRef.current) {
        processingVideoRef.current.srcObject = stream
        await processingVideoRef.current.play()
      }

      setVisionMode(mode)
      setIsVideoOn(true)
      startAIProcessing()
    } catch (err) {
      console.error('Vision mode failed:', err)
      stopVision()
    }
  }

  const stopVision = () => {
    setIsVideoOn(false)
    setVisionMode('none')

    if (activeStreamRef.current) {
      activeStreamRef.current.getTracks().forEach((t) => t.stop())
      activeStreamRef.current = null
    }

    if (processingVideoRef.current) {
      processingVideoRef.current.srcObject = null
    }

    if (aiIntervalRef.current) {
      clearInterval(aiIntervalRef.current)
      aiIntervalRef.current = null
    }
  }

  const startAIProcessing = () => {
    if (aiIntervalRef.current) clearInterval(aiIntervalRef.current)

    aiIntervalRef.current = setInterval(() => {
      const vid = processingVideoRef.current
      if (vid && vid.readyState === 4 && kreoService.socket?.readyState === WebSocket.OPEN) {
        const canvas = document.createElement('canvas')
        canvas.width = 800
        canvas.height = 450
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.drawImage(vid, 0, 0, canvas.width, canvas.height)
          const base64 = canvas.toDataURL('image/jpeg', 0.6).split(',')[1]
          kreoService.sendVideoFrame(base64)
        }
      }
    }, 2000)
  }

  if (isOverlay) {
    return (
      <div className="w-screen h-screen overflow-hidden flex items-center justify-center bg-transparent">
        <MiniOverlay
          isSystemActive={isSystemActive}
          toggleSystem={toggleSystem}
          isMicMuted={isMicMuted}
          toggleMic={toggleMic}
          isVideoOn={isVideoOn}
          visionMode={visionMode}
          startVision={startVision}
          stopVision={stopVision}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col h-screen w-screen bg-black overflow-hidden relative border border-emerald-500/20 rounded-xl">
      <TitleBar />
      <div className="flex-1 relative">
        <KREO
          isSystemActive={isSystemActive}
          toggleSystem={toggleSystem}
          isMicMuted={isMicMuted}
          toggleMic={toggleMic}
          isVideoOn={isVideoOn}
          visionMode={visionMode}
          startVision={startVision}
          stopVision={stopVision}
          activeStream={activeStreamRef.current}
        />
        {apiError && (
          <div className="absolute top-[10%] left-1/2 -translate-x-1/2 z-50 bg-black/90 border border-red-500 rounded-lg p-6 max-w-[80vw] backdrop-blur-xl">
            <h2 className="text-red-500 font-bold text-xl mb-2 tracking-widest uppercase">CRITICAL SYSTEM FAILURE</h2>
            <pre className="text-red-400 font-mono text-xs overflow-auto max-h-[40vh] whitespace-pre-wrap">{apiError}</pre>
          </div>
        )}
      </div>
      <SmartDropZonesWidget />
      <SemanticWidget />
      <OracleWidget />
      <WormholeWidget />
      <LeafletMapWidget />
      <StockWidget />
      <WeatherWidget />
      <ImageWidget />
      <EmailWidget />
      <TerminalOverlay />
      <LiveCodingWidget />
      <ResearchWidget />
      <WidgetOverlayLayer />
    </div>
  )
}

export default IndexRoot
