import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect, type Page } from '@playwright/test'
import type { AppDatabaseConnection } from '../../src/main/db/client'
import { openAppDatabase } from '../../src/main/db/client'
import { CAPTURE_IPC_CHANNELS } from '../../src/main/ipc/contracts/capture'
import { createBatchCapturePreviewService } from '../../src/main/services/batch-capture/batch-capture-preview-service'
import { createBatchCaptureSessionStore } from '../../src/main/services/batch-capture/batch-capture-session-store'
import { createBatchCaptureSubmitService } from '../../src/main/services/batch-capture/batch-capture-submit-service'
import { INTERNAL_CAPTURE_STORE_NAME_PREFIX } from '../../src/main/services/internal-capture-store'
import {
  captureFromSourceUrl,
  listCaptureHistory,
  processCaptureQueue
} from '../../src/main/tasks/capture-task'
import { createTaskQueue, type TaskQueue } from '../../src/main/tasks/queue'
import { ensureBuiltArtifacts, installCaptureBridge, startStaticRendererServer } from './support/renderer-harness'

interface CapturePageHarnessContext {
  dbClient: AppDatabaseConnection
  taskQueue: TaskQueue
  rendererOrigin: string
}

async function withCapturePageHarness(
  page: Page,
  run: (context: CapturePageHarnessContext) => Promise<void>
) {
  await ensureBuiltArtifacts()

  const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-e2e-batch-capture-'))
  const migrationsFolder = join(process.cwd(), 'drizzle')
  const rendererDistDir = join(process.cwd(), 'out', 'renderer')
  let client: AppDatabaseConnection | null = null
  const rendererServer = await startStaticRendererServer(rendererDistDir)

  try {
    client = openAppDatabase(rootDir, { migrationsFolder })
    const dbClient = client
    const taskQueue = createTaskQueue({ db: dbClient.db })
    const sessionStore = createBatchCaptureSessionStore()
    const previewService = createBatchCapturePreviewService({
      db: dbClient.db,
      sessionStore
    })
    const submitService = createBatchCaptureSubmitService({
      sessionStore,
      taskQueue
    })

    const ipcInvoke = async (channel: string, payload?: unknown) => {
      if (channel === CAPTURE_IPC_CHANNELS.submit) {
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
          throw new Error(`Invalid payload for ${CAPTURE_IPC_CHANNELS.submit}`)
        }
        const { sourceUrl, sourcePlatform } = payload as {
          sourceUrl?: string
          sourcePlatform?: 'taobao' | 'pdd' | '1688' | 'douyin'
        }
        if (!sourceUrl || typeof sourceUrl !== 'string') {
          throw new Error(`Invalid payload for ${CAPTURE_IPC_CHANNELS.submit}`)
        }

        return captureFromSourceUrl(
          {
            sourceUrl,
            sourcePlatform
          },
          {
            db: dbClient.db,
            paths: dbClient.paths,
            taskQueue
          }
        )
      }

      if (channel === CAPTURE_IPC_CHANNELS.listHistory) {
        return listCaptureHistory(dbClient.db)
      }

      if (channel === CAPTURE_IPC_CHANNELS.previewBatch) {
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
          throw new Error(`Invalid payload for ${CAPTURE_IPC_CHANNELS.previewBatch}`)
        }

        return previewService.preview(payload as never)
      }

      if (channel === CAPTURE_IPC_CHANNELS.submitBatch) {
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
          throw new Error(`Invalid payload for ${CAPTURE_IPC_CHANNELS.submitBatch}`)
        }

        return submitService.submit(payload as never)
      }

      throw new Error(`Unsupported IPC channel in E2E harness: ${channel}`)
    }

    await installCaptureBridge(page, ipcInvoke)
    await page.goto(`${rendererServer.origin}/#/capture`)

    await run({
      dbClient,
      taskQueue,
      rendererOrigin: rendererServer.origin
    })
  } finally {
    client?.sqlite.close()
    await rendererServer.close()
    rmSync(rootDir, { recursive: true, force: true })
  }
}

