import type { StorePlatform } from './stores'

export const PUBLISH_IPC_CHANNELS = {
  list: 'publish:list',
  detail: 'publish:detail',
  create: 'publish:create',
  retry: 'publish:retry'
} as const

export type PublishBusinessStatus = 'ready' | 'publishing' | 'reviewing' | 'published' | 'failed'
export type PublishTaskStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'paused'
export type PrecheckLevel = 'green' | 'yellow' | 'red' | 'unknown'
export type PublishAttemptResult = 'success' | 'retryable_failure' | 'fatal_failure'

export interface PublishAttemptRecord {
  attemptNumber: number
  cycleNumber?: number
  result: PublishAttemptResult
  errorMessage: string | null
  at: string
  backoffMs?: number
}

export interface PublishReceiptRecord {
  targetProductId: string
  raw?: Record<string, unknown>
}

export interface PublishListItem {
  id: string
  productId: string
  productTitle: string
  storeId: string
  storeName: string
  platform: StorePlatform
  publishStatus: PublishBusinessStatus
  taskStatus: PublishTaskStatus
  currentStep: string
  remainingRetries: number
  errorSummary: string | null
  targetProductId: string | null
  updatedAt: string
  precheckLevel: PrecheckLevel
}

export interface PublishDetailRecord extends PublishListItem {
  payloadSnapshot: Record<string, unknown>
  platformReceipt: PublishReceiptRecord | null
  nextSuggestions: string[]
  attempts: PublishAttemptRecord[]
}

export interface CreatePublishRecordPayload {
  productId: string
  storeId: string
  manualConfirmYellow?: boolean
}

export interface PublishRecordIdPayload {
  publishRecordId: string
}

export interface PublishBridgeApi {
  listPublishRecords(): Promise<PublishListItem[]>
  getPublishDetail(publishRecordId: string): Promise<PublishDetailRecord>
  createPublishRecord(payload: CreatePublishRecordPayload): Promise<PublishDetailRecord>
  retryPublishRecord(publishRecordId: string): Promise<PublishDetailRecord>
}
