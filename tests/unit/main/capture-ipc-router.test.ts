import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppDatabaseConnection } from '../../../src/main/db/client'
import { openAppDatabase } from '../../../src/main/db/client'
import { CAPTURE_IPC_CHANNELS } from '../../../src/main/ipc/contracts/capture'
import { STORES_IPC_CHANNELS } from '../../../src/main/ipc/contracts/stores'
import { registerIpcRoutes } from '../../../src/main/ipc/router'
import { INTERNAL_CAPTURE_STORE_NAME_PREFIX } from '../../../src/main/services/internal-capture-store'
import { createTaskQueue } from '../../../src/main/tasks/queue'

const { ipcHandlers, appState, safeStorageState } = vi.hoisted(() => {
  return {
    ipcHandlers: new Map<string, (...args: unknown[]) => unknown>(),
    appState: {
      isPackaged: false
    },
    safeStorageState: {
      available: false,
      encryptString: (token: string) => Buffer.from(`safe:${token}`, 'utf8'),
      decryptString: (value: Buffer) => {
        const decoded = value.toString('utf8')
        if (!decoded.startsWith('safe:')) {
          throw new Error('invalid safe storage payload')
        }
        return decoded.slice('safe:'.length)
      }
    }
  }
})

vi.mock('electron', () => {
  const safeStorage = {
    isEncryptionAvailable: () => safeStorageState.available,
    encryptString: (token: string) => safeStorageState.encryptString(token),
    decryptString: (value: Buffer) => safeStorageState.decryptString(value)
  }

  return {
    app: appState,
    safeStorage,
    ipcMain: {
      handle: (channel: string, handler: (...args: unknown[]) => unknown) => {
        ipcHandlers.set(channel, handler)
      },
      removeHandler: (channel: string) => {
        ipcHandlers.delete(channel)
      }
    }
  }
})

beforeEach(() => {
  ipcHandlers.clear()
  appState.isPackaged = false
  safeStorageState.available = false
  safeStorageState.encryptString = (token: string) => Buffer.from(`safe:${token}`, 'utf8')
  safeStorageState.decryptString = (value: Buffer) => {
    const decoded = value.toString('utf8')
    if (!decoded.startsWith('safe:')) {
      throw new Error('invalid safe storage payload')
    }
    return decoded.slice('safe:'.length)
  }
})

