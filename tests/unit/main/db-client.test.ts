import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { openAppDatabase } from '../../../src/main/db/client'

describe('openAppDatabase', () => {
  it('ensures app paths before opening sqlite database', () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-db-'))

    try {
      const client = openAppDatabase(rootDir)

      expect(existsSync(join(rootDir, 'data'))).toBe(true)
      expect(existsSync(join(rootDir, 'images'))).toBe(true)
      expect(existsSync(join(rootDir, 'snapshots'))).toBe(true)
      expect(existsSync(join(rootDir, 'logs'))).toBe(true)
      expect(existsSync(join(rootDir, 'backups'))).toBe(true)
      expect(existsSync(client.paths.dbPath)).toBe(true)

      client.sqlite.close()
    } finally {
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
