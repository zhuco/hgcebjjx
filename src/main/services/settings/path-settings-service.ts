import { desc } from 'drizzle-orm'
import type { AppDatabase } from '../../db/client'
import { appSettings } from '../../db/schema'
import type { AppPaths } from '../../../shared/models/app-paths'
import { normalizeAppPaths } from '../../bootstrap/app-paths'

const PATH_SETTING_KEYS = {
  rootDir: 'paths.rootDir',
  dataRootPath: 'paths.dataRootPath',
  dbPath: 'paths.dbPath',
  imageRootPath: 'paths.imageRootPath',
  snapshotRootPath: 'paths.snapshotRootPath',
  logRootPath: 'paths.logRootPath',
  backupRootPath: 'paths.backupRootPath'
} as const

const PATH_FIELDS = Object.keys(PATH_SETTING_KEYS) as Array<keyof AppPaths>

function toPathSettings(values: Map<string, string>, fallbackPaths: AppPaths): AppPaths {
  return normalizeAppPaths({
    rootDir: values.get(PATH_SETTING_KEYS.rootDir) ?? fallbackPaths.rootDir,
    dataRootPath: values.get(PATH_SETTING_KEYS.dataRootPath) ?? fallbackPaths.dataRootPath,
    dbPath: values.get(PATH_SETTING_KEYS.dbPath) ?? fallbackPaths.dbPath,
    imageRootPath: values.get(PATH_SETTING_KEYS.imageRootPath) ?? fallbackPaths.imageRootPath,
    snapshotRootPath: values.get(PATH_SETTING_KEYS.snapshotRootPath) ?? fallbackPaths.snapshotRootPath,
    logRootPath: values.get(PATH_SETTING_KEYS.logRootPath) ?? fallbackPaths.logRootPath,
    backupRootPath: values.get(PATH_SETTING_KEYS.backupRootPath) ?? fallbackPaths.backupRootPath
  })
}

export async function getPathSettings(db: AppDatabase, fallbackPaths: AppPaths): Promise<AppPaths> {
  const allRows = await db.select().from(appSettings).orderBy(desc(appSettings.updatedAt))
  const values = new Map(allRows.map((row) => [row.key, row.value]))
  return toPathSettings(values, fallbackPaths)
}

export async function savePathSettings(db: AppDatabase, payload: AppPaths): Promise<AppPaths> {
  const normalized = normalizeAppPaths(payload)

  for (const field of PATH_FIELDS) {
    await db
      .insert(appSettings)
      .values({
        key: PATH_SETTING_KEYS[field],
        value: normalized[field]
      })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: {
          value: normalized[field],
          updatedAt: new Date().toISOString()
        }
      })
  }

  return normalized
}