describe('capture IPC registration path', () => {
  it('handles capture submit/history via registered handlers and keeps internal stores hidden', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-capture-ipc-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null
    let disposeRoutes: (() => void) | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const taskQueue = createTaskQueue({ db: client.db })
      disposeRoutes = registerIpcRoutes({
        db: client.db,
        taskQueue,
        paths: client.paths
      })

      const submitHandler = ipcHandlers.get(CAPTURE_IPC_CHANNELS.submit)
      const historyHandler = ipcHandlers.get(CAPTURE_IPC_CHANNELS.listHistory)
      const listStoresHandler = ipcHandlers.get(STORES_IPC_CHANNELS.list)
      const createStoreHandler = ipcHandlers.get(STORES_IPC_CHANNELS.createDemoStore)

      expect(submitHandler).toBeTypeOf('function')
      expect(historyHandler).toBeTypeOf('function')
      expect(listStoresHandler).toBeTypeOf('function')
      expect(createStoreHandler).toBeTypeOf('function')

      const captureResult = await submitHandler?.({}, { sourceUrl: 'https://item.taobao.com/item.htm?id=88001' })
      expect(captureResult).toEqual(
        expect.objectContaining({
          taskId: expect.any(String),
          sourceProductId: expect.any(Number),
          productId: expect.any(Number)
        })
      )

      const historyRows = (await historyHandler?.({})) as Array<{ sourceUrl: string | null }>
      expect(historyRows).toHaveLength(1)
      expect(historyRows[0]?.sourceUrl).toContain('item.taobao.com')

      const storesRows = (await listStoresHandler?.({})) as Array<{ name: string }>
      expect(storesRows.every((row) => !row.name.startsWith(INTERNAL_CAPTURE_STORE_NAME_PREFIX))).toBe(true)

      const createdDemoStore = (await createStoreHandler?.({})) as { name: string }
      expect(createdDemoStore.name.endsWith('1')).toBe(true)
    } finally {
      disposeRoutes?.()
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('rejects explicit sourcePlatform that mismatches URL domain', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-capture-ipc-validate-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null
    let disposeRoutes: (() => void) | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const taskQueue = createTaskQueue({ db: client.db })
      disposeRoutes = registerIpcRoutes({
        db: client.db,
        taskQueue,
        paths: client.paths
      })

      const submitHandler = ipcHandlers.get(CAPTURE_IPC_CHANNELS.submit)
      expect(submitHandler).toBeTypeOf('function')

      await expect(
        submitHandler?.({}, { sourceUrl: 'https://item.taobao.com/item.htm?id=99001', sourcePlatform: 'pdd' })
      ).rejects.toThrow(/does not match/i)
    } finally {
      disposeRoutes?.()
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('registers previewBatch handler and returns a parsed listing preview session', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-capture-ipc-preview-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null
    let disposeRoutes: (() => void) | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const taskQueue = createTaskQueue({ db: client.db })
      disposeRoutes = registerIpcRoutes({
        db: client.db,
        taskQueue,
        paths: client.paths
      })

      const previewHandler = ipcHandlers.get(CAPTURE_IPC_CHANNELS.previewBatch)
      expect(previewHandler).toBeTypeOf('function')

      const previewResult = await previewHandler?.({}, {
        mode: 'listing',
        sourcePlatform: 'taobao',
        listingUrl: 'https://s.taobao.com/search?q=%E8%BF%90%E5%8A%A8%E9%9E%8B',
        pageLimit: 2
      })

      expect(previewResult).toEqual(
        expect.objectContaining({
          status: 'parsed',
          mode: 'listing',
          totalCount: 2
        })
      )
    } finally {
      disposeRoutes?.()
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('registers submitBatch handler and applies skip policy to duplicate preview items', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-capture-ipc-submit-batch-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null
    let disposeRoutes: (() => void) | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const taskQueue = createTaskQueue({ db: client.db })
      disposeRoutes = registerIpcRoutes({
        db: client.db,
        taskQueue,
        paths: client.paths
      })

      client.sqlite
        .prepare("INSERT INTO stores (name, platform, status) VALUES (?, 'pdd', 'active')")
        .run(`${INTERNAL_CAPTURE_STORE_NAME_PREFIX}taobao`)
      const storeId = Number(client.sqlite.prepare('SELECT id FROM stores ORDER BY id DESC LIMIT 1').pluck().get())

      const sourceInsert = client.sqlite
        .prepare(
          `INSERT INTO source_products (store_id, source_product_id, title, raw_payload)
           VALUES (?, 'tb-20001', '已存在商品', ?)`
        )
        .run(
          storeId,
          JSON.stringify({
            sourcePlatform: 'taobao',
            sourceUrl: 'https://item.taobao.com/item.htm?id=20001'
          })
        )
      const sourceProductRowId = Number(sourceInsert.lastInsertRowid)

      client.sqlite
        .prepare(
          `INSERT INTO products (source_product_id, title, normalized_title, description, status)
           VALUES (?, '已存在商品', NULL, NULL, 'draft')`
        )
        .run(sourceProductRowId)

      const previewHandler = ipcHandlers.get(CAPTURE_IPC_CHANNELS.previewBatch)
      const submitBatchHandler = ipcHandlers.get(CAPTURE_IPC_CHANNELS.submitBatch)
      expect(previewHandler).toBeTypeOf('function')
      expect(submitBatchHandler).toBeTypeOf('function')

      const previewResult = (await previewHandler?.({}, {
        mode: 'manual',
        manualUrlsText: [
          'https://item.taobao.com/item.htm?id=10001',
          'https://item.taobao.com/item.htm?id=20001'
        ].join('\n')
      })) as { sessionId: string; items: Array<{ itemId: string }> }

      const submitResult = await submitBatchHandler?.({}, {
        sessionId: previewResult.sessionId,
        duplicatePolicy: 'skip',
        selectedItemIds: previewResult.items.map((item) => item.itemId)
      })

      expect(submitResult).toEqual(
        expect.objectContaining({
          queuedCount: 1,
          skippedCount: 1,
          failedCount: 0
        })
      )
    } finally {
      disposeRoutes?.()
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
