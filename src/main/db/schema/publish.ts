import { sql } from 'drizzle-orm'
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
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
  id: text('id').primaryKey(),
  taskType: text('task_type').notNull().default('publish'),
  entityId: text('entity_id').notNull(),
  status: text('status').notNull().default('queued'),
  retryCount: integer('retry_count').notNull().default(0),
  lastError: text('last_error'),
  startedAt: text('started_at'),
  completedAt: text('completed_at'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`)
}, (table) => ({
  statusCreatedAtIdx: index('publish_tasks_status_created_at_idx').on(table.status, table.createdAt),
  typeEntityIdx: index('publish_tasks_type_entity_idx').on(table.taskType, table.entityId)
}))
