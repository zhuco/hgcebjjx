import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import type { AppPaths } from '../../shared/models/app-paths'

const normalizeRootDir = (rootDir: string) => rootDir.replace(/[\\/]+$/, '')

export function resolveAppPaths(rootDir: string): AppPaths {
  const normalizedRootDir = normalizeRootDir(rootDir)

  return {
    rootDir: normalizedRootDir,
    dbPath: `${normalizedRootDir}/data/app.db`,
    imageRootPath: `${normalizedRootDir}/images`,
    snapshotRootPath: `${normalizedRootDir}/snapshots`,
    logRootPath: `${normalizedRootDir}/logs`,
    backupRootPath: `${normalizedRootDir}/backups`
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
