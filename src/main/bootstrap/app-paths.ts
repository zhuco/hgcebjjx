import { mkdirSync } from 'node:fs'
import { join, normalize, parse } from 'node:path'
import type { AppPaths } from '../../shared/models/app-paths'

const normalizeDir = (dir: string) => {
  const normalizedInput = normalize(dir)
  const { root } = parse(normalizedInput)

  if (normalizedInput === root) {
    return dir.endsWith('/') ? root.replace(/\\/g, '/') : root
  }

  return dir.replace(/[\\/]+$/, '')
}

export function resolveAppPaths(rootDir: string): AppPaths {
  const normalizedRootDir = normalizeDir(rootDir)
  const dataRootPath = join(normalizedRootDir, 'data')

  return {
    rootDir: normalizedRootDir,
    dataRootPath,
    dbPath: join(dataRootPath, 'app.db'),
    imageRootPath: join(normalizedRootDir, 'images'),
    snapshotRootPath: join(normalizedRootDir, 'snapshots'),
    logRootPath: join(normalizedRootDir, 'logs'),
    backupRootPath: join(normalizedRootDir, 'backups')
  }
}

export function normalizeAppPaths(paths: AppPaths): AppPaths {
  const rootDir = normalizeDir(paths.rootDir)
  const dataRootPath = normalizeDir(paths.dataRootPath)

  return {
    rootDir,
    dataRootPath,
    dbPath: join(dataRootPath, 'app.db'),
    imageRootPath: normalizeDir(paths.imageRootPath),
    snapshotRootPath: normalizeDir(paths.snapshotRootPath),
    logRootPath: normalizeDir(paths.logRootPath),
    backupRootPath: normalizeDir(paths.backupRootPath)
  }
}

export function ensureAppPaths(rootDirOrPaths: string | AppPaths): AppPaths {
  const paths =
    typeof rootDirOrPaths === 'string'
      ? resolveAppPaths(rootDirOrPaths)
      : normalizeAppPaths(rootDirOrPaths)

  mkdirSync(paths.dataRootPath, { recursive: true })
  mkdirSync(paths.imageRootPath, { recursive: true })
  mkdirSync(paths.snapshotRootPath, { recursive: true })
  mkdirSync(paths.logRootPath, { recursive: true })
  mkdirSync(paths.backupRootPath, { recursive: true })

  return paths
}
