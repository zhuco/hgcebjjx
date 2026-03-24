import type {
  BatchCapturePreviewSession,
  BatchCaptureSubmitResult,
  SubmitBatchCapturePayload
} from '../../ipc/contracts/capture'
import { enqueueCaptureTask } from '../../tasks/capture-task'
import type { TaskQueue } from '../../tasks/queue'
import type { BatchCaptureSessionStore } from './batch-capture-session-store'

export interface BatchCaptureSubmitService {
  submit(payload: SubmitBatchCapturePayload): Promise<BatchCaptureSubmitResult>
}

export interface CreateBatchCaptureSubmitServiceOptions {
  sessionStore: BatchCaptureSessionStore
  taskQueue: TaskQueue
}

function requireSession(
  sessionStore: BatchCaptureSessionStore,
  sessionId: string
): BatchCapturePreviewSession {
  const session = sessionStore.get(sessionId)
  if (!session) {
    throw new Error(`Batch capture session not found: ${sessionId}`)
  }

  return session
}

export function createBatchCaptureSubmitService(
  options: CreateBatchCaptureSubmitServiceOptions
): BatchCaptureSubmitService {
  return {
    async submit(payload) {
      const session = requireSession(options.sessionStore, payload.sessionId)
      const selectedItemIdSet = new Set(payload.selectedItemIds)
      const selectedItems = session.items.filter((item) => selectedItemIdSet.has(item.itemId))

      if (selectedItems.length === 0) {
        throw new Error(`No selectable batch capture items found for session ${payload.sessionId}`)
      }

      let queuedCount = 0
      let skippedCount = 0
      let failedCount = 0
      const taskIds: string[] = []
      const failedItems: Array<{ itemId: string; message: string }> = []

      for (const item of selectedItems) {
        if (item.status === 'invalid') {
          failedCount += 1
          failedItems.push({
            itemId: item.itemId,
            message: item.message ?? 'Invalid preview item'
          })
          continue
        }

        if (item.status === 'duplicate' && payload.duplicatePolicy === 'skip') {
          skippedCount += 1
          continue
        }

        try {
          const queuedTask = await enqueueCaptureTask(
            {
              sourceUrl: item.sourceUrl,
              sourcePlatform: item.sourcePlatform,
              overwriteTarget:
                item.status === 'duplicate' && payload.duplicatePolicy === 'overwrite'
                  ? {
                      sourceProductRowId: Number(item.duplicateSourceProductRowId),
                      productId: item.duplicateProductId
                    }
                  : undefined
            },
            {
              taskQueue: options.taskQueue
            }
          )

          queuedCount += 1
          taskIds.push(queuedTask.id)
        } catch (error) {
          failedCount += 1
          failedItems.push({
            itemId: item.itemId,
            message: (error as Error).message
          })
        }
      }

      options.sessionStore.save({
        ...session,
        status: 'submitted',
        duplicatePolicy: payload.duplicatePolicy,
        selectedCount: selectedItems.length,
        submittedAt: new Date().toISOString(),
        queuedCount,
        skippedCount,
        failedCount
      })

      return {
        sessionId: payload.sessionId,
        queuedCount,
        skippedCount,
        failedCount,
        taskIds,
        failedItems
      }
    }
  }
}
