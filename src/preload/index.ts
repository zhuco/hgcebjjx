import { contextBridge, ipcRenderer } from 'electron'
import { CAPTURE_IPC_CHANNELS, type CaptureBridgeApi } from '../main/ipc/contracts/capture'
import { PUBLISH_IPC_CHANNELS, type PublishBridgeApi } from '../main/ipc/contracts/publish'
import { PRODUCTS_IPC_CHANNELS, type ProductBridgeApi } from '../main/ipc/contracts/products'
import { STORES_IPC_CHANNELS, type StoreBridgeApi } from '../main/ipc/contracts/stores'

const storeBridge: StoreBridgeApi = {
  listStores: () => ipcRenderer.invoke(STORES_IPC_CHANNELS.list),
  createDemoStore: () => ipcRenderer.invoke(STORES_IPC_CHANNELS.createDemoStore),
  updateStore: (payload) => ipcRenderer.invoke(STORES_IPC_CHANNELS.updateStore, payload),
  deleteStore: (storeId) => ipcRenderer.invoke(STORES_IPC_CHANNELS.deleteStore, { storeId }),
  getAuthorizeUrl: (storeId) => ipcRenderer.invoke(STORES_IPC_CHANNELS.getAuthorizeUrl, { storeId }),
  refreshAuthorization: (storeId) =>
    ipcRenderer.invoke(STORES_IPC_CHANNELS.refreshAuthorization, { storeId })
}

const captureBridge: CaptureBridgeApi = {
  submitCapture: (payload) => ipcRenderer.invoke(CAPTURE_IPC_CHANNELS.submit, payload),
  listCaptureHistory: () => ipcRenderer.invoke(CAPTURE_IPC_CHANNELS.listHistory)
}

const productBridge: ProductBridgeApi = {
  listProducts: () => ipcRenderer.invoke(PRODUCTS_IPC_CHANNELS.list),
  getProductDetail: (productId) => ipcRenderer.invoke(PRODUCTS_IPC_CHANNELS.detail, { productId }),
  updateProduct: (payload) => ipcRenderer.invoke(PRODUCTS_IPC_CHANNELS.update, payload),
  batchUpdateProducts: (payload) => ipcRenderer.invoke(PRODUCTS_IPC_CHANNELS.batchUpdate, payload)
}

const publishBridge: PublishBridgeApi = {
  listPublishRecords: () => ipcRenderer.invoke(PUBLISH_IPC_CHANNELS.list),
  getPublishDetail: (publishRecordId) => ipcRenderer.invoke(PUBLISH_IPC_CHANNELS.detail, { publishRecordId }),
  createPublishRecord: (payload) => ipcRenderer.invoke(PUBLISH_IPC_CHANNELS.create, payload),
  retryPublishRecord: (publishRecordId) => ipcRenderer.invoke(PUBLISH_IPC_CHANNELS.retry, { publishRecordId })
}

contextBridge.exposeInMainWorld('storeBridge', storeBridge)
contextBridge.exposeInMainWorld('captureBridge', captureBridge)
contextBridge.exposeInMainWorld('productBridge', productBridge)
contextBridge.exposeInMainWorld('publishBridge', publishBridge)
