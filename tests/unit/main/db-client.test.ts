import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { openAppDatabase } from '../../../src/main/db/client'
import type { AppDatabaseConnection } from '../../../src/main/db/client'

describe('openAppDatabase', () => {
  it('ensures app paths and applies schema migrations on a fresh install', () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-db-'))
    let client: AppDatabaseConnection | null = null

    try {
      client = openAppDatabase(rootDir)

      expect(existsSync(join(rootDir, 'data'))).toBe(true)
      expect(existsSync(join(rootDir, 'images'))).toBe(true)
      expect(existsSync(join(rootDir, 'snapshots'))).toBe(true)
      expect(existsSync(join(rootDir, 'logs'))).toBe(true)
      expect(existsSync(join(rootDir, 'backups'))).toBe(true)
      expect(existsSync(client.paths.dbPath)).toBe(true)
      const tableRows = client.sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all() as Array<{ name: string }>
      const tableNames = tableRows.map((row) => row.name)

      expect(tableNames).toContain('stores')
      expect(tableNames).toContain('products')
      expect(tableNames).toContain('publish_tasks')

    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
