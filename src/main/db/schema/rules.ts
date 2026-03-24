import { sql } from 'drizzle-orm'
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

export const categoryMappings = sqliteTable('category_mappings', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  sourceCategoryCode: text('source_category_code').notNull(),
  targetPlatform: text('target_platform').notNull(),
  targetCategoryCode: text('target_category_code').notNull(),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`)
})

export const attributeMappings = sqliteTable('attribute_mappings', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  sourceAttribute: text('source_attribute').notNull(),
  targetAttribute: text('target_attribute').notNull(),
  transformRule: text('transform_rule'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`)
})

export const defaultValueRules = sqliteTable('default_value_rules', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  targetField: text('target_field').notNull(),
  defaultValue: text('default_value').notNull(),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`)
})
