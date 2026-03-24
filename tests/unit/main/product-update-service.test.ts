import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { AppDatabaseConnection } from '../../../src/main/db/client'
import { openAppDatabase } from '../../../src/main/db/client'
import { batchUpdateProducts, updateProduct } from '../../../src/main/services/product-update-service'

describe('product update service', () => {
  it('批量更新时不覆盖已手工锁定字段', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-product-update-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })

      client.sqlite
        .prepare(
          "INSERT INTO products (title, normalized_title, description, status) VALUES ('原始标题', NULL, NULL, 'draft')"
        )
        .run()
      const productId = Number(client.sqlite.prepare('SELECT id FROM products ORDER BY id DESC LIMIT 1').pluck().get())

      client.sqlite
        .prepare(
          "INSERT INTO product_attributes (product_id, attribute_key, attribute_value) VALUES (?, 'brand', '原品牌')"
        )
        .run(productId)
      client.sqlite
        .prepare(
          "INSERT INTO product_attributes (product_id, attribute_key, attribute_value) VALUES (?, 'manualLocks', ?)"
        )
        .run(productId, JSON.stringify(['brand']))

      const result = await batchUpdateProducts(client.db, {
        productIds: [String(productId)],
        patch: {
          brand: '新品牌',
          targetCategoryId: 'cat-001'
        },
        onlyFillEmpty: false
      })

      expect(result.updatedCount).toBe(1)

      const attrs = client.sqlite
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
      expect(attrMap.get('brand')).toBe('原品牌')
      expect(attrMap.get('targetCategoryId')).toBe('cat-001')
      expect(attrMap.get('manualLocks')).toBe(JSON.stringify(['brand']))
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('只补空值模式不会覆盖已有值', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-product-update-fill-empty-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })

      client.sqlite
        .prepare(
          "INSERT INTO products (title, normalized_title, description, status) VALUES ('原始标题', NULL, NULL, 'draft')"
        )
        .run()
      const productId = Number(client.sqlite.prepare('SELECT id FROM products ORDER BY id DESC LIMIT 1').pluck().get())

      client.sqlite
        .prepare(
          "INSERT INTO product_attributes (product_id, attribute_key, attribute_value) VALUES (?, 'targetCategoryId', 'cat-existing')"
        )
        .run(productId)

      const result = await batchUpdateProducts(client.db, {
        productIds: [String(productId)],
        patch: {
          targetCategoryId: 'cat-new'
        },
        onlyFillEmpty: true
      })

      expect(result.updatedCount).toBe(0)

      const targetCategory = client.sqlite
        .prepare(
          `
            SELECT attribute_value
            FROM product_attributes
            WHERE product_id = ? AND attribute_key = 'targetCategoryId'
            ORDER BY id DESC
            LIMIT 1
          `
        )
        .pluck()
        .get(productId)

      expect(targetCategory).toBe('cat-existing')
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('手工编辑后会记录字段来源', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-product-update-source-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })

      client.sqlite
        .prepare(
          "INSERT INTO products (title, normalized_title, description, status) VALUES ('原始标题', NULL, NULL, 'draft')"
        )
        .run()
      const productId = Number(client.sqlite.prepare('SELECT id FROM products ORDER BY id DESC LIMIT 1').pluck().get())

      await updateProduct(client.db, {
        productId: String(productId),
        patch: {
          brand: '新品牌',
          manualLocks: ['brand']
        }
      })

      const fieldSources = client.sqlite
        .prepare(
          `
            SELECT attribute_value
            FROM product_attributes
            WHERE product_id = ? AND attribute_key = 'fieldSources'
            ORDER BY id DESC
            LIMIT 1
          `
        )
        .pluck()
        .get(productId)

      expect(String(fieldSources)).toContain('brand')
      expect(String(fieldSources)).toContain('手工编辑')
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
