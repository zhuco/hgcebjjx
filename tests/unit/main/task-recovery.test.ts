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

      const persisted = client.sqlite
        .prepare('SELECT status, retry_count AS retryCount FROM publish_tasks WHERE id = ?')
        .get(running?.id) as { status: string; retryCount: number } | undefined

      expect(persisted).toEqual({
        status: 'queued',
        retryCount: 1
      })
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
