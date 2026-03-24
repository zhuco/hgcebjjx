import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { openAppDatabase } from '../../../src/main/db/client'
import type { AppDatabaseConnection } from '../../../src/main/db/client'

describe('openAppDatabase', () => {
  it('ensures app paths and applies schema migrations on a fresh install', () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-db-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })

      expect(existsSync(join(rootDir, 'data'))).toBe(true)
      expect(existsSync(join(rootDir, 'images'))).toBe(true)
      expect(existsSync(join(rootDir, 'snapshots'))).toBe(true)
      expect(existsSync(join(rootDir, 'logs'))).toBe(true)
      expect(existsSync(join(rootDir, 'backups'))).toBe(true)
      expect(existsSync(client.paths.dbPath)).toBe(true)
      const tableRows = client.sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{
        name: string
      }>
      const tableNames = tableRows
        .map((row) => row.name)
        .filter((name) => !name.startsWith('sqlite_'))
        .sort()

      expect(tableNames).toEqual(
        [
          '__drizzle_migrations',
          'app_settings',
          'attribute_mappings',
          'category_mappings',
          'default_value_rules',
          'operation_logs',
          'product_attributes',
          'products',
          'publish_products',
          'publish_tasks',
          'source_products',
          'source_snapshots',
          'store_authorizations',
          'stores'
        ].sort()
      )
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('closes sqlite connection if migration application fails', () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-db-fail-'))

    try {
      expect(() => openAppDatabase(rootDir, { migrationsFolder: join(rootDir, 'missing-migrations') })).toThrow()
    } finally {
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