test.describe('batch capture slice', () => {
  test.setTimeout(120_000)

  test('previews listing items, submits batch capture, and persists discovered products', async ({ page }) => {
    await withCapturePageHarness(page, async ({ dbClient, taskQueue, rendererOrigin }) => {
      await page.getByRole('textbox', { name: '列表页 URL' }).fill('https://s.taobao.com/search?q=运动鞋')
      await page.getByRole('spinbutton', { name: '最大翻页 / 滚动加载数量' }).fill('2')
      await page.getByRole('button', { name: '解析预览' }).click()

      const previewTable = page.getByTestId('batch-capture-preview-table')
      await expect(previewTable).toContainText('新条目')
      await expect(previewTable).toContainText('10001')
      await expect(previewTable).toContainText('10002')

      await page.getByRole('button', { name: '全选有效项' }).click()
      await expect(page.getByText('已选 2 条', { exact: true })).toBeVisible()

      await page.getByRole('button', { name: '将所选条目加入采集队列' }).click()
      await expect(page.getByTestId('batch-capture-submit-alert')).toContainText(
        '已加入采集队列 2 条，跳过重复 0 条，入队失败 0 条'
      )

      await processCaptureQueue({
        db: dbClient.db,
        paths: dbClient.paths,
        taskQueue
      })

      await expect
        .poll(() => {
          const row = dbClient.sqlite.prepare('SELECT count(*) AS count FROM products').get() as { count: number }
          return row.count
        }, { timeout: 20_000 })
        .toBe(2)

      await expect
        .poll(() => {
          const row = dbClient.sqlite
            .prepare("SELECT count(*) AS count FROM publish_tasks WHERE task_type = 'capture' AND status = 'succeeded'")
            .get() as { count: number }
          return row.count
        }, { timeout: 20_000 })
        .toBe(2)

      await page.reload()
      const historyTable = page.getByTestId('capture-history-table')
      await expect(historyTable).toContainText('https://item.taobao.com/item.htm?id=10001', {
        timeout: 20_000
      })
      await expect(historyTable).toContainText('https://item.taobao.com/item.htm?id=10002', {
        timeout: 20_000
      })
    })
  })

  test('parses mixed manual URLs, skips duplicates, and only creates new products', async ({ page }) => {
    await withCapturePageHarness(page, async ({ dbClient, taskQueue, rendererOrigin }) => {
      dbClient.sqlite
        .prepare("INSERT INTO stores (name, platform, status) VALUES (?, 'taobao', 'active')")
        .run(`${INTERNAL_CAPTURE_STORE_NAME_PREFIX}taobao`)
      const storeId = Number(dbClient.sqlite.prepare('SELECT id FROM stores ORDER BY id DESC LIMIT 1').pluck().get())

      const sourceInsert = dbClient.sqlite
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

      dbClient.sqlite
        .prepare(
          `INSERT INTO products (source_product_id, title, normalized_title, description, status)
           VALUES (?, '已存在商品', NULL, NULL, 'draft')`
        )
        .run(sourceProductRowId)

      await page.getByRole('tab', { name: '多商品 URL' }).click()
      await page.getByRole('textbox', { name: '多商品 URL' }).fill(
        [
          'https://item.taobao.com/item.htm?id=10001',
          'https://item.taobao.com/item.htm?id=20001',
          'not-a-url'
        ].join('\n')
      )
      await page.getByRole('button', { name: '解析预览' }).click()

      const previewTable = page.getByTestId('batch-capture-preview-table')
      await expect(previewTable).toContainText('新条目')
      await expect(previewTable).toContainText('重复')
      await expect(previewTable).toContainText('无效')

      await page.getByRole('button', { name: '全选有效项' }).click()
      await page.getByRole('button', { name: '将所选条目加入采集队列' }).click()
      await expect(page.getByTestId('batch-capture-submit-alert')).toContainText(
        '已加入采集队列 1 条，跳过重复 1 条，入队失败 0 条'
      )

      await processCaptureQueue({
        db: dbClient.db,
        paths: dbClient.paths,
        taskQueue
      })

      await expect
        .poll(() => {
          const row = dbClient.sqlite.prepare('SELECT count(*) AS count FROM source_products').get() as {
            count: number
          }
          return row.count
        }, { timeout: 20_000 })
        .toBe(2)

      await expect
        .poll(() => {
          const row = dbClient.sqlite.prepare('SELECT count(*) AS count FROM products').get() as { count: number }
          return row.count
        }, { timeout: 20_000 })
        .toBe(2)

      await expect
        .poll(() => {
          const row = dbClient.sqlite
            .prepare("SELECT count(*) AS count FROM publish_tasks WHERE task_type = 'capture' AND status = 'succeeded'")
            .get() as { count: number }
          return row.count
        }, { timeout: 20_000 })
        .toBe(1)

      await page.reload()
      const historyTable = page.getByTestId('capture-history-table')
      await expect(historyTable).toContainText('https://item.taobao.com/item.htm?id=10001', {
        timeout: 20_000
      })
      await expect(historyTable).toContainText('https://item.taobao.com/item.htm?id=20001', {
        timeout: 20_000
      })
    })
  })
})
