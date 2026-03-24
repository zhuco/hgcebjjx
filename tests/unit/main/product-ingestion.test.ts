import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { openAppDatabase } from '../../../src/main/db/client'
import { ingestCapturedProduct } from '../../../src/main/services/product-ingestion-service'
import type { AppDatabaseConnection } from '../../../src/main/db/client'

describe('captured product ingestion', () => {
  it('creates a source product and a normalized product shell', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-ingestion-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const result = await ingestCapturedProduct(
        {
          sourcePlatform: 'taobao',
          sourceProductId: 'tb-1',
          sourceUrl: 'https://item.taobao.com/item.htm?id=1',
          title: '测试商品',
          rawPayloadJson: JSON.stringify({
            sourcePlatform: 'taobao',
            sourceUrl: 'https://item.taobao.com/item.htm?id=1',
            snapshotHtml: '<html><body>fixture</body></html>',
            imageUrls: ['https://img.local/1.jpg']
          })
        },
        {
          db: client.db,
          paths: client.paths
        }
      )

      expect(result.sourceProductId).toBeTruthy()
      expect(result.productId).toBeTruthy()

      const persistedSource = client.sqlite
        .prepare(
          'SELECT id, title, raw_payload AS rawPayload FROM source_products WHERE id = ? LIMIT 1'
        )
        .get(result.sourceProductId) as
        | {
            id: number
            title: string
            rawPayload: string
          }
        | undefined

      expect(persistedSource?.title).toBe('测试商品')

      const rawPayload = JSON.parse(persistedSource?.rawPayload ?? '{}') as {
        downloadedImagePaths?: string[]
      }
      expect(rawPayload.downloadedImagePaths?.length).toBe(1)
      expect(existsSync(rawPayload.downloadedImagePaths?.[0] ?? '')).toBe(true)

      const persistedProduct = client.sqlite
        .prepare(
          'SELECT id, source_product_id AS sourceProductId, title, status FROM products WHERE id = ? LIMIT 1'
        )
        .get(result.productId) as
        | {
            id: number
            sourceProductId: number | null
            title: string
            status: string
          }
        | undefined

      expect(persistedProduct).toEqual({
        id: result.productId,
        sourceProductId: result.sourceProductId,
        title: '测试商品',
        status: 'draft'
      })

      const persistedSnapshot = client.sqlite
        .prepare(
          'SELECT snapshot_path AS snapshotPath FROM source_snapshots WHERE source_product_id = ? LIMIT 1'
        )
        .get(result.sourceProductId) as
        | {
            snapshotPath: string
          }
        | undefined

      expect(persistedSnapshot?.snapshotPath).toBeTruthy()
      expect(existsSync(persistedSnapshot?.snapshotPath ?? '')).toBe(true)
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
