import fs from 'fs/promises'
import path from 'path'
import { IpcMain, App } from 'electron'

export default function registerIpcHandlers({ ipcMain, app }: { ipcMain: IpcMain; app: App }) {
  const CHAT_DIR = path.resolve(app.getPath('userData'), 'Chat')
  const FILE_PATH = path.join(CHAT_DIR, 'kreo_memory.json')
  type ChatEntry = { role: string; content: string; timestamp: string }
  let history: ChatEntry[] = []
  const loaded = fs
    .readFile(FILE_PATH, 'utf-8')
    .then((data) => {
      const parsed: unknown = JSON.parse(data)
      if (Array.isArray(parsed)) {
        history = parsed
          .filter(
            (entry): entry is ChatEntry =>
              typeof entry?.role === 'string' &&
              typeof entry?.content === 'string' &&
              typeof entry?.timestamp === 'string'
          )
          .slice(-20)
      }
    })
    .catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT')
        console.error('[ChatMemory] Unable to load history:', error.message)
    })
  // Serialize writes so simultaneous messages cannot overwrite each other.
  let writes = loaded
  let pendingWrites = 0
  let draining = false
  app.on('before-quit', (event) => {
    if (!pendingWrites) return
    event.preventDefault()
    if (draining) return
    draining = true
    void writes.then(() => app.quit())
  })

  ipcMain.removeHandler('add-message')
  ipcMain.removeHandler('get-history')

  ipcMain.handle('add-message', async (_event, msg) => {
    try {
      if (draining || typeof msg?.role !== 'string' || typeof msg?.parts?.[0]?.text !== 'string')
        return false
      await loaded
      if (draining) return false
      const newEntry: ChatEntry = {
        role: msg.role,
        content: msg.parts[0].text,
        timestamp: new Date().toISOString()
      }
      history.push(newEntry)

      if (history.length > 20) history = history.slice(-20)

      const snapshot = JSON.stringify(history, null, 2)
      pendingWrites++
      const write = writes.then(async () => {
        await fs.mkdir(CHAT_DIR, { recursive: true })
        const temporaryPath = `${FILE_PATH}.tmp`
        await fs.writeFile(temporaryPath, snapshot)
        await fs.rename(temporaryPath, FILE_PATH)
      })
      writes = write.catch((error: Error) =>
        console.error('[ChatMemory] Persistence failed:', error.message)
      )
      try {
        await write
      } finally {
        pendingWrites--
      }
      return true
    } catch (err) {
      return false
    }
  })

  ipcMain.handle('get-history', async () => {
    try {
      await loaded
      return history.map((m) => ({
        role: m.role === 'iris' || m.role === 'kreo' ? 'model' : m.role,
        parts: [{ text: m.content }]
      }))
    } catch (err) {}
    return []
  })
}
