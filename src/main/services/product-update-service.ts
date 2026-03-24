import { and, desc, eq, sql } from 'drizzle-orm'
import type { AppDatabase } from '../db/client'
import { productAttributes, products } from '../db/schema'
import type {
  BatchUpdateProductsPayload,
  BatchUpdateProductsResult,
  ProductPatch,
  UpdateProductPayload
} from '../ipc/contracts/products'
import {
  ATTRIBUTE_KEYS,
  isBlank,
  parseManualLocks,
  toAttributeMap,
  upsertProductAttribute,
  writeFieldSources,
  type ProductAttributeMap
} from './product-attribute-helpers'
import { rerunProductPrecheck } from './precheck/precheck-service'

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

export interface ApplyPatchOptions {
  fieldSourceLabel: string
  onlyFillEmpty: boolean
}

export function applyPatchToProduct(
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
      const patchChanged = hasPatchPayload
        ? applyPatchToProduct(tx, productId, patch, {
            fieldSourceLabel: '批量编辑',
            onlyFillEmpty: input.onlyFillEmpty === true
          })
        : false
      const precheckChanged = rerunPrecheck ? rerunProductPrecheck(tx, productId) : false

      if (patchChanged || precheckChanged) {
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
      onlyFillEmpty: input.onlyFillEmpty === true
    })
  })

  return {
    productId: String(productId)
  }
}
