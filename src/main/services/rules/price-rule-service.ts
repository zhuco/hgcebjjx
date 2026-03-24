interface SourcePayloadShape {
  price?: unknown
  minPrice?: unknown
  skuPrice?: unknown
}

export interface RuleCheckResult {
  ready: boolean
  blockReasons: string[]
  recommendedActions: string[]
  matchedRules: string[]
}

function normalizePositiveNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) {
      return parsed
    }
  }

  return null
}

export function evaluatePriceRule(rawPayload: SourcePayloadShape): RuleCheckResult {
  const candidatePrice =
    normalizePositiveNumber(rawPayload.skuPrice) ??
    normalizePositiveNumber(rawPayload.minPrice) ??
    normalizePositiveNumber(rawPayload.price)

  if (candidatePrice === null) {
    return {
      ready: true,
      blockReasons: [],
      recommendedActions: [],
      matchedRules: []
    }
  }

  if (candidatePrice <= 0) {
    return {
      ready: false,
      blockReasons: ['价格无效'],
      recommendedActions: ['检查 SKU 价格并重新预检'],
      matchedRules: ['价格规则']
    }
  }

  return {
    ready: true,
    blockReasons: [],
    recommendedActions: [],
    matchedRules: ['价格规则']
  }
}
