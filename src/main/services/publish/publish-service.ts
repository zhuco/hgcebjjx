import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import type { AppDatabase } from '../../db/client'
import { productAttributes, products, publishProducts, publishTasks, stores } from '../../db/schema'
import type {
  CreatePublishRecordPayload,
  PrecheckLevel,
  PublishAttemptRecord,
  PublishAttemptResult,
  PublishBusinessStatus,
  PublishDetailRecord,
  PublishListItem
} from '../../ipc/contracts/publish'
import type { StorePlatform } from '../../ipc/contracts/stores'
import { createDouyinPublishService } from '../../platform/targets/douyin/douyin-publish-service'
import { createPddPublishService, type TargetPublishService } from '../../platform/targets/pdd/pdd-publish-service'
import type { TaskQueue } from '../../tasks/queue'

const MAX_RETRIES = 2

interface PublishPayloadSnapshot {
  snapshot: {
    title: string
    brand: string | null
    targetCategoryId: string | null
  }
  precheck: {
    raw: string
    level: PrecheckLevel
  }
  attempts: PublishAttemptRecord[]
  receipt: { targetProductId: string; raw?: Record<string, unknown> } | null
  nextSuggestions: string[]
  errorSummary: string | null
  currentStep: string
  manualConfirmYellow: boolean
  currentCycle: number
}

export interface PublishExecutionResult {
  publishStatus: PublishBusinessStatus
  attempts: PublishAttemptRecord[]
  platformReceipt: { targetProductId: string; raw?: Record<string, unknown> } | null
}

export interface PublishServiceDependencies {
  sleep?: (ms: number) => Promise<void>
  publishServices?: Partial<Record<StorePlatform, TargetPublishService>>
}

interface ExecutionTaskOptions {
  taskId: string
  skipStart?: boolean
}

interface ExecutePublishRecordOptions extends PublishServiceDependencies {
  taskQueue: TaskQueue
  executionTask?: ExecutionTaskOptions
}

function parseNumericId(value: string, field: string): number {
  if (!/^[1-9]\d*$/.test(value)) {
    throw new Error(`Invalid ${field}: ${value}`)
  }

  return Number(value)
}

function parsePrecheckLevel(precheckStatus: string | null): PrecheckLevel {
  if (!precheckStatus) {
    return 'unknown'
  }

  const normalized = precheckStatus.trim().toLowerCase()
  if (normalized.startsWith('green')) {
    return 'green'
  }
  if (normalized.startsWith('yellow')) {
    return 'yellow'
  }
  if (normalized.startsWith('red')) {
    return 'red'
  }

  return 'unknown'
}

function createEmptyPayload(): PublishPayloadSnapshot {
  return {
    snapshot: {
      title: '',
      brand: null,
      targetCategoryId: null
    },
    precheck: {
      raw: '',
      level: 'unknown'
    },
    attempts: [],
    receipt: null,
    nextSuggestions: [],
    errorSummary: null,
    currentStep: '等待发布',
    manualConfirmYellow: false,
    currentCycle: 1
  }
}

function safeParsePayload(payload: string): PublishPayloadSnapshot {
  try {
    return JSON.parse(payload) as PublishPayloadSnapshot
  } catch {
    return createEmptyPayload()
  }
}

function toPayloadString(payload: PublishPayloadSnapshot): string {
  return JSON.stringify(payload)
}

function getTimestamp(): string {
  return new Date().toISOString()
}

function getBackoffMs(attemptNumber: number): number {
  return 100 * 2 ** (attemptNumber - 1)
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function getAttemptsForCycle(payload: PublishPayloadSnapshot, cycleNumber = payload.currentCycle): PublishAttemptRecord[] {
  return payload.attempts.filter((attempt) => (attempt.cycleNumber ?? 1) === cycleNumber)
}

function nextSuggestionsForResult(result: PublishAttemptResult, suggestion: string | null): string[] {
  if (result === 'success') {
    return ['已发布成功，可继续做平台抽检']
  }

  if (suggestion) {
    return [suggestion]
  }

  return ['检查平台返回信息后重新发布']
}

function buildPublishServices(dependencies?: PublishServiceDependencies): Record<StorePlatform, TargetPublishService> {
  return {
    pdd: dependencies?.publishServices?.pdd ?? createPddPublishService(),
    douyin: dependencies?.publishServices?.douyin ?? createDouyinPublishService()
  }
}

function toErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message
  }

  if (typeof error === 'string' && error.trim()) {
    return error
  }

  return '发布任务执行失败'
}

function applyUnexpectedFailure(payload: PublishPayloadSnapshot, error: unknown) {
  const message = toErrorMessage(error)
  payload.errorSummary = message
  payload.currentStep = '发布失败'
  payload.nextSuggestions = ['检查店铺配置、平台限流和网络状态后重新发布']
  return message
}

