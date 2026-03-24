import { asc, eq, sql } from 'drizzle-orm'
import type { AppDatabase } from '../db/client'
import { operationLogs } from '../db/schema'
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
        lastError: nextStatus === 'failed' ? '应用重启恢复后超过最大重试次数' : task.lastError
      })
      .where(eq(publishTasks.id, task.id))

    await db.insert(operationLogs).values({
      level: nextStatus === 'failed' ? 'warn' : 'info',
      action: '任务恢复',
      operator: '系统',
      details: JSON.stringify({
        taskId: task.id,
        fromStatus: 'running',
        toStatus: nextStatus,
        reason: nextStatus === 'failed' ? '应用重启后超过最大重试次数' : '应用重启后重新放回队列等待执行'
      })
    })

    const updatedRows = await db.select().from(publishTasks).where(eq(publishTasks.id, task.id)).limit(1)
    const updated = updatedRows.at(0)
    if (updated) {
      recovered.push(toPersistedTask(updated))
    }
  }

  return recovered
}
