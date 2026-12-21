export const openApp = async (appName: string) => {
  try {
    const result: any = await window.electron.ipcRenderer.invoke('open-app', appName)
    if (result && result.success) return result.message || `Success: ${appName} is opening.`
    return `Error: ${result?.error || result?.message || 'Failed to open application.'}`
  } catch (err) {
    return `System Error: ${err}`
  }
}

export const performWebSearch = async (query: string) => {
  try {
    const res: any = await window.electron.ipcRenderer.invoke('browser-task-run', query)
    return res?.message || (res?.success ? `Completed web task for: ${query}` : `Failed to execute web task for: ${query}`)
  } catch (err: any) {
    return `Web search error: ${err?.message || err}`
  }
}

export const closeApp = async (appName: string) => {
  try {
    const result: any = await window.electron.ipcRenderer.invoke('close-app', appName)
    if (result && result.success) return result.message || `✅ Terminated ${appName}.`
    return result?.message || `⚠️ Failed to close ${appName}. ${result?.error || 'It might not be running.'}`
  } catch (err) {
    return `System Error: Termination failed (${err}).`
  }
}
