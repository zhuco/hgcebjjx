import { sql } from 'drizzle-orm'
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { sourceProducts } from './source-products'

export const products = sqliteTable('products', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  sourceProductId: integer('source_product_id').references(() => sourceProducts.id, {
    onDelete: 'set null'
  }),
  title: text('title').notNull(),
  normalizedTitle: text('normalized_title'),
  description: text('description'),
  status: text('status').notNull().default('draft'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`)
})

export const productAttributes = sqliteTable('product_attributes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  productId: integer('product_id')
    .notNull()
    .references(() => products.id, { onDelete: 'cascade' }),
  attributeKey: text('attribute_key').notNull(),
  attributeValue: text('attribute_value').notNull(),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`)
})
