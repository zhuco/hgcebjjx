import type { SourcePlatform } from '../../platform/sources/base-source-adapter'

export const CAPTURE_IPC_CHANNELS = {
  submit: 'capture:submit',
  listHistory: 'capture:list-history',
  previewBatch: 'capture:preview-batch',
  submitBatch: 'capture:submit-batch'
} as const

export interface SubmitCapturePayload {
  sourceUrl: string
  sourcePlatform?: SourcePlatform
}

export interface SubmitCaptureResult {
  taskId: string
  sourceProductId: number
  productId: number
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

export type ListCaptureHistoryResult = CaptureHistoryRecord[]

export type BatchCaptureSourceMode = 'listing' | 'manual'

export type BatchCaptureSessionStatus =
  | 'idle'
  | 'parsing'
  | 'parsed'
  | 'submitting'
  | 'submitted'
  | 'failed'

export type BatchCaptureDuplicatePolicy = 'skip' | 'overwrite'

export type BatchCaptureItemStatus = 'new' | 'duplicate' | 'invalid'

export interface BatchCapturePreviewItem {
  itemId: string
  mode: BatchCaptureSourceMode
  sourcePlatform?: SourcePlatform
  sourceExternalId?: string
  sourceUrl: string
  title?: string
  status: BatchCaptureItemStatus
  duplicateProductId?: number
  duplicateSourceProductRowId?: number
  message?: string
  selected: boolean
}

export interface BatchCapturePreviewSession {
  sessionId: string
  mode: BatchCaptureSourceMode
  status: BatchCaptureSessionStatus
  sourcePlatform?: SourcePlatform
  createdAt: string
  parsedAt?: string
  submittedAt?: string
  duplicatePolicy: BatchCaptureDuplicatePolicy
  totalCount: number
  selectableCount: number
  selectedCount: number
  newCount: number
  duplicateCount: number
  invalidCount: number
  queuedCount?: number
  skippedCount?: number
  failedCount?: number
  items: BatchCapturePreviewItem[]
}

export interface PreviewBatchCapturePayload {
  mode: BatchCaptureSourceMode
  listingUrl?: string
  manualUrlsText?: string
  sourcePlatform?: SourcePlatform
  pageLimit?: number
}

export interface SubmitBatchCapturePayload {
  sessionId: string
  duplicatePolicy: BatchCaptureDuplicatePolicy
  selectedItemIds: string[]
}

export interface BatchCaptureSubmitResult {
  sessionId: string
  queuedCount: number
  skippedCount: number
  failedCount: number
  taskIds: string[]
  failedItems: Array<{
    itemId: string
    message: string
  }>
}

export interface CaptureBridgeApi {
  submitCapture(payload: SubmitCapturePayload): Promise<SubmitCaptureResult>
  listCaptureHistory(): Promise<ListCaptureHistoryResult>
  previewBatchCapture(payload: PreviewBatchCapturePayload): Promise<BatchCapturePreviewSession>
  submitBatchCapture(payload: SubmitBatchCapturePayload): Promise<BatchCaptureSubmitResult>
}
