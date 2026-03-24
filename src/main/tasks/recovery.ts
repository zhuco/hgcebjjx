import { asc, eq, sql } from 'drizzle-orm'
import type { AppDatabase } from '../db/client'
import { publishTasks } from '../db/schema/publish'
import type { PersistedTask, TaskStatus } from './types'
import { toPersistedTask } from './persisted-task'

export interface RecoverInterruptedTasksOptions {
  db: AppDatabase
  maxRetryCount?: number
}

export async function recoverInterruptedTasks({
  db,
  maxRetryCount = 3
}: RecoverInterruptedTasksOptions): Promise<PersistedTask[]> {
  const runningTasks = await db
    .select()
    .from(publishTasks)
    .where(eq(publishTasks.status, 'running'))
    .orderBy(asc(publishTasks.createdAt))

  const recovered: PersistedTask[] = []
  for (const task of runningTasks) {
    const nextRetryCount = task.retryCount + 1
    const nextStatus: TaskStatus = nextRetryCount >= maxRetryCount ? 'failed' : 'queued'

    await db
      .update(publishTasks)
      .set({
        status: nextStatus,
        retryCount: sql`${publishTasks.retryCount} + 1`,
        startedAt: nextStatus === 'queued' ? null : task.startedAt,
        completedAt: nextStatus === 'failed' ? sql`CURRENT_TIMESTAMP` : null,
        updatedAt: sql`CURRENT_TIMESTAMP`,
        lastError: nextStatus === 'failed' ? 'Task exhausted retries after app restart recovery' : task.lastError
      })
      .where(eq(publishTasks.id, task.id))

    const updatedRows = await db.select().from(publishTasks).where(eq(publishTasks.id, task.id)).limit(1)
    const updated = updatedRows.at(0)
    if (updated) {
      recovered.push(toPersistedTask(updated))
    }
  }

  return recovered
}
