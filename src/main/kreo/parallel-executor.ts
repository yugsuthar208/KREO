/**
 * KREO Parallel Executor — Non-blocking multi-agent task execution engine
 * Uses Promise.allSettled for true parallel execution with automatic retry
 */

export interface ExecutionResult {
  taskId: string
  success: boolean
  result?: string
  error?: string
  latencyMs: number
  retries: number
}

export interface ExecutableTask {
  id: string
  execute: () => Promise<string>
  maxRetries?: number
  timeoutMs?: number
}

const DEFAULT_TIMEOUT_MS = 30000 // 30s max per task
const DEFAULT_MAX_RETRIES = 3

/**
 * Execute a single task with retry and timeout
 */
async function executeWithRetry(
  task: ExecutableTask,
  retryCount = 0
): Promise<ExecutionResult> {
  const start = Date.now()
  const maxRetries = task.maxRetries ?? DEFAULT_MAX_RETRIES
  const timeoutMs = task.timeoutMs ?? DEFAULT_TIMEOUT_MS

  try {
    // Wrap with timeout
    const result = await Promise.race([
      task.execute(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('KREO_TASK_TIMEOUT')), timeoutMs)
      )
    ])

    return {
      taskId: task.id,
      success: true,
      result,
      latencyMs: Date.now() - start,
      retries: retryCount
    }
  } catch (err: any) {
    const errorMsg = err?.message || String(err)

    if (retryCount < maxRetries && errorMsg !== 'KREO_TASK_TIMEOUT') {
      // Exponential backoff: 500ms, 1000ms, 2000ms
      const delay = Math.pow(2, retryCount) * 500
      await new Promise((r) => setTimeout(r, delay))
      return executeWithRetry(task, retryCount + 1)
    }

    return {
      taskId: task.id,
      success: false,
      error: errorMsg,
      latencyMs: Date.now() - start,
      retries: retryCount
    }
  }
}

/**
 * Execute multiple tasks in TRUE parallel using Promise.allSettled
 * Never throws — always returns results for all tasks
 */
export async function executeParallel(
  tasks: ExecutableTask[]
): Promise<ExecutionResult[]> {
  if (tasks.length === 0) return []

  const promises = tasks.map((task) => executeWithRetry(task))
  const settled = await Promise.allSettled(promises)

  return settled.map((result, i) => {
    if (result.status === 'fulfilled') return result.value
    return {
      taskId: tasks[i].id,
      success: false,
      error: 'EXECUTION_PROMISE_REJECTED',
      latencyMs: 0,
      retries: 0
    }
  })
}

/**
 * Execute tasks sequentially (for dependent tasks)
 */
export async function executeSequential(
  tasks: ExecutableTask[]
): Promise<ExecutionResult[]> {
  const results: ExecutionResult[] = []
  for (const task of tasks) {
    const result = await executeWithRetry(task)
    results.push(result)
    if (!result.success) break // Stop sequential chain on failure
  }
  return results
}

/**
 * Validate task output before accepting
 */
export function validateOutput(result: ExecutionResult): {
  isValid: boolean
  reason?: string
} {
  if (!result.success) return { isValid: false, reason: result.error }
  if (!result.result || result.result.trim().length === 0) {
    return { isValid: false, reason: 'EMPTY_RESPONSE' }
  }
  if (result.result.length < 5) {
    return { isValid: false, reason: 'RESPONSE_TOO_SHORT' }
  }
  return { isValid: true }
}
