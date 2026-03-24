import { BaseListingDiscoveryAdapter } from '../listing/base-listing-discovery-adapter'

class PddListingDiscoveryService extends BaseListingDiscoveryAdapter {
  constructor() {
    super('pdd')
  }

  protected buildDetailUrl(sequence: number): string {
    return `https://mobile.pinduoduo.com/goods.html?productId=${sequence}`
  }
}

export function createPddListingDiscoveryService() {
  return new PddListingDiscoveryService()
}
