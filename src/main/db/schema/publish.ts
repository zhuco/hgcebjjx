import { sql } from 'drizzle-orm'
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { products } from './products'
import { stores } from './stores'

export const publishProducts = sqliteTable('publish_products', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  productId: integer('product_id')
    .notNull()
    .references(() => products.id, { onDelete: 'cascade' }),
  storeId: integer('store_id')
    .notNull()
    .references(() => stores.id, { onDelete: 'cascade' }),
  payload: text('payload').notNull(),
  status: text('status').notNull().default('draft'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`)
})

export const publishTasks = sqliteTable('publish_tasks', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  publishProductId: integer('publish_product_id')
    .notNull()
    .references(() => publishProducts.id, { onDelete: 'cascade' }),
  taskType: text('task_type').notNull().default('publish'),
  status: text('status').notNull().default('pending'),
  retryCount: integer('retry_count').notNull().default(0),
  lastError: text('last_error'),
  scheduledAt: text('scheduled_at'),
  executedAt: text('executed_at'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`)
})
