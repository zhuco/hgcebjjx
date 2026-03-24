import { createRequire } from 'node:module'
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { ensureAppPaths } from '../bootstrap/app-paths'
import type { AppPaths } from '../../shared/models/app-paths'
import { schema } from './schema'

export type AppDatabase = BetterSQLite3Database<typeof schema>
type BetterSqlite3Constructor = typeof import('better-sqlite3')
export type SqliteConnection = import('better-sqlite3').Database

const require = createRequire(import.meta.url)

function loadBetterSqlite3(): BetterSqlite3Constructor {
  const overridePath = process.env.HGCEBJJX_BETTER_SQLITE3_PATH?.trim()
  return (overridePath ? require(overridePath) : require('better-sqlite3')) as BetterSqlite3Constructor
}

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
  const BetterSqlite3 = loadBetterSqlite3()
  const sqlite = new BetterSqlite3(dbPath)
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('foreign_keys = ON')

  const db = drizzle(sqlite, { schema })

  return { sqlite, db }
}

export function openAppDatabase(rootDirOrPaths: string | AppPaths, options: OpenAppDatabaseOptions): AppDatabaseConnection {
  const paths = ensureAppPaths(rootDirOrPaths)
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
