import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { AppDatabaseConnection } from '../../../src/main/db/client'
import { openAppDatabase } from '../../../src/main/db/client'
import type { SourceCaptureService } from '../../../src/main/platform/sources/base-source-adapter'
import {
  captureFromSourceUrl,
  enqueueCaptureTask,
  processCaptureQueue
} from '../../../src/main/tasks/capture-task'
import { createTaskQueue } from '../../../src/main/tasks/queue'
import type { TaskQueue } from '../../../src/main/tasks/queue'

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

  it('returns success when target task was already processed by another worker', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-capture-task-concurrency-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const insertedStore = client.sqlite
        .prepare("INSERT INTO stores (name, platform, status) VALUES ('system-capture', 'pdd', 'active')")
        .run()
      const storeId = Number(insertedStore.lastInsertRowid)

      const insertedSource = client.sqlite
        .prepare(
          `INSERT INTO source_products (store_id, source_product_id, title, raw_payload)
           VALUES (?, ?, ?, ?)`
        )
        .run(
          storeId,
          'tb-remote-1',
          '并发商品',
          JSON.stringify({
            sourcePlatform: 'taobao',
            sourceUrl: 'https://item.taobao.com/item.htm?id=60001',
            captureTaskId: 'task-capture-remote',
            downloadedImagePaths: []
          })
        )
      const sourceProductRowId = Number(insertedSource.lastInsertRowid)

      client.sqlite
        .prepare('INSERT INTO source_snapshots (source_product_id, snapshot_path) VALUES (?, ?)')
        .run(sourceProductRowId, join(client.paths.snapshotRootPath, 'snapshot-existing.html'))
      const insertedProduct = client.sqlite
        .prepare(
          `INSERT INTO products (source_product_id, title, normalized_title, description, status)
           VALUES (?, ?, NULL, NULL, 'draft')`
        )
        .run(sourceProductRowId, '并发商品')
      const productRowId = Number(insertedProduct.lastInsertRowid)

      const queueStub: TaskQueue = {
        enqueue: async () => ({
          id: 'task-capture-remote',
          type: 'capture',
          entityId: JSON.stringify({ sourceUrl: 'https://item.taobao.com/item.htm?id=60001' }),
          status: 'queued',
          retryCount: 0,
          lastError: null,
          startedAt: null,
          completedAt: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z'
        }),
        get: async () => ({
          id: 'task-capture-remote',
          type: 'capture',
          entityId: JSON.stringify({ sourceUrl: 'https://item.taobao.com/item.htm?id=60001' }),
          status: 'succeeded',
          retryCount: 0,
          lastError: null,
          startedAt: '2026-01-01T00:00:00.000Z',
          completedAt: '2026-01-01T00:00:00.000Z',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z'
        }),
        startNext: async () => null,
        startNextByType: async () => null,
        startById: async () => null,
        markSucceeded: async () => {
          throw new Error('should not be called in this test')
        },
        markFailed: async () => {
          throw new Error('should not be called in this test')
        },
        cancel: async () => {
          throw new Error('should not be called in this test')
        },
        list: async () => []
      }

      const result = await captureFromSourceUrl(
        {
          sourceUrl: 'https://item.taobao.com/item.htm?id=60001'
        },
        {
          db: client.db,
          paths: client.paths,
          taskQueue: queueStub
        }
      )

      expect(result.taskId).toBe('task-capture-remote')
      expect(result.sourceProductId).toBe(sourceProductRowId)
      expect(result.productId).toBe(productRowId)
      expect(result.sourceUrl).toBe('https://item.taobao.com/item.htm?id=60001')
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('passes overwrite targets through the capture queue into ingestion', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-capture-task-overwrite-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const taskQueue = createTaskQueue({ db: client.db })

      const storeInsert = client.sqlite
        .prepare("INSERT INTO stores (name, platform, status) VALUES ('capture-internal::taobao', 'pdd', 'active')")
        .run()
      const storeId = Number(storeInsert.lastInsertRowid)

      const sourceInsert = client.sqlite
        .prepare(
          `INSERT INTO source_products (store_id, source_product_id, title, raw_payload)
           VALUES (?, 'tb-70001', '旧来源标题', ?)`
        )
        .run(
          storeId,
          JSON.stringify({
            sourcePlatform: 'taobao',
            sourceUrl: 'https://item.taobao.com/item.htm?id=70001'
          })
        )
      const sourceProductRowId = Number(sourceInsert.lastInsertRowid)

      client.sqlite
        .prepare('INSERT INTO source_snapshots (source_product_id, snapshot_path) VALUES (?, ?)')
        .run(sourceProductRowId, join(client.paths.snapshotRootPath, 'snapshot-existing.html'))

      const productInsert = client.sqlite
        .prepare(
          `INSERT INTO products (source_product_id, title, normalized_title, description, status)
           VALUES (?, '旧标准标题', NULL, NULL, 'draft')`
        )
        .run(sourceProductRowId)
      const productId = Number(productInsert.lastInsertRowid)

      const adapter: SourceCaptureService = {
        sourcePlatform: 'taobao',
        capture: async (sourceUrl: string) => ({
          sourcePlatform: 'taobao',
          sourceProductId: 'tb-70001',
          sourceUrl,
          title: '覆盖后的标准标题',
          rawPayloadJson: JSON.stringify({
            sourcePlatform: 'taobao',
            sourceUrl,
            snapshotHtml: '<html><body>overwrite</body></html>',
            imageUrls: []
          })
        })
      }

      const queuedTask = await enqueueCaptureTask(
        {
          sourceUrl: 'https://item.taobao.com/item.htm?id=70001',
          sourcePlatform: 'taobao',
          overwriteTarget: {
            sourceProductRowId,
            productId
          }
        },
        {
          taskQueue
        }
      )

      const result = await processCaptureQueue(
        {
          db: client.db,
          paths: client.paths,
          taskQueue,
          adapters: {
            taobao: adapter
          }
        },
        queuedTask.id
      )

      expect(result?.sourceProductId).toBe(sourceProductRowId)
      expect(result?.productId).toBe(productId)

      const counts = client.sqlite
        .prepare(
          `SELECT
             (SELECT count(*) FROM source_products) AS sourceCount,
             (SELECT count(*) FROM products) AS productCount`
        )
        .get() as { sourceCount: number; productCount: number }

      expect(counts).toEqual({
        sourceCount: 1,
        productCount: 1
      })
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
