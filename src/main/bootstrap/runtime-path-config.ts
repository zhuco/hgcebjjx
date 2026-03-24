import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { AppPaths } from '../../shared/models/app-paths'
import { normalizeAppPaths, resolveAppPaths } from './app-paths'

const RUNTIME_CONFIG_FILENAME = 'runtime-paths.json'

export function resolveRuntimeConfigPath(userDataRoot: string) {
  return join(userDataRoot, RUNTIME_CONFIG_FILENAME)
}

export function loadPersistedRuntimePaths(userDataRoot: string): AppPaths {
  const configPath = resolveRuntimeConfigPath(userDataRoot)

  try {
    const raw = readFileSync(configPath, 'utf8')
    const parsed = JSON.parse(raw) as Partial<AppPaths>
    if (
      typeof parsed.rootDir === 'string' &&
      typeof parsed.dataRootPath === 'string' &&
      typeof parsed.imageRootPath === 'string' &&
      typeof parsed.snapshotRootPath === 'string' &&
      typeof parsed.logRootPath === 'string' &&
      typeof parsed.backupRootPath === 'string'
    ) {
      return normalizeAppPaths({
        rootDir: parsed.rootDir,
        dataRootPath: parsed.dataRootPath,
        dbPath: typeof parsed.dbPath === 'string' ? parsed.dbPath : join(parsed.dataRootPath, 'app.db'),
        imageRootPath: parsed.imageRootPath,
        snapshotRootPath: parsed.snapshotRootPath,
        logRootPath: parsed.logRootPath,
        backupRootPath: parsed.backupRootPath
      })
    }
  } catch {
    // 配置缺失或损坏时回退到默认路径。
  }

  return resolveAppPaths(userDataRoot)
}

export function saveRuntimePaths(userDataRoot: string, paths: AppPaths): AppPaths {
  const normalized = normalizeAppPaths(paths)
  const configPath = resolveRuntimeConfigPath(userDataRoot)

  mkdirSync(dirname(configPath), { recursive: true })
  writeFileSync(configPath, JSON.stringify(normalized, null, 2), 'utf8')

  return normalized
}
