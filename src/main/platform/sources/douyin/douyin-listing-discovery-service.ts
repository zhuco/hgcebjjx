import { BaseListingDiscoveryAdapter } from '../listing/base-listing-discovery-adapter'

class DouyinListingDiscoveryService extends BaseListingDiscoveryAdapter {
  constructor() {
    super('douyin')
  }

  protected buildDetailUrl(sequence: number): string {
    return `https://haohuo.douyin.com/goods?id=${sequence}`
  }
}

export function createDouyinListingDiscoveryService() {
  return new DouyinListingDiscoveryService()
}
