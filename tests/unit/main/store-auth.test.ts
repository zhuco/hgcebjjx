import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { openAppDatabase } from '../../../src/main/db/client'
import { STORES_IPC_CHANNELS } from '../../../src/main/ipc/contracts/stores'
import { registerIpcRoutes } from '../../../src/main/ipc/router'
import { decryptToken, encryptToken } from '../../../src/main/security/safe-storage'
import { createDouyinAuthService } from '../../../src/main/platform/targets/douyin/douyin-auth-service'
import { createPddAuthService } from '../../../src/main/platform/targets/pdd/pdd-auth-service'
import { INTERNAL_CAPTURE_STORE_NAME_PREFIX } from '../../../src/main/services/internal-capture-store'
import type { AppDatabaseConnection } from '../../../src/main/db/client'
import type { TaskQueue } from '../../../src/main/tasks/queue'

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

function createTaskQueueStub(): TaskQueue {
  return {
    enqueue: async () => {
      throw new Error('not implemented in test')
    },
    get: async () => null,
    startNext: async () => null,
    startNextByType: async () => null,
    startById: async () => null,
    markSucceeded: async () => {
      throw new Error('not implemented in test')
    },
    markFailed: async () => {
      throw new Error('not implemented in test')
    },
    cancel: async () => {
      throw new Error('not implemented in test')
    },
    list: async () => []
  }
}

