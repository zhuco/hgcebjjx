import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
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

  it('rolls back database writes and removes newly written files when persistence fails', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-ingestion-fail-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      client.sqlite.exec('DROP TABLE products')

      await expect(
        ingestCapturedProduct(
          {
            sourcePlatform: 'taobao',
            sourceProductId: 'tb-fail-1',
            sourceUrl: 'https://item.taobao.com/item.htm?id=50001',
            title: '故障注入商品',
            rawPayloadJson: JSON.stringify({
              sourcePlatform: 'taobao',
              sourceUrl: 'https://item.taobao.com/item.htm?id=50001',
              snapshotHtml: '<html><body>broken</body></html>',
              imageUrls: ['https://img.local/fail-1.jpg']
            })
          },
          {
            db: client.db,
            paths: client.paths
          }
        )
      ).rejects.toThrow()

      const sourceRows = client.sqlite
        .prepare('SELECT count(*) AS count FROM source_products')
        .get() as { count: number }
      const snapshotRows = client.sqlite
        .prepare('SELECT count(*) AS count FROM source_snapshots')
        .get() as { count: number }

      expect(sourceRows.count).toBe(0)
      expect(snapshotRows.count).toBe(0)
      expect(readdirSync(client.paths.snapshotRootPath).length).toBe(0)
      expect(readdirSync(client.paths.imageRootPath).length).toBe(0)
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('cleans up snapshot artifact when image preparation fails before transaction begins', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-ingestion-pretx-fail-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const imageRootBlockerPath = join(rootDir, 'image-root-blocker')
      writeFileSync(imageRootBlockerPath, 'not-a-directory', 'utf8')

      await expect(
        ingestCapturedProduct(
          {
            sourcePlatform: 'taobao',
            sourceProductId: 'tb-pretx-fail-1',
            sourceUrl: 'https://item.taobao.com/item.htm?id=50002',
            title: '预事务失败商品',
            rawPayloadJson: JSON.stringify({
              sourcePlatform: 'taobao',
              sourceUrl: 'https://item.taobao.com/item.htm?id=50002',
              snapshotHtml: '<html><body>snapshot-before-image</body></html>',
              imageUrls: ['https://img.local/fail-pretx-1.jpg']
            })
          },
          {
            db: client.db,
            paths: {
              ...client.paths,
              imageRootPath: imageRootBlockerPath
            }
          }
        )
      ).rejects.toThrow()

      const sourceRows = client.sqlite
        .prepare('SELECT count(*) AS count FROM source_products')
        .get() as { count: number }
      const snapshotRows = client.sqlite
        .prepare('SELECT count(*) AS count FROM source_snapshots')
        .get() as { count: number }

      expect(sourceRows.count).toBe(0)
      expect(snapshotRows.count).toBe(0)
      expect(readdirSync(client.paths.snapshotRootPath).length).toBe(0)
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('reuses existing source and product rows during overwrite while respecting manual title locks', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-ingestion-overwrite-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })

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
            sourceUrl: 'https://item.taobao.com/item.htm?id=70001',
            captureTaskId: 'task-old'
          })
        )
      const sourceProductRowId = Number(sourceInsert.lastInsertRowid)

      client.sqlite
        .prepare('INSERT INTO source_snapshots (source_product_id, snapshot_path) VALUES (?, ?)')
        .run(sourceProductRowId, join(client.paths.snapshotRootPath, 'snapshot-old.html'))

      const productInsert = client.sqlite
        .prepare(
          `INSERT INTO products (source_product_id, title, normalized_title, description, status)
           VALUES (?, '手工锁定标题', NULL, NULL, 'draft')`
        )
        .run(sourceProductRowId)
      const productId = Number(productInsert.lastInsertRowid)

      client.sqlite
        .prepare(
          "INSERT INTO product_attributes (product_id, attribute_key, attribute_value) VALUES (?, 'manualLocks', ?)"
        )
        .run(productId, JSON.stringify(['title']))

      const result = await ingestCapturedProduct(
        {
          sourcePlatform: 'taobao',
          sourceProductId: 'tb-70001',
          sourceUrl: 'https://item.taobao.com/item.htm?id=70001',
          title: '覆盖后的新标题',
          rawPayloadJson: JSON.stringify({
            sourcePlatform: 'taobao',
            sourceUrl: 'https://item.taobao.com/item.htm?id=70001',
            snapshotHtml: '<html><body>overwrite</body></html>',
            imageUrls: []
          })
        },
        {
          db: client.db,
          paths: client.paths,
          overwriteTarget: {
            sourceProductRowId,
            productId
          }
        }
      )

      expect(result.sourceProductId).toBe(sourceProductRowId)
      expect(result.productId).toBe(productId)

      const counts = client.sqlite
        .prepare(
          `SELECT
             (SELECT count(*) FROM source_products) AS sourceCount,
             (SELECT count(*) FROM products) AS productCount,
             (SELECT count(*) FROM source_snapshots WHERE source_product_id = ?) AS snapshotCount`
        )
        .get(sourceProductRowId) as { sourceCount: number; productCount: number; snapshotCount: number }

      expect(counts).toEqual({
        sourceCount: 1,
        productCount: 1,
        snapshotCount: 2
      })

      const sourceRow = client.sqlite
        .prepare(
          `SELECT title, raw_payload AS rawPayload
           FROM source_products
           WHERE id = ?`
        )
        .get(sourceProductRowId) as { title: string; rawPayload: string }
      expect(sourceRow.title).toBe('覆盖后的新标题')

      const productRow = client.sqlite
        .prepare(
          `SELECT title
           FROM products
           WHERE id = ?`
        )
        .get(productId) as { title: string }
      expect(productRow.title).toBe('手工锁定标题')

      const latestSnapshot = client.sqlite
        .prepare(
          `SELECT snapshot_path AS snapshotPath
           FROM source_snapshots
           WHERE source_product_id = ?
           ORDER BY id DESC
           LIMIT 1`
        )
        .get(sourceProductRowId) as { snapshotPath: string }
      expect(existsSync(latestSnapshot.snapshotPath)).toBe(true)
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
