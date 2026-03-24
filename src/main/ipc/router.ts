import { ipcMain } from 'electron'
import { desc, eq, sql } from 'drizzle-orm'
import type { AppDatabase } from '../db/client'
import { storeAuthorizations, stores } from '../db/schema'
import type { SourcePlatform } from '../platform/sources/base-source-adapter'
import { createDouyinAuthService } from '../platform/targets/douyin/douyin-auth-service'
import { createPddAuthService } from '../platform/targets/pdd/pdd-auth-service'
import type { TargetAuthService } from '../platform/targets/base-target-adapter'
import { encryptToken } from '../security/safe-storage'
import {
  INTERNAL_CAPTURE_STORE_NAME_PREFIX,
  isInternalCaptureStoreName
} from '../services/internal-capture-store'
import {
  captureFromSourceUrl,
  listCaptureHistory,
  type CaptureTaskPayload
} from '../tasks/capture-task'
import {
  CAPTURE_IPC_CHANNELS,
  type CaptureHistoryRecord,
  type SubmitCapturePayload,
  type SubmitCaptureResult
} from './contracts/capture'
import {
  STORES_IPC_CHANNELS,
  type DeleteStoreResult,
  type ListStoresResult,
  type RefreshAuthorizationResult,
  type StoreAuthStatus,
  type StoreIdPayload,
  type StorePlatform,
  type UpdateStorePayload
} from './contracts/stores'
import { TASKS_IPC_CHANNELS, type ListTasksQuery } from './contracts/tasks'
import type { TaskQueue } from '../tasks/queue'
import type { AppPaths } from '../../shared/models/app-paths'

export interface RegisterIpcRoutesOptions {
  taskQueue: TaskQueue
  db: AppDatabase
  paths?: AppPaths
}

function normalizeStorePlatform(platform: string): StorePlatform {
  if (platform === 'pdd') {
    return 'pdd'
  }

  if (platform === 'douyin') {
    return 'douyin'
  }

  throw new Error(`Unsupported store platform: ${platform}`)
}

function assertObjectPayload(payload: unknown, channel: string): asserts payload is Record<string, unknown> {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error(`Invalid payload for ${channel}`)
  }
}

function parseStoreIdStrict(storeId: string, channel: string): number {
  if (!/^[1-9]\d*$/.test(storeId)) {
    throw new Error(`Invalid store id for ${channel}: ${storeId}`)
  }

  const parsed = Number(storeId)
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(`Invalid store id for ${channel}: ${storeId}`)
  }

  return parsed
}

function parseStoreIdPayload(payload: unknown, channel: string): { storeId: string; storeIdNumber: number } {
  assertObjectPayload(payload, channel)
  const { storeId } = payload as Partial<StoreIdPayload>
  if (typeof storeId !== 'string') {
    throw new Error(`Invalid payload for ${channel}`)
  }

  return {
    storeId,
    storeIdNumber: parseStoreIdStrict(storeId, channel)
  }
}

function parseUpdateStorePayload(payload: unknown): { storeId: string; storeIdNumber: number; name: string } {
  assertObjectPayload(payload, STORES_IPC_CHANNELS.updateStore)
  const { storeId, name } = payload as Partial<UpdateStorePayload>

  if (typeof storeId !== 'string' || typeof name !== 'string') {
    throw new Error(`Invalid payload for ${STORES_IPC_CHANNELS.updateStore}`)
  }

  const trimmedName = name.trim()
  if (!trimmedName) {
    throw new Error('Store name is required')
  }
  if (isInternalCaptureStoreName(trimmedName)) {
    throw new Error('Store name uses reserved internal prefix')
  }

  return {
    storeId,
    storeIdNumber: parseStoreIdStrict(storeId, STORES_IPC_CHANNELS.updateStore),
    name: trimmedName
  }
}

function parseSubmitCapturePayload(payload: unknown): SubmitCapturePayload {
  assertObjectPayload(payload, CAPTURE_IPC_CHANNELS.submit)
  const { sourceUrl, sourcePlatform } = payload as Partial<SubmitCapturePayload>

  if (typeof sourceUrl !== 'string' || !sourceUrl.trim()) {
    throw new Error(`Invalid payload for ${CAPTURE_IPC_CHANNELS.submit}: sourceUrl is required`)
  }

  if (sourcePlatform && !['taobao', 'pdd', '1688', 'douyin'].includes(sourcePlatform)) {
    throw new Error(`Invalid payload for ${CAPTURE_IPC_CHANNELS.submit}: unsupported sourcePlatform`)
  }

  return {
    sourceUrl: sourceUrl.trim(),
    sourcePlatform: sourcePlatform as SourcePlatform | undefined
  }
}

