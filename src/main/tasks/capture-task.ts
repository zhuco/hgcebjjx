import { desc, eq, inArray, sql } from 'drizzle-orm'
import type { AppDatabase } from '../db/client'
import { products, sourceProducts, sourceSnapshots } from '../db/schema'
import { createA1688CaptureService } from '../platform/sources/1688/a1688-capture-service'
import type { NormalizedCapturedProduct, SourceCaptureService, SourcePlatform } from '../platform/sources/base-source-adapter'
import { createDouyinCaptureService } from '../platform/sources/douyin/douyin-capture-service'
import { createPddCaptureService } from '../platform/sources/pdd/pdd-capture-service'
import { createTaobaoCaptureService } from '../platform/sources/taobao/taobao-capture-service'
import {
  ingestCapturedProduct,
  type IngestCapturedProductOptions,
  type IngestCapturedProductResult
} from '../services/product-ingestion-service'
import type { TaskQueue } from './queue'

export const CAPTURE_TASK_TYPE = 'capture'

export interface CaptureTaskOverwriteTarget {
  sourceProductRowId: number
  productId?: number
}

export interface CaptureTaskPayload {
  sourceUrl: string
  sourcePlatform?: SourcePlatform
  overwriteTarget?: CaptureTaskOverwriteTarget
}

export interface CaptureTaskExecutionResult extends IngestCapturedProductResult {
  taskId: string
  sourcePlatform: SourcePlatform
  sourceUrl: string
  title: string
}

export interface CaptureHistoryRecord {
  sourceProductId: number
  sourceExternalId: string
  productId: number | null
  sourcePlatform: SourcePlatform | null
  sourceUrl: string | null
  title: string
  capturedAt: string
  snapshotPath: string | null
  downloadedImagePaths: string[]
}

export interface CaptureTaskRuntime extends IngestCapturedProductOptions {
  taskQueue: TaskQueue
  adapters?: Partial<Record<SourcePlatform, SourceCaptureService>>
}

const terminalStatuses: ReadonlySet<string> = new Set(['succeeded', 'failed', 'paused'])

function platformHostMatches(sourcePlatform: SourcePlatform, hostname: string): boolean {
  const matchers: Record<SourcePlatform, string[]> = {
    taobao: ['taobao'],
    pdd: ['yangkeduo', 'pinduoduo', 'pdd'],
    '1688': ['1688'],
    douyin: ['douyin']
  }

  return matchers[sourcePlatform].some((token) => hostname.includes(token))
}

function validateSourceUrl(sourceUrl: string, sourcePlatform?: SourcePlatform): string {
  let parsedUrl: URL
  try {
    parsedUrl = new URL(sourceUrl)
  } catch {
    throw new Error(`Invalid source URL: ${sourceUrl}`)
  }

  const hostname = parsedUrl.hostname.toLowerCase()
  if (sourcePlatform && !platformHostMatches(sourcePlatform, hostname)) {
    throw new Error(
      `Provided sourcePlatform "${sourcePlatform}" does not match source URL host "${hostname}"`
    )
  }

  return parsedUrl.toString()
}

function parseCaptureTaskEntity(entityId: string): CaptureTaskPayload {
  try {
    const parsed = JSON.parse(entityId) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('payload must be an object')
    }
    const payload = parsed as Partial<CaptureTaskPayload>
    if (typeof payload.sourceUrl !== 'string' || !payload.sourceUrl.trim()) {
      throw new Error('sourceUrl is required')
    }
    if (payload.sourcePlatform && !['taobao', 'pdd', '1688', 'douyin'].includes(payload.sourcePlatform)) {
      throw new Error(`unsupported source platform: ${payload.sourcePlatform}`)
    }
    if (payload.overwriteTarget !== undefined) {
      const { sourceProductRowId, productId } = payload.overwriteTarget as Partial<CaptureTaskOverwriteTarget>
      if (
        !Number.isSafeInteger(sourceProductRowId) ||
        Number(sourceProductRowId) <= 0 ||
        (productId !== undefined && (!Number.isSafeInteger(productId) || Number(productId) <= 0))
      ) {
        throw new Error('overwriteTarget is invalid')
      }
    }
    const normalizedSourceUrl = validateSourceUrl(payload.sourceUrl.trim(), payload.sourcePlatform)

    return {
      sourceUrl: normalizedSourceUrl,
      sourcePlatform: payload.sourcePlatform,
      overwriteTarget: payload.overwriteTarget
    }
  } catch (error) {
    throw new Error(`Invalid capture task payload: ${(error as Error).message}`)
  }
}

