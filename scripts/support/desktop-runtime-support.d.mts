export interface ManagedBetterSqlite3Paths {
  workspaceRoot: string
  workspacePackageJson: string
  workspaceNodeModules: string
  managedModulePath: string
  managedModulePackageJson: string
  rootModulePath: string
  rootModulePackageJson: string
}

export function resolveInstalledPackagePath(startDir: string, packageName: string): string
export function resolveInstalledNodeModulesRoot(startDir: string, packageName: string): string
export function createManagedBetterSqlite3Paths(repoRoot: string): ManagedBetterSqlite3Paths
export function shouldSyncManagedModule(sourcePackageJsonPath: string, targetPackageJsonPath: string): boolean
export function ensureManagedWorkspace(paths: ManagedBetterSqlite3Paths): void
export function syncManagedBetterSqlite3(paths: ManagedBetterSqlite3Paths): void
export function buildDesktopDevEnv(baseEnv: NodeJS.ProcessEnv, managedModulePath: string): NodeJS.ProcessEnv
export function buildStableE2EEnv(baseEnv: NodeJS.ProcessEnv, managedModulePath: string): NodeJS.ProcessEnv
