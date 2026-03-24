import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execSync } from 'node:child_process'
import BetterSqlite3 from 'better-sqlite3'
import { test, expect } from '@playwright/test'
import type { AppDatabaseConnection } from '../../src/main/db/client'
import { openAppDatabase } from '../../src/main/db/client'
import { CAPTURE_IPC_CHANNELS } from '../../src/main/ipc/contracts/capture'
import { createTaskQueue } from '../../src/main/tasks/queue'
import { captureFromSourceUrl, listCaptureHistory } from '../../src/main/tasks/capture-task'

let buildChecked = false

function ensureBuiltArtifacts() {
  if (buildChecked && existsSync(join(process.cwd(), 'out', 'main', 'index.js'))) {
    return
  }

  execSync('npm run build', { cwd: process.cwd(), stdio: 'inherit' })
  buildChecked = true
}

function resolveContentType(filePath: string): string {
  if (filePath.endsWith('.html')) return 'text/html; charset=utf-8'
  if (filePath.endsWith('.js') || filePath.endsWith('.mjs')) return 'text/javascript; charset=utf-8'
  if (filePath.endsWith('.css')) return 'text/css; charset=utf-8'
  if (filePath.endsWith('.json')) return 'application/json; charset=utf-8'
  if (filePath.endsWith('.svg')) return 'image/svg+xml'
  if (filePath.endsWith('.png')) return 'image/png'
  if (filePath.endsWith('.jpg') || filePath.endsWith('.jpeg')) return 'image/jpeg'
  if (filePath.endsWith('.woff2')) return 'font/woff2'
  return 'application/octet-stream'
}

async function startStaticRendererServer(rootDir: string): Promise<{ origin: string; close: () => Promise<void> }> {
  const normalizedRoot = rootDir.replace(/[\\/]+$/, '')
  const server: Server = createServer((request, response) => {
    const requestUrl = request.url ?? '/'
    const urlPath = decodeURIComponent(new URL(requestUrl, 'http://127.0.0.1').pathname)
    const relativePath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '')
    const filePath = join(normalizedRoot, relativePath)
    const safePrefix = normalizedRoot.toLowerCase()
    if (!filePath.toLowerCase().startsWith(safePrefix)) {
      response.writeHead(403).end('Forbidden')
      return
    }

    try {
      const stats = statSync(filePath)
      const finalPath = stats.isDirectory() ? join(filePath, 'index.html') : filePath
      const file = readFileSync(finalPath)
      response.writeHead(200, { 'content-type': resolveContentType(finalPath) })
      response.end(file)
    } catch {
      response.writeHead(404).end('Not Found')
    }
  })

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve())
  })

  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind renderer static server')
  }

  return {
    origin: `http://127.0.0.1:${address.port}`,
    close: async () => {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error)
            return
          }
          resolve()
        })
      })
    }
  }
}

test.describe('capture to products slice', () => {
  test.setTimeout(120_000)

  test('submits a source link in capture center and creates standard product records', async ({ page }) => {
    ensureBuiltArtifacts()

    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-e2e-capture-ui-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    const rendererDistDir = join(process.cwd(), 'out', 'renderer')
    let client: AppDatabaseConnection | null = null
    const rendererServer = await startStaticRendererServer(rendererDistDir)

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const dbClient = client
      const taskQueue = createTaskQueue({ db: dbClient.db })

      const ipcInvoke = async (channel: string, payload?: unknown) => {
        if (channel === CAPTURE_IPC_CHANNELS.submit) {
          if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
            throw new Error(`Invalid payload for ${CAPTURE_IPC_CHANNELS.submit}`)
          }
          const { sourceUrl, sourcePlatform } = payload as {
            sourceUrl?: string
            sourcePlatform?: 'taobao' | 'pdd' | '1688' | 'douyin'
          }
          if (!sourceUrl || typeof sourceUrl !== 'string') {
            throw new Error(`Invalid payload for ${CAPTURE_IPC_CHANNELS.submit}`)
          }
          return captureFromSourceUrl(
            {
              sourceUrl,
              sourcePlatform
            },
            {
              db: dbClient.db,
              paths: dbClient.paths,
              taskQueue
            }
          )
        }

        if (channel === CAPTURE_IPC_CHANNELS.listHistory) {
          return listCaptureHistory(dbClient.db)
        }

        throw new Error(`Unsupported IPC channel in E2E harness: ${channel}`)
      }

      await page.exposeFunction('__captureIpcInvoke', ipcInvoke)
      await page.addInitScript(() => {
        const invoke = (channel: string, payload?: unknown) => {
          const scopedWindow = window as unknown as {
            __captureIpcInvoke: (channel: string, payload?: unknown) => Promise<unknown>
          }
          return scopedWindow.__captureIpcInvoke(channel, payload)
        }

        const scopedWindow = window as unknown as {
          captureBridge: {
            submitCapture: (payload: unknown) => Promise<unknown>
            listCaptureHistory: () => Promise<unknown>
          }
        }
        scopedWindow.captureBridge = {
          submitCapture: (payload: unknown) => invoke('capture:submit', payload),
          listCaptureHistory: () => invoke('capture:list-history')
        }
      })

      await page.goto(`${rendererServer.origin}/#/capture`)

      const sourceUrl = 'https://item.taobao.com/item.htm?id=20001'
      await page.locator('input#sourceUrl').fill(sourceUrl)
      await page.locator('form button[type="submit"]').click()

      await expect
        .poll(() => {
          const row = dbClient.sqlite
            .prepare('SELECT count(*) AS count FROM products')
            .get() as { count: number }
          return row.count
        }, { timeout: 20_000 })
        .toBeGreaterThan(0)

      await expect(page.locator('.ant-table')).toContainText(sourceUrl, { timeout: 20_000 })
      await expect(page.locator('.ant-table')).toContainText('20001', { timeout: 20_000 })

      const dbPath = dbClient.paths.dbPath
      expect(existsSync(dbPath)).toBe(true)
      const sqlite = new BetterSqlite3(dbPath, { readonly: true })
      try {
        const sourceProductsCount = sqlite
          .prepare('SELECT count(*) AS count FROM source_products')
          .get() as { count: number }
        const productsCount = sqlite.prepare('SELECT count(*) AS count FROM products').get() as {
          count: number
        }
        const succeededCaptureTasks = sqlite
          .prepare("SELECT count(*) AS count FROM publish_tasks WHERE task_type = 'capture' AND status = 'succeeded'")
          .get() as { count: number }

        expect(sourceProductsCount.count).toBeGreaterThan(0)
        expect(productsCount.count).toBeGreaterThan(0)
        expect(succeededCaptureTasks.count).toBeGreaterThan(0)
      } finally {
        sqlite.close()
      }
    } finally {
      client?.sqlite.close()
      await rendererServer.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
