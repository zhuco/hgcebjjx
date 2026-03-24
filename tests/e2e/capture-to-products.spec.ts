import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect } from '@playwright/test'
import type { AppDatabaseConnection } from '../../src/main/db/client'
import { openAppDatabase } from '../../src/main/db/client'
import { createTaskQueue } from '../../src/main/tasks/queue'
import { captureFromSourceUrl, listCaptureHistory } from '../../src/main/tasks/capture-task'

test.describe('capture to products slice', () => {
  test('captures a fixture source URL and creates source/product records through persistent queue', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-e2e-capture-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const taskQueue = createTaskQueue({ db: client.db })

      const result = await captureFromSourceUrl(
        {
          sourceUrl: 'https://item.taobao.com/item.htm?id=20001'
        },
        {
          taskQueue,
          db: client.db,
          paths: client.paths
        }
      )

      expect(result.sourcePlatform).toBe('taobao')
      expect(result.sourceProductId).toBeGreaterThan(0)
      expect(result.productId).toBeGreaterThan(0)
      expect(result.downloadedImagePaths.length).toBeGreaterThan(0)
      for (const imagePath of result.downloadedImagePaths) {
        expect(existsSync(imagePath)).toBe(true)
      }
      expect(existsSync(result.snapshotPath)).toBe(true)

      const persistedTask = client.sqlite
        .prepare(
          'SELECT status FROM publish_tasks WHERE id = ? LIMIT 1'
        )
        .get(result.taskId) as { status: string } | undefined
      expect(persistedTask?.status).toBe('succeeded')

      const history = await listCaptureHistory(client.db)
      expect(history).toHaveLength(1)
      expect(history[0]?.productId).toBe(result.productId)
      expect(history[0]?.sourcePlatform).toBe('taobao')
      expect(history[0]?.sourceUrl).toContain('item.taobao.com')
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
