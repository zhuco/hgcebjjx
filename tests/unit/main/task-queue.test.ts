import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { openAppDatabase } from '../../../src/main/db/client'
import { createTaskQueue } from '../../../src/main/tasks/queue'
import type { AppDatabaseConnection } from '../../../src/main/db/client'

describe('task queue', () => {
  it('persists a queued task before execution', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-task-queue-'))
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
})
