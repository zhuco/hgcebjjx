import { desc, eq, inArray } from 'drizzle-orm'
import type { AppDatabase } from '../db/client'
import { productAttributes, products, sourceProducts, stores } from '../db/schema'
import type {
  ProductDetailRecord,
  ProductFieldSourceRecord,
  ProductListItem
} from '../ipc/contracts/products'
import type { SourcePlatform } from '../platform/sources/base-source-adapter'
import { isInternalCaptureStoreName } from './internal-capture-store'

const ATTRIBUTE_KEYS = {
  brand: 'brand',
  targetCategoryId: 'targetCategoryId',
  manualLocks: 'manualLocks',
  autoStatus: 'autoStatus',
  precheckStatus: 'precheckStatus',
  fieldSources: 'fieldSources',
  matchedRules: 'matchedRules'
} as const

type ProductAttributeMap = Map<string, string>

interface ProductBaseRow {
  id: number
  title: string
  description: string | null
  updatedAt: string
  sourceProductId: number | null
  sourceRawPayload: string | null
  targetStoreName: string | null
}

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

function parseStringArrayValue(rawValue: string | undefined): string[] {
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

function parseFieldSourcesValue(rawValue: string | undefined): ProductFieldSourceRecord[] {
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

function parseSourcePlatformFromRawPayload(rawPayload: string | null): SourcePlatform | null {
  if (!rawPayload) {
    return null
  }

  try {
    const parsed = JSON.parse(rawPayload) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null
    }

    const sourcePlatform = (parsed as Record<string, unknown>).sourcePlatform
    if (
      sourcePlatform === 'taobao' ||
      sourcePlatform === 'pdd' ||
      sourcePlatform === '1688' ||
      sourcePlatform === 'douyin'
    ) {
      return sourcePlatform
    }

    return null
  } catch {
    return null
  }
}

function resolveTargetStoreName(targetStoreName: string | null): string | null {
  if (!targetStoreName) {
    return null
  }

  if (isInternalCaptureStoreName(targetStoreName)) {
    return null
  }

  return targetStoreName
}

function resolveFieldSource(
  field: string,
  fieldValue: string | null,
  manualLocks: string[],
  hasSourceProduct: boolean
): string {
  if (manualLocks.includes(field)) {
    return '手工锁定'
  }

  if (field === 'title') {
    return hasSourceProduct ? '采集' : '手工录入'
  }

  if (fieldValue && fieldValue.trim().length > 0) {
    return '自动补全'
  }

  return '空值'
}

function buildDefaultFieldSources(input: {
  title: string
  brand: string | null
  targetCategoryId: string | null
  manualLocks: string[]
  hasSourceProduct: boolean
}): ProductFieldSourceRecord[] {
  return [
    {
      field: 'title',
      source: resolveFieldSource('title', input.title, input.manualLocks, input.hasSourceProduct)
    },
    {
      field: 'brand',
      source: resolveFieldSource('brand', input.brand, input.manualLocks, input.hasSourceProduct)
    },
    {
      field: 'targetCategoryId',
      source: resolveFieldSource(
        'targetCategoryId',
        input.targetCategoryId,
        input.manualLocks,
        input.hasSourceProduct
      )
    }
  ]
}

async function loadProductAttributes(
  db: AppDatabase,
  productIds: number[]
): Promise<Map<number, ProductAttributeMap>> {
  if (productIds.length === 0) {
    return new Map()
  }

  const attributeRows = await db
    .select({
      id: productAttributes.id,
      productId: productAttributes.productId,
      attributeKey: productAttributes.attributeKey,
      attributeValue: productAttributes.attributeValue
    })
    .from(productAttributes)
    .where(inArray(productAttributes.productId, productIds))
    .orderBy(desc(productAttributes.id))

  const attributesByProductId = new Map<number, ProductAttributeMap>()
  for (const row of attributeRows) {
    const current = attributesByProductId.get(row.productId) ?? new Map<string, string>()
    if (!current.has(row.attributeKey)) {
      current.set(row.attributeKey, row.attributeValue)
    }
    attributesByProductId.set(row.productId, current)
  }

  return attributesByProductId
}

function toProductListItem(row: ProductBaseRow, attributes: ProductAttributeMap): ProductListItem {
  const manualLocks = parseStringArrayValue(attributes.get(ATTRIBUTE_KEYS.manualLocks))

  return {
    id: String(row.id),
    title: row.title,
    sourcePlatform: parseSourcePlatformFromRawPayload(row.sourceRawPayload),
    targetStoreName: resolveTargetStoreName(row.targetStoreName),
    autoStatus: attributes.get(ATTRIBUTE_KEYS.autoStatus) ?? '待处理',
    precheckStatus: attributes.get(ATTRIBUTE_KEYS.precheckStatus) ?? '未开始',
    updatedAt: row.updatedAt,
    manualLocks
  }
}

function toProductDetailRecord(row: ProductBaseRow, attributes: ProductAttributeMap): ProductDetailRecord {
  const listBase = toProductListItem(row, attributes)
  const brand = attributes.get(ATTRIBUTE_KEYS.brand) ?? null
  const targetCategoryId = attributes.get(ATTRIBUTE_KEYS.targetCategoryId) ?? null
  const parsedFieldSources = parseFieldSourcesValue(attributes.get(ATTRIBUTE_KEYS.fieldSources))

  return {
    ...listBase,
    description: row.description,
    brand,
    targetCategoryId,
    fieldSources:
      parsedFieldSources.length > 0
        ? parsedFieldSources
        : buildDefaultFieldSources({
            title: row.title,
            brand,
            targetCategoryId,
            manualLocks: listBase.manualLocks,
            hasSourceProduct: row.sourceProductId !== null
          }),
    matchedRules: parseStringArrayValue(attributes.get(ATTRIBUTE_KEYS.matchedRules))
  }
}

async function listProductBaseRows(db: AppDatabase): Promise<ProductBaseRow[]> {
  return db
    .select({
      id: products.id,
      title: products.title,
      description: products.description,
      updatedAt: products.updatedAt,
      sourceProductId: products.sourceProductId,
      sourceRawPayload: sourceProducts.rawPayload,
      targetStoreName: stores.name
    })
    .from(products)
    .leftJoin(sourceProducts, eq(sourceProducts.id, products.sourceProductId))
    .leftJoin(stores, eq(stores.id, sourceProducts.storeId))
    .orderBy(desc(products.updatedAt), desc(products.id))
}

export async function listProductsForLibrary(db: AppDatabase): Promise<ProductListItem[]> {
  const baseRows = await listProductBaseRows(db)
  const productIds = baseRows.map((row) => row.id)
  const attributesByProductId = await loadProductAttributes(db, productIds)

  return baseRows.map((row) => toProductListItem(row, attributesByProductId.get(row.id) ?? new Map()))
}

export async function getProductDetailById(
  db: AppDatabase,
  productId: string | number
): Promise<ProductDetailRecord> {
  const productIdNumber = parseProductIdStrict(productId)

  const row = await db
    .select({
      id: products.id,
      title: products.title,
      description: products.description,
      updatedAt: products.updatedAt,
      sourceProductId: products.sourceProductId,
      sourceRawPayload: sourceProducts.rawPayload,
      targetStoreName: stores.name
    })
    .from(products)
    .leftJoin(sourceProducts, eq(sourceProducts.id, products.sourceProductId))
    .leftJoin(stores, eq(stores.id, sourceProducts.storeId))
    .where(eq(products.id, productIdNumber))
    .limit(1)

  const target = row.at(0)
  if (!target) {
    throw new Error(`Product not found: ${productId}`)
  }

  const attributesByProductId = await loadProductAttributes(db, [target.id])
  return toProductDetailRecord(target, attributesByProductId.get(target.id) ?? new Map())
}
