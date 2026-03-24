import { describe, expect, it } from 'vitest'
import { schema, schemaTableNames } from '../../../src/main/db/schema'

describe('schema bootstrap', () => {
  it('registers the core domain tables', () => {
    expect(schemaTableNames).toContain('stores')
    expect(schemaTableNames).toContain('products')
    expect(schemaTableNames).toContain('publish_tasks')
  })

  it('derives exported table names from schema registration', () => {
    expect(schemaTableNames).toHaveLength(Object.keys(schema).length)
  })
})
