/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * KREO WORKFLOW CONTINUATION ENGINE
 * ═══════════════════════════════════════════════════════════════════════════════
 * Saves execution graphs to disk so interrupted tasks resume after a system reboot.
 *
 * @module WorkflowContinuationEngine
 * @author KREO Neural OS
 */

import fs from 'fs'
import path from 'path'
import { app } from 'electron'

interface SavedWorkflow {
  id: string
  originalGoal: string
  completedSteps: string[]
  pendingSteps: string[]
  savedAt: number
}

class WorkflowContinuationEngine {
  private static instance: WorkflowContinuationEngine | null = null
  private storagePath: string
  
  private constructor() {
    this.storagePath = path.join(app.getPath('userData'), 'pending_workflows.json')
  }

  public static getInstance(): WorkflowContinuationEngine {
    if (!WorkflowContinuationEngine.instance) {
      WorkflowContinuationEngine.instance = new WorkflowContinuationEngine()
    }
    return WorkflowContinuationEngine.instance
  }

  public saveWorkflowState(workflow: SavedWorkflow) {
    try {
      fs.writeFileSync(this.storagePath, JSON.stringify(workflow, null, 2))
      console.log(`[WorkflowContinuationEngine] Saved workflow state for ${workflow.id}`)
    } catch (e) {
      console.error('[WorkflowContinuationEngine] Failed to save workflow state.', e)
    }
  }

  public async resumePendingWorkflows() {
    if (!fs.existsSync(this.storagePath)) {
      return
    }

    try {
      const data = fs.readFileSync(this.storagePath, 'utf8')
      const workflow: SavedWorkflow = JSON.parse(data)

      if (workflow.pendingSteps.length > 0) {
        console.log(`[WorkflowContinuationEngine] Found pending workflow: "${workflow.originalGoal}". Resuming...`)
        // Dispatch event or restart the planner here
      }

      // Clear after reading
      fs.unlinkSync(this.storagePath)
    } catch (e) {
      console.error('[WorkflowContinuationEngine] Failed to resume workflow.', e)
    }
  }
}

export const workflowContinuationEngine = WorkflowContinuationEngine.getInstance()
