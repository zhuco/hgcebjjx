import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { ensureAppPaths, normalizeAppPaths, resolveAppPaths } from '../../../src/main/bootstrap/app-paths'

describe('resolveAppPaths', () => {
  it('返回数据目录、数据库文件、图片、快照、日志和备份目录', () => {
    const paths = resolveAppPaths('C:/tmp/hgcebjjx')

    expect(paths.dataRootPath).toBe(join('C:/tmp/hgcebjjx', 'data'))
    expect(paths.dbPath).toBe(join('C:/tmp/hgcebjjx', 'data', 'app.db'))
    expect(paths.imageRootPath).toBe(join('C:/tmp/hgcebjjx', 'images'))
    expect(paths.snapshotRootPath).toBe(join('C:/tmp/hgcebjjx', 'snapshots'))
    expect(paths.logRootPath).toBe(join('C:/tmp/hgcebjjx', 'logs'))
    expect(paths.backupRootPath).toBe(join('C:/tmp/hgcebjjx', 'backups'))
  })

  it('在磁盘上创建所需目录结构', () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-paths-'))

    try {
      const paths = ensureAppPaths(rootDir)

      expect(existsSync(paths.dataRootPath)).toBe(true)
      expect(existsSync(join(paths.dataRootPath, 'app.db'))).toBe(false)
      expect(existsSync(paths.imageRootPath)).toBe(true)
      expect(existsSync(paths.snapshotRootPath)).toBe(true)
      expect(existsSync(paths.logRootPath)).toBe(true)
      expect(existsSync(paths.backupRootPath)).toBe(true)
    } finally {
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('保留根目录数据路径的根路径语义', () => {
    const paths = normalizeAppPaths({
      rootDir: 'C:/tmp/hgcebjjx',
      dataRootPath: 'D:/',
      dbPath: 'D:/app.db',
      imageRootPath: 'C:/tmp/hgcebjjx/images',
      snapshotRootPath: 'C:/tmp/hgcebjjx/snapshots',
      logRootPath: 'C:/tmp/hgcebjjx/logs',
      backupRootPath: 'C:/tmp/hgcebjjx/backups'
    })

    expect(paths.dataRootPath).toBe('D:/')
    expect(paths.dbPath).toBe(join('D:/', 'app.db'))
  })
})
