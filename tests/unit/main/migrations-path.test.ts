import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { resolveMigrationsFolder } from '../../../src/main/bootstrap/migrations-path'

describe('resolveMigrationsFolder', () => {
  it('uses appPath/drizzle in development mode', () => {
    const appPath = 'C:/repo/hgcebjjx'

    const result = resolveMigrationsFolder({
      appPath,
      resourcesPath: 'C:/ignored/resources',
      isPackaged: false
    })

    expect(result).toBe(join(appPath, 'drizzle'))
  })

  it('falls back to cwd/drizzle when direct desktop build startup uses out/main as appPath', () => {
    const root = mkdtempSync(join(tmpdir(), 'hgcebjjx-migrations-dev-'))
    const cwd = join(root, 'workspace')
    const appPath = join(cwd, 'out', 'main')
    const cwdMigrations = join(cwd, 'drizzle')

    try {
      mkdirSync(join(cwdMigrations, 'meta'), { recursive: true })
      writeFileSync(join(cwdMigrations, 'meta', '_journal.json'), '[]', 'utf8')

      const result = resolveMigrationsFolder({
        appPath,
        resourcesPath: join(root, 'resources'),
        isPackaged: false,
        cwd
      })

      expect(result).toBe(cwdMigrations)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('prefers resources/drizzle in packaged mode and falls back to appPath/drizzle', () => {
    const root = mkdtempSync(join(tmpdir(), 'hgcebjjx-migrations-path-'))
    const resourcesPath = join(root, 'resources')
    const appPath = join(root, 'app.asar')
    const resourcesMigrations = join(resourcesPath, 'drizzle')
    const appMigrations = join(appPath, 'drizzle')

    try {
      mkdirSync(resourcesMigrations, { recursive: true })
      mkdirSync(appMigrations, { recursive: true })

      const preferred = resolveMigrationsFolder({
        appPath,
        resourcesPath,
        isPackaged: true
      })
      expect(preferred).toBe(resourcesMigrations)

      rmSync(resourcesMigrations, { recursive: true, force: true })
      const fallback = resolveMigrationsFolder({
        appPath,
        resourcesPath,
        isPackaged: true
      })
      expect(fallback).toBe(appMigrations)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
