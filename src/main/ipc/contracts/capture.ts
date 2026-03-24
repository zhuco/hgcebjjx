import type { SourcePlatform } from '../../platform/sources/base-source-adapter'

export const CAPTURE_IPC_CHANNELS = {
  submit: 'capture:submit',
  listHistory: 'capture:list-history'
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

export interface CaptureBridgeApi {
  submitCapture(payload: SubmitCapturePayload): Promise<SubmitCaptureResult>
  listCaptureHistory(): Promise<ListCaptureHistoryResult>
}
