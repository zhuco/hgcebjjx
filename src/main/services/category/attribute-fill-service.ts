import { eq } from 'drizzle-orm'
import type { AppDatabase } from '../../db/client'
import { attributeMappings } from '../../db/schema'
import { ATTRIBUTE_KEYS, isBlank, type ProductAttributeMap } from '../product-attribute-helpers'
import { resolveDefaultValueSuggestions } from '../rules/default-value-service'
import type { MatchProductCategoryResult } from './category-matching-service'

interface RawPayloadShape {
  attributes?: unknown
  [key: string]: unknown
}

interface CategoryTemplate {
  categoryCode: string
  categoryName: string
  requiredAttributes: string[]
}

export interface AttributeFillResult {
  targetCategoryId: string | null
  matchedRules: string[]
  missingRequiredFields: string[]
  fieldUpdates: Array<{ field: string; value: string; source: string }>
  templateName: string | null
}

const CATEGORY_TEMPLATES: Record<string, CategoryTemplate> = {
  'pdd-shoes': {
    categoryCode: 'pdd-shoes',
    categoryName: '鞋靴',
    requiredAttributes: ['brand']
  },
  'apparel-sweatshirt': {
    categoryCode: 'apparel-sweatshirt',
    categoryName: '卫衣',
    requiredAttributes: ['brand']
  }
}

function parseSourceAttributes(rawPayload: RawPayloadShape): Record<string, string> {
  if (!rawPayload.attributes || typeof rawPayload.attributes !== 'object' || Array.isArray(rawPayload.attributes)) {
    return {}
  }

  return Object.fromEntries(
    Object.entries(rawPayload.attributes).flatMap(([key, value]) => {
      if (typeof value !== 'string') {
        return []
      }
      const trimmed = value.trim()
      if (!trimmed) {
        return []
      }
      return [[key, trimmed]]
    })
  )
}

function getTemplate(categoryCode: string | null): CategoryTemplate | null {
  if (!categoryCode) {
    return null
  }

  return CATEGORY_TEMPLATES[categoryCode] ?? null
}

export function fillProductAttributes(
  db: AppDatabase,
  input: {
    attributeMap: ProductAttributeMap
    manualLocks: string[]
    categoryMatch: MatchProductCategoryResult
    rawPayload: RawPayloadShape
  }
): AttributeFillResult {
  const manualLocks = new Set(input.manualLocks)
  const fieldUpdates: Array<{ field: string; value: string; source: string }> = []
  const matchedRules: string[] = []
  const effectiveValues = new Map(input.attributeMap)

  let targetCategoryId = effectiveValues.get(ATTRIBUTE_KEYS.targetCategoryId) ?? null
  if (isBlank(targetCategoryId) && !manualLocks.has(ATTRIBUTE_KEYS.targetCategoryId)) {
    const primaryCandidate = input.categoryMatch.primaryCandidate
    if (primaryCandidate) {
      targetCategoryId = primaryCandidate.categoryCode
      effectiveValues.set(ATTRIBUTE_KEYS.targetCategoryId, primaryCandidate.categoryCode)
      fieldUpdates.push({
        field: ATTRIBUTE_KEYS.targetCategoryId,
        value: primaryCandidate.categoryCode,
        source: '自动补全'
      })
      matchedRules.push(primaryCandidate.ruleName)
    }
  }

  const template = getTemplate(targetCategoryId)
  const requiredAttributes = template?.requiredAttributes ?? []
  const sourceAttributes = parseSourceAttributes(input.rawPayload)

  const mappingRows = db
    .select({
      sourceAttribute: attributeMappings.sourceAttribute,
      targetAttribute: attributeMappings.targetAttribute
    })
    .from(attributeMappings)
    .all()

  for (const row of mappingRows) {
    if (manualLocks.has(row.targetAttribute)) {
      continue
    }
    if (!isBlank(effectiveValues.get(row.targetAttribute))) {
      continue
    }

    const sourceValue = sourceAttributes[row.sourceAttribute]
    if (!sourceValue) {
      continue
    }

    fieldUpdates.push({
      field: row.targetAttribute,
      value: sourceValue,
      source: '自动补全'
    })
    effectiveValues.set(row.targetAttribute, sourceValue)
    matchedRules.push('属性映射规则')
  }

  const defaultValueSuggestions = resolveDefaultValueSuggestions(db, {
    existingValues: Object.fromEntries(effectiveValues.entries()),
    manualLocks: Array.from(manualLocks),
    allowFields: requiredAttributes.length > 0 ? requiredAttributes : undefined
  })

  for (const suggestion of defaultValueSuggestions) {
    if (!isBlank(effectiveValues.get(suggestion.field))) {
      continue
    }

    fieldUpdates.push({
      field: suggestion.field,
      value: suggestion.value,
      source: '自动补全'
    })
    effectiveValues.set(suggestion.field, suggestion.value)
    matchedRules.push(suggestion.ruleName)
  }

  const missingRequiredFields = requiredAttributes.filter((field) => isBlank(effectiveValues.get(field)))

  return {
    targetCategoryId,
    matchedRules: Array.from(new Set(matchedRules)),
    missingRequiredFields,
    fieldUpdates,
    templateName: template?.categoryName ?? null
  }
}
