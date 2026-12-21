/**
 * KREO Manager Brain — Central AI orchestration controller
 * Decomposes tasks, routes to models, executes in parallel, validates output
 */

import { kreoRouter, RoutingContext, ModelConfig } from './model-router'

export interface KreoTask {
  id: string
  description: string
  type: RoutingContext['taskType']
  urgency: RoutingContext['urgency']
  dependencies?: string[] // IDs of tasks that must complete first
  status: 'pending' | 'running' | 'done' | 'failed' | 'retrying'
  result?: string
  error?: string
  modelUsed?: string
  startTime?: number
  endTime?: number
  retryCount: number
}

export interface TaskPlan {
  planId: string
  userInput: string
  tasks: KreoTask[]
  createdAt: number
}

export interface AgentState {
  taskId: string
  taskDescription: string
  model: string
  status: KreoTask['status']
  elapsedMs: number
  retries: number
}

class KreoManagerBrain {
  private activePlan: TaskPlan | null = null
  private agentStates: Map<string, AgentState> = new Map()
  private listeners: ((states: AgentState[]) => void)[] = []

  onAgentUpdate(cb: (states: AgentState[]) => void) {
    this.listeners.push(cb)
  }

  private emit() {
    const states = Array.from(this.agentStates.values())
    this.listeners.forEach((cb) => cb(states))
  }

  private updateAgent(taskId: string, update: Partial<AgentState>) {
    const existing = this.agentStates.get(taskId)
    if (existing) {
      this.agentStates.set(taskId, { ...existing, ...update })
    } else {
      this.agentStates.set(taskId, {
        taskId,
        taskDescription: '',
        model: 'PENDING',
        status: 'pending',
        elapsedMs: 0,
        retries: 0,
        ...update
      })
    }
    this.emit()
  }

  /**
   * Main entry point: analyze user input and create execution plan
   */
  analyzeIntent(userInput: string): TaskPlan {
    const planId = `plan_${Date.now()}`
    const normalized = userInput.toLowerCase()

    const tasks: KreoTask[] = []

    // Task type detection heuristics
    const isCodingTask =
      normalized.includes('code') ||
      normalized.includes('write') ||
      normalized.includes('debug') ||
      normalized.includes('fix') ||
      normalized.includes('build') ||
      normalized.includes('function') ||
      normalized.includes('script')

    const isSpeedTask =
      normalized.includes('quick') ||
      normalized.includes('fast') ||
      normalized.includes('immediately') ||
      normalized.includes('now')

    const isAnalysisTask =
      normalized.includes('analyze') ||
      normalized.includes('research') ||
      normalized.includes('compare') ||
      normalized.includes('explain') ||
      normalized.includes('summarize')

    let taskType: RoutingContext['taskType'] = 'general'
    if (isCodingTask) taskType = 'coding'
    else if (isAnalysisTask) taskType = 'analysis'
    else if (isSpeedTask) taskType = 'speed'

    // Simple single-task plan for now (parallel expansion in Phase 2)
    tasks.push({
      id: `task_${Date.now()}_0`,
      description: userInput,
      type: taskType,
      urgency: isSpeedTask ? 'high' : 'normal',
      status: 'pending',
      retryCount: 0
    })

    this.activePlan = { planId, userInput, tasks, createdAt: Date.now() }
    return this.activePlan
  }

  /**
   * Get current agent states for UI display
   */
  getAgentStates(): AgentState[] {
    return Array.from(this.agentStates.values())
  }

  getActivePlan(): TaskPlan | null {
    return this.activePlan
  }

  getRouterStatus() {
    return kreoRouter.getModelStatus()
  }

  selectBestModel(task: KreoTask): ModelConfig | null {
    return kreoRouter.getBestModel({
      taskType: task.type,
      urgency: task.urgency,
      contextLength: task.description.length
    })
  }

  clearStates() {
    this.agentStates.clear()
    this.emit()
  }
}

export const kreoManagerBrain = new KreoManagerBrain()
