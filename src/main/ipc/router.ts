import { ipcMain } from 'electron'
import { desc, eq, sql } from 'drizzle-orm'
import { join } from 'node:path'
import type { AppPaths } from '../../shared/models/app-paths'
import { normalizeAppPaths } from '../bootstrap/app-paths'
import type { AppDatabase } from '../db/client'
import { operationLogs, storeAuthorizations, stores } from '../db/schema'
import type { SourcePlatform } from '../platform/sources/base-source-adapter'
import type { TargetAuthService } from '../platform/targets/base-target-adapter'
import { createDouyinAuthService } from '../platform/targets/douyin/douyin-auth-service'
import { createPddAuthService } from '../platform/targets/pdd/pdd-auth-service'
import { encryptToken } from '../security/safe-storage'
import { exportDiagnosticBundle, type RecoveryRecord, type RecoverySummary } from '../services/diagnostics/diagnostic-export-service'
import {
  INTERNAL_CAPTURE_STORE_NAME_PREFIX,
  isInternalCaptureStoreName
} from '../services/internal-capture-store'
import { createBatchCapturePreviewService } from '../services/batch-capture/batch-capture-preview-service'
import { createBatchCaptureSessionStore } from '../services/batch-capture/batch-capture-session-store'
import { createBatchCaptureSubmitService } from '../services/batch-capture/batch-capture-submit-service'
import {
  createPublishRecord,
  getPublishDetailById,
  listPublishRecords,
  retryPublishRecord
} from '../services/publish/publish-service'
import { getProductDetailById, listProductsForLibrary } from '../services/product-query-service'
import { getPathSettings, savePathSettings } from '../services/settings/path-settings-service'
import { batchUpdateProducts, updateProduct } from '../services/product-update-service'
import { buildBackupManifest } from '../storage/backup-service'
import { captureFromSourceUrl, listCaptureHistory, type CaptureTaskPayload } from '../tasks/capture-task'
import type { TaskQueue } from '../tasks/queue'
import { saveRuntimePaths } from '../bootstrap/runtime-path-config'
import {
  CAPTURE_IPC_CHANNELS,
  type BatchCapturePreviewSession,
  type BatchCaptureSubmitResult,
  type CaptureHistoryRecord,
  type PreviewBatchCapturePayload,
  type SubmitBatchCapturePayload,
  type SubmitCapturePayload,
  type SubmitCaptureResult
} from './contracts/capture'
import { DASHBOARD_IPC_CHANNELS, type DashboardSummary } from './contracts/dashboard'
import {
  OPS_IPC_CHANNELS,
  type ExportDiagnosticBundlePayload,
  type FailureCluster,
  type OpsDiagnosticsQuery,
  type OpsDiagnosticsResult
} from './contracts/ops'
import {
  PRODUCTS_IPC_CHANNELS,
  type BatchUpdateProductsPayload,
  type ProductIdPayload,
  type ProductPatch,
  type UpdateProductPayload
} from './contracts/products'
import {
  PUBLISH_IPC_CHANNELS,
  type CreatePublishRecordPayload,
  type PublishRecordIdPayload
} from './contracts/publish'
import { SETTINGS_IPC_CHANNELS, type PathSettings } from './contracts/settings'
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

