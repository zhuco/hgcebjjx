import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { and, desc, eq, sql } from 'drizzle-orm'
import type { AppDatabase } from '../db/client'
import { products, sourceProducts, sourceSnapshots, stores } from '../db/schema'
import type { NormalizedCapturedProduct } from '../platform/sources/base-source-adapter'
import type { AppPaths } from '../../shared/models/app-paths'
import { runImageDownloadTask } from '../tasks/image-download-task'
import { INTERNAL_CAPTURE_STORE_NAME_PREFIX } from './internal-capture-store'
import { applyPatchToProduct } from './product-update-service'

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
  overwriteTarget?: {
    sourceProductRowId: number
    productId?: number
  }
}

export interface IngestCapturedProductResult {
  sourceProductId: number
  productId: number
  snapshotPath: string
  downloadedImagePaths: string[]
}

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

function ensureCaptureStoreId(db: AppDatabase, sourcePlatform: NormalizedCapturedProduct['sourcePlatform']) {
  const storeName = `${INTERNAL_CAPTURE_STORE_NAME_PREFIX}${sourcePlatform}`
  const platform = resolveStorePlatform(sourcePlatform)
  const existingRows = db
    .select({ id: stores.id })
    .from(stores)
    .where(and(eq(stores.name, storeName), eq(stores.platform, platform)))
    .limit(1)
    .all()
  const existing = existingRows.at(0)
  if (existing) {
    return existing.id
  }

  const insertedRows = db
    .insert(stores)
    .values({
      name: storeName,
      platform,
      status: 'active'
    })
    .returning({ id: stores.id })
    .all()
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

function resolveExistingProductId(
  db: AppDatabase,
  overwriteTarget: NonNullable<IngestCapturedProductOptions['overwriteTarget']>
): number | undefined {
  if (overwriteTarget.productId) {
    return overwriteTarget.productId
  }

  const existingRows = db
    .select({
      id: products.id
    })
    .from(products)
    .where(eq(products.sourceProductId, overwriteTarget.sourceProductRowId))
    .orderBy(desc(products.id))
    .limit(1)
    .all()

  return existingRows.at(0)?.id
}

function persistNewCapturedProduct(
  tx: AppDatabase,
  input: NormalizedCapturedProduct,
  enrichedPayload: RawPayloadShape,
  snapshotPath: string,
  downloadedImagePaths: string[]
): IngestCapturedProductResult {
  const storeId = ensureCaptureStoreId(tx, input.sourcePlatform)

  const insertedSourceRows = tx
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
    .all()
  const insertedSource = insertedSourceRows.at(0)
  if (!insertedSource) {
    throw new Error(`Failed to persist source product: ${input.sourceProductId}`)
  }

  tx.insert(sourceSnapshots).values({
    sourceProductId: insertedSource.id,
    snapshotPath
  }).run()

  const insertedProductRows = tx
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
    .all()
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

function overwriteCapturedProduct(
  tx: AppDatabase,
  input: NormalizedCapturedProduct,
  enrichedPayload: RawPayloadShape,
  snapshotPath: string,
  downloadedImagePaths: string[],
  overwriteTarget: NonNullable<IngestCapturedProductOptions['overwriteTarget']>
): IngestCapturedProductResult {
  const existingSourceRow = tx
    .select({
      id: sourceProducts.id
    })
    .from(sourceProducts)
    .where(eq(sourceProducts.id, overwriteTarget.sourceProductRowId))
    .limit(1)
    .all()
    .at(0)

  if (!existingSourceRow) {
    throw new Error(`Overwrite source product not found: ${overwriteTarget.sourceProductRowId}`)
  }

  tx.update(sourceProducts)
    .set({
      title: input.title,
      rawPayload: JSON.stringify(enrichedPayload),
      capturedAt: sql`CURRENT_TIMESTAMP`
    })
    .where(eq(sourceProducts.id, overwriteTarget.sourceProductRowId))
    .run()

  tx.insert(sourceSnapshots)
    .values({
      sourceProductId: overwriteTarget.sourceProductRowId,
      snapshotPath
    })
    .run()

  const existingProductId = resolveExistingProductId(tx, overwriteTarget)
  if (existingProductId) {
    applyPatchToProduct(
      tx,
      existingProductId,
      {
        title: input.title
      },
      {
        fieldSourceLabel: '采集覆盖',
        onlyFillEmpty: false
      }
    )

    return {
      sourceProductId: overwriteTarget.sourceProductRowId,
      productId: existingProductId,
      snapshotPath,
      downloadedImagePaths
    }
  }

  const insertedProductRows = tx
    .insert(products)
    .values({
      sourceProductId: overwriteTarget.sourceProductRowId,
      title: input.title,
      normalizedTitle: null,
      description: null,
      status: 'draft'
    })
    .returning({
      id: products.id
    })
    .all()
  const insertedProduct = insertedProductRows.at(0)
  if (!insertedProduct) {
    throw new Error(
      `Failed to persist normalized product for overwrite source ${overwriteTarget.sourceProductRowId}`
    )
  }

  return {
    sourceProductId: overwriteTarget.sourceProductRowId,
    productId: insertedProduct.id,
    snapshotPath,
    downloadedImagePaths
  }
}

export async function ingestCapturedProduct(
  input: NormalizedCapturedProduct,
  options: IngestCapturedProductOptions
): Promise<IngestCapturedProductResult> {
  const createdArtifactPaths: string[] = []

  const cleanupArtifacts = () => {
    for (const filePath of createdArtifactPaths) {
      try {
        unlinkSync(filePath)
      } catch {
        // Best effort cleanup for partially-written fixture artifacts.
      }
    }
  }

  try {
    const rawPayload = parseRawPayload(input.rawPayloadJson)
    mkdirSync(options.paths.snapshotRootPath, { recursive: true })
    const snapshotPath = resolveSnapshotPath(input, options.paths)
    const snapshotHtml = resolveSnapshotHtml(input, rawPayload)
    writeFileSync(snapshotPath, snapshotHtml, 'utf8')
    createdArtifactPaths.push(snapshotPath)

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
      createdArtifactPaths.push(localPath)
    }

    const enrichedPayload: RawPayloadShape = {
      ...rawPayload,
      sourcePlatform: input.sourcePlatform,
      sourceUrl: input.sourceUrl,
      sourceProductId: input.sourceProductId,
      title: input.title,
      downloadedImagePaths
    }

    return options.db.transaction((tx) => {
      if (options.overwriteTarget) {
        return overwriteCapturedProduct(
          tx,
          input,
          enrichedPayload,
          snapshotPath,
          downloadedImagePaths,
          options.overwriteTarget
        )
      }

      return persistNewCapturedProduct(tx, input, enrichedPayload, snapshotPath, downloadedImagePaths)
    })
  } catch (error) {
    cleanupArtifacts()
    throw error
  }
}
