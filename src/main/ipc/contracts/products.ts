import type { SourcePlatform } from '../../platform/sources/base-source-adapter'

export const PRODUCTS_IPC_CHANNELS = {
  list: 'products:list',
  detail: 'products:detail',
  update: 'products:update',
  batchUpdate: 'products:batch-update'
} as const

export interface ProductPatch {
  title?: string
  brand?: string
  targetCategoryId?: string
  manualLocks?: string[]
}

export interface ProductListItem {
  id: string
  title: string
  sourcePlatform: SourcePlatform | null
  targetStoreName: string | null
  autoStatus: string
  precheckStatus: string
  updatedAt: string
  manualLocks: string[]
}

export interface ProductFieldSourceRecord {
  field: string
  source: string
}

export interface ProductDetailRecord extends ProductListItem {
  description: string | null
  brand: string | null
  targetCategoryId: string | null
  fieldSources: ProductFieldSourceRecord[]
  matchedRules: string[]
  recommendedActions: string[]
  blockReasons: string[]
  missingFields: string[]
}

export type ListProductsResult = ProductListItem[]

export interface ProductIdPayload {
  productId: string
}

export interface UpdateProductPayload extends ProductIdPayload {
  patch: ProductPatch
  onlyFillEmpty?: boolean
}

export interface BatchUpdateProductsPayload {
  productIds: string[]
  patch?: ProductPatch
  onlyFillEmpty?: boolean
  rerunPrecheck?: boolean
}

export interface BatchUpdateProductsResult {
  updatedCount: number
}

export interface ProductBridgeApi {
  listProducts(): Promise<ListProductsResult>
  getProductDetail(productId: string): Promise<ProductDetailRecord>
  updateProduct(payload: UpdateProductPayload): Promise<ProductDetailRecord>
  batchUpdateProducts(payload: BatchUpdateProductsPayload): Promise<BatchUpdateProductsResult>
}

