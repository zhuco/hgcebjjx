import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, describe, expect, it } from 'vitest'

async function loadSupportModule() {
  return import('../../../scripts/support/desktop-runtime-support.mjs')
}

describe('desktop runtime support', () => {
  const tempDirs: string[] = []

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()
      if (dir) {
        rmSync(dir, { recursive: true, force: true })
      }
    }
  })

  it('builds managed better-sqlite3 paths under the fixed .electron-abi workspace', async () => {
    const { createManagedBetterSqlite3Paths } = await loadSupportModule()
    const repoRoot = 'F:/hgcebjjx'

    const paths = createManagedBetterSqlite3Paths(repoRoot)

    expect(paths.workspaceRoot).toBe(join(repoRoot, '.electron-abi'))
    expect(paths.workspacePackageJson).toBe(join(repoRoot, '.electron-abi', 'package.json'))
    expect(paths.workspaceNodeModules).toBe(join(repoRoot, '.electron-abi', 'node_modules'))
    expect(paths.managedModulePath).toBe(join(repoRoot, '.electron-abi', 'node_modules', 'better-sqlite3'))
    expect(paths.rootModulePath).toBe(join(repoRoot, 'node_modules', 'better-sqlite3'))
  })

  it('builds desktop dev env with Electron sqlite path only', async () => {
    const { buildDesktopDevEnv } = await loadSupportModule()

    const env = buildDesktopDevEnv(
      {
        PATH: 'C:/Windows/System32',
        HGCEBJJX_ELECTRON_BETTER_SQLITE3_PATH: 'legacy-electron-path'
      },
      'F:/hgcebjjx/.electron-abi/node_modules/better-sqlite3'
    )

    expect(env.PATH).toBe('C:/Windows/System32')
    expect(env.HGCEBJJX_BETTER_SQLITE3_PATH).toBe('F:/hgcebjjx/.electron-abi/node_modules/better-sqlite3')
    expect(env.HGCEBJJX_ELECTRON_BETTER_SQLITE3_PATH).toBeUndefined()
  })

  it('builds stable e2e env with the Electron-only override', async () => {
    const { buildStableE2EEnv } = await loadSupportModule()

    const env = buildStableE2EEnv(
      {
        PATH: 'C:/Windows/System32',
        HGCEBJJX_BETTER_SQLITE3_PATH: 'desktop-dev-path'
      },
      'F:/hgcebjjx/.electron-abi/node_modules/better-sqlite3'
    )

    expect(env.PATH).toBe('C:/Windows/System32')
    expect(env.HGCEBJJX_BETTER_SQLITE3_PATH).toBeUndefined()
    expect(env.HGCEBJJX_ELECTRON_BETTER_SQLITE3_PATH).toBe('F:/hgcebjjx/.electron-abi/node_modules/better-sqlite3')
  })

  it('initializes the managed Electron ABI workspace manifest and node_modules directory', async () => {
    const { createManagedBetterSqlite3Paths, ensureManagedWorkspace } = await loadSupportModule()
    const repoRoot = mkdtempSync(join(tmpdir(), 'hgcebjjx-desktop-runtime-'))
    tempDirs.push(repoRoot)

    const paths = createManagedBetterSqlite3Paths(repoRoot)
    ensureManagedWorkspace(paths)

    expect(existsSync(paths.workspaceRoot)).toBe(true)
    expect(existsSync(paths.workspaceNodeModules)).toBe(true)

    const manifest = JSON.parse(readFileSync(paths.workspacePackageJson, 'utf8')) as {
      name: string
      private: boolean
    }
    expect(manifest).toEqual({
      name: 'hgcebjjx-electron-abi-workspace',
      private: true
    })
  })

  it('syncs the managed module when target is missing or version drifts', async () => {
    const { shouldSyncManagedModule } = await loadSupportModule()
    const repoRoot = mkdtempSync(join(tmpdir(), 'hgcebjjx-desktop-runtime-'))
    tempDirs.push(repoRoot)

    const sourcePackageJson = join(repoRoot, 'source-package.json')
    const targetPackageJson = join(repoRoot, 'target-package.json')

    writeFileSync(sourcePackageJson, JSON.stringify({ version: '12.4.1' }), 'utf8')

    expect(shouldSyncManagedModule(sourcePackageJson, targetPackageJson)).toBe(true)

    writeFileSync(targetPackageJson, JSON.stringify({ version: '12.4.1' }), 'utf8')
    expect(shouldSyncManagedModule(sourcePackageJson, targetPackageJson)).toBe(false)

    writeFileSync(targetPackageJson, JSON.stringify({ version: '12.5.0' }), 'utf8')
    expect(shouldSyncManagedModule(sourcePackageJson, targetPackageJson)).toBe(true)
  })

  it('resolves the source module from the nearest parent node_modules when running inside a worktree', async () => {
    const { createManagedBetterSqlite3Paths } = await loadSupportModule()
    const repoRoot = mkdtempSync(join(tmpdir(), 'hgcebjjx-desktop-runtime-'))
    tempDirs.push(repoRoot)

    const worktreeRoot = join(repoRoot, '.worktrees', 'task-10-dev-runtime-tooling')
    const sourceModulePath = join(repoRoot, 'node_modules', 'better-sqlite3')
    const sourceModulePackageJson = join(sourceModulePath, 'package.json')

    mkdirSync(sourceModulePath, { recursive: true })
    writeFileSync(sourceModulePackageJson, JSON.stringify({ version: '12.4.1' }), 'utf8')

    const paths = createManagedBetterSqlite3Paths(worktreeRoot)

    expect(paths.workspaceRoot).toBe(join(worktreeRoot, '.electron-abi'))
    expect(paths.rootModulePath).toBe(sourceModulePath)
    expect(paths.rootModulePackageJson).toBe(sourceModulePackageJson)
  })
})
