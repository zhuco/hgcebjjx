import { describe, expect, it } from 'vitest'
import { schemaTableNames } from '../../../src/main/db/client'

describe('schema bootstrap', () => {
  it('registers the core domain tables', () => {
    expect(schemaTableNames).toContain('stores')
    expect(schemaTableNames).toContain('products')
    expect(schemaTableNames).toContain('publish_tasks')
  })
})
