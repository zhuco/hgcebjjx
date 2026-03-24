import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { and, eq } from 'drizzle-orm'
import type { AppDatabase } from '../db/client'
import { products, sourceProducts, sourceSnapshots, stores } from '../db/schema'
import type { NormalizedCapturedProduct } from '../platform/sources/base-source-adapter'
import type { AppPaths } from '../../shared/models/app-paths'
import { runImageDownloadTask } from '../tasks/image-download-task'

interface RawPayloadShape {
  sourcePlatform?: string
  sourceUrl?: string
  sourceProductId?: string
  title?: string
  snapshotHtml?: string
  imageUrls?: string[]
  downloadedImagePaths?: string[]
  [key: string]: unknown
}

export interface IngestCapturedProductOptions {
  db: AppDatabase
  paths: AppPaths
}

export interface IngestCapturedProductResult {
  sourceProductId: number
  productId: number
  snapshotPath: string
  downloadedImagePaths: string[]
}

const CAPTURE_STORE_NAME_PREFIX = '__capture_ingestion__'

function parseRawPayload(rawPayloadJson: string): RawPayloadShape {
  try {
    const parsed = JSON.parse(rawPayloadJson) as unknown
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as RawPayloadShape
    }
  } catch {
    // Keep compatibility with malformed historical fixtures and continue with defaults.
  }

  return {}
}

function safeFileStem(value: string): string {
  return value.replace(/[^a-zA-Z0-9-_]/g, '_').slice(0, 80)
}

function resolveSnapshotPath(input: NormalizedCapturedProduct, paths: AppPaths): string {
  const filename = `${safeFileStem(input.sourcePlatform)}-${safeFileStem(input.sourceProductId)}-${Date.now()}.html`
  return join(paths.snapshotRootPath, filename)
}

function resolveStorePlatform(inputPlatform: NormalizedCapturedProduct['sourcePlatform']): 'pdd' | 'douyin' {
  return inputPlatform === 'douyin' ? 'douyin' : 'pdd'
}

async function ensureCaptureStoreId(db: AppDatabase, sourcePlatform: NormalizedCapturedProduct['sourcePlatform']) {
  const storeName = `${CAPTURE_STORE_NAME_PREFIX}-${sourcePlatform}`
  const platform = resolveStorePlatform(sourcePlatform)
  const existingRows = await db
    .select({ id: stores.id })
    .from(stores)
    .where(and(eq(stores.name, storeName), eq(stores.platform, platform)))
    .limit(1)
  const existing = existingRows.at(0)
  if (existing) {
    return existing.id
  }

  const insertedRows = await db
    .insert(stores)
    .values({
      name: storeName,
      platform,
      status: 'active'
    })
    .returning({ id: stores.id })
  const inserted = insertedRows.at(0)
  if (!inserted) {
    throw new Error(`Failed to create capture store for ${sourcePlatform}`)
  }

  return inserted.id
}

function resolveSnapshotHtml(input: NormalizedCapturedProduct, rawPayload: RawPayloadShape): string {
  const fromRawPayload = rawPayload.snapshotHtml
  if (typeof fromRawPayload === 'string' && fromRawPayload.trim()) {
    return fromRawPayload
  }

  return `<html><body><h1>${input.title}</h1><p>${input.sourceUrl}</p></body></html>`
}

function resolveImageUrls(rawPayload: RawPayloadShape): string[] {
  if (!Array.isArray(rawPayload.imageUrls)) {
    return []
  }

  return rawPayload.imageUrls.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
}

export async function ingestCapturedProduct(
  input: NormalizedCapturedProduct,
  options: IngestCapturedProductOptions
): Promise<IngestCapturedProductResult> {
  const rawPayload = parseRawPayload(input.rawPayloadJson)
  const storeId = await ensureCaptureStoreId(options.db, input.sourcePlatform)

  mkdirSync(options.paths.snapshotRootPath, { recursive: true })
  const snapshotPath = resolveSnapshotPath(input, options.paths)
  const snapshotHtml = resolveSnapshotHtml(input, rawPayload)
  writeFileSync(snapshotPath, snapshotHtml, 'utf8')

  const imageUrls = resolveImageUrls(rawPayload)
  const downloadedImagePaths: string[] = []
  for (const [index, imageUrl] of imageUrls.entries()) {
    const localPath = await runImageDownloadTask({
      sourcePlatform: input.sourcePlatform,
      sourceProductId: input.sourceProductId,
      imageUrl,
      imageRootPath: options.paths.imageRootPath,
      index: index + 1
    })
    downloadedImagePaths.push(localPath)
  }

  const enrichedPayload: RawPayloadShape = {
    ...rawPayload,
    sourcePlatform: input.sourcePlatform,
    sourceUrl: input.sourceUrl,
    sourceProductId: input.sourceProductId,
    title: input.title,
    downloadedImagePaths
  }

  const insertedSourceRows = await options.db
    .insert(sourceProducts)
    .values({
      storeId,
      sourceProductId: input.sourceProductId,
      title: input.title,
      rawPayload: JSON.stringify(enrichedPayload)
    })
    .returning({
      id: sourceProducts.id
    })
  const insertedSource = insertedSourceRows.at(0)
  if (!insertedSource) {
    throw new Error(`Failed to persist source product: ${input.sourceProductId}`)
  }

  await options.db.insert(sourceSnapshots).values({
    sourceProductId: insertedSource.id,
    snapshotPath
  })

  const insertedProductRows = await options.db
    .insert(products)
    .values({
      sourceProductId: insertedSource.id,
      title: input.title,
      normalizedTitle: null,
      description: null,
      status: 'draft'
    })
    .returning({
      id: products.id
    })
  const insertedProduct = insertedProductRows.at(0)
  if (!insertedProduct) {
    throw new Error(`Failed to persist normalized product for source ${insertedSource.id}`)
  }

  return {
    sourceProductId: insertedSource.id,
    productId: insertedProduct.id,
    snapshotPath,
    downloadedImagePaths
  }
}
