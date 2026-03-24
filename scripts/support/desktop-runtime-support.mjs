import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export function resolveInstalledPackagePath(startDir, packageName) {
  let currentDir = startDir
  const packageSegments = packageName.split('/')

  for (;;) {
    const candidate = join(currentDir, 'node_modules', ...packageSegments)
    if (existsSync(join(candidate, 'package.json'))) {
      return candidate
    }

    const parentDir = dirname(currentDir)
    if (parentDir === currentDir) {
      return join(startDir, 'node_modules', ...packageSegments)
    }

    currentDir = parentDir
  }
}

export function resolveInstalledNodeModulesRoot(startDir, packageName) {
  let nodeModulesRoot = resolveInstalledPackagePath(startDir, packageName)

  for (const _segment of packageName.split('/')) {
    nodeModulesRoot = dirname(nodeModulesRoot)
  }

  return nodeModulesRoot
}

export function createManagedBetterSqlite3Paths(repoRoot) {
  const workspaceRoot = join(repoRoot, '.electron-abi')
  const workspaceNodeModules = join(workspaceRoot, 'node_modules')
  const managedModulePath = join(workspaceNodeModules, 'better-sqlite3')
  const rootModulePath = resolveInstalledPackagePath(repoRoot, 'better-sqlite3')

  return {
    workspaceRoot,
    workspacePackageJson: join(workspaceRoot, 'package.json'),
    workspaceNodeModules,
    managedModulePath,
    managedModulePackageJson: join(managedModulePath, 'package.json'),
    rootModulePath,
    rootModulePackageJson: join(rootModulePath, 'package.json')
  }
}

function readPackageVersion(packageJsonPath) {
  if (!existsSync(packageJsonPath)) {
    return null
  }

  const parsed = JSON.parse(readFileSync(packageJsonPath, 'utf8'))
  return typeof parsed.version === 'string' ? parsed.version : null
}

export function shouldSyncManagedModule(sourcePackageJsonPath, targetPackageJsonPath) {
  const sourceVersion = readPackageVersion(sourcePackageJsonPath)
  const targetVersion = readPackageVersion(targetPackageJsonPath)

  if (!sourceVersion || !targetVersion) {
    return true
  }

  return sourceVersion !== targetVersion
}

export function ensureManagedWorkspace(paths) {
  mkdirSync(paths.workspaceNodeModules, { recursive: true })

  if (!existsSync(paths.workspacePackageJson)) {
    writeFileSync(
      paths.workspacePackageJson,
      JSON.stringify(
        {
          name: 'hgcebjjx-electron-abi-workspace',
          private: true
        },
        null,
        2
      ),
      'ascii'
    )
  }
}

export function syncManagedBetterSqlite3(paths) {
  ensureManagedWorkspace(paths)

  if (!existsSync(paths.rootModulePackageJson)) {
    throw new Error(`未找到根依赖 better-sqlite3：${paths.rootModulePackageJson}`)
  }

  if (!shouldSyncManagedModule(paths.rootModulePackageJson, paths.managedModulePackageJson)) {
    return
  }

  rmSync(paths.managedModulePath, { recursive: true, force: true })
  cpSync(paths.rootModulePath, paths.managedModulePath, {
    recursive: true,
    force: true
  })
}

export function buildDesktopDevEnv(baseEnv, managedModulePath) {
  const env = { ...baseEnv }
  delete env.HGCEBJJX_ELECTRON_BETTER_SQLITE3_PATH
  env.HGCEBJJX_BETTER_SQLITE3_PATH = managedModulePath
  return env
}

export function buildStableE2EEnv(baseEnv, managedModulePath) {
  const env = { ...baseEnv }
  delete env.HGCEBJJX_BETTER_SQLITE3_PATH
  env.HGCEBJJX_ELECTRON_BETTER_SQLITE3_PATH = managedModulePath
  return env
}
