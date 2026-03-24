import { randomUUID } from 'node:crypto'
import type {
  BatchCapturePreviewItem,
  BatchCapturePreviewSession,
  PreviewBatchCapturePayload
} from '../../ipc/contracts/capture'
import type { AppDatabase } from '../../db/client'
import { createA1688ListingDiscoveryService } from '../../platform/sources/1688/a1688-listing-discovery-service'
import { createDouyinListingDiscoveryService } from '../../platform/sources/douyin/douyin-listing-discovery-service'
import type { SourcePlatform } from '../../platform/sources/base-source-adapter'
import type {
  DiscoveredListingItem,
  SourceListingDiscoveryService
} from '../../platform/sources/listing/base-listing-discovery-adapter'
import { createPddListingDiscoveryService } from '../../platform/sources/pdd/pdd-listing-discovery-service'
import { createTaobaoListingDiscoveryService } from '../../platform/sources/taobao/taobao-listing-discovery-service'
import { createDuplicateDetectionService, type DuplicateDetectionService } from './duplicate-detection-service'
import { detectSourcePlatformFromDetailUrl, inspectDetailSourceUrl } from './detail-url-identity'
import type { BatchCaptureSessionStore } from './batch-capture-session-store'

export interface BatchCapturePreviewService {
  preview(payload: PreviewBatchCapturePayload): Promise<BatchCapturePreviewSession>
}

export interface CreateBatchCapturePreviewServiceOptions {
  db: AppDatabase
  sessionStore: BatchCaptureSessionStore
  duplicateDetectionService?: DuplicateDetectionService
  listingDiscoveryServices?: Partial<Record<SourcePlatform, SourceListingDiscoveryService>>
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
  const listingDiscoveryServices: Record<SourcePlatform, SourceListingDiscoveryService> = {
    taobao: options.listingDiscoveryServices?.taobao ?? createTaobaoListingDiscoveryService(),
    pdd: options.listingDiscoveryServices?.pdd ?? createPddListingDiscoveryService(),
    '1688': options.listingDiscoveryServices?.['1688'] ?? createA1688ListingDiscoveryService(),
    douyin: options.listingDiscoveryServices?.douyin ?? createDouyinListingDiscoveryService()
  }

  async function buildPreviewItemsFromCandidates(input: {
    mode: 'manual' | 'listing'
    sourcePlatform?: SourcePlatform
    candidates: Array<{
      sourceUrl: string
      title?: string
    }>
  }): Promise<BatchCapturePreviewItem[]> {
    const seenEntityKeys = new Set<string>()
    const items: BatchCapturePreviewItem[] = []

    for (const candidate of input.candidates) {
      try {
        const inspected = inspectDetailSourceUrl({
          sourceUrl: candidate.sourceUrl,
          sourcePlatform: input.sourcePlatform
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
          mode: input.mode,
          sourcePlatform: inspected.sourcePlatform,
          sourceExternalId: inspected.sourceExternalId,
          sourceUrl: inspected.sourceUrl,
          title: candidate.title,
          status: duplicateHit ? 'duplicate' : 'new',
          duplicateProductId: duplicateHit?.productId,
          duplicateSourceProductRowId: duplicateHit?.sourceProductRowId,
          selected: false
        })
      } catch (error) {
        items.push({
          itemId: `item-${items.length + 1}`,
          mode: input.mode,
          sourceUrl: candidate.sourceUrl,
          title: candidate.title,
          status: 'invalid',
          message: (error as Error).message,
          selected: false
        })
      }
    }

    return items
  }

  async function previewManual(payload: PreviewBatchCapturePayload): Promise<BatchCapturePreviewSession> {
    const rawLines = String(payload.manualUrlsText ?? '')
      .split(/\r?\n/g)
      .map((line) => line.trim())
      .filter((line) => line.length > 0)

    const seenRawLines = new Set<string>()
    const candidates = rawLines.flatMap((rawLine) => {
      if (seenRawLines.has(rawLine)) {
        return []
      }

      seenRawLines.add(rawLine)
      return [{ sourceUrl: rawLine }]
    })

    const items = await buildPreviewItemsFromCandidates({
      mode: 'manual',
      sourcePlatform: payload.sourcePlatform,
      candidates
    })

    const now = new Date().toISOString()
    return {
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
  }

  function resolveListingSourcePlatform(payload: PreviewBatchCapturePayload): SourcePlatform {
    if (typeof payload.listingUrl !== 'string' || !payload.listingUrl.trim()) {
      throw new Error('listingUrl is required for listing preview')
    }

    const detectedPlatform = detectSourcePlatformFromDetailUrl(payload.listingUrl.trim())
    if (payload.sourcePlatform && payload.sourcePlatform !== detectedPlatform) {
      throw new Error(
        `Provided sourcePlatform "${payload.sourcePlatform}" does not match source URL host for "${payload.listingUrl.trim()}"`
      )
    }

    return payload.sourcePlatform ?? detectedPlatform
  }

  async function previewListing(payload: PreviewBatchCapturePayload): Promise<BatchCapturePreviewSession> {
    if (typeof payload.listingUrl !== 'string' || !payload.listingUrl.trim()) {
      throw new Error('listingUrl is required for listing preview')
    }

    const sourcePlatform = resolveListingSourcePlatform(payload)
    const discoveryService = listingDiscoveryServices[sourcePlatform]
    if (!discoveryService) {
      throw new Error(`No listing discovery service registered for ${sourcePlatform}`)
    }

    const discoveredItems = await discoveryService.discover({
      listingUrl: payload.listingUrl.trim(),
      pageLimit: payload.pageLimit ?? 1
    })

    const items = await buildPreviewItemsFromCandidates({
      mode: 'listing',
      sourcePlatform,
      candidates: discoveredItems.map((item: DiscoveredListingItem) => ({
        sourceUrl: item.sourceUrl,
        title: item.title
      }))
    })

    const now = new Date().toISOString()
    return {
      sessionId: randomUUID(),
      mode: 'listing',
      status: 'parsed',
      sourcePlatform,
      createdAt: now,
      parsedAt: now,
      duplicatePolicy: 'skip',
      ...summarizeSessionItems(items),
      items
    }
  }

  return {
    async preview(payload) {
      let session: BatchCapturePreviewSession
      if (payload.mode === 'manual') {
        session = await previewManual(payload)
      } else if (payload.mode === 'listing') {
        session = await previewListing(payload)
      } else {
        throw new Error(`Unsupported batch capture mode: ${String(payload.mode)}`)
      }

      return options.sessionStore.save(session)
    }
  }
}
