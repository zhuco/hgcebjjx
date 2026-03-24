import { sql } from 'drizzle-orm'
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

export const operationLogs = sqliteTable('operation_logs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  level: text('level').notNull().default('info'),
  action: text('action').notNull(),
  operator: text('operator'),
  details: text('details'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`)
})
