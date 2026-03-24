/// <reference types="vite/client" />

import type { CaptureBridgeApi } from '../../main/ipc/contracts/capture'
import type { PublishBridgeApi } from '../../main/ipc/contracts/publish'
import type { ProductBridgeApi } from '../../main/ipc/contracts/products'
import type { StoreBridgeApi } from '../../main/ipc/contracts/stores'

declare global {
  interface Window {
    storeBridge?: StoreBridgeApi
    captureBridge?: CaptureBridgeApi
    productBridge?: ProductBridgeApi
    publishBridge?: PublishBridgeApi
  }
}
