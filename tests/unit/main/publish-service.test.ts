import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { AppDatabaseConnection } from '../../../src/main/db/client'
import { openAppDatabase } from '../../../src/main/db/client'
import { createTaskQueue } from '../../../src/main/tasks/queue'
import {
  createPublishRecord,
  getPublishDetailById,
  nextPublishStatus,
  retryPublishRecord,
  executePublishRecord
} from '../../../src/main/services/publish/publish-service'
import type { TargetPublishService } from '../../../src/main/platform/targets/pdd/pdd-publish-service'

async function insertReadyPublishRecord(client: AppDatabaseConnection, title: string) {
  client.sqlite.prepare("INSERT INTO stores (name, platform, status) VALUES ('演示店铺 PDD', 'pdd', 'active')").run()
  const storeId = Number(client.sqlite.prepare('SELECT id FROM stores ORDER BY id DESC LIMIT 1').pluck().get())

  client.sqlite
    .prepare("INSERT INTO products (title, normalized_title, description, status) VALUES (?, NULL, NULL, 'draft')")
    .run(title)
  const productId = Number(client.sqlite.prepare('SELECT id FROM products ORDER BY id DESC LIMIT 1').pluck().get())

  client.sqlite
    .prepare(
      "INSERT INTO product_attributes (product_id, attribute_key, attribute_value) VALUES (?, 'precheckStatus', 'green-可直接发布，建议做发布前抽检')"
    )
    .run(productId)
  client.sqlite
    .prepare(
      "INSERT INTO product_attributes (product_id, attribute_key, attribute_value) VALUES (?, 'brand', '演示品牌')"
    )
    .run(productId)
  client.sqlite
    .prepare(
      "INSERT INTO product_attributes (product_id, attribute_key, attribute_value) VALUES (?, 'targetCategoryId', 'pdd-shoes')"
    )
    .run(productId)

  const inserted = client.sqlite
    .prepare(
      "INSERT INTO publish_products (product_id, store_id, payload, status) VALUES (?, ?, ?, 'ready') RETURNING id"
    )
    .pluck()
    .get(
      productId,
      storeId,
      JSON.stringify({
        snapshot: {
          title,
          brand: '演示品牌',
          targetCategoryId: 'pdd-shoes'
        },
        precheck: {
          raw: 'green-可直接发布，建议做发布前抽检',
          level: 'green'
        },
        attempts: [],
        receipt: null,
        nextSuggestions: [],
        errorSummary: null,
        currentStep: '等待发布',
        manualConfirmYellow: false,
        currentCycle: 1
      })
    )

  return {
    publishRecordId: String(inserted),
    productId: String(productId),
    storeId: String(storeId)
  }
}

