export const STORES_IPC_CHANNELS = {
  list: 'stores:list',
  createDemoStore: 'stores:create-demo-store',
  updateStore: 'stores:update-store',
  deleteStore: 'stores:delete-store',
  getAuthorizeUrl: 'stores:get-authorize-url',
  refreshAuthorization: 'stores:refresh-authorization'
} as const

export type StorePlatform = 'pdd' | 'douyin'
export type StoreAuthStatus = 'valid' | 'expiring' | 'expired'

export interface StoreRecord {
  id: string
  name: string
  platform: StorePlatform
  authStatus: StoreAuthStatus
  expiresAt: string | null
}

export type ListStoresResult = StoreRecord[]
export type CreateDemoStoreResult = StoreRecord

export interface StoreIdPayload {
  storeId: string
}

export interface UpdateStorePayload extends StoreIdPayload {
  name: string
}

export interface RefreshAuthorizationResult {
  expiresAt: string
}

export interface DeleteStoreResult {
  deleted: boolean
}

export interface StoreBridgeApi {
  listStores(): Promise<ListStoresResult>
  createDemoStore(): Promise<CreateDemoStoreResult>
  updateStore(payload: UpdateStorePayload): Promise<StoreRecord>
  deleteStore(storeId: string): Promise<DeleteStoreResult>
  getAuthorizeUrl(storeId: string): Promise<string>
  refreshAuthorization(storeId: string): Promise<RefreshAuthorizationResult>
}
