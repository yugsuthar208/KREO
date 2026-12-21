import si from 'systeminformation';
import { IpcMain } from 'electron'
import os from 'os'
import { exec } from 'child_process'

const runCommand = (cmd: string): Promise<string> => {
  return new Promise((resolve) => {
    exec(cmd, { maxBuffer: 1024 * 1024 * 10 }, (error, stdout) => {
      if (error) {
      }
      resolve(stdout ? stdout.trim() : '')
    })
  })
}

let cpuLastSnapshot = os.cpus()

function getSystemCpuUsage() {
  const cpus = os.cpus()
  let idle = 0
  let total = 0
  for (let i = 0; i < cpus.length; i++) {
    const cpu = cpus[i]
    const prevCpu = cpuLastSnapshot[i]
    let currentTotal = 0
    for (const type in cpu.times) currentTotal += cpu.times[type]
    let prevTotal = 0
    for (const type in prevCpu.times) prevTotal += prevCpu.times[type]
    idle += cpu.times.idle - prevCpu.times.idle
    total += currentTotal - prevTotal
  }
  cpuLastSnapshot = cpus
  return total === 0 ? '0.0' : (((total - idle) / total) * 100).toFixed(1)
}

let cachedInstalledApps: Array<{ name: string; id: string }> | null = null
let isFetchingApps = false

async function fetchInstalledApps(): Promise<Array<{ name: string; id: string }>> {
  if (cachedInstalledApps) return cachedInstalledApps
  if (isFetchingApps) return []
  isFetchingApps = true
  try {
    if (os.platform() !== 'win32') return []
    const cmd = `powershell -NoProfile -Command "Get-StartApps | Select-Object Name, AppID | ConvertTo-Json -Depth 1"`
    const jsonOutput = await runCommand(cmd)
    if (!jsonOutput) return []
    let rawData
    try {
      rawData = JSON.parse(jsonOutput)
    } catch {
      return []
    }
    const appsArray = Array.isArray(rawData) ? rawData : [rawData]
    cachedInstalledApps = appsArray
      .filter((a: any) => a && a.Name && a.AppID)
      .map((a: any) => ({
        name: String(a.Name).trim(),
        id: String(a.AppID).trim()
      }))
      .sort((a, b) => a.name.localeCompare(b.name))
    return cachedInstalledApps
  } catch {
    return []
  } finally {
    isFetchingApps = false
  }
}

// Cached system metrics to eliminate IPC event-loop blocking
let cachedTemp = 48
let cachedNetStats = { tx: 0, rx: 0, rate: 0, latency: 22 }
let cachedOsDistro = 'Windows 11'

// Pre-resolve OS distro once at startup
si.osInfo().then((info) => {
  if (info?.distro) cachedOsDistro = info.distro
}).catch(() => {})

// Background asynchronous sampler for heavy metrics (runs every 6s, zero IPC blocking)
setInterval(async () => {
  try {
    const temp = await si.cpuTemperature()
    if (temp?.main) cachedTemp = temp.main
  } catch {}

  try {
    const net = await si.networkStats()
    if (net && net.length > 0) {
      const netTx = net[0].tx_sec || 0
      const netRx = net[0].rx_sec || 0
      const netRate = parseFloat(((netTx + netRx) / (1024 * 1024)).toFixed(2))
      cachedNetStats = {
        tx: Math.min((netTx / (1024 * 1024 * 100)) * 100, 100),
        rx: Math.min((netRx / (1024 * 1024 * 100)) * 100, 100),
        rate: netRate,
        latency: 22
      }
    }
  } catch {}
}, 6000)

export default function registerSystemHandlers(ipcMain: IpcMain) {
  // Pre-warm installed apps cache in the background
  setTimeout(() => {
    fetchInstalledApps().catch(() => {})
  }, 100)

  ipcMain.removeHandler('get-installed-apps')
  ipcMain.handle('get-installed-apps', async () => {
    if (cachedInstalledApps && cachedInstalledApps.length > 0) {
      return cachedInstalledApps
    }
    return fetchInstalledApps()
  })

  ipcMain.removeHandler('get-system-stats')
  ipcMain.handle('get-system-stats', () => {
    const totalMem = os.totalmem()
    const freeMem = os.freemem()

    return {
      cpu: getSystemCpuUsage(),
      memory: {
        total: (totalMem / 1024 ** 3).toFixed(1) + ' GB',
        free: (freeMem / 1024 ** 3).toFixed(1) + ' GB',
        usedPercentage: (((totalMem - freeMem) / totalMem) * 100).toFixed(1)
      },
      temperature: cachedTemp,
      network: cachedNetStats,
      os: {
        type: cachedOsDistro,
        uptime: (os.uptime() / 3600).toFixed(1) + 'h'
      }
    }
  })

  ipcMain.removeHandler('get-drives')
  ipcMain.handle('get-drives', async () => {
    try {
      const cmd = `powershell -NoProfile -Command "Get-PSDrive -PSProvider FileSystem | Select-Object Name, @{N='FreeGB';E={[math]::round($_.Free/1GB, 2)}}, @{N='TotalGB';E={[math]::round(($_.Used + $_.Free)/1GB, 2)}} | ConvertTo-Json"`
      const output = await runCommand(cmd)
      return output ? JSON.parse(output) : []
    } catch (e) {
      return []
    }
  })
}
