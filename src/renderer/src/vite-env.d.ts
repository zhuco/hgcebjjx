/// <reference types="vite/client" />

import type { StoreBridgeApi } from '../../main/ipc/contracts/stores'

declare global {
  interface Window {
    storeBridge?: StoreBridgeApi
  }
}
