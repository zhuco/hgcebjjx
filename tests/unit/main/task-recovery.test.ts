import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { openAppDatabase } from '../../../src/main/db/client'
import { createTaskQueue } from '../../../src/main/tasks/queue'
import { recoverInterruptedTasks } from '../../../src/main/tasks/recovery'
import type { AppDatabaseConnection } from '../../../src/main/db/client'

describe('task recovery', () => {
  it('moves running tasks back to retryable state on restart', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-task-recovery-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const queue = createTaskQueue({ db: client.db })

      await queue.enqueue({ type: 'capture', entityId: 'source-1' })
      const running = await queue.startNext()
      expect(running?.status).toBe('running')

      const recovered = await recoverInterruptedTasks({ db: client.db })
      expect(Array.isArray(recovered)).toBe(true)
      expect(recovered).toHaveLength(1)
      expect(recovered[0]).toMatchObject({
        id: running?.id,
        status: 'queued',
        retryCount: 1
      })
      expect(recovered[0].startedAt).toBeNull()

      const persisted = client.sqlite
        .prepare('SELECT status, retry_count AS retryCount, started_at AS startedAt FROM publish_tasks WHERE id = ?')
        .get(running?.id) as { status: string; retryCount: number; startedAt: string | null } | undefined

      expect(persisted).toEqual({
        status: 'queued',
        retryCount: 1,
        startedAt: null
      })
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('moves recovered running tasks to failed when retry cap is reached', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-task-recovery-cap-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const queue = createTaskQueue({ db: client.db })

      await queue.enqueue({ type: 'capture', entityId: 'source-retry-cap' })
      const running = await queue.startNext()
      expect(running?.status).toBe('running')

      const recovered = await recoverInterruptedTasks({ db: client.db, maxRetryCount: 1 })
      expect(recovered).toHaveLength(1)
      expect(recovered[0]).toMatchObject({
        id: running?.id,
        status: 'failed',
        retryCount: 1
      })
      expect(recovered[0].completedAt).not.toBeNull()
      expect(recovered[0].lastError).toMatch(/exhausted retries/i)
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
