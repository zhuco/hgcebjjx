export interface TargetPublishPayload {
  publishRecordId: string
  productId: string
  storeId: string
  title: string
  brand: string | null
  targetCategoryId: string | null
}

export interface TargetPublishAttemptContext {
  attemptNumber: number
  cycleNumber: number
}

export type TargetPublishResult =
  | {
      kind: 'success'
      receipt: {
        targetProductId: string
        raw: Record<string, unknown>
      }
      step?: string
    }
  | {
      kind: 'retryable_failure'
      errorMessage: string
      suggestion: string
      step?: string
    }
  | {
      kind: 'fatal_failure'
      errorMessage: string
      suggestion: string
      step?: string
    }

export interface TargetPublishService {
  publish(payload: TargetPublishPayload, context: TargetPublishAttemptContext): Promise<TargetPublishResult>
}

export function createPddPublishService(): TargetPublishService {
  return {
    async publish(payload, context) {
      if (payload.title.includes('手动重试') && context.cycleNumber === 1) {
        return {
          kind: 'retryable_failure',
          errorMessage: '平台限流，等待重试',
          suggestion: '检查店铺限流并再次重试',
          step: '提交平台'
        }
      }

      if (payload.title.includes('重试') && context.attemptNumber === 1) {
        return {
          kind: 'retryable_failure',
          errorMessage: '平台限流，等待重试',
          suggestion: '检查店铺限流并再次重试',
          step: '提交平台'
        }
      }

      return {
        kind: 'success',
        receipt: {
          targetProductId: `PDD-${payload.storeId}-${payload.productId}-${context.attemptNumber}`,
          raw: {
            platform: 'pdd',
            accepted: true
          }
        },
        step: '发布完成'
      }
    }
  }
}
