import { desc, eq, sql } from 'drizzle-orm'
import type { AppDatabase } from '../../db/client'
import { productAttributes, products, sourceProducts, stores } from '../../db/schema'
import {
  ATTRIBUTE_KEYS,
  isBlank,
  parseManualLocks,
  toAttributeMap,
  upsertProductAttribute,
  writeFieldSources,
  writeStringArrayAttribute,
  writeTextAttribute
} from '../product-attribute-helpers'
import { fillProductAttributes } from '../category/attribute-fill-service'
import { matchProductCategory } from '../category/category-matching-service'
import { checkForbiddenWords } from '../rules/forbidden-word-service'
import { evaluateInventoryRule } from '../rules/inventory-rule-service'
import { evaluatePriceRule } from '../rules/price-rule-service'

interface SourcePayloadShape {
  sourceCategoryCode?: unknown
  imageUrls?: unknown
  downloadedImagePaths?: unknown
  sellingPoints?: unknown
  price?: unknown
  minPrice?: unknown
  skuPrice?: unknown
  stock?: unknown
  inventory?: unknown
  skuStock?: unknown
  [key: string]: unknown
}

interface PrecheckGradeInput {
  categoryMatched: boolean
  requiredAttributesMissing: number
  mainImageReady: boolean
  skuPriceReady: boolean
  forbiddenWordsBlocked: boolean
}

export interface PrecheckGradeResult {
  level: 'green' | 'yellow' | 'red'
  summary: string
  blockReasons: string[]
  recommendedActions: string[]
}

function parseSourcePayload(rawPayload: string | null): SourcePayloadShape {
  if (!rawPayload) {
    return {}
  }

  try {
    const parsed = JSON.parse(rawPayload) as unknown
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as SourcePayloadShape
    }
  } catch {
    // 兼容历史异常数据，继续走空负载路径。
  }

  return {}
}

function parseStringList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return []
  }

  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
}

function parseSourceCategoryCode(rawPayload: SourcePayloadShape): string | null {
  if (typeof rawPayload.sourceCategoryCode !== 'string') {
    return null
  }

  const trimmed = rawPayload.sourceCategoryCode.trim()
  return trimmed || null
}

function collectExtraTexts(rawPayload: SourcePayloadShape): string[] {
  if (!Array.isArray(rawPayload.sellingPoints)) {
    return []
  }

  return rawPayload.sellingPoints.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
}

function hasReadyImages(rawPayload: SourcePayloadShape): boolean {
  return (
    parseStringList(rawPayload.downloadedImagePaths).length > 0 || parseStringList(rawPayload.imageUrls).length > 0
  )
}

function dedupe(items: string[]): string[] {
  return Array.from(new Set(items.map((item) => item.trim()).filter((item) => item.length > 0)))
}

function resolveAutoStatus(level: PrecheckGradeResult['level']): string {
  if (level === 'green') {
    return '自动补全完成'
  }

  if (level === 'red') {
    return '需人工处理'
  }

  return '待补充信息'
}

export function gradePrecheckResult(input: PrecheckGradeInput): PrecheckGradeResult {
  if (input.forbiddenWordsBlocked) {
    return {
      level: 'red',
      summary: '存在高风险内容，禁止直接发布',
      blockReasons: ['命中违禁词'],
      recommendedActions: ['修改标题或卖点文案']
    }
  }

  const blockReasons: string[] = []
  const recommendedActions: string[] = []

  if (!input.categoryMatched) {
    blockReasons.push('缺少目标类目')
    recommendedActions.push('先完成类目匹配')
  }

  if (input.requiredAttributesMissing > 0) {
    recommendedActions.push(`补齐 ${input.requiredAttributesMissing} 个必填属性`)
  }

  if (!input.mainImageReady) {
    blockReasons.push('缺少主图')
    recommendedActions.push('补齐主图素材')
  }

  if (!input.skuPriceReady) {
    blockReasons.push('价格或库存校验未通过')
    recommendedActions.push('检查价格与库存配置')
  }

  if (blockReasons.length === 0 && recommendedActions.length === 0) {
    return {
      level: 'green',
      summary: '可直接发布，建议做发布前抽检',
      blockReasons: [],
      recommendedActions: ['建议抽检主图与价格']
    }
  }

  return {
    level: 'yellow',
    summary: '仍需补齐关键信息后再发布',
    blockReasons,
    recommendedActions: dedupe(recommendedActions)
  }
}

