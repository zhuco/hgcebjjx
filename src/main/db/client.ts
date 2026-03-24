import BetterSqlite3 from 'better-sqlite3'
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { appSettings } from './schema/app-settings'
import { operationLogs } from './schema/logs'
import { productAttributes, products } from './schema/products'
import { publishProducts, publishTasks } from './schema/publish'
import { attributeMappings, categoryMappings, defaultValueRules } from './schema/rules'
import { sourceProducts, sourceSnapshots } from './schema/source-products'
import { storeAuthorizations, stores } from './schema/stores'

export const schema = {
  appSettings,
  stores,
  storeAuthorizations,
  sourceProducts,
  sourceSnapshots,
  products,
  productAttributes,
  publishProducts,
  publishTasks,
  categoryMappings,
  attributeMappings,
  defaultValueRules,
  operationLogs
}

export type AppDatabase = BetterSQLite3Database<typeof schema>
export type SqliteConnection = InstanceType<typeof BetterSqlite3>

export interface DatabaseClient {
  sqlite: SqliteConnection
  db: AppDatabase
}

export const schemaTableNames = [
  'app_settings',
  'stores',
  'store_authorizations',
  'source_products',
  'source_snapshots',
  'products',
  'product_attributes',
  'publish_products',
  'publish_tasks',
  'category_mappings',
  'attribute_mappings',
  'default_value_rules',
  'operation_logs'
] as const

export function createDatabaseClient(dbPath: string): DatabaseClient {
  const sqlite = new BetterSqlite3(dbPath)
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('foreign_keys = ON')

  const db = drizzle(sqlite, { schema })

  return { sqlite, db }
}
