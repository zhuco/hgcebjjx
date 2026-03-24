import { describe, expect, it } from 'vitest'
import { buildBackupManifest } from '../../../src/main/storage/backup-service'

describe('备份清单', () => {
  it('包含数据库、图片、快照、日志和备份目录', () => {
    const manifest = buildBackupManifest('C:/tmp/hgcebjjx')

    expect(manifest.generatedAt).toEqual(expect.any(String))
    expect(manifest.rootDir).toBe('C:/tmp/hgcebjjx')
    expect(manifest.items).toContainEqual(
      expect.objectContaining({
        type: 'database',
        path: expect.stringContaining('data')
      })
    )
    expect(manifest.items).toContainEqual(
      expect.objectContaining({
        type: 'images',
        path: expect.stringContaining('images')
      })
    )
    expect(manifest.items).toContainEqual(
      expect.objectContaining({
        type: 'snapshots',
        path: expect.stringContaining('snapshots')
      })
    )
    expect(manifest.items).toContainEqual(
      expect.objectContaining({
        type: 'logs',
        path: expect.stringContaining('logs')
      })
    )
    expect(manifest.items).toContainEqual(
      expect.objectContaining({
        type: 'backups',
        path: expect.stringContaining('backups')
      })
    )
  })

  it('支持传入自定义路径配置', () => {
    const manifest = buildBackupManifest({
      rootDir: 'D:/workspace/hgcebjjx',
      dataRootPath: 'D:/data',
      dbPath: 'D:/data/app.db',
      imageRootPath: 'D:/images',
      snapshotRootPath: 'D:/snapshots',
      logRootPath: 'D:/logs',
      backupRootPath: 'D:/archives'
    })

    expect(manifest.rootDir).toBe('D:/workspace/hgcebjjx')
    expect(manifest.items).toEqual([
      expect.objectContaining({ type: 'database', path: 'D:/data/app.db' }),
      expect.objectContaining({ type: 'images', path: 'D:/images' }),
      expect.objectContaining({ type: 'snapshots', path: 'D:/snapshots' }),
      expect.objectContaining({ type: 'logs', path: 'D:/logs' }),
      expect.objectContaining({ type: 'backups', path: 'D:/archives' })
    ])
  })
})
