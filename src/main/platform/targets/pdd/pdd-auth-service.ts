import { BaseTargetAdapter } from '../base-target-adapter'

class PddAuthService extends BaseTargetAdapter {
  constructor() {
    super('https://auth.pinduoduo.com/mock/authorize')
  }
}

export function createPddAuthService() {
  return new PddAuthService()
}
