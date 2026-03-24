import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import electronPath from 'electron'
import { _electron as electron, expect, test } from '@playwright/test'
import type { AppDatabaseConnection } from '../../src/main/db/client'
import { createDatabaseClient, openAppDatabase } from '../../src/main/db/client'
import { createTaskQueue } from '../../src/main/tasks/queue'
import { ensureBuiltArtifacts } from './support/renderer-harness'

const electronExecutablePath = electronPath as unknown as string

function resolveElectronBetterSqlite3Path() {
  const candidates: Array<string | undefined> = [
    process.env.HGCEBJJX_ELECTRON_BETTER_SQLITE3_PATH,
    process.env.HGCEBJJX_BETTER_SQLITE3_PATH,
    join(process.cwd(), '..', '..', 'node_modules', 'better-sqlite3'),
    join(process.cwd(), 'node_modules', 'better-sqlite3')
  ]

  const resolved = candidates.find((candidate): candidate is string => {
    return typeof candidate === 'string' && existsSync(candidate)
  })
  if (!resolved) {
    throw new Error('未找到可供 Electron 使用的 better-sqlite3 路径')
  }

  return resolved
}

test.describe('应用恢复路径', () => {
  test.setTimeout(120_000)

  test('崩溃恢复后的失败任务会在真实应用启动后被恢复，并能在页面中看到', async () => {
    await ensureBuiltArtifacts()

    const userDataRoot = mkdtempSync(join(tmpdir(), 'hgcebjjx-e2e-recovery-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    const dataRootPath = join(userDataRoot, 'custom-data')
    const backupRootPath = join(userDataRoot, 'custom-backups')
    const electronBetterSqlite3Path = resolveElectronBetterSqlite3Path()
    let client: AppDatabaseConnection | null = null
    let electronApp: Awaited<ReturnType<typeof electron.launch>> | null = null

    try {
      writeFileSync(
        join(userDataRoot, 'runtime-paths.json'),
        JSON.stringify(
          {
            rootDir: userDataRoot,
            dataRootPath,
            dbPath: join(dataRootPath, 'app.db'),
            imageRootPath: join(userDataRoot, 'custom-images'),
            snapshotRootPath: join(userDataRoot, 'custom-snapshots'),
            logRootPath: join(userDataRoot, 'custom-logs'),
            backupRootPath
          },
          null,
          2
        ),
        'utf8'
      )

      client = openAppDatabase(
        {
          rootDir: userDataRoot,
          dataRootPath,
          dbPath: join(dataRootPath, 'app.db'),
          imageRootPath: join(userDataRoot, 'custom-images'),
          snapshotRootPath: join(userDataRoot, 'custom-snapshots'),
          logRootPath: join(userDataRoot, 'custom-logs'),
          backupRootPath
        },
        { migrationsFolder }
      )

      const taskQueue = createTaskQueue({ db: client.db })
      const queued = await taskQueue.enqueue({ type: 'publish', entityId: 'product-9001' })
      const running = await taskQueue.startById(queued.id)
      expect(running?.status).toBe('running')
      client.sqlite.prepare('UPDATE publish_tasks SET retry_count = 2 WHERE id = ?').run(queued.id)
      client.sqlite.close()
      client = null

      electronApp = await electron.launch({
        executablePath: electronExecutablePath,
        args: [join(process.cwd(), 'out', 'main', 'index.js')],
        env: {
          ...process.env,
          HGCEBJJX_USER_DATA_PATH: userDataRoot,
          HGCEBJJX_BETTER_SQLITE3_PATH: electronBetterSqlite3Path
        }
      })

      const page = await electronApp.firstWindow()
      await page.waitForLoadState('domcontentloaded')
      await page.evaluate(() => {
        window.location.hash = '#/ops'
      })

      await expect
        .poll(() => {
          const probe = createDatabaseClient(join(dataRootPath, 'app.db'))
          try {
            const row = probe.sqlite
              .prepare('SELECT status, last_error AS lastError FROM publish_tasks WHERE id = ?')
              .get(queued.id) as { status: string; lastError: string | null } | undefined

            return row
          } finally {
            probe.sqlite.close()
          }
        })
        .toEqual(
          expect.objectContaining({
            status: 'failed',
            lastError: '应用重启恢复后超过最大重试次数'
          })
        )

      await expect(page.getByRole('heading', { name: '任务与诊断' })).toBeVisible()
      await expect(page.getByText('product-9001')).toBeVisible({ timeout: 15_000 })
      await expect(
        page.getByRole('cell', {
          name: '应用重启恢复后超过最大重试次数'
        })
      ).toBeVisible({ timeout: 15_000 })

      await page.getByRole('button', { name: '导出诊断包' }).click()
      await expect(page.getByText(/诊断包已导出/)).toBeVisible()

      const exportDir = join(backupRootPath, 'diagnostics')
      expect(existsSync(exportDir)).toBe(true)
      expect(readdirSync(exportDir).filter((fileName) => fileName.endsWith('.json')).length).toBeGreaterThan(0)

      await page.evaluate(() => {
        window.location.hash = '#/settings'
      })
      await expect(page.getByRole('heading', { name: '设置与数据' })).toBeVisible()
      await expect(page.locator('input').nth(1)).toHaveValue(dataRootPath)
    } finally {
      await electronApp?.close()
      client?.sqlite.close()
      rmSync(userDataRoot, { recursive: true, force: true })
    }
  })
})