async function updatePublishProduct(
  db: AppDatabase,
  publishProductId: number,
  status: PublishBusinessStatus,
  payload: PublishPayloadSnapshot
) {
  await db
    .update(publishProducts)
    .set({
      status,
      payload: toPayloadString(payload)
    })
    .where(eq(publishProducts.id, publishProductId))
}

async function markTaskFailedSafely(taskQueue: TaskQueue, taskId: string, errorMessage: string) {
  try {
    await taskQueue.markFailed(taskId, errorMessage)
  } catch {
    // 兜底路径不再向外放大队列状态写入失败，避免掩盖原始错误。
  }
}

async function acquireExecutionTask(
  taskQueue: TaskQueue,
  publishRecordId: string,
  executionTask?: ExecutionTaskOptions
): Promise<{ id: string }> {
  if (executionTask?.taskId) {
    if (executionTask.skipStart) {
      return { id: executionTask.taskId }
    }

    const started = await taskQueue.startById(executionTask.taskId)
    if (!started) {
      throw new Error(`无法启动发布任务：${executionTask.taskId}`)
    }

    return { id: started.id }
  }

  const task = await taskQueue.enqueue({
    type: 'publish',
    entityId: publishRecordId
  })
  const started = await taskQueue.startById(task.id)
  if (!started) {
    throw new Error(`无法启动发布任务：${task.id}`)
  }

  return { id: started.id }
}

export function nextPublishStatus(
  currentStatus: PublishBusinessStatus,
  action: 'start' | 'review' | 'succeed' | 'fail'
): PublishBusinessStatus {
  if (action === 'start' && currentStatus === 'ready') {
    return 'publishing'
  }

  if (action === 'review' && currentStatus === 'publishing') {
    return 'reviewing'
  }

  if (action === 'succeed' && (currentStatus === 'publishing' || currentStatus === 'reviewing')) {
    return 'published'
  }

  if (action === 'fail' && (currentStatus === 'ready' || currentStatus === 'publishing' || currentStatus === 'reviewing')) {
    return 'failed'
  }

  return currentStatus
}

async function requirePublishableProduct(db: AppDatabase, payload: CreatePublishRecordPayload) {
  const productId = parseNumericId(payload.productId, 'productId')
  const storeId = parseNumericId(payload.storeId, 'storeId')

  const productRows = await db
    .select({
      productId: products.id,
      title: products.title,
      storeId: stores.id,
      storeName: stores.name,
      platform: stores.platform
    })
    .from(products)
    .innerJoin(stores, eq(stores.id, storeId))
    .where(eq(products.id, productId))
    .limit(1)

  const target = productRows.at(0)
  if (!target) {
    throw new Error('商品或店铺不存在')
  }

  const attributeRows = await db
    .select({
      key: productAttributes.attributeKey,
      value: productAttributes.attributeValue
    })
    .from(productAttributes)
    .where(
      and(
        eq(productAttributes.productId, productId),
        inArray(productAttributes.attributeKey, ['precheckStatus', 'brand', 'targetCategoryId'])
      )
    )

  const attributeMap = new Map(attributeRows.map((row) => [row.key, row.value]))
  const precheckStatus = attributeMap.get('precheckStatus') ?? ''
  const precheckLevel = parsePrecheckLevel(precheckStatus)

  if (precheckLevel === 'yellow' && !payload.manualConfirmYellow) {
    throw new Error(`yellow product requires manual confirmation: ${payload.productId}`)
  }

  if (precheckLevel !== 'green' && precheckLevel !== 'yellow') {
    throw new Error(`Product ${payload.productId} is not publishable with precheck level ${precheckLevel}`)
  }

  return {
    productId,
    storeId,
    title: target.title,
    storeName: target.storeName,
    platform: target.platform as StorePlatform,
    brand: attributeMap.get('brand') ?? null,
    targetCategoryId: attributeMap.get('targetCategoryId') ?? null,
    precheckStatus,
    precheckLevel
  }
}

async function getLatestTask(db: AppDatabase, publishRecordId: string) {
  const rows = await db
    .select()
    .from(publishTasks)
    .where(and(eq(publishTasks.taskType, 'publish'), eq(publishTasks.entityId, publishRecordId)))
    .orderBy(desc(sql`rowid`))
    .limit(1)

  return rows.at(0) ?? null
}

