export type SourcePlatform = 'taobao' | 'pdd' | '1688' | 'douyin'

export interface NormalizedCapturedProduct {
  sourcePlatform: SourcePlatform
  sourceProductId: string
  sourceUrl: string
  title: string
  rawPayloadJson: string
}

export interface SourceCaptureService {
  readonly sourcePlatform: SourcePlatform
  capture(sourceUrl: string): Promise<NormalizedCapturedProduct>
}

interface FixtureBuildResult {
  sourceProductId: string
  title: string
  imageUrls: string[]
  snapshotHtml: string
}

function ensureProductIdFromUrl(sourceUrl: string): string {
  try {
    const parsed = new URL(sourceUrl)
    const idFromQuery =
      parsed.searchParams.get('id') ??
      parsed.searchParams.get('itemId') ??
      parsed.searchParams.get('productId')
    if (idFromQuery && idFromQuery.trim()) {
      return idFromQuery.trim()
    }

    const pathSegment = parsed.pathname
      .split('/')
      .filter(Boolean)
      .at(-1)
      ?.trim()
    if (pathSegment) {
      return pathSegment
    }
  } catch {
    // Ignore URL parse errors and continue with a deterministic fallback.
  }

  return `fixture-${Date.now()}`
}

export abstract class BaseSourceAdapter implements SourceCaptureService {
  readonly sourcePlatform: SourcePlatform

  protected constructor(sourcePlatform: SourcePlatform) {
    this.sourcePlatform = sourcePlatform
  }

  async capture(sourceUrl: string): Promise<NormalizedCapturedProduct> {
    const fixture = this.buildFixture(sourceUrl, ensureProductIdFromUrl(sourceUrl))
    const rawPayloadJson = JSON.stringify({
      sourcePlatform: this.sourcePlatform,
      sourceUrl,
      sourceProductId: fixture.sourceProductId,
      title: fixture.title,
      imageUrls: fixture.imageUrls,
      snapshotHtml: fixture.snapshotHtml,
      capturedAt: new Date().toISOString(),
      mode: 'fixture'
    })

    return {
      sourcePlatform: this.sourcePlatform,
      sourceProductId: fixture.sourceProductId,
      sourceUrl,
      title: fixture.title,
      rawPayloadJson
    }
  }

  protected abstract buildFixture(sourceUrl: string, fallbackProductId: string): FixtureBuildResult
}
