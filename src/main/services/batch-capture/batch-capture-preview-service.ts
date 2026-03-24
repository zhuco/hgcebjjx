import { randomUUID } from 'node:crypto'
import type {
  BatchCapturePreviewItem,
  BatchCapturePreviewSession,
  PreviewBatchCapturePayload
} from '../../ipc/contracts/capture'
import type { AppDatabase } from '../../db/client'
import { createDuplicateDetectionService, type DuplicateDetectionService } from './duplicate-detection-service'
import { inspectDetailSourceUrl } from './detail-url-identity'
import type { BatchCaptureSessionStore } from './batch-capture-session-store'

export interface BatchCapturePreviewService {
  preview(payload: PreviewBatchCapturePayload): Promise<BatchCapturePreviewSession>
}

export interface CreateBatchCapturePreviewServiceOptions {
  db: AppDatabase
  sessionStore: BatchCaptureSessionStore
  duplicateDetectionService?: DuplicateDetectionService
}

function summarizeSessionItems(items: BatchCapturePreviewItem[]) {
  const newCount = items.filter((item) => item.status === 'new').length
  const duplicateCount = items.filter((item) => item.status === 'duplicate').length
  const invalidCount = items.filter((item) => item.status === 'invalid').length

  return {
    totalCount: items.length,
    selectableCount: newCount + duplicateCount,
    selectedCount: items.filter((item) => item.selected).length,
    newCount,
    duplicateCount,
    invalidCount
  }
}

export function createBatchCapturePreviewService(
  options: CreateBatchCapturePreviewServiceOptions
): BatchCapturePreviewService {
  const duplicateDetectionService =
    options.duplicateDetectionService ?? createDuplicateDetectionService({ db: options.db })

  return {
    async preview(payload) {
      if (payload.mode !== 'manual') {
        throw new Error(`Batch capture mode is not implemented yet: ${payload.mode}`)
      }

      const rawLines = String(payload.manualUrlsText ?? '')
        .split(/\r?\n/g)
        .map((line) => line.trim())
        .filter((line) => line.length > 0)

      const seenRawLines = new Set<string>()
      const seenEntityKeys = new Set<string>()
      const items: BatchCapturePreviewItem[] = []

      for (const rawLine of rawLines) {
        if (seenRawLines.has(rawLine)) {
          continue
        }
        seenRawLines.add(rawLine)

        try {
          const inspected = inspectDetailSourceUrl({
            sourceUrl: rawLine,
            sourcePlatform: payload.sourcePlatform
          })
          const entityKey = `${inspected.sourcePlatform}:${inspected.sourceExternalId}`
          if (seenEntityKeys.has(entityKey)) {
            continue
          }

          seenEntityKeys.add(entityKey)
          const duplicateHit = await duplicateDetectionService.findDuplicate({
            sourcePlatform: inspected.sourcePlatform,
            sourceExternalId: inspected.sourceExternalId
          })

          items.push({
            itemId: `item-${items.length + 1}`,
            mode: 'manual',
            sourcePlatform: inspected.sourcePlatform,
            sourceExternalId: inspected.sourceExternalId,
            sourceUrl: inspected.sourceUrl,
            status: duplicateHit ? 'duplicate' : 'new',
            duplicateProductId: duplicateHit?.productId,
            duplicateSourceProductRowId: duplicateHit?.sourceProductRowId,
            selected: false
          })
        } catch (error) {
          items.push({
            itemId: `item-${items.length + 1}`,
            mode: 'manual',
            sourceUrl: rawLine,
            status: 'invalid',
            message: (error as Error).message,
            selected: false
          })
        }
      }

      const now = new Date().toISOString()
      const session: BatchCapturePreviewSession = {
        sessionId: randomUUID(),
        mode: 'manual',
        status: 'parsed',
        sourcePlatform: payload.sourcePlatform,
        createdAt: now,
        parsedAt: now,
        duplicatePolicy: 'skip',
        ...summarizeSessionItems(items),
        items
      }

      return options.sessionStore.save(session)
    }
  }
}
