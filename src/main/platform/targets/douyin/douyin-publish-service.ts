import type {
  TargetPublishAttemptContext,
  TargetPublishPayload,
  TargetPublishResult,
  TargetPublishService
} from '../pdd/pdd-publish-service'

export function createDouyinPublishService(): TargetPublishService {
  return {
    async publish(payload: TargetPublishPayload, context: TargetPublishAttemptContext): Promise<TargetPublishResult> {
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
          targetProductId: `DY-${payload.storeId}-${payload.productId}-${context.attemptNumber}`,
          raw: {
            platform: 'douyin',
            accepted: true
          }
        },
        step: '发布完成'
      }
    }
  }
}
