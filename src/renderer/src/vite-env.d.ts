/// <reference types="vite/client" />

import type { CaptureBridgeApi } from '../../main/ipc/contracts/capture'
import type { StoreBridgeApi } from '../../main/ipc/contracts/stores'

declare global {
  interface Window {
    storeBridge?: StoreBridgeApi
    captureBridge?: CaptureBridgeApi
  }
}
