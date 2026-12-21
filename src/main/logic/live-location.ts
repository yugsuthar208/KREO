import { IpcMain } from 'electron'
import { exec } from 'child_process'

let cachedLocation: any = null
let isFetchingLocation = false

async function resolveLocationFast(): Promise<any> {
  if (cachedLocation) return cachedLocation
  if (isFetchingLocation) return cachedLocation
  isFetchingLocation = true

  const defaultTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata'

  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 2500)

    const ipRes = await fetch('http://ip-api.com/json/', { signal: controller.signal })
    clearTimeout(timeoutId)
    const ipData = await ipRes.json()

    if (ipData && ipData.status === 'success') {
      cachedLocation = {
        city: ipData.city || 'Local',
        region: ipData.regionName || '',
        country: ipData.country || 'India',
        lat: ipData.lat || 0,
        lon: ipData.lon || 0,
        timezone: ipData.timezone || defaultTz,
        fullString: `${ipData.city || 'Local'}, ${ipData.regionName || ''}, ${ipData.country || 'India'}`.replace(/^, |, $/g, '')
      }
      return cachedLocation
    }
  } catch {} finally {
    isFetchingLocation = false
  }

  // Fallback to instant local timezone context if network fails
  if (!cachedLocation) {
    cachedLocation = {
      city: 'Local Workstation',
      region: '',
      country: '',
      lat: 0,
      lon: 0,
      timezone: defaultTz,
      fullString: `Local Workstation (${defaultTz})`
    }
  }

  return cachedLocation
}

export default function registerLocationHandlers(ipcMain: IpcMain) {
  // Pre-fetch in background at startup so it's instantly available
  setTimeout(() => {
    resolveLocationFast().catch(() => {})
  }, 100)

  ipcMain.removeHandler('get-live-location')
  ipcMain.handle('get-live-location', async () => {
    if (cachedLocation) {
      return cachedLocation
    }
    return resolveLocationFast()
  })
}
