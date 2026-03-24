import { existsSync } from 'node:fs'
import { join } from 'node:path'

export interface ResolveMigrationsFolderOptions {
  appPath: string
  resourcesPath: string
  isPackaged: boolean
  cwd?: string
}

export function resolveMigrationsFolder({
  appPath,
  resourcesPath,
  isPackaged,
  cwd
}: ResolveMigrationsFolderOptions): string {
  if (!isPackaged) {
    const candidates = [join(appPath, 'drizzle')]
    if (cwd) {
      candidates.push(join(cwd, 'drizzle'))
    }

    for (const candidate of candidates) {
      if (existsSync(join(candidate, 'meta', '_journal.json'))) {
        return candidate
      }
    }

    return candidates[0]
  }

  const candidates = [join(resourcesPath, 'drizzle'), join(appPath, 'drizzle')]
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate
    }
  }

  return candidates[0]
}