async function getPublishRowById(db: AppDatabase, publishRecordId: string) {
  const id = parseNumericId(publishRecordId, 'publishRecordId')
  const rows = await db
    .select({
      id: publishProducts.id,
      productId: publishProducts.productId,
      storeId: publishProducts.storeId,
      payload: publishProducts.payload,
      status: publishProducts.status,
      createdAt: publishProducts.createdAt,
      productTitle: products.title,
      storeName: stores.name,
      platform: stores.platform
    })
    .from(publishProducts)
    .innerJoin(products, eq(products.id, publishProducts.productId))
    .innerJoin(stores, eq(stores.id, publishProducts.storeId))
    .where(eq(publishProducts.id, id))
    .limit(1)

  return rows.at(0) ?? null
}

function toListItem(
  row: NonNullable<Awaited<ReturnType<typeof getPublishRowById>>>,
  latestTask: Awaited<ReturnType<typeof getLatestTask>>
): PublishListItem {
  const payload = safeParsePayload(row.payload)

  return {
    id: String(row.id),
    productId: String(row.productId),
    productTitle: row.productTitle,
    storeId: String(row.storeId),
    storeName: row.storeName,
    platform: row.platform as StorePlatform,
    publishStatus: row.status as PublishBusinessStatus,
    taskStatus: (latestTask?.status ?? 'queued') as PublishListItem['taskStatus'],
    currentStep: payload.currentStep,
    remainingRetries: Math.max(0, MAX_RETRIES - getAttemptsForCycle(payload).length),
    errorSummary: payload.errorSummary,
    targetProductId: payload.receipt?.targetProductId ?? null,
    updatedAt: latestTask?.updatedAt ?? row.createdAt,
    precheckLevel: payload.precheck.level
  }
}

export async function executePublishRecord(
  db: AppDatabase,
  publishRecordId: string,
  options: ExecutePublishRecordOptions
): Promise<PublishExecutionResult> {
  const row = await getPublishRowById(db, publishRecordId)
  if (!row) {
    throw new Error(`Publish record not found: ${publishRecordId}`)
  }

  const payload = safeParsePayload(row.payload)
  const task = await acquireExecutionTask(options.taskQueue, publishRecordId, options.executionTask)
  const sleep = options.sleep ?? defaultSleep
  const publishService = buildPublishServices(options)[row.platform as StorePlatform]

  try {
    payload.currentStep = '提交平台'
    payload.errorSummary = null
    payload.nextSuggestions = []
    await updatePublishProduct(db, row.id, 'publishing', payload)

    const attemptsInCurrentCycle = getAttemptsForCycle(payload)

    for (let attemptNumber = attemptsInCurrentCycle.length + 1; attemptNumber <= MAX_RETRIES; attemptNumber += 1) {
      const result = await publishService.publish(
        {
          publishRecordId,
          productId: String(row.productId),
          storeId: String(row.storeId),
          title: payload.snapshot.title,
          brand: payload.snapshot.brand,
          targetCategoryId: payload.snapshot.targetCategoryId
        },
        {
          attemptNumber,
          cycleNumber: payload.currentCycle
        }
      )

      const attempt: PublishAttemptRecord = {
        attemptNumber,
        cycleNumber: payload.currentCycle,
        result: result.kind as PublishAttemptResult,
        errorMessage: result.kind === 'success' ? null : result.errorMessage,
        at: getTimestamp(),
        backoffMs: result.kind === 'retryable_failure' ? getBackoffMs(attemptNumber) : undefined
      }
      payload.attempts.push(attempt)
      payload.currentStep = result.step ?? '提交平台'

      if (result.kind === 'success') {
        payload.receipt = result.receipt
        payload.errorSummary = null
        payload.nextSuggestions = nextSuggestionsForResult('success', null)
        payload.currentStep = '发布完成'

        await updatePublishProduct(db, row.id, 'published', payload)
        await options.taskQueue.markSucceeded(task.id)

        return {
          publishStatus: 'published',
          attempts: payload.attempts,
          platformReceipt: payload.receipt
        }
      }

      payload.errorSummary = result.errorMessage
      payload.nextSuggestions = nextSuggestionsForResult(result.kind as PublishAttemptResult, result.suggestion)

      if (result.kind === 'retryable_failure' && attemptNumber < MAX_RETRIES) {
        payload.currentStep = '等待重试'
        await updatePublishProduct(db, row.id, 'publishing', payload)
        await sleep(getBackoffMs(attemptNumber))
        payload.currentStep = '提交平台'
        continue
      }

      payload.currentStep = '发布失败'
      await updatePublishProduct(db, row.id, 'failed', payload)
      await options.taskQueue.markFailed(task.id, result.errorMessage)

      return {
        publishStatus: 'failed',
        attempts: payload.attempts,
        platformReceipt: payload.receipt
      }
    }
  } catch (error) {
    const errorMessage = applyUnexpectedFailure(payload, error)

    try {
      await updatePublishProduct(db, row.id, 'failed', payload)
    } catch {
      // 数据库已在异常路径中失败，这里只做最佳努力，不阻断后续队列收尾。
    }

    await markTaskFailedSafely(options.taskQueue, task.id, errorMessage)

    return {
      publishStatus: 'failed',
      attempts: payload.attempts,
      platformReceipt: payload.receipt
    }
  }

  const errorMessage = applyUnexpectedFailure(payload, new Error(`Unexpected publish state for record ${publishRecordId}`))
  await markTaskFailedSafely(options.taskQueue, task.id, errorMessage)
  await updatePublishProduct(db, row.id, 'failed', payload)

  return {
    publishStatus: 'failed',
    attempts: payload.attempts,
    platformReceipt: payload.receipt
  }
}

