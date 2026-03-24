import { describe, expect, it } from 'vitest'
import { schemaTableNames } from '../../../src/main/db/schema'

describe('schema bootstrap', () => {
  it('exports the exact expected table-name set', () => {
    const expectedTableNames = [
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
    ]

    expect([...schemaTableNames].sort()).toEqual(expectedTableNames.sort())
  })
})
