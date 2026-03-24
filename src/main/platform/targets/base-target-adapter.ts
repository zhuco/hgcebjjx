export type TargetAuthStatus = 'valid' | 'expiring' | 'expired'

export interface TargetAuthService {
  getAuthorizeUrl(storeId: string): Promise<string>
  refresh(storeId: string): Promise<{ expiresAt: string }>
  getStatus(storeId: string): Promise<TargetAuthStatus>
}

function normalizeStoreId(storeId: string): number {
  return storeId.split('').reduce((acc, part) => acc + part.charCodeAt(0), 0)
}

export abstract class BaseTargetAdapter implements TargetAuthService {
  protected constructor(private readonly authorizeEndpoint: string) {}

  async getAuthorizeUrl(storeId: string): Promise<string> {
    const url = new URL(this.authorizeEndpoint)
    url.searchParams.set('storeId', storeId)
    return url.toString()
  }

  async refresh(storeId: string): Promise<{ expiresAt: string }> {
    const offset = (normalizeStoreId(storeId) % 20) + 20
    const expiresAt = new Date(Date.now() + offset * 24 * 60 * 60 * 1000).toISOString()
    return { expiresAt }
  }

  async getStatus(storeId: string): Promise<TargetAuthStatus> {
    const bucket = normalizeStoreId(storeId) % 3
    if (bucket === 0) {
      return 'valid'
    }

    if (bucket === 1) {
      return 'expiring'
    }

    return 'expired'
  }
}
