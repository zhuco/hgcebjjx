import { useState } from 'react'
import type {
  BatchCaptureDuplicatePolicy,
  BatchCapturePreviewSession,
  BatchCaptureSourceMode,
  BatchCaptureSubmitResult
} from '../../../../../main/ipc/contracts/capture'
import type { SourcePlatform } from '../../../../../main/platform/sources/base-source-adapter'
import { getCaptureBridge } from '../bridge'

export interface BatchCaptureListingFormValues {
  listingUrl: string
  sourcePlatform?: SourcePlatform
  pageLimit: number
}

export interface BatchCaptureManualFormValues {
  manualUrlsText: string
}

export interface RecentBatchCaptureSummary extends BatchCaptureSubmitResult {
  mode: BatchCaptureSourceMode
  duplicatePolicy: BatchCaptureDuplicatePolicy
  submittedAt: string
}

function recalculateSession(session: BatchCapturePreviewSession): BatchCapturePreviewSession {
  const selectableItems = session.items.filter((item) => item.status !== 'invalid')
  const selectedCount = selectableItems.filter((item) => item.selected).length

  return {
    ...session,
    totalCount: session.items.length,
    selectableCount: selectableItems.length,
    selectedCount,
    newCount: session.items.filter((item) => item.status === 'new').length,
    duplicateCount: session.items.filter((item) => item.status === 'duplicate').length,
    invalidCount: session.items.filter((item) => item.status === 'invalid').length
  }
}

export function useBatchCaptureSession() {
  const [activeMode, setActiveMode] = useState<BatchCaptureSourceMode>('listing')
  const [session, setSession] = useState<BatchCapturePreviewSession | null>(null)
  const [recentSummary, setRecentSummary] = useState<RecentBatchCaptureSummary | null>(null)
  const [isParsing, setIsParsing] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function previewListing(values: BatchCaptureListingFormValues) {
    setIsParsing(true)
    try {
      const nextSession = await getCaptureBridge().previewBatchCapture({
        mode: 'listing',
        listingUrl: values.listingUrl,
        sourcePlatform: values.sourcePlatform,
        pageLimit: values.pageLimit
      })
      setActiveMode('listing')
      setSession(recalculateSession(nextSession))
      return nextSession
    } finally {
      setIsParsing(false)
    }
  }

  async function previewManual(values: BatchCaptureManualFormValues) {
    setIsParsing(true)
    try {
      const nextSession = await getCaptureBridge().previewBatchCapture({
        mode: 'manual',
        manualUrlsText: values.manualUrlsText
      })
      setActiveMode('manual')
      setSession(recalculateSession(nextSession))
      return nextSession
    } finally {
      setIsParsing(false)
    }
  }

  function updateSessionItems(updater: (current: BatchCapturePreviewSession) => BatchCapturePreviewSession) {
    setSession((current) => {
      if (!current) {
        return current
      }

      return recalculateSession(updater(current))
    })
  }

  function replaceSelectedItemIds(nextSelectedItemIds: string[]) {
    const selectedIdSet = new Set(nextSelectedItemIds)
    updateSessionItems((current) => ({
      ...current,
      items: current.items.map((item) => ({
        ...item,
        selected: item.status !== 'invalid' && selectedIdSet.has(item.itemId)
      }))
    }))
  }

  function selectAllSelectable() {
    updateSessionItems((current) => ({
      ...current,
      items: current.items.map((item) => ({
        ...item,
        selected: item.status !== 'invalid'
      }))
    }))
  }

  function clearSelection() {
    updateSessionItems((current) => ({
      ...current,
      items: current.items.map((item) => ({
        ...item,
        selected: false
      }))
    }))
  }

  function setDuplicatePolicy(duplicatePolicy: BatchCaptureDuplicatePolicy) {
    updateSessionItems((current) => ({
      ...current,
      duplicatePolicy
    }))
  }

  async function submitSelected(): Promise<BatchCaptureSubmitResult> {
    if (!session) {
      throw new Error('请先解析预览')
    }

    const selectedItemIds = session.items.filter((item) => item.selected).map((item) => item.itemId)
    if (selectedItemIds.length === 0) {
      throw new Error('请至少选择一条有效条目')
    }

    setIsSubmitting(true)
    try {
      const result = await getCaptureBridge().submitBatchCapture({
        sessionId: session.sessionId,
        duplicatePolicy: session.duplicatePolicy,
        selectedItemIds
      })
      const submittedAt = new Date().toISOString()

      setSession((current) => {
        if (!current) {
          return current
        }

        return recalculateSession({
          ...current,
          status: 'submitted',
          duplicatePolicy: session.duplicatePolicy,
          submittedAt,
          queuedCount: result.queuedCount,
          skippedCount: result.skippedCount,
          failedCount: result.failedCount
        })
      })
      setRecentSummary({
        ...result,
        mode: session.mode,
        duplicatePolicy: session.duplicatePolicy,
        submittedAt
      })

      return result
    } finally {
      setIsSubmitting(false)
    }
  }

  return {
    activeMode,
    setActiveMode,
    session,
    recentSummary,
    isParsing,
    isSubmitting,
    previewListing,
    previewManual,
    replaceSelectedItemIds,
    selectAllSelectable,
    clearSelection,
    setDuplicatePolicy,
    submitSelected
  }
}
