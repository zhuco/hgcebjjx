import { BaseListingDiscoveryAdapter } from '../listing/base-listing-discovery-adapter'

class TaobaoListingDiscoveryService extends BaseListingDiscoveryAdapter {
  constructor() {
    super('taobao')
  }

  protected buildDetailUrl(sequence: number): string {
    return `https://item.taobao.com/item.htm?id=${sequence}`
  }
}

export function createTaobaoListingDiscoveryService() {
  return new TaobaoListingDiscoveryService()
}
