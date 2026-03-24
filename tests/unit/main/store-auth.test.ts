import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { openAppDatabase } from '../../../src/main/db/client'
import { STORES_IPC_CHANNELS } from '../../../src/main/ipc/contracts/stores'
import { registerIpcRoutes } from '../../../src/main/ipc/router'
import { decryptToken, encryptToken } from '../../../src/main/security/safe-storage'
import { createDouyinAuthService } from '../../../src/main/platform/targets/douyin/douyin-auth-service'
import { createPddAuthService } from '../../../src/main/platform/targets/pdd/pdd-auth-service'
import type { AppDatabaseConnection } from '../../../src/main/db/client'
import type { TaskQueue } from '../../../src/main/tasks/queue'

const { ipcHandlers } = vi.hoisted(() => {
  return {
    ipcHandlers: new Map<string, (...args: unknown[]) => unknown>()
  }
})

vi.mock('electron', () => {
  return {
    safeStorage: undefined,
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
    startNext: async () => null,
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

describe('safe token storage', () => {
  it('round-trips access tokens', () => {
    const encrypted = encryptToken('token-123')
    expect(decryptToken(encrypted)).toBe('token-123')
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
})
