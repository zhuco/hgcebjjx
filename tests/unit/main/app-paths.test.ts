import { describe, expect, it } from 'vitest'
import { resolveAppPaths } from '../../../src/main/bootstrap/app-paths'

describe('resolveAppPaths', () => {
  it('returns db, image, snapshot, log and backup directories', () => {
    const paths = resolveAppPaths('C:/tmp/hgcebjjx')

    expect(paths.dbPath).toContain('data/app.db')
    expect(paths.imageRootPath).toContain('images')
    expect(paths.snapshotRootPath).toContain('snapshots')
    expect(paths.logRootPath).toContain('logs')
    expect(paths.backupRootPath).toContain('backups')
  })
})