describe('publish service', () => {
  it('moves a prechecked product into publishing state', () => {
    expect(nextPublishStatus('ready', 'start')).toBe('publishing')
  })

  it('blocks yellow products unless manually confirmed', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-publish-yellow-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const queue = createTaskQueue({ db: client.db })

      client.sqlite
        .prepare("INSERT INTO stores (name, platform, status) VALUES ('演示店铺 PDD', 'pdd', 'active')")
        .run()
      const storeId = Number(client.sqlite.prepare('SELECT id FROM stores ORDER BY id DESC LIMIT 1').pluck().get())

      client.sqlite
        .prepare(
          "INSERT INTO products (title, normalized_title, description, status) VALUES ('黄色商品', NULL, NULL, 'draft')"
        )
        .run()
      const productId = Number(client.sqlite.prepare('SELECT id FROM products ORDER BY id DESC LIMIT 1').pluck().get())

      client.sqlite
        .prepare(
          "INSERT INTO product_attributes (product_id, attribute_key, attribute_value) VALUES (?, 'precheckStatus', 'yellow｜仍需补齐关键信息后再发布')"
        )
        .run(productId)
      client.sqlite
        .prepare(
          "INSERT INTO product_attributes (product_id, attribute_key, attribute_value) VALUES (?, 'brand', '演示品牌')"
        )
        .run(productId)
      client.sqlite
        .prepare(
          "INSERT INTO product_attributes (product_id, attribute_key, attribute_value) VALUES (?, 'targetCategoryId', 'pdd-shoes')"
        )
        .run(productId)

      await expect(
        createPublishRecord(
          client.db,
          {
            productId: String(productId),
            storeId: String(storeId)
          },
          { taskQueue: queue }
        )
      ).rejects.toThrow(/yellow/i)
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('retries once for retryable failures and then succeeds', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-publish-retry-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const queue = createTaskQueue({ db: client.db })

      client.sqlite
        .prepare("INSERT INTO stores (name, platform, status) VALUES ('演示店铺 PDD', 'pdd', 'active')")
        .run()
      const storeId = Number(client.sqlite.prepare('SELECT id FROM stores ORDER BY id DESC LIMIT 1').pluck().get())

      client.sqlite
        .prepare(
          "INSERT INTO products (title, normalized_title, description, status) VALUES ('重试发布商品', NULL, NULL, 'draft')"
        )
        .run()
      const productId = Number(client.sqlite.prepare('SELECT id FROM products ORDER BY id DESC LIMIT 1').pluck().get())

      client.sqlite
        .prepare(
          "INSERT INTO product_attributes (product_id, attribute_key, attribute_value) VALUES (?, 'precheckStatus', 'green｜可直接发布，建议做发布前抽检')"
        )
        .run(productId)
      client.sqlite
        .prepare(
          "INSERT INTO product_attributes (product_id, attribute_key, attribute_value) VALUES (?, 'brand', '演示品牌')"
        )
        .run(productId)
      client.sqlite
        .prepare(
          "INSERT INTO product_attributes (product_id, attribute_key, attribute_value) VALUES (?, 'targetCategoryId', 'pdd-shoes')"
        )
        .run(productId)

      const result = await createPublishRecord(
        client.db,
        {
          productId: String(productId),
          storeId: String(storeId)
        },
        { taskQueue: queue }
      )

      expect(result.publishStatus).toBe('published')
      expect(result.attempts.map((attempt) => attempt.result)).toEqual(['retryable_failure', 'success'])
      expect(result.platformReceipt).toEqual(expect.objectContaining({ targetProductId: expect.any(String) }))
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('starts a new retry cycle when a failed record is retried manually', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-publish-manual-retry-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const queue = createTaskQueue({ db: client.db })

      client.sqlite
        .prepare("INSERT INTO stores (name, platform, status) VALUES ('演示店铺 PDD', 'pdd', 'active')")
        .run()
      const storeId = Number(client.sqlite.prepare('SELECT id FROM stores ORDER BY id DESC LIMIT 1').pluck().get())

      client.sqlite
        .prepare(
          "INSERT INTO products (title, normalized_title, description, status) VALUES ('手动重试发布商品', NULL, NULL, 'draft')"
        )
        .run()
      const productId = Number(client.sqlite.prepare('SELECT id FROM products ORDER BY id DESC LIMIT 1').pluck().get())

      client.sqlite
        .prepare(
          "INSERT INTO product_attributes (product_id, attribute_key, attribute_value) VALUES (?, 'precheckStatus', 'green-可直接发布，建议做发布前抽检')"
        )
        .run(productId)
      client.sqlite
        .prepare(
          "INSERT INTO product_attributes (product_id, attribute_key, attribute_value) VALUES (?, 'brand', '演示品牌')"
        )
        .run(productId)
      client.sqlite
        .prepare(
          "INSERT INTO product_attributes (product_id, attribute_key, attribute_value) VALUES (?, 'targetCategoryId', 'pdd-shoes')"
        )
        .run(productId)

      const failedRecord = await createPublishRecord(
        client.db,
        {
          productId: String(productId),
          storeId: String(storeId)
        },
        { taskQueue: queue }
      )

      expect(failedRecord.publishStatus).toBe('failed')

      const retriedRecord = await retryPublishRecord(
        client.db,
        { publishRecordId: failedRecord.id },
        { taskQueue: queue }
      )

      expect(retriedRecord.publishStatus).toBe('published')
      expect(retriedRecord.attempts.at(-1)?.result).toBe('success')
      expect(retriedRecord.platformReceipt).toEqual(expect.objectContaining({ targetProductId: expect.any(String) }))
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('marks task and publish record failed when publish service throws', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-publish-throws-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const queue = createTaskQueue({ db: client.db })
      const record = await insertReadyPublishRecord(client, '平台异常商品')

      const brokenPublishService: TargetPublishService = {
        publish: vi.fn(async () => {
          throw new Error('平台服务异常')
        })
      }

      const result = await executePublishRecord(client.db, record.publishRecordId, {
        taskQueue: queue,
        publishServices: {
          pdd: brokenPublishService
        }
      })

      expect(result.publishStatus).toBe('failed')
      const detail = await getPublishDetailById(client.db, record.publishRecordId)
      expect(detail.publishStatus).toBe('failed')
      expect(detail.currentStep).toBe('发布失败')
      expect(detail.errorSummary).toMatch(/平台服务异常/)
      expect(detail.nextSuggestions[0]).toMatch(/稍后重试|检查/)

      const taskRow = client.sqlite
        .prepare("SELECT status, last_error FROM publish_tasks WHERE entity_id = ? ORDER BY rowid DESC LIMIT 1")
        .get(record.publishRecordId) as { status: string; last_error: string | null } | undefined

      expect(taskRow).toEqual(
        expect.objectContaining({
          status: 'failed',
          last_error: expect.stringMatching(/平台服务异常/)
        })
      )
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('rejects retry for published record', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-publish-retry-published-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const queue = createTaskQueue({ db: client.db })

      client.sqlite.prepare("INSERT INTO stores (name, platform, status) VALUES ('演示店铺 PDD', 'pdd', 'active')").run()
      const storeId = Number(client.sqlite.prepare('SELECT id FROM stores ORDER BY id DESC LIMIT 1').pluck().get())

      client.sqlite
        .prepare("INSERT INTO products (title, normalized_title, description, status) VALUES ('直接成功商品', NULL, NULL, 'draft')")
        .run()
      const productId = Number(client.sqlite.prepare('SELECT id FROM products ORDER BY id DESC LIMIT 1').pluck().get())

      client.sqlite
        .prepare(
          "INSERT INTO product_attributes (product_id, attribute_key, attribute_value) VALUES (?, 'precheckStatus', 'green-可直接发布，建议做发布前抽检')"
        )
        .run(productId)
      client.sqlite
        .prepare(
          "INSERT INTO product_attributes (product_id, attribute_key, attribute_value) VALUES (?, 'brand', '演示品牌')"
        )
        .run(productId)
      client.sqlite
        .prepare(
          "INSERT INTO product_attributes (product_id, attribute_key, attribute_value) VALUES (?, 'targetCategoryId', 'pdd-shoes')"
        )
        .run(productId)

      const publishedRecord = await createPublishRecord(
        client.db,
        {
          productId: String(productId),
          storeId: String(storeId)
        },
        { taskQueue: queue }
      )

      expect(publishedRecord.publishStatus).toBe('published')

      await expect(
        retryPublishRecord(
          client.db,
          { publishRecordId: publishedRecord.id },
          { taskQueue: queue }
        )
      ).rejects.toThrow(/failed/i)
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('allows only one concurrent retry to start a new cycle', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-publish-retry-concurrent-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const queue = createTaskQueue({ db: client.db })

      client.sqlite.prepare("INSERT INTO stores (name, platform, status) VALUES ('演示店铺 PDD', 'pdd', 'active')").run()
      const storeId = Number(client.sqlite.prepare('SELECT id FROM stores ORDER BY id DESC LIMIT 1').pluck().get())

      client.sqlite
        .prepare("INSERT INTO products (title, normalized_title, description, status) VALUES ('手动重试发布商品', NULL, NULL, 'draft')")
        .run()
      const productId = Number(client.sqlite.prepare('SELECT id FROM products ORDER BY id DESC LIMIT 1').pluck().get())

      client.sqlite
        .prepare(
          "INSERT INTO product_attributes (product_id, attribute_key, attribute_value) VALUES (?, 'precheckStatus', 'green-可直接发布，建议做发布前抽检')"
        )
        .run(productId)
      client.sqlite
        .prepare(
          "INSERT INTO product_attributes (product_id, attribute_key, attribute_value) VALUES (?, 'brand', '演示品牌')"
        )
        .run(productId)
      client.sqlite
        .prepare(
          "INSERT INTO product_attributes (product_id, attribute_key, attribute_value) VALUES (?, 'targetCategoryId', 'pdd-shoes')"
        )
        .run(productId)

      const failedRecord = await createPublishRecord(
        client.db,
        {
          productId: String(productId),
          storeId: String(storeId)
        },
        { taskQueue: queue }
      )

      expect(failedRecord.publishStatus).toBe('failed')

      const [first, second] = await Promise.allSettled([
        retryPublishRecord(client.db, { publishRecordId: failedRecord.id }, { taskQueue: queue }),
        retryPublishRecord(client.db, { publishRecordId: failedRecord.id }, { taskQueue: queue })
      ])

      const fulfilledCount = [first, second].filter((item) => item.status === 'fulfilled').length
      const rejectedCount = [first, second].filter((item) => item.status === 'rejected').length

      expect(fulfilledCount).toBe(1)
      expect(rejectedCount).toBe(1)
      if (first.status === 'rejected') {
        expect(first.reason).toBeInstanceOf(Error)
      }
      if (second.status === 'rejected') {
        expect(second.reason).toBeInstanceOf(Error)
      }

      const detail = await getPublishDetailById(client.db, failedRecord.id)
      expect(detail.publishStatus).toBe('published')
      expect(detail.attempts.some((attempt) => (attempt.cycleNumber ?? 1) === 2)).toBe(true)
      expect(detail.attempts.some((attempt) => (attempt.cycleNumber ?? 1) === 3)).toBe(false)
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
