import { randomUUID } from 'node:crypto'
import { and, asc, eq, sql } from 'drizzle-orm'
import type { AppDatabase } from '../db/client'
import { publishTasks } from '../db/schema/publish'
import type { EnqueueTaskInput, PersistedTask, TaskStatus } from './types'

export interface TaskQueue {
  enqueue(input: EnqueueTaskInput): Promise<PersistedTask>
  startNext(): Promise<PersistedTask | null>
  markSucceeded(taskId: string): Promise<PersistedTask>
  markFailed(taskId: string, errorMessage?: string): Promise<PersistedTask>
  cancel(taskId: string): Promise<PersistedTask>
  list(status?: TaskStatus): Promise<PersistedTask[]>
}

export interface CreateTaskQueueOptions {
  db: AppDatabase
}

type PublishTaskRow = typeof publishTasks.$inferSelect

function toPersistedTask(row: PublishTaskRow): PersistedTask {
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

async function getTaskById(db: AppDatabase, taskId: string): Promise<PersistedTask | null> {
  const rows = await db.select().from(publishTasks).where(eq(publishTasks.id, taskId)).limit(1)
  const row = rows.at(0)
  return row ? toPersistedTask(row) : null
}

export function createTaskQueue({ db }: CreateTaskQueueOptions): TaskQueue {
  return {
    async enqueue(input) {
      const taskId = randomUUID()
      await db.insert(publishTasks).values({
        id: taskId,
        taskType: input.type,
        entityId: input.entityId,
        status: 'queued',
        retryCount: 0
      })

      const task = await getTaskById(db, taskId)
      if (!task) {
        throw new Error(`Task was not persisted: ${taskId}`)
      }

      return task
    },

    async startNext() {
      const nextRows = await db
        .select()
        .from(publishTasks)
        .where(eq(publishTasks.status, 'queued'))
        .orderBy(asc(publishTasks.createdAt))
        .limit(1)
      const next = nextRows.at(0)
      if (!next) {
        return null
      }

      await db
        .update(publishTasks)
        .set({
          status: 'running',
          startedAt: sql`CURRENT_TIMESTAMP`,
          updatedAt: sql`CURRENT_TIMESTAMP`
        })
        .where(and(eq(publishTasks.id, next.id), eq(publishTasks.status, 'queued')))

      const started = await getTaskById(db, next.id)
      if (!started || started.status !== 'running') {
        return null
      }

      return started
    },

    async markSucceeded(taskId) {
      await db
        .update(publishTasks)
        .set({
          status: 'succeeded',
          completedAt: sql`CURRENT_TIMESTAMP`,
          lastError: null,
          updatedAt: sql`CURRENT_TIMESTAMP`
        })
        .where(eq(publishTasks.id, taskId))

      const updated = await getTaskById(db, taskId)
      if (!updated) {
        throw new Error(`Task not found: ${taskId}`)
      }

      return updated
    },

    async markFailed(taskId, errorMessage) {
      await db
        .update(publishTasks)
        .set({
          status: 'failed',
          retryCount: sql`${publishTasks.retryCount} + 1`,
          completedAt: sql`CURRENT_TIMESTAMP`,
          lastError: errorMessage ?? null,
          updatedAt: sql`CURRENT_TIMESTAMP`
        })
        .where(eq(publishTasks.id, taskId))

      const updated = await getTaskById(db, taskId)
      if (!updated) {
        throw new Error(`Task not found: ${taskId}`)
      }

      return updated
    },

    async cancel(taskId) {
      await db
        .update(publishTasks)
        .set({
          status: 'paused',
          completedAt: sql`CURRENT_TIMESTAMP`,
          updatedAt: sql`CURRENT_TIMESTAMP`
        })
        .where(eq(publishTasks.id, taskId))

      const updated = await getTaskById(db, taskId)
      if (!updated) {
        throw new Error(`Task not found: ${taskId}`)
      }

      return updated
    },

    async list(status) {
      if (status) {
        const rows = await db
          .select()
          .from(publishTasks)
          .where(eq(publishTasks.status, status))
          .orderBy(asc(publishTasks.createdAt))
        return rows.map(toPersistedTask)
      }

      const rows = await db.select().from(publishTasks).orderBy(asc(publishTasks.createdAt))
      return rows.map(toPersistedTask)
    }
  }
}