export interface RegisterIpcRoutesOptions {
  taskQueue: TaskQueue
  db: AppDatabase
  paths?: AppPaths
  baseUserDataPath?: string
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
    throw new Error('店铺名称不能为空')
  }

  if (isInternalCaptureStoreName(trimmedName)) {
    throw new Error('店铺名称使用了保留前缀')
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

function parsePreviewBatchCapturePayload(payload: unknown): PreviewBatchCapturePayload {
  assertObjectPayload(payload, CAPTURE_IPC_CHANNELS.previewBatch)
  const {
    mode,
    listingUrl,
    manualUrlsText,
    sourcePlatform,
    pageLimit
  } = payload as Partial<PreviewBatchCapturePayload>

  if (mode !== 'listing' && mode !== 'manual') {
    throw new Error(`Invalid payload for ${CAPTURE_IPC_CHANNELS.previewBatch}: mode is required`)
  }

  if (sourcePlatform && !['taobao', 'pdd', '1688', 'douyin'].includes(sourcePlatform)) {
    throw new Error(
      `Invalid payload for ${CAPTURE_IPC_CHANNELS.previewBatch}: unsupported sourcePlatform`
    )
  }

  if (mode === 'listing') {
    if (typeof listingUrl !== 'string' || !listingUrl.trim()) {
      throw new Error(`Invalid payload for ${CAPTURE_IPC_CHANNELS.previewBatch}: listingUrl is required`)
    }

    if (
      pageLimit !== undefined &&
      (!Number.isInteger(pageLimit) || !Number.isFinite(pageLimit) || pageLimit <= 0)
    ) {
      throw new Error(
        `Invalid payload for ${CAPTURE_IPC_CHANNELS.previewBatch}: pageLimit must be a positive integer`
      )
    }

    return {
      mode,
      listingUrl: listingUrl.trim(),
      sourcePlatform: sourcePlatform as SourcePlatform | undefined,
      pageLimit: pageLimit ?? 1
    }
  }

  if (typeof manualUrlsText !== 'string') {
    throw new Error(`Invalid payload for ${CAPTURE_IPC_CHANNELS.previewBatch}: manualUrlsText is required`)
  }

  return {
    mode,
    manualUrlsText,
    sourcePlatform: sourcePlatform as SourcePlatform | undefined
  }
}

function parseSubmitBatchCapturePayload(payload: unknown): SubmitBatchCapturePayload {
  assertObjectPayload(payload, CAPTURE_IPC_CHANNELS.submitBatch)
  const { sessionId, duplicatePolicy, selectedItemIds } = payload as Partial<SubmitBatchCapturePayload>

  if (typeof sessionId !== 'string' || !sessionId.trim()) {
    throw new Error(`Invalid payload for ${CAPTURE_IPC_CHANNELS.submitBatch}: sessionId is required`)
  }

  if (duplicatePolicy !== 'skip' && duplicatePolicy !== 'overwrite') {
    throw new Error(`Invalid payload for ${CAPTURE_IPC_CHANNELS.submitBatch}: duplicatePolicy is required`)
  }

  if (!Array.isArray(selectedItemIds)) {
    throw new Error(`Invalid payload for ${CAPTURE_IPC_CHANNELS.submitBatch}: selectedItemIds is required`)
  }

  const normalizedSelectedItemIds = Array.from(
    new Set(
      selectedItemIds
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter((item) => item.length > 0)
    )
  )

  return {
    sessionId: sessionId.trim(),
    duplicatePolicy,
    selectedItemIds: normalizedSelectedItemIds
  }
}

function parseProductIdStrict(productId: string, channel: string): string {
  const normalized = productId.trim()
  if (!/^[1-9]\d*$/.test(normalized)) {
    throw new Error(`Invalid product id for ${channel}: ${productId}`)
  }

  return normalized
}

function parseProductIdPayload(payload: unknown, channel: string): ProductIdPayload {
  assertObjectPayload(payload, channel)
  const rawPayload = payload as Partial<ProductIdPayload>

  if (typeof rawPayload.productId !== 'string') {
    throw new Error(`Invalid payload for ${channel}: productId is required`)
  }

  return {
    productId: parseProductIdStrict(rawPayload.productId, channel)
  }
}

function parseCreatePublishPayload(payload: unknown): CreatePublishRecordPayload {
  assertObjectPayload(payload, PUBLISH_IPC_CHANNELS.create)
  const rawPayload = payload as Partial<CreatePublishRecordPayload>
  if (typeof rawPayload.productId !== 'string' || typeof rawPayload.storeId !== 'string') {
    throw new Error(`Invalid payload for ${PUBLISH_IPC_CHANNELS.create}`)
  }

  return {
    productId: parseProductIdStrict(rawPayload.productId, PUBLISH_IPC_CHANNELS.create),
    storeId: String(parseStoreIdStrict(rawPayload.storeId, PUBLISH_IPC_CHANNELS.create)),
    manualConfirmYellow: rawPayload.manualConfirmYellow === true
  }
}

function parsePublishRecordIdPayload(payload: unknown, channel: string): PublishRecordIdPayload {
  assertObjectPayload(payload, channel)
  const rawPayload = payload as Partial<PublishRecordIdPayload>
  if (typeof rawPayload.publishRecordId !== 'string') {
    throw new Error(`Invalid payload for ${channel}`)
  }

  return {
    publishRecordId: parseProductIdStrict(rawPayload.publishRecordId, channel)
  }
}

function parseProductPatch(payload: unknown, channel: string): ProductPatch {
  assertObjectPayload(payload, channel)
  const rawPatch = payload as Partial<ProductPatch>
  const normalizedPatch: ProductPatch = {}

  if (typeof rawPatch.title === 'string' && rawPatch.title.trim()) {
    normalizedPatch.title = rawPatch.title.trim()
  }

  if (typeof rawPatch.brand === 'string' && rawPatch.brand.trim()) {
    normalizedPatch.brand = rawPatch.brand.trim()
  }

  if (typeof rawPatch.targetCategoryId === 'string' && rawPatch.targetCategoryId.trim()) {
    normalizedPatch.targetCategoryId = rawPatch.targetCategoryId.trim()
  }

  if (rawPatch.manualLocks !== undefined) {
    if (!Array.isArray(rawPatch.manualLocks)) {
      throw new Error(`Invalid payload for ${channel}: manualLocks must be string[]`)
    }

    const deduped = Array.from(
      new Set(
        rawPatch.manualLocks
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim())
          .filter((item) => item.length > 0)
      )
    )
    normalizedPatch.manualLocks = deduped
  }

  return normalizedPatch
}

