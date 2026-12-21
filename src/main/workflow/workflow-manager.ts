import { ipcMain, app } from 'electron'
import path from 'node:path'
import fs from 'node:fs/promises'

interface Workflow {
  name: string
  description?: string
  nodes: unknown[]
  edges: unknown[]
  updatedAt: number
}

type MutationResult = { success: true } | { success: false; error: string }

export default function registerWorkflowManager(): void {
  const directory = app.getPath('userData')
  const file = path.join(directory, 'iris_workflows.json')
  const temporary = file + '.tmp'
  let pending = Promise.resolve()

  async function readWorkflows(): Promise<Workflow[]> {
    try {
      const workflows: unknown = JSON.parse(await fs.readFile(file, 'utf-8'))
      if (!Array.isArray(workflows) || workflows.some((entry: unknown) =>
        !entry || typeof entry !== 'object' || !('name' in entry) || typeof entry.name !== 'string'
      )) throw new Error('Invalid workflow storage format')
      return workflows
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw error
    }
  }

  function mutate(update: (workflows: Workflow[]) => Workflow[]): Promise<MutationResult> {
    const operation = pending.then(async (): Promise<MutationResult> => {
      try {
        const workflows = update(await readWorkflows())
        await fs.mkdir(directory, { recursive: true })
        try {
          await fs.writeFile(temporary, JSON.stringify(workflows, null, 2), 'utf-8')
          await fs.rename(temporary, file)
        } finally {
          await fs.rm(temporary, { force: true }).catch(() => undefined)
        }
        return { success: true }
      } catch (error) {
        return { success: false, error: String(error) }
      }
    })
    pending = operation.then(() => undefined)
    return operation
  }

  ipcMain.handle('load-workflows', async () => {
    try {
      await pending
      return { success: true, workflows: await readWorkflows() }
    } catch (error) {
      return { success: false, error: String(error) }
    }
  })

  ipcMain.handle('save-workflow', (_, workflow?: Omit<Workflow, 'updatedAt'>) => {
    if (typeof workflow?.name !== 'string' || !workflow.name.trim() ||
      !Array.isArray(workflow.nodes) || !Array.isArray(workflow.edges)) {
      return { success: false, error: 'A workflow needs a name, nodes and edges.' }
    }
    const { name, description, nodes, edges } = workflow
    return mutate(workflows => {
      const index = workflows.findIndex(item => item.name === name)
      const saved = { name, description, nodes, edges, updatedAt: Date.now() }
      if (index === -1) workflows.push(saved)
      else workflows[index] = saved
      return workflows
    })
  })

  ipcMain.handle('delete-workflow', (_, request?: { name: string }) => {
    if (typeof request?.name !== 'string' || !request.name.trim()) {
      return { success: false, error: 'A workflow name is required.' }
    }
    return mutate(workflows => workflows.filter(workflow => workflow.name !== request.name))
  })
}