export async function createPublishRecord(
  db: AppDatabase,
  payload: CreatePublishRecordPayload,
  options: ExecutePublishRecordOptions
): Promise<PublishDetailRecord> {
  const product = await requirePublishableProduct(db, payload)
  const initialPayload: PublishPayloadSnapshot = {
    snapshot: {
      title: product.title,
      brand: product.brand,
      targetCategoryId: product.targetCategoryId
    },
    precheck: {
      raw: product.precheckStatus,
      level: product.precheckLevel
    },
    attempts: [],
    receipt: null,
    nextSuggestions: [],
    errorSummary: null,
    currentStep: '等待发布',
    manualConfirmYellow: payload.manualConfirmYellow === true,
    currentCycle: 1
  }

  const insertedRows = await db
    .insert(publishProducts)
    .values({
      productId: product.productId,
      storeId: product.storeId,
      payload: toPayloadString(initialPayload),
      status: 'ready'
    })
    .returning()
  const inserted = insertedRows.at(0)
  if (!inserted) {
    throw new Error('Failed to create publish record')
  }

  await executePublishRecord(db, String(inserted.id), options)
  return getPublishDetailById(db, String(inserted.id))
}

export async function listPublishRecords(db: AppDatabase): Promise<PublishListItem[]> {
  const rows = await db
    .select({
      id: publishProducts.id,
      productId: publishProducts.productId,
      storeId: publishProducts.storeId,
      payload: publishProducts.payload,
      status: publishProducts.status,
      createdAt: publishProducts.createdAt,
      productTitle: products.title,
      storeName: stores.name,
      platform: stores.platform
    })
    .from(publishProducts)
    .innerJoin(products, eq(products.id, publishProducts.productId))
    .innerJoin(stores, eq(stores.id, publishProducts.storeId))
    .orderBy(desc(publishProducts.id))

  return Promise.all(
    rows.map(async (row) => {
      const latestTask = await getLatestTask(db, String(row.id))
      return toListItem(row, latestTask)
    })
  )
}

export async function getPublishDetailById(db: AppDatabase, publishRecordId: string): Promise<PublishDetailRecord> {
  const row = await getPublishRowById(db, publishRecordId)
  if (!row) {
    throw new Error(`Publish record not found: ${publishRecordId}`)
  }

  const latestTask = await getLatestTask(db, publishRecordId)
  const listItem = toListItem(row, latestTask)
  const payload = safeParsePayload(row.payload)

  return {
    ...listItem,
    payloadSnapshot: payload.snapshot,
    platformReceipt: payload.receipt,
    nextSuggestions: payload.nextSuggestions,
    attempts: payload.attempts
  }
}

export async function retryPublishRecord(
  db: AppDatabase,
  payload: { publishRecordId: string },
  options: ExecutePublishRecordOptions
): Promise<PublishDetailRecord> {
  const row = await getPublishRowById(db, payload.publishRecordId)
  if (!row) {
    throw new Error(`Publish record not found: ${payload.publishRecordId}`)
  }

  if (row.status !== 'failed') {
    throw new Error(`Only failed publish records can be retried: ${payload.publishRecordId}`)
  }

  const currentPayload = safeParsePayload(row.payload)
  currentPayload.currentCycle += 1
  currentPayload.errorSummary = null
  currentPayload.nextSuggestions = []
  currentPayload.currentStep = '等待发布'

  const updatedRows = await db
    .update(publishProducts)
    .set({
      status: 'ready',
      payload: toPayloadString(currentPayload)
    })
    .where(and(eq(publishProducts.id, row.id), eq(publishProducts.status, 'failed')))
    .returning()

  const updated = updatedRows.at(0)
  if (!updated) {
    throw new Error(`Publish record is no longer retryable: ${payload.publishRecordId}`)
  }

  await executePublishRecord(db, payload.publishRecordId, options)
  return getPublishDetailById(db, payload.publishRecordId)
}