function serializeCaptureTaskEntity(payload: CaptureTaskPayload): string {
  return JSON.stringify(payload)
}

function defaultAdapters(): Record<SourcePlatform, SourceCaptureService> {
  return {
    taobao: createTaobaoCaptureService(),
    pdd: createPddCaptureService(),
    '1688': createA1688CaptureService(),
    douyin: createDouyinCaptureService()
  }
}

function detectSourcePlatformFromUrl(sourceUrl: string): SourcePlatform {
  let hostname = ''
  try {
    hostname = new URL(sourceUrl).hostname.toLowerCase()
  } catch {
    throw new Error(`Invalid source URL: ${sourceUrl}`)
  }

  if (hostname.includes('taobao')) {
    return 'taobao'
  }
  if (hostname.includes('yangkeduo') || hostname.includes('pinduoduo') || hostname.includes('pdd')) {
    return 'pdd'
  }
  if (hostname.includes('1688')) {
    return '1688'
  }
  if (hostname.includes('douyin')) {
    return 'douyin'
  }

  throw new Error(`Unable to detect source platform from URL: ${sourceUrl}`)
}

async function runOneCaptureTask(
  taskId: string,
  payload: CaptureTaskPayload,
  runtime: CaptureTaskRuntime
): Promise<CaptureTaskExecutionResult> {
  const sourcePlatform = payload.sourcePlatform ?? detectSourcePlatformFromUrl(payload.sourceUrl)
  const adapter = (runtime.adapters ?? defaultAdapters())[sourcePlatform]
  if (!adapter) {
    throw new Error(`No capture adapter registered for platform: ${sourcePlatform}`)
  }

  const capturedProduct: NormalizedCapturedProduct = await adapter.capture(payload.sourceUrl)
  const rawPayload = (() => {
    try {
      const parsed = JSON.parse(capturedProduct.rawPayloadJson) as unknown
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>
      }
    } catch {
      // Keep compatibility with malformed fixture payloads.
    }
    return {}
  })()
  const ingestionInput: NormalizedCapturedProduct = {
    ...capturedProduct,
    rawPayloadJson: JSON.stringify({
      ...rawPayload,
      captureTaskId: taskId,
      sourcePlatform,
      sourceUrl: payload.sourceUrl
    })
  }
  const ingestionResult = await ingestCapturedProduct(ingestionInput, {
    db: runtime.db,
    paths: runtime.paths,
    overwriteTarget: payload.overwriteTarget
  })

  return {
    ...ingestionResult,
    taskId,
    sourcePlatform,
    sourceUrl: payload.sourceUrl,
    title: capturedProduct.title
  }
}

export async function enqueueCaptureTask(
  payload: CaptureTaskPayload,
  runtime: Pick<CaptureTaskRuntime, 'taskQueue'>
) {
  return runtime.taskQueue.enqueue({
    type: CAPTURE_TASK_TYPE,
    entityId: serializeCaptureTaskEntity(payload)
  })
}

