export const ghostType = async (text: string, targetApp?: string) => {
  try {
    const actions = [{ type: 'type', text: text, strategy: 'auto' }]
    const res: any = await window.electron.ipcRenderer.invoke('ghost-sequence', { actions, targetApp })
    if (res && res.status === 'CANCELLED') {
      return '🛑 Typing was cancelled by user.'
    }
    if (res && res.status === 'FOCUS_LOST') {
      return `⚠️ Typing stopped: ${res.message || 'Target window lost focus.'}`
    }
    if (res && res.status === 'FAILED') {
      return `❌ Typing failed: ${res.message || 'unknown error'}`
    }
    return '✅ Typing complete.'
  } catch (error) {
    return '❌ Failed to type.'
  }
}

export const executeGhostSequence = async (input: string | any[], targetApp?: string) => {
  try {
    const actions = typeof input === 'string' ? JSON.parse(input) : input
    const res: any = await window.electron.ipcRenderer.invoke('ghost-sequence', { actions, targetApp })
    if (res && res.status === 'CANCELLED') {
      return '🛑 Sequence was cancelled by user.'
    }
    if (res && res.status === 'FOCUS_LOST') {
      return `⚠️ Sequence stopped: ${res.message || 'Target window lost focus.'}`
    }
    if (res && res.status === 'INVALID_ACTION') {
      return `❌ Invalid action in sequence: ${res.message}`
    }
    if (res && !res.success) {
      return `❌ Sequence failed: ${res.message || res.status}`
    }
    return '✅ Sequence executed successfully.'
  } catch (error) {
    return '❌ Failed to execute sequence. Invalid JSON.'
  }
}
