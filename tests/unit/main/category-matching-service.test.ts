import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { AppDatabaseConnection } from '../../../src/main/db/client'
import { openAppDatabase } from '../../../src/main/db/client'
import { matchProductCategory } from '../../../src/main/services/category/category-matching-service'

describe('category matching service', () => {
  it('prefers historical mapping candidates before keyword fallback', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-category-match-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      client.sqlite
        .prepare(
          "INSERT INTO category_mappings (source_category_code, target_platform, target_category_code) VALUES ('tb-sneaker', 'pdd', 'pdd-shoes')"
        )
        .run()

      const result = await matchProductCategory(client.db, {
        targetPlatform: 'pdd',
        sourceCategoryCode: 'tb-sneaker',
        title: '夏季透气运动鞋 男鞋'
      })

      expect(result.matched).toBe(true)
      expect(result.primaryCandidate?.categoryCode).toBe('pdd-shoes')
      expect(result.primaryCandidate?.reason).toContain('历史映射')
      expect(result.candidates.map((candidate) => candidate.categoryCode)).toContain('pdd-shoes')
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('falls back to title keywords when there is no historical mapping', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-category-keyword-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })

      const result = await matchProductCategory(client.db, {
        targetPlatform: 'pdd',
        sourceCategoryCode: null,
        title: '秋冬加绒保暖卫衣 女'
      })

      expect(result.matched).toBe(true)
      expect(result.primaryCandidate?.categoryCode).toBe('apparel-sweatshirt')
      expect(result.primaryCandidate?.reason).toContain('标题关键词')
      expect(result.candidates[0]?.score).toBeGreaterThan(0)
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
