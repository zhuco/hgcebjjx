import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { AppDatabaseConnection } from '../../../src/main/db/client'
import { openAppDatabase } from '../../../src/main/db/client'
import { createBatchCapturePreviewService } from '../../../src/main/services/batch-capture/batch-capture-preview-service'
import { createBatchCaptureSessionStore } from '../../../src/main/services/batch-capture/batch-capture-session-store'
import { INTERNAL_CAPTURE_STORE_NAME_PREFIX } from '../../../src/main/services/internal-capture-store'

describe('batch capture preview service', () => {
  it('builds a manual preview session with session dedupe, duplicate detection, and invalid rows', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-batch-preview-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const storeInsert = client.sqlite
        .prepare(
          "INSERT INTO stores (name, platform, status) VALUES (?, 'pdd', 'active')"
        )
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
      const previewService = createBatchCapturePreviewService({
        db: client.db,
        sessionStore
      })

      const result = await previewService.preview({
        mode: 'manual',
        manualUrlsText: [
          'https://item.taobao.com/item.htm?id=10001',
          'https://item.taobao.com/item.htm?id=10001',
          'https://item.taobao.com/item.htm?id=20001',
          'not-a-url'
        ].join('\n')
      })

      expect(result.status).toBe('parsed')
      expect(result.mode).toBe('manual')
      expect(result.totalCount).toBe(3)
      expect(result.selectableCount).toBe(2)
      expect(result.selectedCount).toBe(0)
      expect(result.newCount).toBe(1)
      expect(result.duplicateCount).toBe(1)
      expect(result.invalidCount).toBe(1)

      expect(result.items).toEqual([
        expect.objectContaining({
          sourcePlatform: 'taobao',
          sourceExternalId: 'tb-10001',
          sourceUrl: 'https://item.taobao.com/item.htm?id=10001',
          status: 'new',
          selected: false
        }),
        expect.objectContaining({
          sourcePlatform: 'taobao',
          sourceExternalId: 'tb-20001',
          sourceUrl: 'https://item.taobao.com/item.htm?id=20001',
          status: 'duplicate',
          duplicateProductId: productId,
          duplicateSourceProductRowId: sourceProductRowId,
          selected: false
        }),
        expect.objectContaining({
          sourceUrl: 'not-a-url',
          status: 'invalid',
          selected: false
        })
      ])

      expect(sessionStore.get(result.sessionId)).toEqual(result)
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('marks manual urls invalid when the explicit platform does not match the url host', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-batch-preview-platform-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const previewService = createBatchCapturePreviewService({
        db: client.db,
        sessionStore: createBatchCaptureSessionStore()
      })

      const result = await previewService.preview({
        mode: 'manual',
        sourcePlatform: 'pdd',
        manualUrlsText: 'https://item.taobao.com/item.htm?id=30001'
      })

      expect(result.totalCount).toBe(1)
      expect(result.invalidCount).toBe(1)
      expect(result.items[0]).toEqual(
        expect.objectContaining({
          sourceUrl: 'https://item.taobao.com/item.htm?id=30001',
          status: 'invalid'
        })
      )
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('builds a listing preview session from discovered detail urls', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-batch-preview-listing-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const previewService = createBatchCapturePreviewService({
        db: client.db,
        sessionStore: createBatchCaptureSessionStore()
      })

      const result = await previewService.preview({
        mode: 'listing',
        sourcePlatform: 'taobao',
        listingUrl: 'https://s.taobao.com/search?q=%E8%BF%90%E5%8A%A8%E9%9E%8B',
        pageLimit: 3
      })

      expect(result.status).toBe('parsed')
      expect(result.mode).toBe('listing')
      expect(result.totalCount).toBe(3)
      expect(result.newCount).toBe(3)
      expect(result.items.map((item) => item.sourceExternalId)).toEqual([
        'tb-10001',
        'tb-10002',
        'tb-10003'
      ])
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
