import { resolveAppPaths } from '../bootstrap/app-paths'
import type { AppPaths } from '../../shared/models/app-paths'

export type BackupManifestItemType = 'database' | 'images' | 'snapshots' | 'logs' | 'backups'

export interface BackupManifestItem {
  type: BackupManifestItemType
  label: string
  path: string
}

export interface BackupManifest {
  rootDir: string
  generatedAt: string
  items: BackupManifestItem[]
}

function toBackupItems(paths: AppPaths): BackupManifestItem[] {
  return [
    { type: 'database', label: '数据库文件', path: paths.dbPath },
    { type: 'images', label: '图片目录', path: paths.imageRootPath },
    { type: 'snapshots', label: '快照目录', path: paths.snapshotRootPath },
    { type: 'logs', label: '日志目录', path: paths.logRootPath },
    { type: 'backups', label: '备份目录', path: paths.backupRootPath }
  ]
}

export function buildBackupManifest(rootDirOrPaths: string | AppPaths): BackupManifest {
  const paths = typeof rootDirOrPaths === 'string' ? resolveAppPaths(rootDirOrPaths) : rootDirOrPaths

  return {
    rootDir: paths.rootDir,
    generatedAt: new Date().toISOString(),
    items: toBackupItems(paths)
  }
}
