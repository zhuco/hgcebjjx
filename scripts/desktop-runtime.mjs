import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildDesktopDevEnv,
  buildStableE2EEnv,
  createManagedBetterSqlite3Paths,
  resolveInstalledNodeModulesRoot,
  resolveInstalledPackagePath,
  syncManagedBetterSqlite3
} from './support/desktop-runtime-support.mjs'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(scriptDir, '..')
const managedPaths = createManagedBetterSqlite3Paths(repoRoot)
const sharedNodeModulesRoot = resolveInstalledNodeModulesRoot(repoRoot, 'electron')
const sharedDependencyProjectRoot = dirname(sharedNodeModulesRoot)

function quoteWindowsArgument(argument) {
  if (!/[\s"]/u.test(argument)) {
    return argument
  }

  const escaped = argument.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/u, '$1$1')
  return `"${escaped}"`
}

function resolveSystemBinary(binaryName) {
  return process.platform === 'win32' ? `${binaryName}.cmd` : binaryName
}

function resolveBinaryPath(binaryName) {
  return resolve(sharedNodeModulesRoot, '.bin', process.platform === 'win32' ? `${binaryName}.cmd` : binaryName)
}

function readInstalledPackageVersion(packageName) {
  const packageJsonPath = resolve(resolveInstalledPackagePath(repoRoot, packageName), 'package.json')
  const parsed = JSON.parse(readFileSync(packageJsonPath, 'utf8'))
  if (typeof parsed.version !== 'string') {
    throw new Error(`未找到 ${packageName} 的已安装版本`)
  }

  return parsed.version
}

function sanitizeRuntimeEnv(baseEnv) {
  const env = { ...baseEnv }
  delete env.HGCEBJJX_BETTER_SQLITE3_PATH
  delete env.HGCEBJJX_ELECTRON_BETTER_SQLITE3_PATH
  return env
}

function runCommand(binaryName, args, extraOptions = {}) {
  const cwd = extraOptions.cwd ?? repoRoot
  const env = extraOptions.env ?? process.env
  const commandPath = extraOptions.useSystemBinary ? resolveSystemBinary(binaryName) : resolveBinaryPath(binaryName)
  let result

  if (process.platform === 'win32') {
    const commandLine = [commandPath, ...args].map((argument) => quoteWindowsArgument(argument)).join(' ')
    result = spawnSync('cmd.exe', ['/d', '/s', '/c', commandLine], {
      cwd,
      stdio: 'inherit',
      env
    })
  } else {
    result = spawnSync(commandPath, args, {
      cwd,
      stdio: 'inherit',
      env
    })
  }

  if (typeof result.status === 'number' && result.status !== 0) {
    process.exit(result.status)
  }

  if (result.error) {
    throw result.error
  }
}

function ensureNodeAbi() {
  runCommand('npm', ['explore', 'better-sqlite3', '--', 'npm', 'run', 'build-release'], {
    cwd: sharedDependencyProjectRoot,
    env: sanitizeRuntimeEnv(process.env),
    useSystemBinary: true
  })
}

function ensureElectronAbi() {
  syncManagedBetterSqlite3(managedPaths)
  runCommand(
    'npx',
    ['@electron/rebuild', '-f', '-w', 'better-sqlite3', '-m', managedPaths.workspaceRoot, '-v', readInstalledPackageVersion('electron')],
    {
      env: sanitizeRuntimeEnv(process.env),
      useSystemBinary: true
    }
  )
  return managedPaths.managedModulePath
}

function runDesktopDev() {
  const managedModulePath = ensureElectronAbi()
  runCommand('electron-vite', ['dev'], {
    env: buildDesktopDevEnv(sanitizeRuntimeEnv(process.env), managedModulePath)
  })
}

function runStableE2E() {
  ensureNodeAbi()
  const managedModulePath = ensureElectronAbi()
  runCommand('playwright', ['test'], {
    env: buildStableE2EEnv(sanitizeRuntimeEnv(process.env), managedModulePath)
  })
}

const command = process.argv[2]

switch (command) {
  case 'abi:node':
    ensureNodeAbi()
    break
  case 'abi:electron':
    console.info(ensureElectronAbi())
    break
  case 'dev:desktop':
    runDesktopDev()
    break
  case 'test:e2e:stable':
    runStableE2E()
    break
  default:
    console.error('可用命令：abi:node | abi:electron | dev:desktop | test:e2e:stable')
    process.exit(1)
}
