import { BaseSourceAdapter } from '../base-source-adapter'

class DouyinCaptureService extends BaseSourceAdapter {
  constructor() {
    super('douyin')
  }

  protected buildFixture(sourceUrl: string, fallbackProductId: string) {
    return {
      sourceProductId: `dy-${fallbackProductId}`,
      title: `抖音采集样例商品 ${fallbackProductId}`,
      imageUrls: [
        `https://fixtures.local/douyin/${fallbackProductId}/1.jpg`,
        `https://fixtures.local/douyin/${fallbackProductId}/2.jpg`
      ],
      snapshotHtml: `<html><body><h1>抖音采集快照</h1><p>${sourceUrl}</p></body></html>`
    }
  }
}

export function createDouyinCaptureService() {
  return new DouyinCaptureService()
}
