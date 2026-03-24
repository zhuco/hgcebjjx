import BetterSqlite3 from 'better-sqlite3'
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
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

export interface OpenAppDatabaseOptions {
  migrationsFolder: string
}

export function createDatabaseClient(dbPath: string): DatabaseClient {
  const sqlite = new BetterSqlite3(dbPath)
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('foreign_keys = ON')

  const db = drizzle(sqlite, { schema })

  return { sqlite, db }
}

export function openAppDatabase(rootDir: string, options: OpenAppDatabaseOptions): AppDatabaseConnection {
  const paths = ensureAppPaths(rootDir)
  const client = createDatabaseClient(paths.dbPath)

  try {
    migrate(client.db, { migrationsFolder: options.migrationsFolder })
  } catch (error) {
    client.sqlite.close()
    throw error
  }

  return {
    ...client,
    paths
  }
}
