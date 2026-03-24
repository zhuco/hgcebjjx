import { BaseTargetAdapter } from '../base-target-adapter'

class DouyinAuthService extends BaseTargetAdapter {
  constructor() {
    super('https://auth.open-douyin.com/mock/authorize')
  }
}

export function createDouyinAuthService() {
  return new DouyinAuthService()
}
