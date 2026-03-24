import { and, eq } from 'drizzle-orm'
import type { AppDatabase } from '../db/client'
import { productAttributes } from '../db/schema'
import type { ProductFieldSourceRecord } from '../ipc/contracts/products'

export const ATTRIBUTE_KEYS = {
  brand: 'brand',
  targetCategoryId: 'targetCategoryId',
  manualLocks: 'manualLocks',
  fieldSources: 'fieldSources',
  autoStatus: 'autoStatus',
  precheckStatus: 'precheckStatus',
  matchedRules: 'matchedRules',
  recommendedActions: 'recommendedActions',
  blockReasons: 'blockReasons',
  missingFields: 'missingFields'
} as const

export type ProductAttributeMap = Map<string, string>

export function parseStringArrayValue(rawValue: string | undefined): string[] {
  if (!rawValue) {
    return []
  }

  try {
    const parsed = JSON.parse(rawValue) as unknown
    if (!Array.isArray(parsed)) {
      return []
    }

    return parsed
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter((item) => item.length > 0)
  } catch {
    return []
  }
}

export function parseManualLocks(rawValue: string | undefined): string[] {
  return parseStringArrayValue(rawValue)
}

export function parseFieldSourcesValue(rawValue: string | undefined): ProductFieldSourceRecord[] {
  if (!rawValue) {
    return []
  }

  try {
    const parsed = JSON.parse(rawValue) as unknown
    if (!Array.isArray(parsed)) {
      return []
    }

    return parsed.flatMap((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        return []
      }

      const record = item as Partial<ProductFieldSourceRecord>
      if (typeof record.field !== 'string' || typeof record.source !== 'string') {
        return []
      }

      return [
        {
          field: record.field,
          source: record.source
        }
      ]
    })
  } catch {
    return []
  }
}

export function toAttributeMap(
  rows: Array<{ attributeKey: string; attributeValue: string }>
): ProductAttributeMap {
  const result = new Map<string, string>()
  for (const row of rows) {
    if (!result.has(row.attributeKey)) {
      result.set(row.attributeKey, row.attributeValue)
    }
  }

  return result
}

export function isBlank(value: string | null | undefined): boolean {
  return !value || value.trim().length === 0
}

export function upsertProductAttribute(
  tx: AppDatabase,
  productId: number,
  attributeKey: string,
  attributeValue: string
) {
  tx.delete(productAttributes)
    .where(and(eq(productAttributes.productId, productId), eq(productAttributes.attributeKey, attributeKey)))
    .run()

  tx.insert(productAttributes)
    .values({
      productId,
      attributeKey,
      attributeValue
    })
    .run()
}

export function writeFieldSources(
  tx: AppDatabase,
  productId: number,
  attributeMap: ProductAttributeMap,
  updates: ProductFieldSourceRecord[]
): boolean {
  if (updates.length === 0) {
    return false
  }

  const currentFieldSources = parseFieldSourcesValue(attributeMap.get(ATTRIBUTE_KEYS.fieldSources))
  const fieldSourceByField = new Map(currentFieldSources.map((item) => [item.field, item.source]))
  let changed = false

  for (const update of updates) {
    const currentSource = fieldSourceByField.get(update.field)
    if (currentSource !== update.source) {
      fieldSourceByField.set(update.field, update.source)
      changed = true
    }
  }

  if (!changed) {
    return false
  }

  const nextFieldSources = Array.from(fieldSourceByField.entries()).map(([field, source]) => ({
    field,
    source
  }))
  const serializedFieldSources = JSON.stringify(nextFieldSources)

  upsertProductAttribute(tx, productId, ATTRIBUTE_KEYS.fieldSources, serializedFieldSources)
  attributeMap.set(ATTRIBUTE_KEYS.fieldSources, serializedFieldSources)

  return true
}

export function writeStringArrayAttribute(
  tx: AppDatabase,
  productId: number,
  attributeMap: ProductAttributeMap,
  attributeKey: string,
  values: string[]
): boolean {
  const dedupedValues = Array.from(new Set(values.map((item) => item.trim()).filter((item) => item.length > 0)))
  const serialized = JSON.stringify(dedupedValues)

  if (attributeMap.get(attributeKey) === serialized) {
    return false
  }

  upsertProductAttribute(tx, productId, attributeKey, serialized)
  attributeMap.set(attributeKey, serialized)
  return true
}

export function writeTextAttribute(
  tx: AppDatabase,
  productId: number,
  attributeMap: ProductAttributeMap,
  attributeKey: string,
  value: string
): boolean {
  if (attributeMap.get(attributeKey) === value) {
    return false
  }

  upsertProductAttribute(tx, productId, attributeKey, value)
  attributeMap.set(attributeKey, value)
  return true
}
