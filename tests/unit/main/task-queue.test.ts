import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { openAppDatabase } from '../../../src/main/db/client'
import { createTaskQueue } from '../../../src/main/tasks/queue'
import type { AppDatabaseConnection } from '../../../src/main/db/client'

function createTempRoot(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix))
}

describe('task queue', () => {
  it('persists a queued task before execution', async () => {
    const rootDir = createTempRoot('hgcebjjx-task-queue-')
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const queue = createTaskQueue({ db: client.db })

      const task = await queue.enqueue({ type: 'capture', entityId: 'source-1' })

      expect(task.status).toBe('queued')

      const persisted = client.sqlite
        .prepare(
          'SELECT id, task_type AS type, entity_id AS entityId, status, retry_count AS retryCount FROM publish_tasks WHERE id = ?'
        )
        .get(task.id) as
        | { id: string; type: string; entityId: string; status: string; retryCount: number }
        | undefined

      expect(persisted).toEqual({
        id: task.id,
        type: 'capture',
        entityId: 'source-1',
        status: 'queued',
        retryCount: 0
      })
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('claims a queued task only once under concurrent startNext calls', async () => {
    const rootDir = createTempRoot('hgcebjjx-task-queue-race-')
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const queueA = createTaskQueue({ db: client.db })
      const queueB = createTaskQueue({ db: client.db })

      const queued = await queueA.enqueue({ type: 'capture', entityId: 'source-race' })

      const [a, b] = await Promise.all([queueA.startNext(), queueB.startNext()])
      const claimed = [a, b].filter((task): task is NonNullable<typeof task> => task !== null)

      expect(claimed).toHaveLength(1)
      expect(claimed[0].id).toBe(queued.id)
      expect(claimed[0].status).toBe('running')

      const persisted = client.sqlite
        .prepare('SELECT status FROM publish_tasks WHERE id = ?')
        .get(queued.id) as { status: string } | undefined
      expect(persisted?.status).toBe('running')
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('marks a running task as succeeded', async () => {
    const rootDir = createTempRoot('hgcebjjx-task-queue-success-')
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const queue = createTaskQueue({ db: client.db })
      await queue.enqueue({ type: 'capture', entityId: 'source-success' })
      const running = await queue.startNext()
      expect(running?.status).toBe('running')

      const succeeded = await queue.markSucceeded(running!.id)
      expect(succeeded.status).toBe('succeeded')
      expect(succeeded.completedAt).not.toBeNull()
      expect(succeeded.lastError).toBeNull()
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('marks a running task as failed and increments retry count', async () => {
    const rootDir = createTempRoot('hgcebjjx-task-queue-fail-')
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const queue = createTaskQueue({ db: client.db })
      await queue.enqueue({ type: 'capture', entityId: 'source-fail' })
      const running = await queue.startNext()
      expect(running?.status).toBe('running')

      const failed = await queue.markFailed(running!.id, 'network timeout')
      expect(failed.status).toBe('failed')
      expect(failed.retryCount).toBe(1)
      expect(failed.lastError).toBe('network timeout')
      expect(failed.completedAt).not.toBeNull()
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('cancels queued and running tasks to paused state', async () => {
    const rootDir = createTempRoot('hgcebjjx-task-queue-cancel-')
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const queue = createTaskQueue({ db: client.db })

      const queued = await queue.enqueue({ type: 'capture', entityId: 'source-cancel-queued' })
      const pausedQueued = await queue.cancel(queued.id)
      expect(pausedQueued.status).toBe('paused')

      await queue.enqueue({ type: 'capture', entityId: 'source-cancel-running' })
      const running = await queue.startNext()
      const pausedRunning = await queue.cancel(running!.id)
      expect(pausedRunning.status).toBe('paused')
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('enforces terminal and incompatible state transition constraints', async () => {
    const rootDir = createTempRoot('hgcebjjx-task-queue-transition-')
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const queue = createTaskQueue({ db: client.db })

      const queued = await queue.enqueue({ type: 'capture', entityId: 'source-transition-queued' })
      await expect(queue.markSucceeded(queued.id)).rejects.toThrow(/invalid task transition/i)
      await expect(queue.markFailed(queued.id, 'should-fail')).rejects.toThrow(/invalid task transition/i)

      await queue.enqueue({ type: 'capture', entityId: 'source-transition-running' })
      const running = await queue.startNext()
      const succeeded = await queue.markSucceeded(running!.id)
      expect(succeeded.status).toBe('succeeded')

      await expect(queue.cancel(succeeded.id)).rejects.toThrow(/invalid task transition/i)
      await expect(queue.markFailed(succeeded.id, 'late-error')).rejects.toThrow(/invalid task transition/i)
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
