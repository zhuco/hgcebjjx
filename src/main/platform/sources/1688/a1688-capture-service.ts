import { BaseSourceAdapter } from '../base-source-adapter'

class A1688CaptureService extends BaseSourceAdapter {
  constructor() {
    super('1688')
  }

  protected buildFixture(sourceUrl: string, fallbackProductId: string) {
    return {
      sourceProductId: `1688-${fallbackProductId}`,
      title: `1688采集样例商品 ${fallbackProductId}`,
      imageUrls: [
        `https://fixtures.local/1688/${fallbackProductId}/1.jpg`,
        `https://fixtures.local/1688/${fallbackProductId}/2.jpg`
      ],
      snapshotHtml: `<html><body><h1>1688采集快照</h1><p>${sourceUrl}</p></body></html>`
    }
  }
}

export function createA1688CaptureService() {
  return new A1688CaptureService()
}
