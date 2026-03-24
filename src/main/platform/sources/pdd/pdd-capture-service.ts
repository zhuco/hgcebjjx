import { BaseSourceAdapter } from '../base-source-adapter'

class PddCaptureService extends BaseSourceAdapter {
  constructor() {
    super('pdd')
  }

  protected buildFixture(sourceUrl: string, fallbackProductId: string) {
    return {
      sourceProductId: `pdd-${fallbackProductId}`,
      title: `拼多多采集样例商品 ${fallbackProductId}`,
      imageUrls: [
        `https://fixtures.local/pdd/${fallbackProductId}/1.jpg`,
        `https://fixtures.local/pdd/${fallbackProductId}/2.jpg`
      ],
      snapshotHtml: `<html><body><h1>拼多多采集快照</h1><p>${sourceUrl}</p></body></html>`
    }
  }
}

export function createPddCaptureService() {
  return new PddCaptureService()
}
