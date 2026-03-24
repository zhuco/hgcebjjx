import { and, desc, eq, sql } from 'drizzle-orm'
import type { AppDatabase } from '../db/client'
import { productAttributes, products } from '../db/schema'
import type {
  BatchUpdateProductsPayload,
  BatchUpdateProductsResult,
  ProductFieldSourceRecord,
  ProductPatch,
  UpdateProductPayload
} from '../ipc/contracts/products'

const ATTRIBUTE_KEYS = {
  brand: 'brand',
  targetCategoryId: 'targetCategoryId',
  manualLocks: 'manualLocks',
  fieldSources: 'fieldSources',
  precheckStatus: 'precheckStatus'
} as const

type ProductAttributeMap = Map<string, string>

function parseProductIdStrict(productId: string | number): number {
  const normalized = typeof productId === 'string' ? productId.trim() : String(productId)
  if (!/^[1-9]\d*$/.test(normalized)) {
    throw new Error(`Invalid product id: ${productId}`)
  }

  const parsed = Number(normalized)
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(`Invalid product id: ${productId}`)
  }

  return parsed
}

function normalizeOptionalText(value: string | undefined): string | undefined {
  if (typeof value !== 'string') {
    return undefined
  }

  const trimmed = value.trim()
  if (!trimmed) {
    return undefined
  }

  return trimmed
}

function normalizeManualLocks(value: string[] | undefined): string[] | undefined {
  if (!value) {
    return undefined
  }

  const deduped = new Set<string>()
  for (const item of value) {
    if (typeof item !== 'string') {
      continue
    }

    const trimmed = item.trim()
    if (!trimmed) {
      continue
    }

    deduped.add(trimmed)
  }

  return Array.from(deduped)
}

function normalizePatch(patch: ProductPatch | undefined): ProductPatch {
  return {
    title: normalizeOptionalText(patch?.title),
    brand: normalizeOptionalText(patch?.brand),
    targetCategoryId: normalizeOptionalText(patch?.targetCategoryId),
    manualLocks: normalizeManualLocks(patch?.manualLocks)
  }
}

