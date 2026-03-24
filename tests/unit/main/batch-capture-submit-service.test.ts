import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { AppDatabaseConnection } from '../../../src/main/db/client'
import { openAppDatabase } from '../../../src/main/db/client'
import { createBatchCapturePreviewService } from '../../../src/main/services/batch-capture/batch-capture-preview-service'
import { createBatchCaptureSessionStore } from '../../../src/main/services/batch-capture/batch-capture-session-store'
import { createBatchCaptureSubmitService } from '../../../src/main/services/batch-capture/batch-capture-submit-service'
import { INTERNAL_CAPTURE_STORE_NAME_PREFIX } from '../../../src/main/services/internal-capture-store'
import { createTaskQueue } from '../../../src/main/tasks/queue'

describe('batch capture submit service', () => {
  it('skips duplicate rows when duplicatePolicy is skip', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-batch-submit-skip-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const storeInsert = client.sqlite
        .prepare("INSERT INTO stores (name, platform, status) VALUES (?, 'pdd', 'active')")
        .run(`${INTERNAL_CAPTURE_STORE_NAME_PREFIX}taobao`)
      const storeId = Number(storeInsert.lastInsertRowid)

      const sourceInsert = client.sqlite
        .prepare(
          `INSERT INTO source_products (store_id, source_product_id, title, raw_payload)
           VALUES (?, 'tb-20001', '已存在商品', ?)`
        )
        .run(
          storeId,
          JSON.stringify({
            sourcePlatform: 'taobao',
            sourceUrl: 'https://item.taobao.com/item.htm?id=20001'
          })
        )
      const sourceProductRowId = Number(sourceInsert.lastInsertRowid)

      client.sqlite
        .prepare(
          `INSERT INTO products (source_product_id, title, normalized_title, description, status)
           VALUES (?, '已存在商品', NULL, NULL, 'draft')`
        )
        .run(sourceProductRowId)

      const sessionStore = createBatchCaptureSessionStore()
      const taskQueue = createTaskQueue({ db: client.db })
      const previewService = createBatchCapturePreviewService({
        db: client.db,
        sessionStore
      })
      const submitService = createBatchCaptureSubmitService({
        sessionStore,
        taskQueue
      })

      const previewSession = await previewService.preview({
        mode: 'manual',
        manualUrlsText: [
          'https://item.taobao.com/item.htm?id=10001',
          'https://item.taobao.com/item.htm?id=20001'
        ].join('\n')
      })

      const result = await submitService.submit({
        sessionId: previewSession.sessionId,
        duplicatePolicy: 'skip',
        selectedItemIds: previewSession.items.map((item) => item.itemId)
      })

      expect(result.queuedCount).toBe(1)
      expect(result.skippedCount).toBe(1)
      expect(result.failedCount).toBe(0)
      expect(result.taskIds).toHaveLength(1)

      const queuedTasks = await taskQueue.list()
      expect(queuedTasks).toHaveLength(1)
      expect(JSON.parse(queuedTasks[0]?.entityId ?? '{}')).toEqual(
        expect.objectContaining({
          sourceUrl: 'https://item.taobao.com/item.htm?id=10001',
          sourcePlatform: 'taobao'
        })
      )
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('queues duplicate rows with overwrite context when duplicatePolicy is overwrite', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-batch-submit-overwrite-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const storeInsert = client.sqlite
        .prepare("INSERT INTO stores (name, platform, status) VALUES (?, 'pdd', 'active')")
        .run(`${INTERNAL_CAPTURE_STORE_NAME_PREFIX}taobao`)
      const storeId = Number(storeInsert.lastInsertRowid)

      const sourceInsert = client.sqlite
        .prepare(
          `INSERT INTO source_products (store_id, source_product_id, title, raw_payload)
           VALUES (?, 'tb-20001', '已存在商品', ?)`
        )
        .run(
          storeId,
          JSON.stringify({
            sourcePlatform: 'taobao',
            sourceUrl: 'https://item.taobao.com/item.htm?id=20001'
          })
        )
      const sourceProductRowId = Number(sourceInsert.lastInsertRowid)

      const productInsert = client.sqlite
        .prepare(
          `INSERT INTO products (source_product_id, title, normalized_title, description, status)
           VALUES (?, '已存在商品', NULL, NULL, 'draft')`
        )
        .run(sourceProductRowId)
      const productId = Number(productInsert.lastInsertRowid)

      const sessionStore = createBatchCaptureSessionStore()
      const taskQueue = createTaskQueue({ db: client.db })
      const previewService = createBatchCapturePreviewService({
        db: client.db,
        sessionStore
      })
      const submitService = createBatchCaptureSubmitService({
        sessionStore,
        taskQueue
      })

      const previewSession = await previewService.preview({
        mode: 'manual',
        manualUrlsText: 'https://item.taobao.com/item.htm?id=20001'
      })

      const result = await submitService.submit({
        sessionId: previewSession.sessionId,
        duplicatePolicy: 'overwrite',
        selectedItemIds: previewSession.items.map((item) => item.itemId)
      })

      expect(result.queuedCount).toBe(1)
      expect(result.skippedCount).toBe(0)
      expect(result.failedCount).toBe(0)

      const queuedTasks = await taskQueue.list()
      const payload = JSON.parse(queuedTasks[0]?.entityId ?? '{}') as {
        overwriteTarget?: {
          sourceProductRowId?: number
          productId?: number
        }
      }
      expect(payload.overwriteTarget).toEqual({
        sourceProductRowId,
        productId
      })
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('rejects submit when the session is missing', async () => {
    const submitService = createBatchCaptureSubmitService({
      sessionStore: createBatchCaptureSessionStore(),
      taskQueue: {
        enqueue: async () => {
          throw new Error('should not enqueue')
        },
        get: async () => null,
        startNext: async () => null,
        startNextByType: async () => null,
        startById: async () => null,
        markSucceeded: async () => {
          throw new Error('should not be called')
        },
        markFailed: async () => {
          throw new Error('should not be called')
        },
        cancel: async () => {
          throw new Error('should not be called')
        },
        list: async () => []
      }
    })

    await expect(
      submitService.submit({
        sessionId: 'missing-session',
        duplicatePolicy: 'skip',
        selectedItemIds: ['item-1']
      })
    ).rejects.toThrow(/session/i)
  })
})
