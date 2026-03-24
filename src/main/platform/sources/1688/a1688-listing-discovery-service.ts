import { BaseListingDiscoveryAdapter } from '../listing/base-listing-discovery-adapter'

class A1688ListingDiscoveryService extends BaseListingDiscoveryAdapter {
  constructor() {
    super('1688')
  }

  protected buildDetailUrl(sequence: number): string {
    return `https://detail.1688.com/offer.htm?productId=${sequence}`
  }
}

export function createA1688ListingDiscoveryService() {
  return new A1688ListingDiscoveryService()
}
