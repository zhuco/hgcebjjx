import type { publishTasks } from '../db/schema/publish'
import type { PersistedTask, TaskStatus } from './types'

export type PublishTaskRow = typeof publishTasks.$inferSelect

export function toPersistedTask(row: PublishTaskRow): PersistedTask {
  return {
    id: row.id,
    type: row.taskType,
    entityId: row.entityId,
    status: row.status as TaskStatus,
    retryCount: row.retryCount,
    lastError: row.lastError ?? null,
    startedAt: row.startedAt ?? null,
    completedAt: row.completedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  }
}

