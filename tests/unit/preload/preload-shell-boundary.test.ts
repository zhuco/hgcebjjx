import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('preload shell boundary', () => {
  it('does not expose renderer api contracts in task 1', () => {
    const preloadPath = resolve(process.cwd(), 'src/preload/index.ts')
    const source = readFileSync(preloadPath, 'utf8')

    expect(source).not.toContain('exposeInMainWorld')
  })
})
