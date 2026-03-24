import { and, eq } from 'drizzle-orm'
import type { AppDatabase } from '../../db/client'
import { categoryMappings } from '../../db/schema'

type CandidateSource = 'history' | 'source-category' | 'title-keyword'

export interface CategoryCandidate {
  categoryCode: string
  score: number
  reason: string
  ruleName: string
  source: CandidateSource
}

export interface MatchProductCategoryInput {
  targetPlatform: string
  sourceCategoryCode: string | null
  title: string
}

export interface MatchProductCategoryResult {
  matched: boolean
  primaryCandidate: CategoryCandidate | null
  candidates: CategoryCandidate[]
}

const SOURCE_CATEGORY_RULES = [
  {
    tokens: ['sneaker', 'shoe', 'shoes'],
    categoryCode: 'pdd-shoes',
    score: 72,
    reason: '来源类目特征命中：鞋靴',
    ruleName: '来源类目特征'
  },
  {
    tokens: ['sweatshirt', 'hoodie'],
    categoryCode: 'apparel-sweatshirt',
    score: 68,
    reason: '来源类目特征命中：卫衣',
    ruleName: '来源类目特征'
  }
] as const

const TITLE_KEYWORD_RULES = [
  {
    keywords: ['运动鞋', '跑步鞋', '板鞋', '球鞋', '男鞋', '女鞋', '鞋'],
    categoryCode: 'pdd-shoes',
    baseScore: 60,
    ruleName: '标题关键词匹配'
  },
  {
    keywords: ['卫衣', '加绒', '连帽', '套头'],
    categoryCode: 'apparel-sweatshirt',
    baseScore: 58,
    ruleName: '标题关键词匹配'
  }
] as const

function pushCandidate(target: Map<string, CategoryCandidate>, candidate: CategoryCandidate) {
  const current = target.get(candidate.categoryCode)
  if (!current || current.score < candidate.score) {
    target.set(candidate.categoryCode, candidate)
  }
}

export function matchProductCategory(
  db: AppDatabase,
  input: MatchProductCategoryInput
): MatchProductCategoryResult {
  const candidates = new Map<string, CategoryCandidate>()
  const normalizedSourceCategory = input.sourceCategoryCode?.trim().toLowerCase() ?? ''
  const normalizedTitle = input.title.trim().toLowerCase()

  if (normalizedSourceCategory) {
    const historyRows = db
      .select({
        targetCategoryCode: categoryMappings.targetCategoryCode
      })
      .from(categoryMappings)
      .where(
        and(
          eq(categoryMappings.sourceCategoryCode, input.sourceCategoryCode ?? ''),
          eq(categoryMappings.targetPlatform, input.targetPlatform)
        )
      )
      .all()

    for (const row of historyRows) {
      pushCandidate(candidates, {
        categoryCode: row.targetCategoryCode,
        score: 100,
        reason: `历史映射：${input.sourceCategoryCode} -> ${row.targetCategoryCode}`,
        ruleName: '历史类目映射',
        source: 'history'
      })
    }

    for (const rule of SOURCE_CATEGORY_RULES) {
      if (rule.tokens.some((token) => normalizedSourceCategory.includes(token))) {
        pushCandidate(candidates, {
          categoryCode: rule.categoryCode,
          score: rule.score,
          reason: rule.reason,
          ruleName: rule.ruleName,
          source: 'source-category'
        })
      }
    }
  }

  for (const rule of TITLE_KEYWORD_RULES) {
    const hitKeywords = rule.keywords.filter((keyword) => normalizedTitle.includes(keyword))
    if (hitKeywords.length === 0) {
      continue
    }

    pushCandidate(candidates, {
      categoryCode: rule.categoryCode,
      score: rule.baseScore + hitKeywords.length,
      reason: `标题关键词命中：${hitKeywords.join('、')}`,
      ruleName: rule.ruleName,
      source: 'title-keyword'
    })
  }

  const sortedCandidates = Array.from(candidates.values()).sort((left, right) => {
    if (right.score !== left.score) {
      return right.score - left.score
    }

    return left.categoryCode.localeCompare(right.categoryCode)
  })

  return {
    matched: sortedCandidates.length > 0,
    primaryCandidate: sortedCandidates[0] ?? null,
    candidates: sortedCandidates
  }
}