function parseUpdateProductPayload(payload: unknown): UpdateProductPayload {
  assertObjectPayload(payload, PRODUCTS_IPC_CHANNELS.update)
  const rawPayload = payload as Partial<UpdateProductPayload>

  if (typeof rawPayload.productId !== 'string') {
    throw new Error(`Invalid payload for ${PRODUCTS_IPC_CHANNELS.update}: productId is required`)
  }

  const patch = parseProductPatch(rawPayload.patch ?? {}, PRODUCTS_IPC_CHANNELS.update)

  return {
    productId: parseProductIdStrict(rawPayload.productId, PRODUCTS_IPC_CHANNELS.update),
    patch,
    onlyFillEmpty: rawPayload.onlyFillEmpty === true
  }
}

function parseBatchUpdateProductsPayload(payload: unknown): BatchUpdateProductsPayload {
  assertObjectPayload(payload, PRODUCTS_IPC_CHANNELS.batchUpdate)
  const rawPayload = payload as Partial<BatchUpdateProductsPayload>

  if (!Array.isArray(rawPayload.productIds)) {
    throw new Error(`Invalid payload for ${PRODUCTS_IPC_CHANNELS.batchUpdate}: productIds is required`)
  }

  const normalizedProductIds = Array.from(
    new Set(
      rawPayload.productIds
        .filter((item): item is string => typeof item === 'string')
        .map((item) => parseProductIdStrict(item, PRODUCTS_IPC_CHANNELS.batchUpdate))
    )
  )

  return {
    productIds: normalizedProductIds,
    patch: parseProductPatch(rawPayload.patch ?? {}, PRODUCTS_IPC_CHANNELS.batchUpdate),
    onlyFillEmpty: rawPayload.onlyFillEmpty === true,
    rerunPrecheck: rawPayload.rerunPrecheck === true
  }
}

function parsePathSettingsPayload(payload: unknown): PathSettings {
  assertObjectPayload(payload, SETTINGS_IPC_CHANNELS.savePaths)
  const rawPayload = payload as Partial<PathSettings>
  const fields: Array<keyof PathSettings> = [
    'rootDir',
    'dataRootPath',
    'imageRootPath',
    'snapshotRootPath',
    'logRootPath',
    'backupRootPath'
  ]

  for (const field of fields) {
    if (typeof rawPayload[field] !== 'string' || !rawPayload[field]?.trim()) {
      throw new Error(`无效的路径设置字段：${field}`)
    }
  }

  return normalizeAppPaths({
    rootDir: String(rawPayload.rootDir).trim(),
    dataRootPath: String(rawPayload.dataRootPath).trim(),
    dbPath:
      typeof rawPayload.dbPath === 'string'
        ? rawPayload.dbPath.trim()
        : join(String(rawPayload.dataRootPath).trim(), 'app.db'),
    imageRootPath: String(rawPayload.imageRootPath).trim(),
    snapshotRootPath: String(rawPayload.snapshotRootPath).trim(),
    logRootPath: String(rawPayload.logRootPath).trim(),
    backupRootPath: String(rawPayload.backupRootPath).trim()
  })
}

