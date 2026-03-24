import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('DesktopLayout navigation boundary', () => {
  it('imports navigation items from the dedicated navigation module', () => {
    const layoutPath = resolve(
      process.cwd(),
      'src/renderer/src/app/layout/DesktopLayout.tsx'
    )
    const source = readFileSync(layoutPath, 'utf8')

    expect(source).toContain("from '../navigation'")
    expect(source).not.toContain("from '../router'")
  })
})
