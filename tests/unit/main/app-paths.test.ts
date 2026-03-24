import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { ensureAppPaths, resolveAppPaths } from '../../../src/main/bootstrap/app-paths'

describe('resolveAppPaths', () => {
  it('returns db, image, snapshot, log and backup directories', () => {
    const paths = resolveAppPaths('C:/tmp/hgcebjjx')

    expect(paths.dbPath).toBe(join('C:/tmp/hgcebjjx', 'data', 'app.db'))
    expect(paths.imageRootPath).toBe(join('C:/tmp/hgcebjjx', 'images'))
    expect(paths.snapshotRootPath).toBe(join('C:/tmp/hgcebjjx', 'snapshots'))
    expect(paths.logRootPath).toBe(join('C:/tmp/hgcebjjx', 'logs'))
    expect(paths.backupRootPath).toBe(join('C:/tmp/hgcebjjx', 'backups'))
  })

  it('creates the required directory structure on disk', () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-paths-'))

    try {
      const paths = ensureAppPaths(rootDir)

      expect(existsSync(join(rootDir, 'data'))).toBe(true)
      expect(existsSync(paths.imageRootPath)).toBe(true)
      expect(existsSync(paths.snapshotRootPath)).toBe(true)
      expect(existsSync(paths.logRootPath)).toBe(true)
      expect(existsSync(paths.backupRootPath)).toBe(true)
    } finally {
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
