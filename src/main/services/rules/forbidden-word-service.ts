const FORBIDDEN_WORDS = ['最便宜', '绝对正品', '国家级', '假一赔十', '包治百病']

export interface ForbiddenWordCheckResult {
  blocked: boolean
  hitWords: string[]
  blockReasons: string[]
  recommendedActions: string[]
  matchedRules: string[]
}

export function checkForbiddenWords(input: {
  title: string
  description?: string | null
  extraTexts?: string[]
}): ForbiddenWordCheckResult {
  const combinedText = [input.title, input.description ?? '', ...(input.extraTexts ?? [])].join(' ')
  const hitWords = FORBIDDEN_WORDS.filter((word) => combinedText.includes(word))

  if (hitWords.length === 0) {
    return {
      blocked: false,
      hitWords: [],
      blockReasons: [],
      recommendedActions: [],
      matchedRules: []
    }
  }

  return {
    blocked: true,
    hitWords,
    blockReasons: ['命中违禁词'],
    recommendedActions: ['修改标题或卖点文案'],
    matchedRules: ['违禁词规则']
  }
}
