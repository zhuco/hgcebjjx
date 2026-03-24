import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect } from '@playwright/test'
import type { AppDatabaseConnection } from '../../src/main/db/client'
import { openAppDatabase } from '../../src/main/db/client'
import { createTaskQueue } from '../../src/main/tasks/queue'
import {
  getPublishDetailById,
  listPublishRecords,
  retryPublishRecord,
  createPublishRecord
} from '../../src/main/services/publish/publish-service'
import { listProductsForLibrary } from '../../src/main/services/product-query-service'
import { startStaticRendererServer, ensureBuiltArtifacts } from './support/renderer-harness'

test.describe('publish retry flow', () => {
  test.setTimeout(120_000)

  test('creates a publish task explicitly, fails, then succeeds after manual retry', async ({ page }) => {
    await ensureBuiltArtifacts()

    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-e2e-publish-retry-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    const rendererDistDir = join(process.cwd(), 'out', 'renderer')
    let client: AppDatabaseConnection | null = null
    const rendererServer = await startStaticRendererServer(rendererDistDir)

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const dbClient = client
      const taskQueue = createTaskQueue({ db: dbClient.db })

      dbClient.sqlite
        .prepare("INSERT INTO stores (name, platform, status) VALUES ('演示店铺 PDD', 'pdd', 'active')")
        .run()
      const storeId = Number(dbClient.sqlite.prepare('SELECT id FROM stores ORDER BY id DESC LIMIT 1').pluck().get())

      dbClient.sqlite
        .prepare(
          "INSERT INTO products (title, normalized_title, description, status) VALUES ('手动重试发布商品', NULL, NULL, 'draft')"
        )
        .run()
      const productId = Number(dbClient.sqlite.prepare('SELECT id FROM products ORDER BY id DESC LIMIT 1').pluck().get())

      dbClient.sqlite
        .prepare(
          "INSERT INTO product_attributes (product_id, attribute_key, attribute_value) VALUES (?, 'precheckStatus', 'green-可直接发布，建议做发布前抽检')"
        )
        .run(productId)
      dbClient.sqlite
        .prepare(
          "INSERT INTO product_attributes (product_id, attribute_key, attribute_value) VALUES (?, 'brand', '演示品牌')"
        )
        .run(productId)
      dbClient.sqlite
        .prepare(
          "INSERT INTO product_attributes (product_id, attribute_key, attribute_value) VALUES (?, 'targetCategoryId', 'pdd-shoes')"
        )
        .run(productId)

      const ipcInvoke = async (channel: string, payload?: unknown) => {
        if (channel === 'products:list') {
          return listProductsForLibrary(dbClient.db)
        }

        if (channel === 'stores:list') {
          return [
            {
              id: String(storeId),
              name: '演示店铺 PDD',
              platform: 'pdd',
              authStatus: 'valid',
              expiresAt: null
            }
          ]
        }

        if (channel === 'publish:list') {
          return listPublishRecords(dbClient.db)
        }

        if (channel === 'publish:create') {
          return createPublishRecord(dbClient.db, payload as Parameters<typeof createPublishRecord>[1], { taskQueue })
        }

        if (channel === 'publish:detail') {
          const publishRecordId = (payload as { publishRecordId: string }).publishRecordId
          return getPublishDetailById(dbClient.db, publishRecordId)
        }

        if (channel === 'publish:retry') {
          const publishRecordId = (payload as { publishRecordId: string }).publishRecordId
          return retryPublishRecord(dbClient.db, { publishRecordId }, { taskQueue })
        }

        throw new Error(`Unsupported IPC channel in E2E harness: ${channel}`)
      }

      await page.exposeFunction('__publishIpcInvoke', ipcInvoke)
      await page.addInitScript(() => {
        const invoke = (channel: string, payload?: unknown) => {
          const scopedWindow = window as unknown as {
            __publishIpcInvoke: (channel: string, payload?: unknown) => Promise<unknown>
          }
          return scopedWindow.__publishIpcInvoke(channel, payload)
        }

        const scopedWindow = window as unknown as {
          productBridge: {
            listProducts: () => Promise<unknown>
          }
          storeBridge: {
            listStores: () => Promise<unknown>
          }
          publishBridge: {
            listPublishRecords: () => Promise<unknown>
            getPublishDetail: (publishRecordId: string) => Promise<unknown>
            createPublishRecord: (payload: unknown) => Promise<unknown>
            retryPublishRecord: (publishRecordId: string) => Promise<unknown>
          }
        }

        scopedWindow.productBridge = {
          listProducts: () => invoke('products:list')
        }

        scopedWindow.storeBridge = {
          listStores: () => invoke('stores:list')
        }

        scopedWindow.publishBridge = {
          listPublishRecords: () => invoke('publish:list'),
          getPublishDetail: (publishRecordId: string) => invoke('publish:detail', { publishRecordId }),
          createPublishRecord: (payload: unknown) => invoke('publish:create', payload),
          retryPublishRecord: (publishRecordId: string) => invoke('publish:retry', { publishRecordId })
        }
      })

      await page.goto(`${rendererServer.origin}/#/publish`)

      await expect(page.getByRole('heading', { name: '发布中心' })).toBeVisible()
      await page.getByLabel('选择商品').selectOption('1')
      await page.getByLabel('选择店铺').selectOption('1')
      await page.getByRole('button', { name: '创建发布任务' }).click()

      await expect(page.locator('.ant-table')).toContainText('手动重试发布商品', { timeout: 20_000 })
      await expect(page.locator('.ant-table')).toContainText('失败', { timeout: 20_000 })

      await page.getByRole('button', { name: '查看详情' }).click()
      await expect(page.getByText('检查店铺限流并再次重试')).toBeVisible()
      await page.getByRole('button', { name: '重新发布' }).click()

      await expect(page.locator('.ant-table')).toContainText('已发布', { timeout: 20_000 })

      const publishRow = dbClient.sqlite
        .prepare('SELECT id, status, payload FROM publish_products ORDER BY id DESC LIMIT 1')
        .get() as { id: number; status: string; payload: string } | undefined

      expect(publishRow?.status).toBe('published')

      const payload = JSON.parse(String(publishRow?.payload)) as {
        currentCycle?: number
        attempts?: Array<{ result: string; cycleNumber?: number }>
        receipt?: { targetProductId?: string }
      }
      expect(payload.currentCycle).toBe(2)
      expect(payload.attempts?.filter((attempt) => attempt.cycleNumber === 1).map((attempt) => attempt.result)).toEqual([
        'retryable_failure',
        'retryable_failure'
      ])
      expect(payload.attempts?.filter((attempt) => attempt.cycleNumber === 2).at(-1)?.result).toBe('success')
      expect(payload.receipt?.targetProductId).toBeTruthy()
    } finally {
      client?.sqlite.close()
      await rendererServer.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