export function registerIpcRoutes({ taskQueue, db, paths }: RegisterIpcRoutesOptions): () => void {
  const authServices: Record<StorePlatform, TargetAuthService> = {
    pdd: createPddAuthService(),
    douyin: createDouyinAuthService()
  }

  async function requireStoreById(storeIdNumber: number, storeId: string) {
    const rows = await db.select().from(stores).where(eq(stores.id, storeIdNumber)).limit(1)
    const store = rows.at(0)
    if (!store || isInternalCaptureStoreName(store.name)) {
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
    const storeRows = await db
      .select()
      .from(stores)
      .where(sql`lower(${stores.name}) NOT LIKE ${`${INTERNAL_CAPTURE_STORE_NAME_PREFIX}%`}`)
      .orderBy(desc(stores.createdAt))
    return Promise.all(storeRows.map((storeRow) => toStoreRecord(storeRow)))
  }

  ipcMain.handle(TASKS_IPC_CHANNELS.list, async (_event, query?: ListTasksQuery) => {
    return taskQueue.list(query?.status)
  })

  ipcMain.handle(
    CAPTURE_IPC_CHANNELS.submit,
    async (_event, payload: unknown): Promise<SubmitCaptureResult> => {
      if (!paths) {
        throw new Error('Capture runtime paths are not configured')
      }

      const parsedPayload = parseSubmitCapturePayload(payload)
      const captureResult = await captureFromSourceUrl(parsedPayload as CaptureTaskPayload, {
        taskQueue,
        db,
        paths
      })

      return {
        taskId: captureResult.taskId,
        sourceProductId: captureResult.sourceProductId,
        productId: captureResult.productId,
        sourcePlatform: captureResult.sourcePlatform,
        sourceUrl: captureResult.sourceUrl,
        title: captureResult.title
      }
    }
  )

  ipcMain.handle(CAPTURE_IPC_CHANNELS.listHistory, async (): Promise<CaptureHistoryRecord[]> => {
    return listCaptureHistory(db)
  })

  ipcMain.handle(STORES_IPC_CHANNELS.list, async () => {
    return listStores()
  })

  ipcMain.handle(STORES_IPC_CHANNELS.createDemoStore, async () => {
    const visibleStores = await db
      .select({ name: stores.name })
      .from(stores)
      .where(sql`lower(${stores.name}) NOT LIKE ${`${INTERNAL_CAPTURE_STORE_NAME_PREFIX}%`}`)
    const nextIndex = visibleStores.length + 1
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
    async (_event, payload: unknown) => {
      const parsedPayload = parseUpdateStorePayload(payload)
      await requireStoreById(parsedPayload.storeIdNumber, parsedPayload.storeId)
      const updatedRows = await db
        .update(stores)
        .set({
          name: parsedPayload.name,
          updatedAt: sql`CURRENT_TIMESTAMP`
        })
        .where(eq(stores.id, parsedPayload.storeIdNumber))
        .returning()

      const updated = updatedRows.at(0)
      if (!updated) {
        throw new Error(`Failed to update store: ${parsedPayload.storeId}`)
      }

      return toStoreRecord(updated)
    }
  )

  ipcMain.handle(
    STORES_IPC_CHANNELS.deleteStore,
    async (_event, payload: unknown): Promise<DeleteStoreResult> => {
      const parsedPayload = parseStoreIdPayload(payload, STORES_IPC_CHANNELS.deleteStore)
      await requireStoreById(parsedPayload.storeIdNumber, parsedPayload.storeId)
      await db.delete(stores).where(eq(stores.id, parsedPayload.storeIdNumber))
      return { deleted: true }
    }
  )

  ipcMain.handle(STORES_IPC_CHANNELS.getAuthorizeUrl, async (_event, payload: unknown) => {
    const parsedPayload = parseStoreIdPayload(payload, STORES_IPC_CHANNELS.getAuthorizeUrl)
    const store = await requireStoreById(parsedPayload.storeIdNumber, parsedPayload.storeId)
    const platform = normalizeStorePlatform(store.platform)
    return authServices[platform].getAuthorizeUrl(parsedPayload.storeId)
  })

  ipcMain.handle(
    STORES_IPC_CHANNELS.refreshAuthorization,
    async (_event, payload: unknown): Promise<RefreshAuthorizationResult> => {
      const parsedPayload = parseStoreIdPayload(payload, STORES_IPC_CHANNELS.refreshAuthorization)
      const store = await requireStoreById(parsedPayload.storeIdNumber, parsedPayload.storeId)
      const platform = normalizeStorePlatform(store.platform)
      const authService = authServices[platform]
      const refreshed = await authService.refresh(parsedPayload.storeId)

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
    ipcMain.removeHandler(CAPTURE_IPC_CHANNELS.submit)
    ipcMain.removeHandler(CAPTURE_IPC_CHANNELS.listHistory)
    ipcMain.removeHandler(STORES_IPC_CHANNELS.list)
    ipcMain.removeHandler(STORES_IPC_CHANNELS.createDemoStore)
    ipcMain.removeHandler(STORES_IPC_CHANNELS.updateStore)
    ipcMain.removeHandler(STORES_IPC_CHANNELS.deleteStore)
    ipcMain.removeHandler(STORES_IPC_CHANNELS.getAuthorizeUrl)
    ipcMain.removeHandler(STORES_IPC_CHANNELS.refreshAuthorization)
  }
}
