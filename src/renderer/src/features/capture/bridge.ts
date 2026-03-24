import type { CaptureBridgeApi } from '../../../../main/ipc/contracts/capture'

const fallbackBridge: CaptureBridgeApi = {
  submitCapture: async () => {
    throw new Error('captureBridge is not available in renderer context')
  },
  listCaptureHistory: async () => {
    throw new Error('captureBridge is not available in renderer context')
  },
  previewBatchCapture: async () => {
    throw new Error('captureBridge is not available in renderer context')
  },
  submitBatchCapture: async () => {
    throw new Error('captureBridge is not available in renderer context')
  }
}

export function getCaptureBridge(): CaptureBridgeApi {
  return window.captureBridge ?? fallbackBridge
}
