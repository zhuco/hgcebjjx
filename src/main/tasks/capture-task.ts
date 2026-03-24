import { desc, eq } from 'drizzle-orm'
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

export interface CaptureTaskPayload {
  sourceUrl: string
  sourcePlatform?: SourcePlatform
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
    return {
      sourceUrl: payload.sourceUrl.trim(),
      sourcePlatform: payload.sourcePlatform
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
  const ingestionResult = await ingestCapturedProduct(capturedProduct, {
    db: runtime.db,
    paths: runtime.paths
  })

  return {
    ...ingestionResult,
    taskId,
    sourcePlatform,
    sourceUrl: payload.sourceUrl,
    title: capturedProduct.title
  }
}

export async function enqueueCaptureTask(payload: CaptureTaskPayload, runtime: CaptureTaskRuntime) {
  return runtime.taskQueue.enqueue({
    type: CAPTURE_TASK_TYPE,
    entityId: serializeCaptureTaskEntity(payload)
  })
}

export async function processCaptureQueue(
  runtime: CaptureTaskRuntime,
  targetTaskId?: string
): Promise<CaptureTaskExecutionResult | null> {
  let resolvedTarget: CaptureTaskExecutionResult | null = null

  for (;;) {
    const task = await runtime.taskQueue.startNext()
    if (!task) {
      break
    }

    if (task.type !== CAPTURE_TASK_TYPE) {
      await runtime.taskQueue.markFailed(task.id, `No capture worker for task type: ${task.type}`)
      continue
    }

    try {
      const payload = parseCaptureTaskEntity(task.entityId)
      const processed = await runOneCaptureTask(task.id, payload, runtime)
      await runtime.taskQueue.markSucceeded(task.id)
      if (!targetTaskId || processed.taskId === targetTaskId) {
        resolvedTarget = processed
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

export async function captureFromSourceUrl(
  payload: CaptureTaskPayload,
  runtime: CaptureTaskRuntime
): Promise<CaptureTaskExecutionResult> {
  const queued = await enqueueCaptureTask(payload, runtime)
  const processed = await processCaptureQueue(runtime, queued.id)
  if (!processed) {
    throw new Error(`Capture task queued but not processed: ${queued.id}`)
  }
  return processed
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

  const records: CaptureHistoryRecord[] = []
  for (const row of rows) {
    const payload = parseCaptureHistoryRawPayload(row.rawPayload)
    const snapshotRows = await db
      .select({
        snapshotPath: sourceSnapshots.snapshotPath
      })
      .from(sourceSnapshots)
      .where(eq(sourceSnapshots.sourceProductId, row.sourceProductId))
      .orderBy(desc(sourceSnapshots.id))
      .limit(1)

    records.push({
      sourceProductId: row.sourceProductId,
      sourceExternalId: row.sourceExternalId,
      productId: row.productId ?? null,
      sourcePlatform: payload.sourcePlatform ?? null,
      sourceUrl: payload.sourceUrl ?? null,
      title: row.title,
      capturedAt: row.capturedAt,
      snapshotPath: snapshotRows.at(0)?.snapshotPath ?? null,
      downloadedImagePaths: Array.isArray(payload.downloadedImagePaths)
        ? payload.downloadedImagePaths.filter(
            (value): value is string => typeof value === 'string' && value.trim().length > 0
          )
        : []
    })
  }

  return records
}
