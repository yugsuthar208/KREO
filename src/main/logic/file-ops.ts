import { IpcMain } from 'electron'
import fs from 'fs/promises'
import { securityAuditor } from '../core/security/SecurityAuditor'

export default function registerFileOps(ipcMain: IpcMain) {
  ipcMain.handle('file-ops', async (_event, { operation, sourcePath, destPath }) => {
    try {
      // 1. Validate source path
      const srcValidation = securityAuditor.validatePath(sourcePath, false)
      if (!srcValidation.valid) {
        return `Security Error: ${srcValidation.error}`
      }
      const safeSource = srcValidation.sanitizedPath!

      // 2. Validate destination path if provided
      let safeDest: string | undefined
      if (destPath) {
        const destValidation = securityAuditor.validatePath(destPath, false)
        if (!destValidation.valid) {
          return `Security Error: ${destValidation.error}`
        }
        safeDest = destValidation.sanitizedPath!
      }

      switch (operation) {
        case 'copy':
          if (!safeDest) return 'Error: Destination path required for copy.'
          await fs.cp(safeSource, safeDest, { recursive: true })
          return `Success: Copied to ${safeDest}`

        case 'move':
          if (!safeDest) return 'Error: Destination path required for move.'
          await fs.rename(safeSource, safeDest)
          return `Success: Moved to ${safeDest}`

        case 'delete':
          if (srcValidation.isSystemCritical) {
            return `Security Error: Deletion of critical system path '${safeSource}' is blocked.`
          }
          await fs.rm(safeSource, { recursive: true, force: true })
          return `Success: Deleted ${safeSource}`

        default:
          return `Error: Unknown operation '${operation}'`
      }
    } catch (err) {
      return `System Error: ${err}`
    }
  })
}
