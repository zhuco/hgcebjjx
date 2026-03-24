import { ipcMain } from 'electron'
import { desc, eq, sql } from 'drizzle-orm'
import type { AppDatabase } from '../db/client'
import { storeAuthorizations, stores } from '../db/schema'
import { createDouyinAuthService } from '../platform/targets/douyin/douyin-auth-service'
import { createPddAuthService } from '../platform/targets/pdd/pdd-auth-service'
import type { TargetAuthService } from '../platform/targets/base-target-adapter'
import { encryptToken } from '../security/safe-storage'
import {
  STORES_IPC_CHANNELS,
  type DeleteStoreResult,
  type ListStoresResult,
  type RefreshAuthorizationResult,
  type StoreAuthStatus,
  type StorePlatform,
  type UpdateStorePayload
} from './contracts/stores'
import { TASKS_IPC_CHANNELS, type ListTasksQuery } from './contracts/tasks'
import type { TaskQueue } from '../tasks/queue'

export interface RegisterIpcRoutesOptions {
  taskQueue: TaskQueue
  db: AppDatabase
}

function normalizeStorePlatform(platform: string): StorePlatform {
  if (platform === 'douyin') {
    return 'douyin'
  }

  return 'pdd'
}

function toStoreId(storeId: string): number {
  const parsed = Number.parseInt(storeId, 10)
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid store id: ${storeId}`)
  }
  return parsed
}

export function registerIpcRoutes({ taskQueue, db }: RegisterIpcRoutesOptions): () => void {
  const authServices: Record<StorePlatform, TargetAuthService> = {
    pdd: createPddAuthService(),
    douyin: createDouyinAuthService()
  }

  async function requireStoreById(storeId: string) {
    const rows = await db.select().from(stores).where(eq(stores.id, toStoreId(storeId))).limit(1)
    const store = rows.at(0)
    if (!store) {
      throw new Error(`Store not found: ${storeId}`)
    }
    return store
  }

  async function toStoreRecord(storeRow: typeof stores.$inferSelect) {
    const platform = normalizeStorePlatform(storeRow.platform)
    const authService = authServices[platform]
    const authRows = await db
      .select()
      .from(storeAuthorizations)
      .where(eq(storeAuthorizations.storeId, storeRow.id))
      .orderBy(desc(storeAuthorizations.createdAt))
      .limit(1)
    const auth = authRows.at(0)
    const authStatus: StoreAuthStatus = auth ? await authService.getStatus(String(storeRow.id)) : 'expired'

    return {
      id: String(storeRow.id),
      name: storeRow.name,
      platform,
      authStatus,
      expiresAt: auth?.expiresAt ?? null
    }
  }

  async function listStores(): Promise<ListStoresResult> {
    const storeRows = await db.select().from(stores).orderBy(desc(stores.createdAt))
    return Promise.all(storeRows.map((storeRow) => toStoreRecord(storeRow)))
  }

  ipcMain.handle(TASKS_IPC_CHANNELS.list, async (_event, query?: ListTasksQuery) => {
    return taskQueue.list(query?.status)
  })

  ipcMain.handle(STORES_IPC_CHANNELS.list, async () => {
    return listStores()
  })

  ipcMain.handle(STORES_IPC_CHANNELS.createDemoStore, async () => {
    const countRows = await db.select({ count: sql<number>`count(*)` }).from(stores)
    const nextIndex = Number(countRows.at(0)?.count ?? 0) + 1
    const platform: StorePlatform = nextIndex % 2 === 0 ? 'douyin' : 'pdd'
    const authService = authServices[platform]

    const insertedRows = await db
      .insert(stores)
      .values({
        name: `演示店铺${nextIndex}`,
        platform,
        status: 'active'
      })
      .returning()
    const inserted = insertedRows.at(0)
    if (!inserted) {
      throw new Error('Failed to create demo store')
    }

    const refreshed = await authService.refresh(String(inserted.id))
    await db.insert(storeAuthorizations).values({
      storeId: inserted.id,
      authType: 'token',
      accessToken: encryptToken(`demo-token-${inserted.id}`),
      refreshToken: null,
      expiresAt: refreshed.expiresAt
    })

    return toStoreRecord(inserted)
  })

  ipcMain.handle(
    STORES_IPC_CHANNELS.updateStore,
    async (_event, payload: UpdateStorePayload) => {
      const name = payload.name.trim()
      if (!name) {
        throw new Error('Store name is required')
      }

      await requireStoreById(payload.storeId)
      const updatedRows = await db
        .update(stores)
        .set({
          name,
          updatedAt: sql`CURRENT_TIMESTAMP`
        })
        .where(eq(stores.id, toStoreId(payload.storeId)))
        .returning()

      const updated = updatedRows.at(0)
      if (!updated) {
        throw new Error(`Failed to update store: ${payload.storeId}`)
      }

      return toStoreRecord(updated)
    }
  )

  ipcMain.handle(STORES_IPC_CHANNELS.deleteStore, async (_event, payload: { storeId: string }): Promise<DeleteStoreResult> => {
    await requireStoreById(payload.storeId)
    await db.delete(stores).where(eq(stores.id, toStoreId(payload.storeId)))
    return { deleted: true }
  })

  ipcMain.handle(STORES_IPC_CHANNELS.getAuthorizeUrl, async (_event, payload: { storeId: string }) => {
    const store = await requireStoreById(payload.storeId)
    const platform = normalizeStorePlatform(store.platform)
    return authServices[platform].getAuthorizeUrl(payload.storeId)
  })

  ipcMain.handle(
    STORES_IPC_CHANNELS.refreshAuthorization,
    async (_event, payload: { storeId: string }): Promise<RefreshAuthorizationResult> => {
      const store = await requireStoreById(payload.storeId)
      const platform = normalizeStorePlatform(store.platform)
      const authService = authServices[platform]
      const refreshed = await authService.refresh(payload.storeId)

      await db.insert(storeAuthorizations).values({
        storeId: store.id,
        authType: 'token',
        accessToken: encryptToken(`refreshed-token-${store.id}`),
        refreshToken: null,
        expiresAt: refreshed.expiresAt
      })

      return refreshed
    }
  )

  return () => {
    ipcMain.removeHandler(TASKS_IPC_CHANNELS.list)
    ipcMain.removeHandler(STORES_IPC_CHANNELS.list)
    ipcMain.removeHandler(STORES_IPC_CHANNELS.createDemoStore)
    ipcMain.removeHandler(STORES_IPC_CHANNELS.updateStore)
    ipcMain.removeHandler(STORES_IPC_CHANNELS.deleteStore)
    ipcMain.removeHandler(STORES_IPC_CHANNELS.getAuthorizeUrl)
    ipcMain.removeHandler(STORES_IPC_CHANNELS.refreshAuthorization)
  }
}
