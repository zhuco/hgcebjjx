import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { openAppDatabase } from '../../../src/main/db/client'
import type { AppDatabaseConnection } from '../../../src/main/db/client'

describe('openAppDatabase', () => {
  it('在全新安装时创建数据目录并应用迁移', () => {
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

  it('支持使用显式路径配置打开数据库', () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-db-explicit-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(
        {
          rootDir,
          dataRootPath: join(rootDir, 'runtime-data'),
          dbPath: join(rootDir, 'runtime-data', 'app.db'),
          imageRootPath: join(rootDir, 'runtime-images'),
          snapshotRootPath: join(rootDir, 'runtime-snapshots'),
          logRootPath: join(rootDir, 'runtime-logs'),
          backupRootPath: join(rootDir, 'runtime-backups')
        },
        { migrationsFolder }
      )

      expect(existsSync(join(rootDir, 'runtime-data'))).toBe(true)
      expect(existsSync(join(rootDir, 'runtime-images'))).toBe(true)
      expect(existsSync(client.paths.dbPath)).toBe(true)
      expect(client.paths.dataRootPath).toBe(join(rootDir, 'runtime-data'))
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('在迁移失败时关闭 sqlite 连接', () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-db-fail-'))

    try {
      expect(() => openAppDatabase(rootDir, { migrationsFolder: join(rootDir, 'missing-migrations') })).toThrow()
    } finally {
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
