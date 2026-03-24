import type { SourcePlatform } from '../base-source-adapter'

export interface DiscoveredListingItem {
  sourcePlatform: SourcePlatform
  sourceUrl: string
  title?: string
}

export interface SourceListingDiscoveryService {
  readonly sourcePlatform: SourcePlatform
  discover(input: {
    listingUrl: string
    pageLimit: number
  }): Promise<DiscoveredListingItem[]>
}

const fixtureBaseIds: Record<SourcePlatform, number> = {
  taobao: 10_000,
  pdd: 20_000,
  '1688': 30_000,
  douyin: 40_000
}

const fixturePlatformLabels: Record<SourcePlatform, string> = {
  taobao: '淘宝',
  pdd: '拼多多',
  '1688': '1688',
  douyin: '抖音'
}

function clampPageLimit(pageLimit: number): number {
  if (!Number.isFinite(pageLimit)) {
    return 1
  }

  return Math.max(1, Math.trunc(pageLimit))
}

export abstract class BaseListingDiscoveryAdapter implements SourceListingDiscoveryService {
  readonly sourcePlatform: SourcePlatform

  protected constructor(sourcePlatform: SourcePlatform) {
    this.sourcePlatform = sourcePlatform
  }

  async discover(input: {
    listingUrl: string
    pageLimit: number
  }): Promise<DiscoveredListingItem[]> {
    const parsedListingUrl = new URL(input.listingUrl)
    const count = clampPageLimit(input.pageLimit)
    const baseId = fixtureBaseIds[this.sourcePlatform]

    return Array.from({ length: count }, (_, index) => {
      const sequence = baseId + index + 1
      return {
        sourcePlatform: this.sourcePlatform,
        sourceUrl: this.buildDetailUrl(sequence),
        title: `${fixturePlatformLabels[this.sourcePlatform]}列表发现商品 ${sequence}（来自 ${parsedListingUrl.hostname}）`
      }
    })
  }

  protected abstract buildDetailUrl(sequence: number): string
}