function parseOpsDiagnosticsQuery(query: unknown): OpsDiagnosticsQuery {
  if (query === undefined) {
    return {}
  }

  assertObjectPayload(query, OPS_IPC_CHANNELS.diagnostics)
  const rawQuery = query as Partial<OpsDiagnosticsQuery>
  if (rawQuery.status && !['queued', 'running', 'succeeded', 'failed', 'paused'].includes(rawQuery.status)) {
    throw new Error(`无效的任务状态筛选：${rawQuery.status}`)
  }

  return {
    status: rawQuery.status,
    taskType: typeof rawQuery.taskType === 'string' && rawQuery.taskType.trim() ? rawQuery.taskType.trim() : undefined,
    entityIdKeyword:
      typeof rawQuery.entityIdKeyword === 'string' && rawQuery.entityIdKeyword.trim()
        ? rawQuery.entityIdKeyword.trim()
        : undefined,
    failureReason:
      typeof rawQuery.failureReason === 'string' && rawQuery.failureReason.trim()
        ? rawQuery.failureReason.trim()
        : undefined,
    recoveryOutcome:
      rawQuery.recoveryOutcome === 'queued' ||
      rawQuery.recoveryOutcome === 'failed' ||
      rawQuery.recoveryOutcome === 'not_recovered'
        ? rawQuery.recoveryOutcome
        : undefined
  }
}

function parseExportDiagnosticBundlePayload(payload: unknown): ExportDiagnosticBundlePayload {
  if (payload === undefined) {
    return {}
  }

  assertObjectPayload(payload, OPS_IPC_CHANNELS.exportBundle)
  const rawPayload = payload as Partial<ExportDiagnosticBundlePayload>
  if (rawPayload.outputDir !== undefined && (typeof rawPayload.outputDir !== 'string' || !rawPayload.outputDir.trim())) {
    throw new Error('导出目录不能为空')
  }

  return {
    outputDir: rawPayload.outputDir?.trim()
  }
}

function buildFailureClusters(tasks: Awaited<ReturnType<TaskQueue['list']>>): FailureCluster[] {
  const clusterMap = new Map<string, FailureCluster>()
  for (const task of tasks.filter((item) => item.status === 'failed')) {
    const reason = task.lastError?.trim() || '未记录错误原因'
    const current = clusterMap.get(reason) ?? {
      reason,
      count: 0,
      taskIds: []
    }
    current.count += 1
    current.taskIds.push(task.id)
    clusterMap.set(reason, current)
  }

  return Array.from(clusterMap.values()).sort((left, right) => right.count - left.count)
}

function parseRecoveryRecord(details: string | null, recordedAt: string): RecoveryRecord | null {
  if (!details) {
    return null
  }

  try {
    const parsed = JSON.parse(details) as Partial<RecoveryRecord>
    if (
      typeof parsed.taskId !== 'string' ||
      typeof parsed.fromStatus !== 'string' ||
      typeof parsed.toStatus !== 'string' ||
      typeof parsed.reason !== 'string'
    ) {
      return null
    }

    return {
      taskId: parsed.taskId,
      fromStatus: parsed.fromStatus,
      toStatus: parsed.toStatus,
      reason: parsed.reason,
      recordedAt
    }
  } catch {
    return null
  }
}

