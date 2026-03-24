import { existsSync } from 'node:fs'
import { join } from 'node:path'

export interface ResolveMigrationsFolderOptions {
  appPath: string
  resourcesPath: string
  isPackaged: boolean
}

export function resolveMigrationsFolder({
  appPath,
  resourcesPath,
  isPackaged
}: ResolveMigrationsFolderOptions): string {
  if (!isPackaged) {
    return join(appPath, 'drizzle')
  }

  const candidates = [join(resourcesPath, 'drizzle'), join(appPath, 'drizzle')]
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate
    }
  }

  return candidates[0]
}