export async function processCaptureQueue(
  runtime: CaptureTaskRuntime,
  targetTaskId?: string
): Promise<CaptureTaskExecutionResult | null> {
  if (targetTaskId) {
    const task = await runtime.taskQueue.startById(targetTaskId)
    if (!task) {
      return null
    }

    try {
      const payload = parseCaptureTaskEntity(task.entityId)
      const processed = await runOneCaptureTask(task.id, payload, runtime)
      await runtime.taskQueue.markSucceeded(task.id)
      return processed
    } catch (error) {
      await runtime.taskQueue.markFailed(task.id, (error as Error).message)
      throw error
    }
  }

  let resolvedTarget: CaptureTaskExecutionResult | null = null
  for (;;) {
    const task = await runtime.taskQueue.startNextByType(CAPTURE_TASK_TYPE)
    if (!task) {
      break
    }

    try {
      const payload = parseCaptureTaskEntity(task.entityId)
      const processed = await runOneCaptureTask(task.id, payload, runtime)
      await runtime.taskQueue.markSucceeded(task.id)
      if (!targetTaskId || processed.taskId === targetTaskId) {
        resolvedTarget = processed
        if (targetTaskId) {
          break
        }
      }
    } catch (error) {
      await runtime.taskQueue.markFailed(task.id, (error as Error).message)
      if (!targetTaskId || task.id === targetTaskId) {
        throw error
      }
    }
  }

  return resolvedTarget
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

async function waitForTaskTerminalState(
  taskQueue: TaskQueue,
  taskId: string,
  timeoutMs = 5_000,
  intervalMs = 50
) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const task = await taskQueue.get(taskId)
    if (!task) {
      throw new Error(`Capture task not found: ${taskId}`)
    }

    if (terminalStatuses.has(task.status)) {
      return task
    }

    if (Date.now() >= deadline) {
      throw new Error(`Timed out waiting for capture task completion: ${taskId}`)
    }

    await sleep(intervalMs)
  }
}

interface PersistedCaptureResult {
  sourceProductId: number
  productId: number
  snapshotPath: string
  downloadedImagePaths: string[]
  sourcePlatform: SourcePlatform
  sourceUrl: string
  title: string
}

function parsePersistedCapturePayload(rawPayload: string): {
  captureTaskId?: string
  downloadedImagePaths?: string[]
  sourcePlatform?: SourcePlatform
  sourceUrl?: string
} {
  try {
    const parsed = JSON.parse(rawPayload) as unknown
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as {
        captureTaskId?: string
        downloadedImagePaths?: string[]
        sourcePlatform?: SourcePlatform
        sourceUrl?: string
      }
    }
  } catch {
    // Keep backward compatibility with malformed payloads.
  }

  return {}
}

async function resolvePersistedCaptureResultByTaskId(
  db: AppDatabase,
  taskId: string
): Promise<PersistedCaptureResult | null> {
  const matcher = `%"captureTaskId":"${taskId}"%`
  const rows = await db
    .select({
      sourceProductId: sourceProducts.id,
      title: sourceProducts.title,
      rawPayload: sourceProducts.rawPayload,
      productId: products.id
    })
    .from(sourceProducts)
    .leftJoin(products, eq(products.sourceProductId, sourceProducts.id))
    .where(sql`${sourceProducts.rawPayload} LIKE ${matcher}`)
    .orderBy(desc(sourceProducts.id))
    .limit(1)

  const row = rows.at(0)
  if (!row || !row.productId) {
    return null
  }

  const payload = parsePersistedCapturePayload(row.rawPayload)
  if (!payload.sourcePlatform || !payload.sourceUrl) {
    return null
  }

  const snapshotRows = await db
    .select({
      snapshotPath: sourceSnapshots.snapshotPath
    })
    .from(sourceSnapshots)
    .where(eq(sourceSnapshots.sourceProductId, row.sourceProductId))
    .orderBy(desc(sourceSnapshots.id))
    .limit(1)
  const snapshotPath = snapshotRows.at(0)?.snapshotPath
  if (!snapshotPath) {
    return null
  }

  return {
    sourceProductId: row.sourceProductId,
    productId: row.productId,
    snapshotPath,
    downloadedImagePaths: Array.isArray(payload.downloadedImagePaths)
      ? payload.downloadedImagePaths.filter((value): value is string => typeof value === 'string')
      : [],
    sourcePlatform: payload.sourcePlatform,
    sourceUrl: payload.sourceUrl,
    title: row.title
  }
}

