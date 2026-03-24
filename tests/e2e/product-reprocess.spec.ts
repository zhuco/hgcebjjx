import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect } from '@playwright/test'
import type { AppDatabaseConnection } from '../../src/main/db/client'
import { openAppDatabase } from '../../src/main/db/client'
import { batchUpdateProducts, updateProduct } from '../../src/main/services/product-update-service'
import { getProductDetailById, listProductsForLibrary } from '../../src/main/services/product-query-service'
import { ensureBuiltArtifacts, startStaticRendererServer } from './support/renderer-harness'

test.describe('product reprocess flow', () => {
  test.setTimeout(120_000)

  test('reruns precheck from product library and writes back category, rules and status', async ({ page }) => {
    await ensureBuiltArtifacts()

    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-e2e-product-reprocess-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    const rendererDistDir = join(process.cwd(), 'out', 'renderer')
    let client: AppDatabaseConnection | null = null
    const rendererServer = await startStaticRendererServer(rendererDistDir)

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const dbClient = client

      dbClient.sqlite
        .prepare("INSERT INTO stores (name, platform, status) VALUES ('__internal_capture__taobao', 'pdd', 'active')")
        .run()
      const storeId = Number(dbClient.sqlite.prepare('SELECT id FROM stores ORDER BY id DESC LIMIT 1').pluck().get())

      dbClient.sqlite
        .prepare(
          "INSERT INTO source_products (store_id, source_product_id, title, raw_payload) VALUES (?, 'tb-9901', '夏季透气运动鞋', ?)"
        )
        .run(
          storeId,
          JSON.stringify({
            sourcePlatform: 'taobao',
            sourceCategoryCode: 'tb-sneaker',
            imageUrls: ['https://img.local/1.jpg']
          })
        )
      const sourceProductId = Number(
        dbClient.sqlite.prepare('SELECT id FROM source_products ORDER BY id DESC LIMIT 1').pluck().get()
      )

      dbClient.sqlite
        .prepare(
          "INSERT INTO products (source_product_id, title, normalized_title, description, status) VALUES (?, '夏季透气运动鞋', NULL, NULL, 'draft')"
        )
        .run(sourceProductId)
      const productId = Number(dbClient.sqlite.prepare('SELECT id FROM products ORDER BY id DESC LIMIT 1').pluck().get())

      dbClient.sqlite
        .prepare(
          "INSERT INTO category_mappings (source_category_code, target_platform, target_category_code) VALUES ('tb-sneaker', 'pdd', 'pdd-shoes')"
        )
        .run()
      dbClient.sqlite
        .prepare(
          "INSERT INTO default_value_rules (target_field, default_value, enabled) VALUES ('brand', '平台通用品牌', 1)"
        )
        .run()

      const ipcInvoke = async (channel: string, payload?: unknown) => {
        if (channel === 'products:list') {
          return listProductsForLibrary(dbClient.db)
        }

        if (channel === 'products:detail') {
          if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
            throw new Error('Invalid detail payload')
          }
          const productIdPayload = (payload as { productId?: string }).productId
          if (!productIdPayload) {
            throw new Error('Missing productId')
          }
          return getProductDetailById(dbClient.db, productIdPayload)
        }

        if (channel === 'products:update') {
          if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
            throw new Error('Invalid update payload')
          }
          const updatePayload = payload as Parameters<typeof updateProduct>[1]
          const result = await updateProduct(dbClient.db, updatePayload)
          return getProductDetailById(dbClient.db, result.productId)
        }

        if (channel === 'products:batch-update') {
          if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
            throw new Error('Invalid batch payload')
          }
          return batchUpdateProducts(dbClient.db, payload as Parameters<typeof batchUpdateProducts>[1])
        }

        throw new Error(`Unsupported IPC channel in E2E harness: ${channel}`)
      }

      await page.exposeFunction('__productIpcInvoke', ipcInvoke)
      await page.addInitScript(() => {
        const invoke = (channel: string, payload?: unknown) => {
          const scopedWindow = window as unknown as {
            __productIpcInvoke: (channel: string, payload?: unknown) => Promise<unknown>
          }
          return scopedWindow.__productIpcInvoke(channel, payload)
        }

        const scopedWindow = window as unknown as {
          productBridge: {
            listProducts: () => Promise<unknown>
            getProductDetail: (productId: string) => Promise<unknown>
            updateProduct: (payload: unknown) => Promise<unknown>
            batchUpdateProducts: (payload: unknown) => Promise<unknown>
          }
        }

        scopedWindow.productBridge = {
          listProducts: () => invoke('products:list'),
          getProductDetail: (productId: string) => invoke('products:detail', { productId }),
          updateProduct: (payload: unknown) => invoke('products:update', payload),
          batchUpdateProducts: (payload: unknown) => invoke('products:batch-update', payload)
        }
      })

      await page.goto(`${rendererServer.origin}/#/products`)

      await expect(page.locator('.ant-table')).toContainText('夏季透气运动鞋', { timeout: 20_000 })

      await page.locator('.ant-table-tbody .ant-checkbox-input').first().check({ force: true })
      await page.getByRole('button', { name: '重跑预检' }).click()

      await expect
        .poll(() => {
          const precheckStatus = dbClient.sqlite
            .prepare(
              `
                SELECT attribute_value
                FROM product_attributes
                WHERE product_id = ? AND attribute_key = 'precheckStatus'
                ORDER BY id DESC
                LIMIT 1
              `
            )
            .pluck()
            .get(productId)

          return typeof precheckStatus === 'string' ? precheckStatus : ''
        }, { timeout: 20_000 })
        .toContain('green')

      await expect(page.locator('.ant-table')).toContainText('green', { timeout: 20_000 })

      const attrs = dbClient.sqlite
        .prepare(
          `
            SELECT attribute_key AS attributeKey, attribute_value AS attributeValue
            FROM product_attributes
            WHERE product_id = ?
            ORDER BY id ASC
          `
        )
        .all(productId) as Array<{ attributeKey: string; attributeValue: string }>

      const attrMap = new Map(attrs.map((item) => [item.attributeKey, item.attributeValue]))
      expect(attrMap.get('targetCategoryId')).toBe('pdd-shoes')
      expect(attrMap.get('brand')).toBe('平台通用品牌')
      expect(attrMap.get('matchedRules')).toContain('历史类目映射')
      expect(attrMap.get('recommendedActions')).toContain('建议抽检主图与价格')
    } finally {
      client?.sqlite.close()
      await rendererServer.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
