import { sql } from 'drizzle-orm'
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { stores } from './stores'

export const sourceProducts = sqliteTable('source_products', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  storeId: integer('store_id')
    .notNull()
    .references(() => stores.id, { onDelete: 'cascade' }),
  sourceProductId: text('source_product_id').notNull(),
  title: text('title').notNull(),
  rawPayload: text('raw_payload').notNull(),
  capturedAt: text('captured_at').notNull().default(sql`CURRENT_TIMESTAMP`)
})

export const sourceSnapshots = sqliteTable('source_snapshots', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  sourceProductId: integer('source_product_id')
    .notNull()
    .references(() => sourceProducts.id, { onDelete: 'cascade' }),
  snapshotPath: text('snapshot_path').notNull(),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`)
})