beforeEach(() => {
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

describe('safe token storage', () => {
  it('round-trips access tokens with explicit plain fallback envelope', () => {
    const encrypted = encryptToken('token-123')
    expect(encrypted).toMatch(/^plain:v1:/)
    expect(decryptToken(encrypted)).toBe('token-123')
  })

  it('uses safe-storage envelope when encryption is available', () => {
    safeStorageState.available = true

    const encrypted = encryptToken('token-safe')
    expect(encrypted).toMatch(/^safe:v1:/)
    expect(decryptToken(encrypted)).toBe('token-safe')
  })

  it('rejects unknown token envelope formats', () => {
    expect(() => decryptToken('mystery:payload')).toThrow(/unsupported token storage format/i)
  })

  it('fails closed in packaged or production runtime when safeStorage is unavailable', () => {
    const originalNodeEnv = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    appState.isPackaged = true

    try {
      expect(() => encryptToken('token-prod')).toThrow(/safeStorage is unavailable/i)
    } finally {
      process.env.NODE_ENV = originalNodeEnv
      appState.isPackaged = false
    }
  })
})

describe('target auth service stubs', () => {
  it('builds authorize URLs and exposes predictable status', async () => {
    const pdd = createPddAuthService()
    const douyin = createDouyinAuthService()

    const pddUrl = await pdd.getAuthorizeUrl('store-1')
    const douyinUrl = await douyin.getAuthorizeUrl('store-2')
    const pddStatus = await pdd.getStatus('store-1')
    const douyinStatus = await douyin.getStatus('store-2')

    expect(pddUrl).toContain('store-1')
    expect(douyinUrl).toContain('store-2')
    expect(['valid', 'expiring', 'expired']).toContain(pddStatus)
    expect(['valid', 'expiring', 'expired']).toContain(douyinStatus)
  })

  it('returns ISO expiry values from refresh calls', async () => {
    const pdd = createPddAuthService()
    const douyin = createDouyinAuthService()

    const pddRefresh = await pdd.refresh('store-1')
    const douyinRefresh = await douyin.refresh('store-2')

    expect(Number.isNaN(Date.parse(pddRefresh.expiresAt))).toBe(false)
    expect(Number.isNaN(Date.parse(douyinRefresh.expiresAt))).toBe(false)
  })
})

describe('store persistence and CRUD foundation', () => {
  it('persists encrypted tokens at rest and supports update/delete operations', async () => {
    ipcHandlers.clear()

    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-store-auth-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null
    let disposeRoutes: (() => void) | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })

      disposeRoutes = registerIpcRoutes({
        db: client.db,
        taskQueue: createTaskQueueStub()
      })

      const createHandler = ipcHandlers.get(STORES_IPC_CHANNELS.createDemoStore)
      const updateHandler = ipcHandlers.get(STORES_IPC_CHANNELS.updateStore)
      const deleteHandler = ipcHandlers.get(STORES_IPC_CHANNELS.deleteStore)
      const listHandler = ipcHandlers.get(STORES_IPC_CHANNELS.list)

      expect(createHandler).toBeTypeOf('function')
      expect(updateHandler).toBeTypeOf('function')
      expect(deleteHandler).toBeTypeOf('function')
      expect(listHandler).toBeTypeOf('function')

      const created = (await createHandler?.({})) as { id: string; name: string }
      expect(created.id).toBeTruthy()

      const persistedAuth = client.sqlite
        .prepare(
          'SELECT access_token AS accessToken FROM store_authorizations WHERE store_id = ? ORDER BY id DESC LIMIT 1'
        )
        .get(Number.parseInt(created.id, 10)) as { accessToken: string } | undefined

      expect(persistedAuth).toBeDefined()
      expect(persistedAuth?.accessToken).toMatch(/^plain:v1:/)
      expect(persistedAuth?.accessToken).not.toContain(`demo-token-${created.id}`)
      expect(decryptToken(persistedAuth!.accessToken)).toBe(`demo-token-${created.id}`)

      const renamed = (await updateHandler?.({}, { storeId: created.id, name: '已更新演示店铺' })) as {
        id: string
        name: string
      }
      expect(renamed.id).toBe(created.id)
      expect(renamed.name).toBe('已更新演示店铺')

      await deleteHandler?.({}, { storeId: created.id })
      const storesAfterDelete = (await listHandler?.({})) as Array<{ id: string }>
      expect(storesAfterDelete.find((store) => store.id === created.id)).toBeUndefined()

      const authRows = client.sqlite
        .prepare('SELECT count(*) AS count FROM store_authorizations WHERE store_id = ?')
        .get(Number.parseInt(created.id, 10)) as { count: number }
      expect(authRows.count).toBe(0)
    } finally {
      disposeRoutes?.()
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('rejects malformed payloads for store mutation and auth channels', async () => {
    ipcHandlers.clear()
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-store-auth-invalid-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null
    let disposeRoutes: (() => void) | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      disposeRoutes = registerIpcRoutes({
        db: client.db,
        taskQueue: createTaskQueueStub()
      })

      const createHandler = ipcHandlers.get(STORES_IPC_CHANNELS.createDemoStore)
      const updateHandler = ipcHandlers.get(STORES_IPC_CHANNELS.updateStore)
      const deleteHandler = ipcHandlers.get(STORES_IPC_CHANNELS.deleteStore)
      const authUrlHandler = ipcHandlers.get(STORES_IPC_CHANNELS.getAuthorizeUrl)
      const refreshHandler = ipcHandlers.get(STORES_IPC_CHANNELS.refreshAuthorization)

      const created = (await createHandler?.({})) as { id: string }
      expect(created.id).toBeTruthy()

      await expect(updateHandler?.({}, { storeId: `${created.id}abc`, name: 'bad' })).rejects.toThrow(
        /invalid store id/i
      )
      await expect(
        updateHandler?.({}, { storeId: created.id, name: `${INTERNAL_CAPTURE_STORE_NAME_PREFIX}manual` })
      ).rejects.toThrow('店铺名称使用了保留前缀')
      await expect(
        updateHandler?.({}, { storeId: created.id, name: 'Capture-Internal::manual' })
      ).rejects.toThrow('店铺名称使用了保留前缀')
      await expect(updateHandler?.({}, { storeId: created.id })).rejects.toThrow(/invalid payload/i)
      await expect(deleteHandler?.({}, { storeId: `${created.id}x` })).rejects.toThrow(/invalid store id/i)
      await expect(authUrlHandler?.({}, { storeId: '' })).rejects.toThrow(/invalid store id/i)
      await expect(refreshHandler?.({}, { storeId: 123 })).rejects.toThrow(/invalid payload/i)
    } finally {
      disposeRoutes?.()
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('supports getAuthorizeUrl and refreshAuthorization handlers', async () => {
    ipcHandlers.clear()
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-store-auth-handler-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null
    let disposeRoutes: (() => void) | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      disposeRoutes = registerIpcRoutes({
        db: client.db,
        taskQueue: createTaskQueueStub()
      })

      const createHandler = ipcHandlers.get(STORES_IPC_CHANNELS.createDemoStore)
      const authUrlHandler = ipcHandlers.get(STORES_IPC_CHANNELS.getAuthorizeUrl)
      const refreshHandler = ipcHandlers.get(STORES_IPC_CHANNELS.refreshAuthorization)

      const created = (await createHandler?.({})) as { id: string; platform: string }
      const authorizeUrl = (await authUrlHandler?.({}, { storeId: created.id })) as string
      const refreshed = (await refreshHandler?.({}, { storeId: created.id })) as { expiresAt: string }

      expect(authorizeUrl).toContain(created.id)
      expect(Number.isNaN(Date.parse(refreshed.expiresAt))).toBe(false)

      const persistedAuth = client.sqlite
        .prepare(
          'SELECT access_token AS accessToken, expires_at AS expiresAt FROM store_authorizations WHERE store_id = ? ORDER BY id DESC LIMIT 1'
        )
        .get(Number.parseInt(created.id, 10)) as { accessToken: string; expiresAt: string } | undefined

      expect(persistedAuth?.accessToken).toMatch(/^plain:v1:/)
      expect(decryptToken(persistedAuth!.accessToken)).toBe(`refreshed-token-${created.id}`)
      expect(persistedAuth?.expiresAt).toBe(refreshed.expiresAt)
    } finally {
      disposeRoutes?.()
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('rejects unknown platform values instead of silently coercing', async () => {
    ipcHandlers.clear()
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-store-platform-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null
    let disposeRoutes: (() => void) | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      disposeRoutes = registerIpcRoutes({
        db: client.db,
        taskQueue: createTaskQueueStub()
      })

      const inserted = client.sqlite
        .prepare("INSERT INTO stores (name, platform, status) VALUES ('非法平台店铺', 'taobao', 'active')")
        .run()
      expect(inserted.lastInsertRowid).toBeDefined()

      const listHandler = ipcHandlers.get(STORES_IPC_CHANNELS.list)
      await expect(listHandler?.({})).rejects.toThrow(/unsupported store platform/i)
    } finally {
      disposeRoutes?.()
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
