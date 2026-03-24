import BetterSqlite3 from 'better-sqlite3'
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ensureAppPaths } from '../bootstrap/app-paths'
import type { AppPaths } from '../../shared/models/app-paths'
import { schema } from './schema'

export type AppDatabase = BetterSQLite3Database<typeof schema>
export type SqliteConnection = InstanceType<typeof BetterSqlite3>

export interface DatabaseClient {
  sqlite: SqliteConnection
  db: AppDatabase
}

export interface AppDatabaseConnection extends DatabaseClient {
  paths: AppPaths
}

const resolveMigrationsFolder = (): string => {
  const moduleDir = dirname(fileURLToPath(import.meta.url))
  const folderCandidates = [resolve(moduleDir, '../../../drizzle'), resolve(process.cwd(), 'drizzle')]

  const folder = folderCandidates.find((candidate) => existsSync(candidate))

  if (!folder) {
    throw new Error('Drizzle migrations folder was not found.')
  }

  return folder
}

export function createDatabaseClient(dbPath: string): DatabaseClient {
  const sqlite = new BetterSqlite3(dbPath)
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('foreign_keys = ON')

  const db = drizzle(sqlite, { schema })

  return { sqlite, db }
}

export function openAppDatabase(rootDir: string): AppDatabaseConnection {
  const paths = ensureAppPaths(rootDir)
  const client = createDatabaseClient(paths.dbPath)
  migrate(client.db, { migrationsFolder: resolveMigrationsFolder() })

  return {
    ...client,
    paths
  }
}
