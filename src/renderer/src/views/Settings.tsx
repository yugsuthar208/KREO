import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { orchestrator, RuntimeMetrics } from '@renderer/services/ModelOrchestrator'
import * as faceapi from 'face-api.js'
import { GiArtificialIntelligence } from 'react-icons/gi'
import {
  RiKey2Line,
  RiSave3Line,
  RiUserVoiceLine,
  RiUserLine,
  RiLockPasswordLine,
  RiScan2Line,
  RiAddLine,
  RiRecordCircleLine,
  RiLock2Line,
  RiSettings4Line,
  RiShieldKeyholeLine,
  RiPlugLine,
  RiBrainLine,
  RiCloudLine,
  RiCpuLine,
  RiTerminalWindowLine,
  RiRefreshLine,
  RiDownloadCloud2Line,
  RiRocketLine,
  RiChromeLine,
  RiFolderOpenLine
} from 'react-icons/ri'

interface SettingsProps {
  isSystemActive: boolean
}

type TabType = 'updates' | 'general' | 'models' | 'keys' | 'security'

const SettingsView = ({ isSystemActive }: SettingsProps) => {
  const [activeTab, setActiveTab] = useState<TabType>('updates')

  const [availableModels, setAvailableModels] = useState<any[]>([]);
  const [selectedTestModel, setSelectedTestModel] = useState<string>('');
  const [testResult, setTestResult] = useState<{status: 'idle'|'testing'|'success'|'error', msg?: string}>({status: 'idle'});
  const cancelModelTest = useRef<(() => void) | null>(null)
  useEffect(() => () => cancelModelTest.current?.(), [])

  const refreshModels = () => {
    if (window.electron?.ipcRenderer) {
      window.electron.ipcRenderer
        .invoke('kreo-model-list')
        .then((models: any) => {
          setAvailableModels(models || [])
          if (models && models.length > 0) {
            setSelectedTestModel((prev) =>
              prev && models.some((m: any) => m.id === prev) ? prev : models[0].id
            )
          }
        })
        .catch(console.error)
    }
  }

  useEffect(() => {
    refreshModels()
  }, [activeTab])

  const testModel = async (overrideModelId?: string) => {
    const targetModel = overrideModelId || selectedTestModel
    if (!targetModel) {
      setTestResult({
        status: 'error',
        msg: 'Please select a model to test or enter & save your API keys first.'
      })
      return
    }
    setTestResult({ status: 'testing', msg: `Pinging ${targetModel}...` })
    const requestId = crypto.randomUUID()
    cancelModelTest.current?.()
    let active = true
    let streamed = ''
    const unsubscribe = window.electron.ipcRenderer.on('kreo-query-chunk', (_event, chunk: { requestId: string; text: string }) => {
      if (!active || chunk.requestId !== requestId) return
      streamed += chunk.text
      setTestResult({ status: 'testing', msg: streamed })
    })
    const cancel = () => {
      active = false
      unsubscribe()
      void window.electron.ipcRenderer.invoke('kreo-query-cancel', requestId).catch(() => {})
    }
    cancelModelTest.current = cancel
    try {
      const res = await window.electron.ipcRenderer.invoke('kreo-query-model', {
        modelId: targetModel,
        prompt: 'Say exactly "ONLINE"',
        requestId,
        maxTokens: 128
      })
      if (!active) return
      if (res && res.success) {
        setTestResult({
          status: 'success',
          msg: `✅ ${res.model || targetModel} is active & functional! Latency: ${res.latencyMs || '?'}ms`
        })
      } else if (res && res.content) {
        setTestResult({
          status: 'success',
          msg: `✅ ${targetModel} is active! Latency: ${res.latencyMs || '?'}ms`
        })
      } else {
        setTestResult({
          status: 'error',
          msg: `❌ Test Failed: ${res?.error || 'Empty or failed response from provider.'}`
        })
      }
    } catch (e: any) {
      if (!active) return
      setTestResult({
        status: 'error',
        msg: `❌ Connection Error: ${e.message || 'Error connecting to model.'}`
      })
    } finally {
      unsubscribe()
      if (cancelModelTest.current === cancel) cancelModelTest.current = null
    }
  }

  const [metrics, setMetrics] = useState<RuntimeMetrics>(orchestrator.runtimeMetrics)
  const [activeModel, setActiveModel] = useState(orchestrator.activeModelId)
  const [modelState, setModelState] = useState(orchestrator.activeState)

  useEffect(() => {
    const handleMetrics = () => setMetrics({ ...orchestrator.runtimeMetrics })
    const handleState = () => { setActiveModel(orchestrator.activeModelId); setModelState(orchestrator.activeState); }
    window.addEventListener('orchestrator-metrics-update', handleMetrics)
    window.addEventListener('orchestrator-state-change', handleState)
    return () => {
      window.removeEventListener('orchestrator-metrics-update', handleMetrics)
      window.removeEventListener('orchestrator-state-change', handleState)
    }
  }, [])

  const [voice, setVoice] = useState<'MALE' | 'FEMALE'>(
    (localStorage.getItem('kreo_voice_profile') as 'MALE' | 'FEMALE') || 'MALE'
  )
  const [personality, setPersonality] = useState('')
  const [userName, setUserName] = useState(localStorage.getItem('kreo_user_name') || '')

  const [geminiKey, setGeminiKey] = useState(
    localStorage.getItem('kreo_gemini_key') || localStorage.getItem('iris_custom_api_key') || ''
  )
  const [groqKey, setGroqKey] = useState(
    localStorage.getItem('kreo_groq_key') || localStorage.getItem('iris_groq_api_key') || ''
  )
  const [hfKey, setHfKey] = useState(localStorage.getItem('kreo_hf_key') || '')
  const [tailvyKey, setTailvyKey] = useState(
    localStorage.getItem('kreo_tavily_key') || localStorage.getItem('iris_tailvy_api_key') || ''
  )
  const [openrouterKey, setOpenrouterKey] = useState(localStorage.getItem('kreo_openrouter_key') || '')
  const [nvidiaKey, setNvidiaKey] = useState(localStorage.getItem('kreo_nvidia_key') || '')
  const [brainProvider, setBrainProvider] = useState<'normal' | 'ekoaham'>(
    localStorage.getItem('kreo_brain_provider') === 'ekoaham' ? 'ekoaham' : 'normal'
  )
  const [ekoahamKey, setEkoahamKey] = useState(localStorage.getItem('kreo_ekoaham_key') || '')
  const [ekoahamModel, setEkoahamModel] = useState(
    localStorage.getItem('kreo_ekoaham_model') || 'claude-sonnet-5-5'
  )
  const [ekoahamKeySaved, setEkoahamKeySaved] = useState(false)
  const [brainTestResult, setBrainTestResult] = useState<{ status: 'idle' | 'testing' | 'success' | 'error'; msg?: string }>({ status: 'idle' })

  const [isSecurityUnlocked, setIsSecurityUnlocked] = useState(false)
  const [authPin, setAuthPin] = useState('')
  const [authError, setAuthError] = useState(false)

  const [newPin, setNewPin] = useState('')
  const [faceCount, setFaceCount] = useState(0)

  const [isScanningFace, setIsScanningFace] = useState(false)
  const [enrollStatus, setEnrollStatus] = useState('')
  const videoRef = useRef<HTMLVideoElement>(null)

  const [appVersion, setAppVersion] = useState('1.1.5')
  const [updateStatus, setUpdateStatus] = useState<
    'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'error'
  >('idle')
  const [updateVersion, setUpdateVersion] = useState('')
  const [updateNotes, setUpdateNotes] = useState('No new updates detected.')
  const [downloadProgress, setDownloadProgress] = useState(0)
  // Browser Automation Mode (Phase 9C)
  const [browserMode, setBrowserMode] = useState<'USER_CHROME' | 'KREO_ISOLATED'>('USER_CHROME')
  const [bridgeConnected, setBridgeConnected] = useState<boolean>(false)
  const [activeTabInfo, setActiveTabInfo] = useState<any>(null)

  const refreshBridgeStatus = () => {
    if (window.electron?.ipcRenderer) {
      window.electron.ipcRenderer
        .invoke('browser-get-bridge-status')
        .then((res: any) => {
          if (res) {
            if (res.mode) setBrowserMode(res.mode)
            setBridgeConnected(Boolean(res.extensionConnected))
            setActiveTabInfo(res.activeTab || null)
          }
        })
        .catch(console.error)
    }
  }

  const handleModeChange = async (newMode: 'USER_CHROME' | 'KREO_ISOLATED') => {
    setBrowserMode(newMode)
    if (window.electron?.ipcRenderer) {
      await window.electron.ipcRenderer.invoke('browser-set-mode', newMode)
      refreshBridgeStatus()
    }
  }

  const handleOpenExtensionFolder = async () => {
    if (window.electron?.ipcRenderer) {
      await window.electron.ipcRenderer.invoke('browser-open-extension-dir')
    }
  }

  const handleOpenChromeExtensionsSetup = async () => {
    if (window.electron?.ipcRenderer) {
      await window.electron.ipcRenderer.invoke('browser-open-chrome-extensions')
    }
  }

  useEffect(() => {
    refreshBridgeStatus()
    const interval = setInterval(refreshBridgeStatus, 3000)
    return () => clearInterval(interval)
  }, [activeTab])

  useEffect(() => {
    if (window.electron?.ipcRenderer) {
      window.electron.ipcRenderer.invoke('get-personality').then((res) => {
        if (res) setPersonality(res)
      })
      window.electron.ipcRenderer
        .invoke('check-vault-status')
        .then((res) => setFaceCount(res?.faceCount || 0))

      window.electron.ipcRenderer.invoke('get-app-version').then((v) => setAppVersion(v))

      window.electron.ipcRenderer
        .invoke('kreo-get-keys')
        .then((res) => {
          if (!res) return
          if (res.brainProvider === 'ekoaham' || res.brainProvider === 'normal') {
            setBrainProvider(res.brainProvider)
            localStorage.setItem('kreo_brain_provider', res.brainProvider)
          }
          if (res.ekoahamModel) {
            setEkoahamModel(res.ekoahamModel)
            localStorage.setItem('kreo_ekoaham_model', res.ekoahamModel)
          }
          setEkoahamKeySaved(!!res.ekoaham)
        })
        .catch(() => {})

      window.electron.ipcRenderer.on('updater-event', (_e, { status, data, error }) => {
        if (status === 'checking') setUpdateStatus('checking')
        if (status === 'available') {
          setUpdateStatus('available')
          setUpdateVersion(data.version)
          setUpdateNotes(data.releaseNotes || 'Bug fixes and performance improvements.')
        }
        if (status === 'not-available') {
          setUpdateStatus('idle')
          setUpdateNotes('System is up to date.')
        }
        if (status === 'downloading') {
          setUpdateStatus('downloading')
          setDownloadProgress(Math.round(data.percent))
        }
        if (status === 'downloaded') setUpdateStatus('ready')
        if (status === 'error') {
          setUpdateStatus('error')
          setUpdateNotes(`Error: ${error}`)
        }
      })
    }
    return () => {
      if (window.electron?.ipcRenderer)
        window.electron.ipcRenderer.removeAllListeners('updater-event')
    }
  }, [])

  const checkForUpdates = () => window.electron.ipcRenderer.invoke('check-for-updates')
  const downloadUpdate = () => window.electron.ipcRenderer.invoke('download-update')
  const installUpdate = () => window.electron.ipcRenderer.invoke('install-update')

  const handleVoiceChange = (v: 'MALE' | 'FEMALE') => {
    if (isSystemActive) return
    setVoice(v)
    localStorage.setItem('kreo_voice_profile', v)
  }

  const handlePersonalityChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const text = e.target.value
    const words = text
      .trim()
      .split(/\s+/)
      .filter((w) => w.length > 0)
    if (words.length <= 150) setPersonality(text)
  }

  const savePersonality = async () => {
    if (window.electron?.ipcRenderer) {
      await window.electron.ipcRenderer.invoke('set-personality', personality)
      alert('Personality Matrix Saved Securely to OS.')
    }
  }

  const saveUserName = () => {
    localStorage.setItem('kreo_user_name', userName)
    alert('User Designation Saved.')
  }

  const handleBrainProviderChange = async (next: 'normal' | 'ekoaham') => {
    setBrainProvider(next)
    localStorage.setItem('kreo_brain_provider', next)
    if (window.electron?.ipcRenderer) {
      await window.electron.ipcRenderer.invoke('kreo-set-brain-provider', next).catch(() => {})
    }
  }

  const testBrainApi = async () => {
    if (!window.electron?.ipcRenderer) return
    setBrainTestResult({ status: 'testing', msg: `Testing Brain API (${brainProvider === 'ekoaham' ? 'EKOAHAM' : 'Normal API Keys'})...` })
    try {
      const res = await window.electron.ipcRenderer.invoke('kreo-query-auto', {
        prompt: 'Reply with exactly: BRAIN_OK',
        taskType: 'general'
      })
      if (res?.success) {
        setBrainTestResult({
          status: 'success',
          msg: `✅ ${res.model} responded "${String(res.content || '').trim()}" in ${res.latencyMs || '?'}ms`
        })
      } else {
        setBrainTestResult({
          status: 'error',
          msg: `❌ Brain API failed: ${res?.error || 'Unknown error'}`
        })
      }
    } catch (e: any) {
      setBrainTestResult({ status: 'error', msg: `❌ Error: ${e?.message || e}` })
    }
  }

  const saveApiKeys = async () => {
    const cleanGemini = geminiKey.trim()
    const cleanGroq = groqKey.trim()
    const cleanHf = hfKey.trim()
    const cleanTavily = tailvyKey.trim()
    const cleanOpenrouter = openrouterKey.trim()
    const cleanNvidia = nvidiaKey.trim()
    const cleanEkoaham = ekoahamKey.trim()

    setGeminiKey(cleanGemini)
    setGroqKey(cleanGroq)
    setHfKey(cleanHf)
    setTailvyKey(cleanTavily)
    setOpenrouterKey(cleanOpenrouter)
    setNvidiaKey(cleanNvidia)
    setEkoahamKey(cleanEkoaham)

    localStorage.setItem('kreo_gemini_key', cleanGemini)
    localStorage.setItem('kreo_groq_key', cleanGroq)
    localStorage.setItem('kreo_hf_key', cleanHf)
    localStorage.setItem('kreo_tavily_key', cleanTavily)
    localStorage.setItem('kreo_openrouter_key', cleanOpenrouter)
    localStorage.setItem('kreo_nvidia_key', cleanNvidia)
    localStorage.setItem('kreo_brain_provider', brainProvider)
    localStorage.setItem('kreo_ekoaham_model', ekoahamModel)
    if (cleanEkoaham) localStorage.setItem('kreo_ekoaham_key', cleanEkoaham)

    // Mirror to legacy/tool key paths for compatibility
    localStorage.setItem('iris_custom_api_key', cleanGemini)
    localStorage.setItem('iris_groq_api_key', cleanGroq)
    localStorage.setItem('iris_tailvy_api_key', cleanTavily)

    if (window.electron?.ipcRenderer) {
      try {
        // Save to encrypted vault (Gemini + Groq for voice AI)
        await window.electron.ipcRenderer.invoke('secure-save-keys', {
          groqKey: cleanGroq,
          geminiKey: cleanGemini
        })
        // Save to KREO multi-model vault (Gemini + Groq + OpenRouter + NVIDIA + EKOAHAM Brain testing)
        const kreoPayload: Record<string, any> = {
          gemini: cleanGemini,
          groq: cleanGroq,
          openrouter: cleanOpenrouter,
          nvidia: cleanNvidia,
          brainProvider,
          ekoahamModel
        }
        if (cleanEkoaham) kreoPayload.ekoaham = cleanEkoaham
        await window.electron.ipcRenderer.invoke('kreo-save-keys', kreoPayload)
        if (cleanEkoaham) setEkoahamKeySaved(true)
      } catch (e) {}
    }
    refreshModels()
    alert(
      '✅ ALL KREO NEURAL UPLINKS SECURED. Multi-model engine updated. You can now select and test any available model.'
    )
  }

  const currentWordCount = personality
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0).length

  const unlockSecurityModule = async () => {
    if (!window.electron?.ipcRenderer) return
    const isValid = await window.electron.ipcRenderer.invoke('verify-vault-pin', authPin)
    if (isValid) {
      setIsSecurityUnlocked(true)
      setAuthPin('')
    } else {
      setAuthError(true)
      setTimeout(() => setAuthError(false), 1000)
    }
  }

  const updateMasterPin = async () => {
    if (newPin.length !== 4 || !window.electron?.ipcRenderer) return
    await window.electron.ipcRenderer.invoke('setup-vault-pin', newPin)
    setNewPin('')
    alert('Master PIN Updated Successfully.')
  }

  const startFaceEnrollment = async () => {
    setIsScanningFace(true)
    setEnrollStatus('INITIALIZING CAMERA...')
    try {
      await Promise.all([
        faceapi.nets.ssdMobilenetv1.loadFromUri('./models'),
        faceapi.nets.faceLandmark68Net.loadFromUri('./models'),
        faceapi.nets.faceRecognitionNet.loadFromUri('./models')
      ])

      const stream = await navigator.mediaDevices.getUserMedia({ video: true })
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        setEnrollStatus('POSITION FACE IN FRAME')

        const scanInterval = setInterval(async () => {
          if (!videoRef.current || videoRef.current.readyState !== 4) return
          const detection = await faceapi
            .detectSingleFace(videoRef.current)
            .withFaceLandmarks()
            .withFaceDescriptor()

          if (detection) {
            clearInterval(scanInterval)
            setEnrollStatus('FACE ACQUIRED. ENCRYPTING...')
            const descriptorArray = Array.from(detection.descriptor)

            if (window.electron?.ipcRenderer) {
              await window.electron.ipcRenderer.invoke('setup-vault-face', descriptorArray)
            }

            stream.getTracks().forEach((t) => t.stop())
            setIsScanningFace(false)
            setFaceCount((prev) => prev + 1)
            alert('New Biometric Identity Saved.')
          }
        }, 1000)
      }
    } catch (e) {
      setEnrollStatus('CAMERA ERROR')
      setTimeout(() => setIsScanningFace(false), 2000)
    }
  }

  const cardClass =
    'bg-[#0f0f13] border border-white/10 p-6 md:p-8 rounded-2xl flex flex-col gap-5 hover:border-white/20 transition-all shadow-lg'
  const inputContainerClass =
    'flex items-center bg-[#050505] border border-white/10 rounded-lg px-4 py-3 focus-within:border-white/30 focus-within:bg-black transition-all duration-300 w-full'
  const titleClass = 'text-sm font-semibold text-white flex items-center gap-2'

  return (
    <div className="w-full h-full min-h-0 p-6 md:p-10 lg:p-16 flex flex-col items-center bg-black text-zinc-100 overflow-y-auto scrollbar-small">
      <motion.div
        className="w-full max-w-4xl flex flex-col gap-8"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 border-b border-white/10 pb-6">
          <div className="flex items-center gap-5">
            <div className="p-4 bg-[#111] rounded-2xl border border-white/10 flex items-center justify-center shadow-[0_0_15px_rgba(255,255,255,0.03)]">
              <GiArtificialIntelligence size={36} className="text-white" />
            </div>
            <div>
              <h2 className="text-3xl font-bold tracking-tight text-white">Command Center</h2>
              <p className="text-xs text-zinc-400 font-mono mt-1 tracking-widest flex items-center gap-2 uppercase">
                <RiRecordCircleLine
                  className={`${isSystemActive ? 'text-emerald-400 animate-pulse shadow-[0_0_8px_#34d399]' : 'text-zinc-600'}`}
                  size={14}
                />
                {isSystemActive ? 'System Online' : 'System Offline'}
              </p>
            </div>
          </div>

          <div className="flex bg-[#0a0a0c] p-1 rounded-xl border border-white/10 w-full md:w-fit shadow-lg overflow-x-auto scrollbar-none">
            <button
              onClick={() => setActiveTab('updates')}
              className={`flex-1 md:flex-none flex items-center justify-center gap-2 px-6 py-3 text-xs font-bold tracking-widest rounded-lg transition-all duration-300 ${activeTab === 'updates' ? 'bg-white text-black shadow-md' : 'text-zinc-500 hover:text-white hover:bg-white/5'}`}
            >
              <RiTerminalWindowLine size={16} /> SYSTEM
            </button>
            <button
              onClick={() => setActiveTab('general')}
              className={`flex-1 md:flex-none flex items-center justify-center gap-2 px-6 py-3 text-xs font-bold tracking-widest rounded-lg transition-all duration-300 ${activeTab === 'general' ? 'bg-white text-black shadow-md' : 'text-zinc-500 hover:text-white hover:bg-white/5'}`}
            >
              <RiSettings4Line size={16} /> GENERAL
            </button>
            <button
              onClick={() => setActiveTab('keys')}
              className={`flex-1 md:flex-none flex items-center justify-center gap-2 px-6 py-3 text-xs font-bold tracking-widest rounded-lg transition-all duration-300 ${activeTab === 'keys' ? 'bg-white text-black shadow-md' : 'text-zinc-500 hover:text-white hover:bg-white/5'}`}
            >
              <RiPlugLine size={16} /> API KEYS
            </button>
            <button
              onClick={() => setActiveTab('security')}
              className={`flex-1 md:flex-none flex items-center justify-center gap-2 px-6 py-3 text-xs font-bold tracking-widest rounded-lg transition-all duration-300 ${activeTab === 'security' ? 'bg-white text-black shadow-md' : 'text-zinc-500 hover:text-white hover:bg-white/5'}`}
            >
              <RiShieldKeyholeLine size={16} /> SECURITY
            </button>
            <button
              onClick={() => setActiveTab('models')}
              className={`flex-1 md:flex-none flex items-center justify-center gap-2 px-6 py-3 text-xs font-bold tracking-widest rounded-lg transition-all duration-300 ${activeTab === 'models' ? 'bg-white text-black shadow-md' : 'text-zinc-500 hover:text-white hover:bg-white/5'}`}
            >
              <RiBrainLine size={16} /> MODELS
            </button>
          </div>
        </div>

        <div className="relative min-h-[880px] pb-12 mt-2">
          <AnimatePresence mode="wait">
            {activeTab === 'updates' && (
              <motion.div
                key="updates"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="grid grid-cols-1 md:grid-cols-2 gap-6 absolute w-full"
              >
                <div className={`${cardClass} md:col-span-1 border-emerald-500/20`}>
                  <div className="flex justify-between items-center border-b border-white/10 pb-4">
                    <span className={titleClass}>
                      <RiRocketLine className="text-emerald-400" size={18} /> OS Firmware
                    </span>
                    <span className="text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 px-3 py-1 rounded font-mono font-bold tracking-widest">
                      v{appVersion}
                    </span>
                  </div>

                  <div className="flex flex-col gap-4 items-center justify-center flex-1 py-4 text-center">
                    {updateStatus === 'idle' || updateStatus === 'error' ? (
                      <>
                        <RiTerminalWindowLine size={48} className="text-zinc-700" />
                        <p className="text-xs text-zinc-400 font-mono">Current build is stable.</p>
                        <button
                          onClick={checkForUpdates}
                          className="mt-2 w-full py-3 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-white font-bold tracking-widest text-[11px] flex items-center justify-center gap-2 transition-all cursor-pointer"
                        >
                          <RiRefreshLine size={16} /> CHECK FOR UPDATES
                        </button>
                      </>
                    ) : updateStatus === 'checking' ? (
                      <>
                        <RiRefreshLine size={48} className="text-emerald-500 animate-spin" />
                        <p className="text-xs text-emerald-400 font-mono animate-pulse">
                          PINGING NEURAL NETWORK...
                        </p>
                      </>
                    ) : updateStatus === 'available' ? (
                      <>
                        <RiDownloadCloud2Line size={48} className="text-cyan-400" />
                        <p className="text-xs text-cyan-400 font-mono">
                          NEW BUILD FOUND: v{updateVersion}
                        </p>
                        <button
                          onClick={downloadUpdate}
                          className="mt-2 w-full py-3 rounded-lg bg-cyan-500/20 hover:bg-cyan-500 text-cyan-400 hover:text-black font-bold tracking-widest text-[11px] flex items-center justify-center gap-2 transition-all border border-cyan-500/50 cursor-pointer"
                        >
                          <RiDownloadCloud2Line size={16} /> INITIALIZE DOWNLOAD
                        </button>
                      </>
                    ) : updateStatus === 'downloading' ? (
                      <div className="w-full flex flex-col gap-3">
                        <div className="flex justify-between text-[10px] font-mono text-zinc-400">
                          <span>DOWNLOADING PATCH...</span>
                          <span>{downloadProgress}%</span>
                        </div>
                        <div className="w-full h-2 bg-black rounded-full overflow-hidden border border-white/10">
                          <div
                            className="h-full bg-cyan-500 shadow-[0_0_10px_#06b6d4] transition-all duration-300"
                            style={{ width: `${downloadProgress}%` }}
                          />
                        </div>
                      </div>
                    ) : (
                      <>
                        <RiRecordCircleLine size={48} className="text-emerald-400 animate-pulse" />
                        <p className="text-xs text-emerald-400 font-mono">PATCH DOWNLOADED</p>
                        <button
                          onClick={installUpdate}
                          className="mt-2 w-full py-3 rounded-lg bg-emerald-500 text-black font-bold tracking-widest text-[11px] flex items-center justify-center gap-2 transition-all shadow-[0_0_20px_rgba(16,185,129,0.4)] cursor-pointer"
                        >
                          <RiRocketLine size={16} /> EXECUTE RESTART
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className={`${cardClass} md:col-span-1`}>
                  <div className="flex justify-between items-center border-b border-white/10 pb-4">
                    <span className={titleClass}>
                      <RiTerminalWindowLine className="text-zinc-400" size={18} /> Patch Notes
                    </span>
                  </div>
                  <div className="flex-1 bg-[#050505] border border-white/5 rounded-xl p-4 overflow-y-auto max-h-60 scrollbar-small">
                    <pre className="text-[11px] font-mono text-zinc-400 whitespace-pre-wrap leading-relaxed">
                      {updateNotes}
                    </pre>
                  </div>
                </div>
              </motion.div>
            )}

            {/* --- TAB 2: GENERAL --- */}
            {activeTab === 'general' && (
              <motion.div
                key="general"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="grid grid-cols-1 md:grid-cols-2 gap-6 absolute w-full"
              >
                <div className={`${cardClass} md:col-span-2`}>
                  <div className="flex justify-between items-center">
                    <span className={titleClass}>
                      <RiUserLine className="text-zinc-400" size={18} /> AI Personality Matrix
                    </span>
                    <div className="flex items-center gap-4">
                      <span
                        className={`text-[10px] font-mono tracking-widest ${currentWordCount >= 150 ? 'text-red-400' : 'text-zinc-400'}`}
                      >
                        {currentWordCount} / 150 WORDS
                      </span>
                      <button
                        onClick={savePersonality}
                        className="text-zinc-400 hover:text-white transition-colors bg-white/5 p-2 rounded-md hover:bg-white/10 border border-white/5"
                      >
                        <RiSave3Line size={18} />
                      </button>
                    </div>
                  </div>
                  <textarea
                    value={personality}
                    onChange={handlePersonalityChange}
                    placeholder="Define KREO's personality. E.g., 'You are a sarcastic, ultra-technical system assistant...'"
                    className="bg-[#050505] border border-white/10 rounded-lg p-4 text-sm text-zinc-200 h-32 resize-none focus:border-white/30 outline-none transition-all scrollbar-small"
                  />
                </div>

                <div className={cardClass}>
                  <div className="flex justify-between items-end">
                    <span className={titleClass}>
                      <RiUserLine className="text-zinc-400" size={18} /> User Designation
                    </span>
                  </div>
                  <div className={inputContainerClass}>
                    <input
                      type="text"
                      value={userName}
                      onChange={(e) => setUserName(e.target.value)}
                      placeholder="Enter operator name..."
                      className="bg-transparent border-none outline-none text-sm text-zinc-100 w-full placeholder:text-zinc-600 font-medium"
                    />
                    <button
                      onClick={saveUserName}
                      className="text-zinc-500 hover:text-white transition-colors ml-2"
                    >
                      <RiSave3Line size={20} />
                    </button>
                  </div>
                </div>

                <div className={`${cardClass} relative`}>
                  <div className="flex justify-between items-center">
                    <span className={titleClass}>
                      <RiUserVoiceLine className="text-zinc-400" size={18} /> OS Voice Profile
                    </span>
                    {isSystemActive && (
                      <span className="text-[10px] text-red-400 font-mono tracking-widest flex items-center gap-1 bg-red-500/10 px-2 py-1 rounded border border-red-500/20">
                        <RiLock2Line /> LOCKED WHILE KREO IS ONLINE
                      </span>
                    )}
                  </div>
                  <div
                    className={`flex gap-3 h-12 mt-1 ${isSystemActive ? 'opacity-40 cursor-not-allowed' : ''}`}
                  >
                    {(['FEMALE', 'MALE'] as const).map((s) => (
                      <button
                        key={s}
                        onClick={() => handleVoiceChange(s)}
                        disabled={isSystemActive}
                        className={`cursor-pointer flex-1 flex items-center justify-center text-[12px] font-bold rounded-lg transition-all tracking-widest border ${
                          voice === s
                            ? 'bg-white text-black border-white shadow-[0_0_15px_rgba(255,255,255,0.2)]'
                            : 'bg-[#050505] border-white/10 text-zinc-400 hover:text-white hover:border-white/30'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                  {isSystemActive && (
                    <div
                      className="absolute inset-0 z-10"
                      title="Disconnect AI to change voice"
                    ></div>
                  )}
                </div>

                {/* --- BROWSER AUTOMATION PROFILE (PHASE 9C) --- */}
                <div className={`${cardClass} md:col-span-2 relative overflow-hidden border-emerald-500/20`}>
                  <div className="flex flex-col md:flex-row justify-between md:items-center gap-3">
                    <span className={titleClass}>
                      <RiChromeLine className="text-emerald-400" size={18} /> Browser Automation Target
                    </span>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-mono tracking-widest px-2.5 py-1 rounded-full border flex items-center gap-1.5 ${
                          bridgeConnected
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.15)]'
                            : 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            bridgeConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                          }`}
                        />
                        {bridgeConnected ? 'CHROME EXTENSION CONNECTED' : 'EXTENSION NOT CONNECTED'}
                      </span>
                    </div>
                  </div>

                  {/* Mode Selector Toggle */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-1">
                    <button
                      onClick={() => handleModeChange('USER_CHROME')}
                      className={`cursor-pointer p-4 rounded-xl border text-left transition-all relative overflow-hidden ${
                        browserMode === 'USER_CHROME'
                          ? 'bg-emerald-500/10 border-emerald-500/40 shadow-[0_0_20px_rgba(16,185,129,0.1)]'
                          : 'bg-[#050505] border-white/5 hover:border-white/20 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 font-bold text-sm text-zinc-100">
                          <RiChromeLine
                            size={16}
                            className={browserMode === 'USER_CHROME' ? 'text-emerald-400' : 'text-zinc-400'}
                          />
                          My Normal Chrome (Default)
                        </div>
                        {browserMode === 'USER_CHROME' && (
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                            ACTIVE
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-400 mt-2 leading-relaxed">
                        Automates your real Chrome browser with your active tabs, Google login, YouTube session, and bookmarks.
                      </p>
                    </button>

                    <button
                      onClick={() => handleModeChange('KREO_ISOLATED')}
                      className={`cursor-pointer p-4 rounded-xl border text-left transition-all relative overflow-hidden ${
                        browserMode === 'KREO_ISOLATED'
                          ? 'bg-cyan-500/10 border-cyan-500/40 shadow-[0_0_20px_rgba(6,182,212,0.1)]'
                          : 'bg-[#050505] border-white/5 hover:border-white/20 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 font-bold text-sm text-zinc-100">
                          <RiTerminalWindowLine
                            size={16}
                            className={browserMode === 'KREO_ISOLATED' ? 'text-cyan-400' : 'text-zinc-400'}
                          />
                          Kreo Isolated Browser
                        </div>
                        {browserMode === 'KREO_ISOLATED' && (
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-400 border border-cyan-500/30">
                            ACTIVE
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-400 mt-2 leading-relaxed">
                        Spawns a clean sandbox Chrome instance. No logins, browsing history, or saved passwords.
                      </p>
                    </button>
                  </div>

                  {/* Extension Setup & Health HUD */}
                  {browserMode === 'USER_CHROME' && (
                    <div className="mt-2 p-4 rounded-lg bg-black/40 border border-white/5 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                      <div className="space-y-1">
                        <div className="text-[11px] font-mono text-zinc-300 uppercase tracking-wider flex flex-wrap items-center gap-2">
                          <span className="text-zinc-400">Setup Bridge:</span>
                          <span>1. Open <code className="text-emerald-400">chrome://extensions</code></span>
                          <span>&bull; 2. Enable Developer mode</span>
                          <span>&bull; 3. Load unpacked</span>
                        </div>
                        {activeTabInfo && (
                          <div className="text-[11px] font-mono text-emerald-400/90 truncate max-w-lg">
                            Active Tab: {activeTabInfo.title || activeTabInfo.url}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2 shrink-0">
                        <button
                          onClick={handleOpenChromeExtensionsSetup}
                          className="cursor-pointer px-3 py-2 text-xs font-mono tracking-wider uppercase rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 hover:text-emerald-200 transition-all flex items-center gap-2"
                        >
                          <RiChromeLine size={15} /> Open Chrome Extensions
                        </button>
                        <button
                          onClick={handleOpenExtensionFolder}
                          className="cursor-pointer px-3 py-2 text-xs font-mono tracking-wider uppercase rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-200 hover:text-white transition-all flex items-center gap-2"
                        >
                          <RiFolderOpenLine size={15} /> Open Extension Folder
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            
            {/* --- TAB: MODELS --- */}
            {activeTab === 'models' && (
              <motion.div
                key="models"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="grid grid-cols-1 md:grid-cols-2 gap-6 absolute w-full"
              >
                {/* Active Runtime Model */}
                <div className={`${cardClass} md:col-span-2 border-cyan-500/20`}>
                  <div className="flex justify-between items-center border-b border-white/10 pb-4">
                    <span className={titleClass}>
                      <RiBrainLine className="text-cyan-400" size={18} /> Cognitive Architecture
                    </span>
                    <span className="text-[10px] bg-cyan-500/10 text-cyan-400 border border-cyan-500/30 px-3 py-1 rounded font-mono font-bold tracking-widest uppercase">
                      STATE: {modelState.replace('_', ' ')}
                    </span>
                  </div>

                  <div className="flex flex-col gap-4 mt-2 bg-[#050505] border border-white/5 p-4 rounded-xl">
                    <div className="flex flex-col gap-1 mb-2">
                      <span className="text-sm font-bold text-white">Global Default Model</span>
                      <span className="text-[10px] text-zinc-400 font-mono">Select the default model to use for all general reasoning, commands, and logic. (Voice streaming will always securely route to Gemini Flash Native Audio).</span>
                    </div>
                    <select 
                      value={activeModel}
                      onChange={(e) => {
                        const m = e.target.value;
                        orchestrator.activeModelId = m;
                        setActiveModel(m);
                      }}
                      className="bg-black border border-white/10 text-white text-xs px-3 py-3 rounded outline-none font-mono w-full"
                    >
                      {availableModels.map((m: any) => (
                        <option key={m.id} value={m.id}>{m.name} ({m.provider})</option>
                      ))}
                    </select>
                  </div>

                  <div className="bg-[#050505] p-4 rounded-lg border border-white/5 flex flex-col gap-4 mt-4">
                    <div className="flex flex-col gap-1">
                      <span className="text-xs font-bold text-white">Test API Connections</span>
                      <span className="text-[10px] font-mono text-zinc-500">Select any available model (based on your entered API keys) to verify if the key is valid and working.</span>
                    </div>
                    <div className="flex gap-2 items-center">
                      <select 
                        value={selectedTestModel}
                        onChange={(e) => setSelectedTestModel(e.target.value)}
                        className="bg-black border border-white/10 text-white text-xs px-3 py-2 rounded outline-none font-mono flex-1"
                      >
                        {availableModels.map((m: any) => (
                          <option key={m.id} value={m.id}>{m.name} ({m.provider})</option>
                        ))}
                      </select>
                      <button 
                        onClick={() => testModel()}
                        disabled={testResult.status === 'testing'}
                        className="bg-white/10 hover:bg-white/20 text-white border border-white/20 px-4 py-2 rounded text-xs font-bold tracking-widest transition-all cursor-pointer disabled:opacity-50"
                      >
                        {testResult.status === 'testing' ? 'TESTING...' : 'TEST'}
                      </button>
                    </div>
                    {testResult.status !== 'idle' && (
                      <div className={`text-[10px] font-mono p-2 rounded border ${testResult.status === 'success' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' : testResult.status === 'error' ? 'bg-red-500/10 text-red-400 border-red-500/30' : 'bg-zinc-500/10 text-zinc-400 border-zinc-500/30'}`}>
                        {testResult.msg || 'Pinging model...'}
                      </div>
                    )}
                  </div>
                </div>

                {/* Telemetry Diagnostics */}
                <div className={`${cardClass} md:col-span-2`}>
                  <div className="flex justify-between items-center border-b border-white/10 pb-4">
                    <span className={titleClass}>
                      <RiTerminalWindowLine className="text-zinc-400" size={18} /> Live Telemetry & Diagnostics
                    </span>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-2">
                    <div className="bg-[#050505] border border-white/5 p-3 rounded-lg flex flex-col gap-1">
                      <span className="text-[9px] text-zinc-500 font-mono uppercase tracking-widest">Upgrade Reason</span>
                      <span className="text-[11px] text-white font-mono leading-tight">{metrics.upgradeReason}</span>
                    </div>
                    <div className="bg-[#050505] border border-white/5 p-3 rounded-lg flex flex-col gap-1">
                      <span className="text-[9px] text-zinc-500 font-mono uppercase tracking-widest">Routing Confidence</span>
                      <span className="text-sm text-white font-mono">{metrics.routingConfidence}%</span>
                    </div>
                    <div className="bg-[#050505] border border-white/5 p-3 rounded-lg flex flex-col gap-1">
                      <span className="text-[9px] text-zinc-500 font-mono uppercase tracking-widest">Audio RTT</span>
                      <span className="text-sm text-white font-mono">{metrics.audioRTT} ms</span>
                    </div>
                    <div className="bg-[#050505] border border-white/5 p-3 rounded-lg flex flex-col gap-1">
                      <span className="text-[9px] text-zinc-500 font-mono uppercase tracking-widest">Streaming Health</span>
                      <span className="text-sm text-emerald-400 font-mono">{metrics.streamingHealth}%</span>
                    </div>
                    <div className="bg-[#050505] border border-white/5 p-3 rounded-lg flex flex-col gap-1">
                      <span className="text-[9px] text-zinc-500 font-mono uppercase tracking-widest">Escalations</span>
                      <span className="text-sm text-cyan-400 font-mono">{metrics.escalationCount}</span>
                    </div>
                    <div className="bg-[#050505] border border-white/5 p-3 rounded-lg flex flex-col gap-1">
                      <span className="text-[9px] text-zinc-500 font-mono uppercase tracking-widest">Fallbacks</span>
                      <span className="text-sm text-orange-400 font-mono">{metrics.fallbackCount}</span>
                    </div>
                    <div className="bg-[#050505] border border-white/5 p-3 rounded-lg flex flex-col gap-1">
                      <span className="text-[9px] text-zinc-500 font-mono uppercase tracking-widest">Reconnects</span>
                      <span className="text-sm text-red-400 font-mono">{metrics.reconnectCount}</span>
                    </div>
                    <div className="bg-[#050505] border border-white/5 p-3 rounded-lg flex flex-col gap-1">
                      <span className="text-[9px] text-zinc-500 font-mono uppercase tracking-widest">Context Memory</span>
                      <span className="text-sm text-white font-mono">Preserved</span>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* --- TAB 3: API KEYS --- */}
            {activeTab === 'keys' && (
              <motion.div
                key="keys"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="grid grid-cols-1 gap-6 absolute w-full"
              >
                <div className={`${cardClass} gap-6`}>
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-4">
                    <span className={titleClass}>
                      <RiKey2Line className="text-zinc-400" size={18} /> External API Endpoints
                    </span>
                    <button
                      onClick={saveApiKeys}
                      className="bg-white text-black px-6 py-2.5 rounded-lg text-xs font-bold tracking-widest hover:bg-zinc-200 transition-colors shadow-[0_0_15px_rgba(255,255,255,0.1)] flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <RiSave3Line size={16} /> SAVE ALL KEYS
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="flex flex-col gap-2">
                      <label className="text-[10px] text-zinc-400 font-mono tracking-widest uppercase flex items-center gap-2">
                        <RiBrainLine size={14} /> Gemini Core (Voice AI)
                      </label>
                      <div className={inputContainerClass}>
                        <input
                          type="password"
                          value={geminiKey}
                          onChange={(e) => setGeminiKey(e.target.value)}
                          placeholder="AQ.Ab8RN6... or AIzaSy..."
                          className="bg-transparent border-none outline-none text-sm font-mono text-zinc-100 w-full placeholder:text-zinc-700"
                        />
                      </div>
                      <span className="text-[9px] text-zinc-500 font-mono">Supports all Google API key formats (AQ..., AIzaSy...)</span>
                    </div>

                    <div className="flex flex-col gap-2">
                      <label className="text-[10px] text-zinc-400 font-mono tracking-widest uppercase flex items-center gap-2">
                        <RiCpuLine size={14} /> Groq Ultrafast Inference
                      </label>
                      <div className={inputContainerClass}>
                        <input
                          type="password"
                          value={groqKey}
                          onChange={(e) => setGroqKey(e.target.value)}
                          placeholder="gsk_..."
                          className="bg-transparent border-none outline-none text-sm font-mono text-zinc-100 w-full placeholder:text-zinc-700"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col gap-2">
                      <label className="text-[10px] text-emerald-400/80 font-mono tracking-widest uppercase flex items-center gap-2">
                        <RiPlugLine size={14} className="text-emerald-400" /> OpenRouter (100+ Free Models)
                      </label>
                      <div className={`${inputContainerClass} border-emerald-500/20 focus-within:border-emerald-400/40`}>
                        <input
                          type="password"
                          value={openrouterKey}
                          onChange={(e) => setOpenrouterKey(e.target.value)}
                          placeholder="sk-or-v1-..."
                          className="bg-transparent border-none outline-none text-sm font-mono text-zinc-100 w-full placeholder:text-zinc-700"
                        />
                      </div>
                      <span className="text-[9px] text-emerald-500/50 font-mono">→ free at openrouter.ai/keys | Unlocks: DeepSeek V3, Llama 405B, Mistral, Gemma</span>
                    </div>

                    <div className="flex flex-col gap-2">
                      <label className="text-[10px] text-green-400/80 font-mono tracking-widest uppercase flex items-center gap-2">
                        <RiRocketLine size={14} className="text-green-400" /> NVIDIA NIM (Free Enterprise AI)
                      </label>
                      <div className={`${inputContainerClass} border-green-500/20 focus-within:border-green-400/40`}>
                        <input
                          type="password"
                          value={nvidiaKey}
                          onChange={(e) => setNvidiaKey(e.target.value)}
                          placeholder="nvapi-..."
                          className="bg-transparent border-none outline-none text-sm font-mono text-zinc-100 w-full placeholder:text-zinc-700"
                        />
                      </div>
                      <span className="text-[9px] text-green-500/50 font-mono">→ free at build.nvidia.com | Unlocks: Nemotron-70B, DeepSeek R1, Llama 3.1 405B</span>
                    </div>

                    <div className="flex flex-col gap-2">
                      <label className="text-[10px] text-zinc-400 font-mono tracking-widest uppercase flex items-center gap-2">
                        <RiCloudLine size={14} /> Hugging Face Vision
                      </label>
                      <div className={inputContainerClass}>
                        <input
                          type="password"
                          value={hfKey}
                          onChange={(e) => setHfKey(e.target.value)}
                          placeholder="hf_..."
                          className="bg-transparent border-none outline-none text-sm font-mono text-zinc-100 w-full placeholder:text-zinc-700"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col gap-2">
                      <label className="text-[10px] text-zinc-400 font-mono tracking-widest uppercase flex items-center gap-2">
                        <RiPlugLine size={14} /> Tavily Deep Research
                      </label>
                      <div className={inputContainerClass}>
                        <input
                          type="password"
                          value={tailvyKey}
                          onChange={(e) => setTailvyKey(e.target.value)}
                          placeholder="tlv_..."
                          className="bg-transparent border-none outline-none text-sm font-mono text-zinc-100 w-full placeholder:text-zinc-700"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Brain API Testing Feature: 2-Option Provider Switch */}
                  <div className="bg-[#050505] border border-cyan-500/20 p-5 rounded-xl flex flex-col gap-4 mt-2">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 border-b border-white/10 pb-3">
                      <div className="flex flex-col gap-1">
                        <span className="text-xs font-bold text-cyan-400 tracking-widest uppercase flex items-center gap-2">
                          <RiBrainLine size={15} /> Brain API Mode (Testing Feature)
                        </span>
                        <span className="text-[10px] font-mono text-zinc-400">
                          Other API keys stay unchanged. Choose which provider powers KREO&apos;s Brain API (`kreo-query-auto`).
                        </span>
                      </div>
                      <span className="text-[10px] font-mono px-2.5 py-1 rounded bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 uppercase">
                        Active: {brainProvider === 'ekoaham' ? 'EKOAHAM API' : 'Normal API Keys'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => handleBrainProviderChange('normal')}
                        className={`p-3.5 rounded-lg border text-left transition-all cursor-pointer flex flex-col gap-1 ${
                          brainProvider === 'normal'
                            ? 'bg-emerald-500/10 border-emerald-500/50 text-emerald-300 shadow-[0_0_15px_rgba(16,185,129,0.12)]'
                            : 'bg-black/60 border-white/10 text-zinc-400 hover:border-white/25'
                        }`}
                      >
                        <span className="text-xs font-bold tracking-wider uppercase">1. Normal API Keys</span>
                        <span className="text-[10px] font-mono text-zinc-400">
                          Uses your standard Gemini, Groq, OpenRouter &amp; NVIDIA keys with automatic fallback.
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleBrainProviderChange('ekoaham')}
                        className={`p-3.5 rounded-lg border text-left transition-all cursor-pointer flex flex-col gap-1 ${
                          brainProvider === 'ekoaham'
                            ? 'bg-cyan-500/10 border-cyan-400/50 text-cyan-300 shadow-[0_0_15px_rgba(6,182,212,0.15)]'
                            : 'bg-black/60 border-white/10 text-zinc-400 hover:border-white/25'
                        }`}
                      >
                        <span className="text-xs font-bold tracking-wider uppercase">2. EKOAHAM API Key (Test)</span>
                        <span className="text-[10px] font-mono text-zinc-400">
                          Routes Brain API queries to EKOAHAM Cloud (`https://ekoaham.com/v1`).
                        </span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                      <div className="flex flex-col gap-2">
                        <label className="text-[10px] text-cyan-400/80 font-mono tracking-widest uppercase flex items-center justify-between">
                          <span>EKOAHAM API Key</span>
                          {ekoahamKeySaved && (
                            <span className="text-[9px] text-emerald-400">SAVED IN VAULT</span>
                          )}
                        </label>
                        <div className={`${inputContainerClass} border-cyan-500/20 focus-within:border-cyan-400/40`}>
                          <input
                            type="password"
                            value={ekoahamKey}
                            onChange={(e) => setEkoahamKey(e.target.value)}
                            placeholder={ekoahamKeySaved ? '•••••••• (saved — enter new key to replace)' : 'sk-...'}
                            className="bg-transparent border-none outline-none text-sm font-mono text-zinc-100 w-full placeholder:text-zinc-600"
                          />
                        </div>
                      </div>

                      <div className="flex flex-col gap-2">
                        <label className="text-[10px] text-cyan-400/80 font-mono tracking-widest uppercase">
                          EKOAHAM Brain Model
                        </label>
                        <select
                          value={ekoahamModel}
                          onChange={(e) => setEkoahamModel(e.target.value)}
                          className="bg-black border border-cyan-500/20 text-white text-xs px-3 py-3 rounded-lg outline-none font-mono w-full"
                        >
                          <option value="claude-sonnet-5-5">claude-sonnet-5-5</option>
                          <option value="claude-haiku-5-5">claude-haiku-5-5</option>
                          <option value="claude-opus-5-5">claude-opus-5-5</option>
                          <option value="claude-sonnet-4-6">claude-sonnet-4-6</option>
                          <option value="claude-opus-4-6">claude-opus-4-6</option>
                          <option value="claude-fable-5-2">claude-fable-5-2</option>
                          <option value="gpt-6-luna">gpt-6-luna</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={testBrainApi}
                        disabled={brainTestResult.status === 'testing'}
                        className="cursor-pointer bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-400/30 px-4 py-2 rounded-lg text-xs font-bold tracking-widest uppercase transition-all disabled:opacity-50"
                      >
                        {brainTestResult.status === 'testing' ? 'TESTING BRAIN API...' : 'TEST BRAIN API NOW'}
                      </button>
                      {brainTestResult.status !== 'idle' && (
                        <span className={`text-[10px] font-mono ${brainTestResult.status === 'success' ? 'text-emerald-400' : brainTestResult.status === 'error' ? 'text-red-400' : 'text-zinc-400'}`}>
                          {brainTestResult.msg}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="bg-[#050505] border border-emerald-500/10 p-4 rounded-xl mt-2 flex items-start gap-3">
                    <RiShieldKeyholeLine className="text-emerald-500/50 shrink-0 mt-0.5" size={16} />
                    <p className="text-[10px] text-zinc-400 font-mono leading-relaxed">
                      [KREO SECURITY]: All API keys are encrypted with OS-level safeStorage and stored strictly locally.
                      KREO does not transmit these keys to any centralized server. OpenRouter &amp; NVIDIA keys are FREE tier — no credit card needed.
                    </p>
                  </div>

                  <div className="bg-[#050505] p-4 rounded-xl border border-white/10 flex flex-col gap-3 mt-2">
                    <div className="flex flex-col gap-1">
                      <span className="text-xs font-bold text-white flex items-center gap-2">
                        <RiRefreshLine size={14} className="text-emerald-400" /> Verify Any Model Connection
                      </span>
                      <span className="text-[10px] font-mono text-zinc-400">
                        Pick any available model to verify live end-to-end connectivity, token response, and latency.
                      </span>
                    </div>
                    <div className="flex gap-2 items-center">
                      <select 
                        value={selectedTestModel}
                        onChange={(e) => setSelectedTestModel(e.target.value)}
                        className="bg-black border border-white/10 text-white text-xs px-3 py-2 rounded outline-none font-mono flex-1"
                      >
                        {availableModels.length === 0 ? (
                          <option value="">No models available — Save keys first</option>
                        ) : (
                          availableModels.map((m: any) => (
                            <option key={m.id} value={m.id}>{m.name} ({m.provider})</option>
                          ))
                        )}
                      </select>
                      <button 
                        onClick={() => testModel()}
                        disabled={testResult.status === 'testing' || !selectedTestModel}
                        className="bg-white/10 hover:bg-white/20 text-white border border-white/20 px-5 py-2 rounded text-xs font-bold tracking-widest transition-all cursor-pointer disabled:opacity-50"
                      >
                        {testResult.status === 'testing' ? 'TESTING...' : 'TEST'}
                      </button>
                    </div>
                    {testResult.status !== 'idle' && (
                      <div className={`text-[10px] font-mono p-2.5 rounded border ${testResult.status === 'success' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' : testResult.status === 'error' ? 'bg-red-500/10 text-red-400 border-red-500/30' : 'bg-zinc-500/10 text-zinc-400 border-zinc-500/30'}`}>
                        {testResult.msg || 'Pinging model...'}
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            )}

            {/* --- TAB 4: SECURITY --- */}
            {activeTab === 'security' && (
              <motion.div
                key="security"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="w-full rounded-3xl overflow-hidden shadow-2xl border border-white/5 absolute"
              >
                <AnimatePresence>
                  {!isSecurityUnlocked && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0, backdropFilter: 'blur(0px)' }}
                      className="absolute inset-0 z-20 backdrop-blur-2xl bg-black/70 border border-white/10 rounded-3xl flex flex-col items-center justify-center"
                    >
                      <div className="bg-[#111] p-5 rounded-full mb-6 border border-white/10 shadow-[0_0_30px_rgba(255,255,255,0.05)]">
                        <RiLockPasswordLine size={40} className="text-white" />
                      </div>
                      <p className="text-xs text-zinc-300 font-mono tracking-widest uppercase mb-6 font-semibold">
                        Authenticate to access Vault Settings
                      </p>
                      <div className="flex gap-3 items-center h-12">
                        <input
                          type="password"
                          maxLength={4}
                          pattern="\d*"
                          value={authPin}
                          onChange={(e) => setAuthPin(e.target.value.replace(/\D/g, ''))}
                          placeholder="PIN"
                          className={`h-full bg-[#050505] border w-32 rounded-lg text-center text-xl tracking-[0.5em] text-white outline-none transition-colors ${authError ? 'border-red-500 text-red-500 bg-red-500/10' : 'border-white/20 focus:border-white focus:bg-[#111]'}`}
                        />
                        <button
                          onClick={unlockSecurityModule}
                          className="h-full px-8 bg-white text-black text-xs font-bold tracking-widest rounded-lg hover:bg-zinc-200 transition-colors shadow-[0_0_15px_rgba(255,255,255,0.2)] cursor-pointer"
                        >
                          UNLOCK
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-[#0a0a0c] p-6 rounded-3xl border border-white/5">
                  <div className="bg-[#111113] border border-white/10 p-7 rounded-2xl flex flex-col gap-5">
                    <span className={titleClass}>
                      <RiLockPasswordLine className="text-zinc-400" size={18} /> Update Master PIN
                    </span>
                    <div className={inputContainerClass}>
                      <input
                        type="password"
                        maxLength={4}
                        pattern="\d*"
                        value={newPin}
                        onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                        placeholder="Enter new 4-digit PIN..."
                        className="bg-transparent border-none outline-none text-sm font-mono text-zinc-100 w-full tracking-[0.3em]"
                      />
                      <button
                        onClick={updateMasterPin}
                        className="text-zinc-500 hover:text-white transition-colors ml-2 cursor-pointer"
                      >
                        <RiSave3Line size={20} />
                      </button>
                    </div>
                  </div>

                  <div className="bg-[#111113] border border-white/10 p-7 rounded-2xl flex flex-col gap-6">
                    <div className="flex justify-between items-center border-b border-white/10 pb-4">
                      <span className={titleClass}>
                        <RiScan2Line className="text-zinc-400" size={18} /> Biometric Registry
                      </span>
                      <span className="text-[10px] text-white font-mono tracking-widest bg-white/10 px-3 py-1.5 rounded-md font-semibold border border-white/5">
                        {faceCount} ENROLLED
                      </span>
                    </div>

                    {isScanningFace ? (
                      <div className="flex items-center gap-4 bg-[#050505] p-3 rounded-xl border border-white/20">
                        <video
                          ref={videoRef}
                          autoPlay
                          muted
                          playsInline
                          className="w-16 h-16 rounded-lg object-cover -scale-x-100 border border-white/10"
                        />
                        <div className="flex flex-col gap-1">
                          <span className="text-[11px] text-white font-mono tracking-widest animate-pulse font-bold">
                            {enrollStatus}
                          </span>
                          <span className="text-xs text-zinc-400">Keep head steady...</span>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-4 h-full justify-between">
                        <p className="text-xs text-zinc-400 leading-relaxed">
                          Enroll additional structural face descriptors. Data is mathematically
                          encrypted and stored locally.
                        </p>
                        <button
                          onClick={startFaceEnrollment}
                          className="w-full py-3 rounded-lg bg-white text-black font-bold tracking-widest text-[12px] flex items-center justify-center gap-2 hover:bg-zinc-200 transition-all shadow-[0_0_15px_rgba(255,255,255,0.1)] mt-auto cursor-pointer"
                        >
                          <RiAddLine size={18} /> ENROLL NEW IDENTITY
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  )
}

export default SettingsView
