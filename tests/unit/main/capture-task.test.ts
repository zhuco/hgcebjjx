import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { AppDatabaseConnection } from '../../../src/main/db/client'
import { openAppDatabase } from '../../../src/main/db/client'
import { captureFromSourceUrl } from '../../../src/main/tasks/capture-task'
import { createTaskQueue } from '../../../src/main/tasks/queue'

describe('capture task processing', () => {
  it('does not consume or mutate unrelated queued tasks', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-capture-task-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const taskQueue = createTaskQueue({ db: client.db })

      const unrelatedTask = await taskQueue.enqueue({
        type: 'publish',
        entityId: 'publish-entity-1'
      })

      await captureFromSourceUrl(
        {
          sourceUrl: 'https://item.taobao.com/item.htm?id=30001'
        },
        {
          db: client.db,
          paths: client.paths,
          taskQueue
        }
      )

      const persisted = client.sqlite
        .prepare(
          'SELECT status, retry_count AS retryCount FROM publish_tasks WHERE id = ? LIMIT 1'
        )
        .get(unrelatedTask.id) as { status: string; retryCount: number } | undefined

      expect(persisted).toEqual({
        status: 'queued',
        retryCount: 0
      })
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
