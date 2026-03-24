export type TaskStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'paused'

export interface PersistedTask {
  id: string
  type: string
  entityId: string
  status: TaskStatus
  retryCount: number
  lastError: string | null
  startedAt: string | null
  completedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface EnqueueTaskInput {
  type: string
  entityId: string
}