export function registerIpcRoutes({ taskQueue, db, paths, baseUserDataPath }: RegisterIpcRoutesOptions): () => void {
  const authServices: Record<StorePlatform, TargetAuthService> = {
    pdd: createPddAuthService(),
    douyin: createDouyinAuthService()
  }
  const batchCaptureSessionStore = createBatchCaptureSessionStore()
  const batchCapturePreviewService = createBatchCapturePreviewService({
    db,
    sessionStore: batchCaptureSessionStore
  })
  const batchCaptureSubmitService = createBatchCaptureSubmitService({
    sessionStore: batchCaptureSessionStore,
    taskQueue
  })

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

  async function loadRecoverySummary(): Promise<RecoverySummary> {
    const rows = await db
      .select()
      .from(operationLogs)
      .where(eq(operationLogs.action, '任务恢复'))
      .orderBy(desc(operationLogs.createdAt))

    const records = rows
      .map((row) => parseRecoveryRecord(row.details, row.createdAt))
      .filter((row): row is RecoveryRecord => row !== null)

    return {
      recoveredCount: records.length,
      failedAfterRecoveryCount: records.filter((record) => record.toStatus === 'failed').length,
      latestRecoveryAt: records[0]?.recordedAt ?? null,
      records
    }
  }

  async function getDashboardSummary(): Promise<DashboardSummary> {
    const [products, publishRecords, storeRecords, failedTasks] = await Promise.all([
      listProductsForLibrary(db),
      listPublishRecords(db),
      listStores(),
      taskQueue.list('failed')
    ])

    const authorizationWarnings = storeRecords.filter((store) => {
      if (store.authStatus !== 'valid') {
        return true
      }

      if (!store.expiresAt) {
        return false
      }

      const expiresAt = Date.parse(store.expiresAt)
      if (Number.isNaN(expiresAt)) {
        return false
      }

      return expiresAt - Date.now() <= 3 * 24 * 60 * 60 * 1000
    }).length

    const pendingCompletion = products.filter((product) => !product.precheckStatus.trim().toLowerCase().startsWith('green')).length
    const pendingPublish = publishRecords.filter((record) => record.publishStatus === 'ready').length
    const failedReasonTopList = buildFailureClusters(failedTasks).slice(0, 3).map((cluster) => ({
      reason: cluster.reason,
      count: cluster.count
    }))

    return {
      cards: [
        { key: 'pendingCompletion', label: '待补全', value: pendingCompletion, tone: 'warning' },
        { key: 'pendingPublish', label: '待发布', value: pendingPublish, tone: 'default' },
        { key: 'failedTasks', label: '失败任务', value: failedTasks.length, tone: 'danger' },
        { key: 'authorizationWarnings', label: '授权预警', value: authorizationWarnings, tone: 'warning' }
      ],
      pendingTaskCount: pendingPublish + failedTasks.length,
      failedReasonTopList,
      quickEntries: [
        { key: 'ops', label: '查看任务与诊断', path: '/ops' },
        { key: 'settings', label: '调整设置与数据', path: '/settings' },
        { key: 'publish', label: '进入发布中心', path: '/publish' }
      ]
    }
  }

  async function getOpsDiagnostics(query: OpsDiagnosticsQuery): Promise<OpsDiagnosticsResult> {
    const [allTasks, fullRecoverySummary] = await Promise.all([
      taskQueue.list(query.status),
      loadRecoverySummary()
    ])

    let tasks = allTasks

    if (query.taskType) {
      const taskType = query.taskType
      tasks = tasks.filter((task) => task.type === taskType)
    }

    if (query.entityIdKeyword) {
      const entityIdKeyword = query.entityIdKeyword
      tasks = tasks.filter((task) => task.entityId.includes(entityIdKeyword))
    }

    if (query.failureReason) {
      const failureReason = query.failureReason
      tasks = tasks.filter((task) => (task.lastError ?? '').includes(failureReason))
    }

    const recoveryRecords = fullRecoverySummary.records.filter((record) => {
      if (query.taskType || query.entityIdKeyword || query.failureReason || query.status) {
        const matchedTask = tasks.find((task) => task.id === record.taskId)
        if (!matchedTask) {
          return false
        }
      }

      if (!query.recoveryOutcome) {
        return true
      }

      if (query.recoveryOutcome === 'not_recovered') {
        return false
      }

      return record.toStatus === query.recoveryOutcome
    })

    if (query.recoveryOutcome === 'not_recovered') {
      const recoveredTaskIds = new Set(fullRecoverySummary.records.map((record) => record.taskId))
      tasks = tasks.filter((task) => !recoveredTaskIds.has(task.id))
    } else if (query.recoveryOutcome) {
      const recoveredTaskIds = new Set(recoveryRecords.map((record) => record.taskId))
      tasks = tasks.filter((task) => recoveredTaskIds.has(task.id))
    }

    const recoverySummary: RecoverySummary = {
      recoveredCount: recoveryRecords.length,
      failedAfterRecoveryCount: recoveryRecords.filter((record) => record.toStatus === 'failed').length,
      latestRecoveryAt: recoveryRecords[0]?.recordedAt ?? null,
      records: recoveryRecords
    }

    return {
      tasks,
      failureClusters: buildFailureClusters(tasks),
      recoverySummary
    }
  }

  ipcMain.handle(TASKS_IPC_CHANNELS.list, async (_event, query?: ListTasksQuery) => {
    return taskQueue.list(query?.status)
  })

  ipcMain.handle(DASHBOARD_IPC_CHANNELS.summary, async () => {
    return getDashboardSummary()
  })

  ipcMain.handle(OPS_IPC_CHANNELS.diagnostics, async (_event, query?: unknown) => {
    return getOpsDiagnostics(parseOpsDiagnosticsQuery(query))
  })

  ipcMain.handle(OPS_IPC_CHANNELS.exportBundle, async (_event, payload?: unknown) => {
    if (!paths) {
      throw new Error('应用路径未配置，无法导出诊断包')
    }

    const parsedPayload = parseExportDiagnosticBundlePayload(payload)
    const [configuredPaths, failedTasks, recoverySummary] = await Promise.all([
      getPathSettings(db, paths),
      taskQueue.list('failed'),
      loadRecoverySummary()
    ])

    const outputDir = parsedPayload.outputDir ?? join(configuredPaths.backupRootPath, 'diagnostics')

    return exportDiagnosticBundle({
      outputDir,
      paths: configuredPaths,
      failedTasks,
      recoverySummary
    })
  })

  ipcMain.handle(SETTINGS_IPC_CHANNELS.getPaths, async () => {
    if (!paths) {
      throw new Error('应用路径未配置，无法读取设置')
    }

    const configuredPaths = await getPathSettings(db, paths)
    return {
      paths: configuredPaths,
      restartRequired: configuredPaths.dataRootPath !== paths.dataRootPath
    }
  })

  ipcMain.handle(SETTINGS_IPC_CHANNELS.savePaths, async (_event, payload?: unknown) => {
    if (!paths || !baseUserDataPath) {
      throw new Error('应用路径未配置，无法保存设置')
    }

    const parsedPayload = parsePathSettingsPayload(payload)
    const savedPaths = await savePathSettings(db, parsedPayload)
    saveRuntimePaths(baseUserDataPath, savedPaths)
    return {
      paths: savedPaths,
      restartRequired: savedPaths.dataRootPath !== paths.dataRootPath
    }
  })

  ipcMain.handle(SETTINGS_IPC_CHANNELS.backupManifest, async () => {
    if (!paths) {
      throw new Error('应用路径未配置，无法构建备份清单')
    }

    const configuredPaths = await getPathSettings(db, paths)
    return buildBackupManifest(configuredPaths)
  })

  ipcMain.handle(
    CAPTURE_IPC_CHANNELS.submit,
    async (_event, payload: unknown): Promise<SubmitCaptureResult> => {
      if (!paths) {
        throw new Error('采集运行路径未配置')
      }

      const parsedPayload = parseSubmitCapturePayload(payload)
      const configuredPaths = await getPathSettings(db, paths)
      const captureResult = await captureFromSourceUrl(parsedPayload as CaptureTaskPayload, {
        taskQueue,
        db,
        paths: configuredPaths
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

  ipcMain.handle(
    CAPTURE_IPC_CHANNELS.previewBatch,
    async (_event, payload: unknown): Promise<BatchCapturePreviewSession> => {
      const parsedPayload = parsePreviewBatchCapturePayload(payload)
      return batchCapturePreviewService.preview(parsedPayload)
    }
  )

  ipcMain.handle(
    CAPTURE_IPC_CHANNELS.submitBatch,
    async (_event, payload: unknown): Promise<BatchCaptureSubmitResult> => {
      const parsedPayload = parseSubmitBatchCapturePayload(payload)
      return batchCaptureSubmitService.submit(parsedPayload)
    }
  )

  ipcMain.handle(PRODUCTS_IPC_CHANNELS.list, async () => {
    return listProductsForLibrary(db)
  })

  ipcMain.handle(PRODUCTS_IPC_CHANNELS.detail, async (_event, payload: unknown) => {
    const parsedPayload = parseProductIdPayload(payload, PRODUCTS_IPC_CHANNELS.detail)
    return getProductDetailById(db, parsedPayload.productId)
  })

  ipcMain.handle(PRODUCTS_IPC_CHANNELS.update, async (_event, payload: unknown) => {
    const parsedPayload = parseUpdateProductPayload(payload)
    const updated = await updateProduct(db, parsedPayload)
    return getProductDetailById(db, updated.productId)
  })

  ipcMain.handle(PRODUCTS_IPC_CHANNELS.batchUpdate, async (_event, payload: unknown) => {
    const parsedPayload = parseBatchUpdateProductsPayload(payload)
    return batchUpdateProducts(db, parsedPayload)
  })

  ipcMain.handle(STORES_IPC_CHANNELS.list, async () => {
    return listStores()
  })

  ipcMain.handle(PUBLISH_IPC_CHANNELS.list, async () => {
    return listPublishRecords(db)
  })

  ipcMain.handle(PUBLISH_IPC_CHANNELS.detail, async (_event, payload: unknown) => {
    const parsedPayload = parsePublishRecordIdPayload(payload, PUBLISH_IPC_CHANNELS.detail)
    return getPublishDetailById(db, parsedPayload.publishRecordId)
  })

  ipcMain.handle(PUBLISH_IPC_CHANNELS.create, async (_event, payload: unknown) => {
    const parsedPayload = parseCreatePublishPayload(payload)
    return createPublishRecord(db, parsedPayload, { taskQueue })
  })

  ipcMain.handle(PUBLISH_IPC_CHANNELS.retry, async (_event, payload: unknown) => {
    const parsedPayload = parsePublishRecordIdPayload(payload, PUBLISH_IPC_CHANNELS.retry)
    return retryPublishRecord(db, parsedPayload, { taskQueue })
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

  ipcMain.handle(STORES_IPC_CHANNELS.updateStore, async (_event, payload: unknown) => {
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
  })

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
    ipcMain.removeHandler(DASHBOARD_IPC_CHANNELS.summary)
    ipcMain.removeHandler(OPS_IPC_CHANNELS.diagnostics)
    ipcMain.removeHandler(OPS_IPC_CHANNELS.exportBundle)
    ipcMain.removeHandler(SETTINGS_IPC_CHANNELS.getPaths)
    ipcMain.removeHandler(SETTINGS_IPC_CHANNELS.savePaths)
    ipcMain.removeHandler(SETTINGS_IPC_CHANNELS.backupManifest)
    ipcMain.removeHandler(CAPTURE_IPC_CHANNELS.submit)
    ipcMain.removeHandler(CAPTURE_IPC_CHANNELS.listHistory)
    ipcMain.removeHandler(CAPTURE_IPC_CHANNELS.previewBatch)
    ipcMain.removeHandler(CAPTURE_IPC_CHANNELS.submitBatch)
    ipcMain.removeHandler(PRODUCTS_IPC_CHANNELS.list)
    ipcMain.removeHandler(PRODUCTS_IPC_CHANNELS.detail)
    ipcMain.removeHandler(PRODUCTS_IPC_CHANNELS.update)
    ipcMain.removeHandler(PRODUCTS_IPC_CHANNELS.batchUpdate)
    ipcMain.removeHandler(STORES_IPC_CHANNELS.list)
    ipcMain.removeHandler(PUBLISH_IPC_CHANNELS.list)
    ipcMain.removeHandler(PUBLISH_IPC_CHANNELS.detail)
    ipcMain.removeHandler(PUBLISH_IPC_CHANNELS.create)
    ipcMain.removeHandler(PUBLISH_IPC_CHANNELS.retry)
    ipcMain.removeHandler(STORES_IPC_CHANNELS.createDemoStore)
    ipcMain.removeHandler(STORES_IPC_CHANNELS.updateStore)
    ipcMain.removeHandler(STORES_IPC_CHANNELS.deleteStore)
    ipcMain.removeHandler(STORES_IPC_CHANNELS.getAuthorizeUrl)
    ipcMain.removeHandler(STORES_IPC_CHANNELS.refreshAuthorization)
  }
}