function parseManualLocks(rawValue: string | undefined): string[] {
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

function parseFieldSources(rawValue: string | undefined): ProductFieldSourceRecord[] {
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

function toAttributeMap(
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

function isBlank(value: string | null | undefined): boolean {
  return !value || value.trim().length === 0
}

function upsertProductAttribute(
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

interface ApplyPatchOptions {
  fieldSourceLabel: string
  onlyFillEmpty: boolean
  rerunPrecheck: boolean
}

function writeFieldSources(
  tx: AppDatabase,
  productId: number,
  attributeMap: ProductAttributeMap,
  updates: Array<{ field: string; source: string }>
) {
  if (updates.length === 0) {
    return
  }

  const currentFieldSources = parseFieldSources(attributeMap.get(ATTRIBUTE_KEYS.fieldSources))
  const fieldSourceByField = new Map(currentFieldSources.map((item) => [item.field, item.source]))

  for (const update of updates) {
    fieldSourceByField.set(update.field, update.source)
  }

  const nextFieldSources = Array.from(fieldSourceByField.entries()).map(([field, source]) => ({
    field,
    source
  }))
  const serializedFieldSources = JSON.stringify(nextFieldSources)

  upsertProductAttribute(tx, productId, ATTRIBUTE_KEYS.fieldSources, serializedFieldSources)
  attributeMap.set(ATTRIBUTE_KEYS.fieldSources, serializedFieldSources)
}

function applyPatchToProduct(
  tx: AppDatabase,
  productId: number,
  patch: ProductPatch,
  options: ApplyPatchOptions
): boolean {
  const productRow = tx
    .select({
      id: products.id,
      title: products.title
    })
    .from(products)
    .where(eq(products.id, productId))
    .limit(1)
    .all()
    .at(0)

  if (!productRow) {
    throw new Error(`Product not found: ${productId}`)
  }

  const attributeRows = tx
    .select({
      attributeKey: productAttributes.attributeKey,
      attributeValue: productAttributes.attributeValue
    })
    .from(productAttributes)
    .where(eq(productAttributes.productId, productId))
    .orderBy(desc(productAttributes.id))
    .all()

  const attributeMap = toAttributeMap(attributeRows)
  const manualLocks = new Set(parseManualLocks(attributeMap.get(ATTRIBUTE_KEYS.manualLocks)))
  const fieldSourceUpdates: Array<{ field: string; source: string }> = []

  let hasAttributeChanges = false
  let hasProductChanges = false

  if (patch.title && !manualLocks.has('title')) {
    const shouldWriteTitle =
      !options.onlyFillEmpty || isBlank(productRow.title) || productRow.title === patch.title

    if (shouldWriteTitle && productRow.title !== patch.title) {
      tx.update(products)
        .set({
          title: patch.title,
          updatedAt: sql`CURRENT_TIMESTAMP`
        })
        .where(eq(products.id, productId))
        .run()

      hasProductChanges = true
      fieldSourceUpdates.push({
        field: 'title',
        source: options.fieldSourceLabel
      })
    }
  }

  if (patch.brand && !manualLocks.has('brand')) {
    const currentBrand = attributeMap.get(ATTRIBUTE_KEYS.brand)
    const shouldWriteBrand = !options.onlyFillEmpty || isBlank(currentBrand)

    if (shouldWriteBrand && currentBrand !== patch.brand) {
      upsertProductAttribute(tx, productId, ATTRIBUTE_KEYS.brand, patch.brand)
      attributeMap.set(ATTRIBUTE_KEYS.brand, patch.brand)
      hasAttributeChanges = true
      fieldSourceUpdates.push({
        field: 'brand',
        source: options.fieldSourceLabel
      })
    }
  }

  if (patch.targetCategoryId && !manualLocks.has('targetCategoryId')) {
    const currentCategory = attributeMap.get(ATTRIBUTE_KEYS.targetCategoryId)
    const shouldWriteCategory = !options.onlyFillEmpty || isBlank(currentCategory)

    if (shouldWriteCategory && currentCategory !== patch.targetCategoryId) {
      upsertProductAttribute(tx, productId, ATTRIBUTE_KEYS.targetCategoryId, patch.targetCategoryId)
      attributeMap.set(ATTRIBUTE_KEYS.targetCategoryId, patch.targetCategoryId)
      hasAttributeChanges = true
      fieldSourceUpdates.push({
        field: 'targetCategoryId',
        source: options.fieldSourceLabel
      })
    }
  }

  if (patch.manualLocks) {
    const serializedManualLocks = JSON.stringify(patch.manualLocks)
    const currentManualLocks = attributeMap.get(ATTRIBUTE_KEYS.manualLocks)
    if (currentManualLocks !== serializedManualLocks) {
      upsertProductAttribute(tx, productId, ATTRIBUTE_KEYS.manualLocks, serializedManualLocks)
      attributeMap.set(ATTRIBUTE_KEYS.manualLocks, serializedManualLocks)
      hasAttributeChanges = true
    }
  }

  if (fieldSourceUpdates.length > 0) {
    writeFieldSources(tx, productId, attributeMap, fieldSourceUpdates)
  }

  if (options.rerunPrecheck) {
    const currentPrecheckStatus = attributeMap.get(ATTRIBUTE_KEYS.precheckStatus)
    if (currentPrecheckStatus !== '待重跑') {
      upsertProductAttribute(tx, productId, ATTRIBUTE_KEYS.precheckStatus, '待重跑')
      attributeMap.set(ATTRIBUTE_KEYS.precheckStatus, '待重跑')
      hasAttributeChanges = true
    }
  }

  if (!hasProductChanges && hasAttributeChanges) {
    tx.update(products)
      .set({
        updatedAt: sql`CURRENT_TIMESTAMP`
      })
      .where(eq(products.id, productId))
      .run()
  }

  return hasProductChanges || hasAttributeChanges
}

export interface BatchUpdateProductsInput extends BatchUpdateProductsPayload {}

export async function batchUpdateProducts(
  db: AppDatabase,
  input: BatchUpdateProductsInput
): Promise<BatchUpdateProductsResult> {
  const productIds = Array.from(new Set((input.productIds ?? []).map((id) => parseProductIdStrict(id))))
  if (productIds.length === 0) {
    return {
      updatedCount: 0
    }
  }

  const patch = normalizePatch(input.patch)
  const hasPatchPayload =
    !!patch.title || !!patch.brand || !!patch.targetCategoryId || Array.isArray(patch.manualLocks)
  const rerunPrecheck = input.rerunPrecheck === true

  if (!hasPatchPayload && !rerunPrecheck) {
    return {
      updatedCount: 0
    }
  }

  const updatedCount = db.transaction((tx) => {
    let currentUpdatedCount = 0

    for (const productId of productIds) {
      const changed = applyPatchToProduct(tx, productId, patch, {
        fieldSourceLabel: '批量编辑',
        onlyFillEmpty: input.onlyFillEmpty === true,
        rerunPrecheck
      })

      if (changed) {
        currentUpdatedCount += 1
      }
    }

    return currentUpdatedCount
  })

  return {
    updatedCount
  }
}

export async function updateProduct(
  db: AppDatabase,
  input: UpdateProductPayload
): Promise<{ productId: string }> {
  const productId = parseProductIdStrict(input.productId)
  const patch = normalizePatch(input.patch)

  const hasPatchPayload =
    !!patch.title || !!patch.brand || !!patch.targetCategoryId || Array.isArray(patch.manualLocks)

  if (!hasPatchPayload) {
    throw new Error('Product patch is empty')
  }

  db.transaction((tx) => {
    applyPatchToProduct(tx, productId, patch, {
      fieldSourceLabel: '手工编辑',
      onlyFillEmpty: input.onlyFillEmpty === true,
      rerunPrecheck: false
    })
  })

  return {
    productId: String(productId)
  }
}
