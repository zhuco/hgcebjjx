interface SourcePayloadShape {
  stock?: unknown
  inventory?: unknown
  skuStock?: unknown
}

export interface RuleCheckResult {
  ready: boolean
  blockReasons: string[]
  recommendedActions: string[]
  matchedRules: string[]
}

function normalizeInteger(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.trunc(value)
  }

  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) {
      return Math.trunc(parsed)
    }
  }

  return null
}

export function evaluateInventoryRule(rawPayload: SourcePayloadShape): RuleCheckResult {
  const candidateStock =
    normalizeInteger(rawPayload.skuStock) ??
    normalizeInteger(rawPayload.inventory) ??
    normalizeInteger(rawPayload.stock)

  if (candidateStock === null) {
    return {
      ready: true,
      blockReasons: [],
      recommendedActions: [],
      matchedRules: []
    }
  }

  if (candidateStock <= 0) {
    return {
      ready: false,
      blockReasons: ['库存不足'],
      recommendedActions: ['补充库存后重新预检'],
      matchedRules: ['库存规则']
    }
  }

  return {
    ready: true,
    blockReasons: [],
    recommendedActions: [],
    matchedRules: ['库存规则']
  }
}
