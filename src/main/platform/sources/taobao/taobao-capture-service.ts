import { BaseSourceAdapter } from '../base-source-adapter'

class TaobaoCaptureService extends BaseSourceAdapter {
  constructor() {
    super('taobao')
  }

  protected buildFixture(sourceUrl: string, fallbackProductId: string) {
    return {
      sourceProductId: `tb-${fallbackProductId}`,
      title: `淘宝采集样例商品 ${fallbackProductId}`,
      imageUrls: [
        `https://fixtures.local/taobao/${fallbackProductId}/1.jpg`,
        `https://fixtures.local/taobao/${fallbackProductId}/2.jpg`
      ],
      snapshotHtml: `<html><body><h1>淘宝采集快照</h1><p>${sourceUrl}</p></body></html>`
    }
  }
}

export function createTaobaoCaptureService() {
  return new TaobaoCaptureService()
}