export async function captureFromSourceUrl(
  payload: CaptureTaskPayload,
  runtime: CaptureTaskRuntime
): Promise<CaptureTaskExecutionResult> {
  const normalizedPayload: CaptureTaskPayload = {
    sourceUrl: validateSourceUrl(payload.sourceUrl, payload.sourcePlatform),
    sourcePlatform: payload.sourcePlatform
  }
  const queued = await enqueueCaptureTask(normalizedPayload, runtime)
  const processed = await processCaptureQueue(runtime, queued.id)
  if (processed) {
    return processed
  }

  const terminalTask = await waitForTaskTerminalState(runtime.taskQueue, queued.id)
  if (terminalTask.status === 'succeeded') {
    const persistedResult = await resolvePersistedCaptureResultByTaskId(runtime.db, queued.id)
    if (!persistedResult) {
      throw new Error(`Capture task succeeded but result lookup failed: ${queued.id}`)
    }
    return {
      taskId: queued.id,
      sourceProductId: persistedResult.sourceProductId,
      productId: persistedResult.productId,
      snapshotPath: persistedResult.snapshotPath,
      downloadedImagePaths: persistedResult.downloadedImagePaths,
      sourcePlatform: persistedResult.sourcePlatform,
      sourceUrl: persistedResult.sourceUrl,
      title: persistedResult.title
    }
  }

  throw new Error(terminalTask.lastError ?? `Capture task did not complete successfully: ${queued.id}`)
}

interface CaptureHistoryRawPayload {
  sourcePlatform?: SourcePlatform
  sourceUrl?: string
  downloadedImagePaths?: string[]
}

function parseCaptureHistoryRawPayload(rawPayload: string): CaptureHistoryRawPayload {
  try {
    const parsed = JSON.parse(rawPayload) as unknown
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as CaptureHistoryRawPayload
    }
  } catch {
    // Keep history rendering resilient for malformed snapshots.
  }
  return {}
}

export async function listCaptureHistory(db: AppDatabase): Promise<CaptureHistoryRecord[]> {
  const rows = await db
    .select({
      sourceProductId: sourceProducts.id,
      sourceExternalId: sourceProducts.sourceProductId,
      title: sourceProducts.title,
      capturedAt: sourceProducts.capturedAt,
      rawPayload: sourceProducts.rawPayload,
      productId: products.id
    })
    .from(sourceProducts)
    .leftJoin(products, eq(products.sourceProductId, sourceProducts.id))
    .orderBy(desc(sourceProducts.id))

  const sourceIds = rows.map((row) => row.sourceProductId)
  const snapshotsBySourceId = new Map<number, string>()
  if (sourceIds.length > 0) {
    const snapshotRows = await db
      .select({
        sourceProductId: sourceSnapshots.sourceProductId,
        snapshotPath: sourceSnapshots.snapshotPath
      })
      .from(sourceSnapshots)
      .where(inArray(sourceSnapshots.sourceProductId, sourceIds))
      .orderBy(desc(sourceSnapshots.id))
    for (const row of snapshotRows) {
      if (!snapshotsBySourceId.has(row.sourceProductId)) {
        snapshotsBySourceId.set(row.sourceProductId, row.snapshotPath)
      }
    }
  }

  const records: CaptureHistoryRecord[] = []
  for (const row of rows) {
    const payload = parseCaptureHistoryRawPayload(row.rawPayload)
    records.push({
      sourceProductId: row.sourceProductId,
      sourceExternalId: row.sourceExternalId,
      productId: row.productId ?? null,
      sourcePlatform: payload.sourcePlatform ?? null,
      sourceUrl: payload.sourceUrl ?? null,
      title: row.title,
      capturedAt: row.capturedAt,
      snapshotPath: snapshotsBySourceId.get(row.sourceProductId) ?? null,
      downloadedImagePaths: Array.isArray(payload.downloadedImagePaths)
        ? payload.downloadedImagePaths.filter(
            (value): value is string => typeof value === 'string' && value.trim().length > 0
          )
        : []
    })
  }

  return records
}
