import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  loadPersistedRuntimePaths,
  resolveRuntimeConfigPath,
  saveRuntimePaths
} from '../../../src/main/bootstrap/runtime-path-config'

describe('运行时路径配置', () => {
  it('默认回退到 userData 根目录推导路径', () => {
    const userDataRoot = 'C:/tmp/hgcebjjx'
    const paths = loadPersistedRuntimePaths(userDataRoot)

    expect(paths.rootDir).toBe(userDataRoot)
    expect(paths.dataRootPath).toBe(join(userDataRoot, 'data'))
    expect(paths.dbPath).toBe(join(userDataRoot, 'data', 'app.db'))
  })

  it('保存后能从独立配置文件恢复启动路径', () => {
    const userDataRoot = mkdtempSync(join(tmpdir(), 'hgcebjjx-runtime-config-'))

    try {
      const saved = saveRuntimePaths(userDataRoot, {
        rootDir: userDataRoot,
        dataRootPath: join(userDataRoot, 'custom-data'),
        dbPath: join(userDataRoot, 'custom-data', 'app.db'),
        imageRootPath: join(userDataRoot, 'custom-images'),
        snapshotRootPath: join(userDataRoot, 'custom-snapshots'),
        logRootPath: join(userDataRoot, 'custom-logs'),
        backupRootPath: join(userDataRoot, 'custom-backups')
      })

      const configPath = resolveRuntimeConfigPath(userDataRoot)
      expect(existsSync(configPath)).toBe(true)
      expect(JSON.parse(readFileSync(configPath, 'utf8'))).toEqual(
        expect.objectContaining({
          dataRootPath: saved.dataRootPath
        })
      )

      const loaded = loadPersistedRuntimePaths(userDataRoot)
      expect(loaded).toEqual(saved)
    } finally {
      rmSync(userDataRoot, { recursive: true, force: true })
    }
  })
})
