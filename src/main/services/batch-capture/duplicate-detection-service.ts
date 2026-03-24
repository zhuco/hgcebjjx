import { and, desc, eq } from 'drizzle-orm'
import type { AppDatabase } from '../../db/client'
import { products, sourceProducts, stores } from '../../db/schema'
import type { SourcePlatform } from '../../platform/sources/base-source-adapter'
import { resolveInternalCaptureStoreName } from '../internal-capture-store'

export interface BatchCaptureDuplicateHit {
  sourceProductRowId?: number
  productId?: number
}

export interface DuplicateDetectionService {
  findDuplicate(input: {
    sourcePlatform: SourcePlatform
    sourceExternalId: string
  }): Promise<BatchCaptureDuplicateHit | null>
}

export interface CreateDuplicateDetectionServiceOptions {
  db: AppDatabase
}

export function createDuplicateDetectionService(
  options: CreateDuplicateDetectionServiceOptions
): DuplicateDetectionService {
  return {
    async findDuplicate(input) {
      const rows = await options.db
        .select({
          sourceProductRowId: sourceProducts.id,
          productId: products.id
        })
        .from(sourceProducts)
        .innerJoin(stores, eq(stores.id, sourceProducts.storeId))
        .leftJoin(products, eq(products.sourceProductId, sourceProducts.id))
        .where(
          and(
            eq(stores.name, resolveInternalCaptureStoreName(input.sourcePlatform)),
            eq(sourceProducts.sourceProductId, input.sourceExternalId)
          )
        )
        .orderBy(desc(sourceProducts.id))
        .limit(1)

      const row = rows.at(0)
      if (!row) {
        return null
      }

      return {
        sourceProductRowId: row.sourceProductRowId,
        productId: row.productId ?? undefined
      }
    }
  }
}
