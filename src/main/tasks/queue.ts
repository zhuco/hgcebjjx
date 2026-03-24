import { randomUUID } from 'node:crypto'
import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import type { AppDatabase } from '../db/client'
import { publishTasks } from '../db/schema/publish'
import type { EnqueueTaskInput, PersistedTask, TaskStatus } from './types'
import { toPersistedTask, type PublishTaskRow } from './persisted-task'

export interface TaskQueue {
  enqueue(input: EnqueueTaskInput): Promise<PersistedTask>
  get(taskId: string): Promise<PersistedTask | null>
  startNext(): Promise<PersistedTask | null>
  startNextByType(taskType: string): Promise<PersistedTask | null>
  startById(taskId: string): Promise<PersistedTask | null>
  markSucceeded(taskId: string): Promise<PersistedTask>
  markFailed(taskId: string, errorMessage?: string): Promise<PersistedTask>
  cancel(taskId: string): Promise<PersistedTask>
  list(status?: TaskStatus): Promise<PersistedTask[]>
}

export interface CreateTaskQueueOptions {
  db: AppDatabase
}

async function getTaskById(db: AppDatabase, taskId: string): Promise<PersistedTask | null> {
  const rows = await db.select().from(publishTasks).where(eq(publishTasks.id, taskId)).limit(1)
  const row = rows.at(0)
  return row ? toPersistedTask(row) : null
}

function formatAllowedStates(states: TaskStatus[]): string {
  return states.join(', ')
}

async function requireTransitionResult(
  db: AppDatabase,
  updatedRows: PublishTaskRow[],
  taskId: string,
  action: string,
  allowedFrom: TaskStatus[]
): Promise<PersistedTask> {
  const updated = updatedRows.at(0)
  if (updated) {
    return toPersistedTask(updated)
  }

  const current = await getTaskById(db, taskId)
  if (!current) {
    throw new Error(`Task not found: ${taskId}`)
  }

  throw new Error(
    `Invalid task transition: cannot ${action} task ${taskId} from "${current.status}" (allowed: ${formatAllowedStates(allowedFrom)})`
  )
}

export function createTaskQueue({ db }: CreateTaskQueueOptions): TaskQueue {
  async function claimNextQueuedTask(taskType?: string): Promise<PersistedTask | null> {
    const typeFilterSql = taskType ? sql`AND ${publishTasks.taskType} = ${taskType}` : sql``
    const claimTypeGuardSql = taskType ? sql`AND ${publishTasks.taskType} = ${taskType}` : sql``

    const claimedRows = await db
      .update(publishTasks)
      .set({
        status: 'running',
        startedAt: sql`CURRENT_TIMESTAMP`,
        updatedAt: sql`CURRENT_TIMESTAMP`
      })
      .where(sql`${publishTasks.id} = (
          SELECT ${publishTasks.id}
          FROM ${publishTasks}
          WHERE ${publishTasks.status} = 'queued'
          ${typeFilterSql}
          ORDER BY ${publishTasks.createdAt} ASC, ${publishTasks.id} ASC
          LIMIT 1
        )
        AND ${publishTasks.status} = 'queued'
        ${claimTypeGuardSql}`)
      .returning()

    const claimed = claimedRows.at(0)
    return claimed ? toPersistedTask(claimed) : null
  }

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

    async get(taskId) {
      return getTaskById(db, taskId)
    },

    async startNext() {
      return claimNextQueuedTask()
    },

    async startNextByType(taskType) {
      return claimNextQueuedTask(taskType)
    },

    async startById(taskId) {
      const claimedRows = await db
        .update(publishTasks)
        .set({
          status: 'running',
          startedAt: sql`CURRENT_TIMESTAMP`,
          updatedAt: sql`CURRENT_TIMESTAMP`
        })
        .where(and(eq(publishTasks.id, taskId), eq(publishTasks.status, 'queued')))
        .returning()

      const claimed = claimedRows.at(0)
      return claimed ? toPersistedTask(claimed) : null
    },

    async markSucceeded(taskId) {
      const updatedRows = await db
        .update(publishTasks)
        .set({
          status: 'succeeded',
          completedAt: sql`CURRENT_TIMESTAMP`,
          lastError: null,
          updatedAt: sql`CURRENT_TIMESTAMP`
        })
        .where(and(eq(publishTasks.id, taskId), eq(publishTasks.status, 'running')))
        .returning()

      return requireTransitionResult(db, updatedRows, taskId, 'mark as succeeded', ['running'])
    },

    async markFailed(taskId, errorMessage) {
      const updatedRows = await db
        .update(publishTasks)
        .set({
          status: 'failed',
          retryCount: sql`${publishTasks.retryCount} + 1`,
          completedAt: sql`CURRENT_TIMESTAMP`,
          lastError: errorMessage ?? null,
          updatedAt: sql`CURRENT_TIMESTAMP`
        })
        .where(and(eq(publishTasks.id, taskId), eq(publishTasks.status, 'running')))
        .returning()

      return requireTransitionResult(db, updatedRows, taskId, 'mark as failed', ['running'])
    },

    async cancel(taskId) {
      const allowedFrom: TaskStatus[] = ['queued', 'running']
      const updatedRows = await db
        .update(publishTasks)
        .set({
          status: 'paused',
          completedAt: sql`CURRENT_TIMESTAMP`,
          updatedAt: sql`CURRENT_TIMESTAMP`
        })
        .where(and(eq(publishTasks.id, taskId), inArray(publishTasks.status, allowedFrom)))
        .returning()

      return requireTransitionResult(db, updatedRows, taskId, 'cancel', allowedFrom)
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
