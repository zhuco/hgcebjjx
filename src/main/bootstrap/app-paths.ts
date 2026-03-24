import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { AppPaths } from '../../shared/models/app-paths'

const normalizeRootDir = (rootDir: string) => rootDir.replace(/[\\/]+$/, '')

export function resolveAppPaths(rootDir: string): AppPaths {
  const normalizedRootDir = normalizeRootDir(rootDir)

  return {
    rootDir: normalizedRootDir,
    dbPath: join(normalizedRootDir, 'data', 'app.db'),
    imageRootPath: join(normalizedRootDir, 'images'),
    snapshotRootPath: join(normalizedRootDir, 'snapshots'),
    logRootPath: join(normalizedRootDir, 'logs'),
    backupRootPath: join(normalizedRootDir, 'backups')
  }
}

export function ensureAppPaths(rootDir: string): AppPaths {
  const paths = resolveAppPaths(rootDir)

  mkdirSync(dirname(paths.dbPath), { recursive: true })
  mkdirSync(paths.imageRootPath, { recursive: true })
  mkdirSync(paths.snapshotRootPath, { recursive: true })
  mkdirSync(paths.logRootPath, { recursive: true })
  mkdirSync(paths.backupRootPath, { recursive: true })

  return paths
}