export function rerunProductPrecheck(db: AppDatabase, productId: number): boolean {
  const productRow = db
    .select({
      id: products.id,
      title: products.title,
      description: products.description,
      sourceRawPayload: sourceProducts.rawPayload,
      targetPlatform: stores.platform
    })
    .from(products)
    .leftJoin(sourceProducts, eq(sourceProducts.id, products.sourceProductId))
    .leftJoin(stores, eq(stores.id, sourceProducts.storeId))
    .where(eq(products.id, productId))
    .limit(1)
    .all()
    .at(0)

  if (!productRow) {
    throw new Error(`Product not found: ${productId}`)
  }

  const attributeRows = db
    .select({
      attributeKey: productAttributes.attributeKey,
      attributeValue: productAttributes.attributeValue
    })
    .from(productAttributes)
    .where(eq(productAttributes.productId, productId))
    .orderBy(desc(productAttributes.id))
    .all()

  const attributeMap = toAttributeMap(attributeRows)
  const manualLocks = parseManualLocks(attributeMap.get(ATTRIBUTE_KEYS.manualLocks))
  const rawPayload = parseSourcePayload(productRow.sourceRawPayload)
  const sourceCategoryCode = parseSourceCategoryCode(rawPayload)
  const targetPlatform = productRow.targetPlatform ?? 'pdd'

  const categoryMatch = matchProductCategory(db, {
    targetPlatform,
    sourceCategoryCode,
    title: productRow.title
  })
  const fillResult = fillProductAttributes(db, {
    attributeMap,
    manualLocks,
    categoryMatch,
    rawPayload
  })
  const forbiddenWordResult = checkForbiddenWords({
    title: productRow.title,
    description: productRow.description,
    extraTexts: collectExtraTexts(rawPayload)
  })
  const priceRuleResult = evaluatePriceRule(rawPayload)
  const inventoryRuleResult = evaluateInventoryRule(rawPayload)

  let hasAttributeChanges = false

  for (const update of fillResult.fieldUpdates) {
    if (attributeMap.get(update.field) === update.value) {
      continue
    }

    upsertProductAttribute(db, productId, update.field, update.value)
    attributeMap.set(update.field, update.value)
    hasAttributeChanges = true
  }

  if (writeFieldSources(db, productId, attributeMap, fillResult.fieldUpdates.map(({ field, source }) => ({ field, source })))) {
    hasAttributeChanges = true
  }

  const precheckResult = gradePrecheckResult({
    categoryMatched: !isBlank(fillResult.targetCategoryId),
    requiredAttributesMissing: fillResult.missingRequiredFields.length,
    mainImageReady: hasReadyImages(rawPayload),
    skuPriceReady: priceRuleResult.ready && inventoryRuleResult.ready,
    forbiddenWordsBlocked: forbiddenWordResult.blocked
  })

  const matchedRules = dedupe([
    ...fillResult.matchedRules,
    ...priceRuleResult.matchedRules,
    ...inventoryRuleResult.matchedRules,
    ...forbiddenWordResult.matchedRules
  ])
  const blockReasons = dedupe([
    ...precheckResult.blockReasons,
    ...priceRuleResult.blockReasons,
    ...inventoryRuleResult.blockReasons,
    ...forbiddenWordResult.blockReasons
  ])
  const recommendedActions = dedupe([
    ...precheckResult.recommendedActions,
    ...priceRuleResult.recommendedActions,
    ...inventoryRuleResult.recommendedActions,
    ...forbiddenWordResult.recommendedActions
  ])
  const precheckStatus = `${precheckResult.level}｜${precheckResult.summary}`

  if (writeStringArrayAttribute(db, productId, attributeMap, ATTRIBUTE_KEYS.matchedRules, matchedRules)) {
    hasAttributeChanges = true
  }
  if (writeStringArrayAttribute(db, productId, attributeMap, ATTRIBUTE_KEYS.blockReasons, blockReasons)) {
    hasAttributeChanges = true
  }
  if (
    writeStringArrayAttribute(
      db,
      productId,
      attributeMap,
      ATTRIBUTE_KEYS.recommendedActions,
      recommendedActions
    )
  ) {
    hasAttributeChanges = true
  }
  if (
    writeStringArrayAttribute(db, productId, attributeMap, ATTRIBUTE_KEYS.missingFields, fillResult.missingRequiredFields)
  ) {
    hasAttributeChanges = true
  }
  if (writeTextAttribute(db, productId, attributeMap, ATTRIBUTE_KEYS.autoStatus, resolveAutoStatus(precheckResult.level))) {
    hasAttributeChanges = true
  }
  if (writeTextAttribute(db, productId, attributeMap, ATTRIBUTE_KEYS.precheckStatus, precheckStatus)) {
    hasAttributeChanges = true
  }

  if (hasAttributeChanges) {
    db.update(products)
      .set({
        updatedAt: sql`CURRENT_TIMESTAMP`
      })
      .where(eq(products.id, productId))
      .run()
  }

  return hasAttributeChanges
}
