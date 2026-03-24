import { contextBridge, ipcRenderer } from 'electron'
import { CAPTURE_IPC_CHANNELS, type CaptureBridgeApi } from '../main/ipc/contracts/capture'
import { DASHBOARD_IPC_CHANNELS, type DashboardBridgeApi } from '../main/ipc/contracts/dashboard'
import { OPS_IPC_CHANNELS, type OpsBridgeApi } from '../main/ipc/contracts/ops'
import { PUBLISH_IPC_CHANNELS, type PublishBridgeApi } from '../main/ipc/contracts/publish'
import { PRODUCTS_IPC_CHANNELS, type ProductBridgeApi } from '../main/ipc/contracts/products'
import { SETTINGS_IPC_CHANNELS, type SettingsBridgeApi } from '../main/ipc/contracts/settings'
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
  listCaptureHistory: () => ipcRenderer.invoke(CAPTURE_IPC_CHANNELS.listHistory),
  previewBatchCapture: (payload) => ipcRenderer.invoke(CAPTURE_IPC_CHANNELS.previewBatch, payload),
  submitBatchCapture: (payload) => ipcRenderer.invoke(CAPTURE_IPC_CHANNELS.submitBatch, payload)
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

const dashboardBridge: DashboardBridgeApi = {
  getSummary: () => ipcRenderer.invoke(DASHBOARD_IPC_CHANNELS.summary)
}

const opsBridge: OpsBridgeApi = {
  getDiagnostics: (query) => ipcRenderer.invoke(OPS_IPC_CHANNELS.diagnostics, query),
  exportDiagnosticBundle: (payload) => ipcRenderer.invoke(OPS_IPC_CHANNELS.exportBundle, payload)
}

const settingsBridge: SettingsBridgeApi = {
  getPathSettings: () => ipcRenderer.invoke(SETTINGS_IPC_CHANNELS.getPaths),
  savePathSettings: (payload) => ipcRenderer.invoke(SETTINGS_IPC_CHANNELS.savePaths, payload),
  getBackupManifest: () => ipcRenderer.invoke(SETTINGS_IPC_CHANNELS.backupManifest)
}

contextBridge.exposeInMainWorld('storeBridge', storeBridge)
contextBridge.exposeInMainWorld('captureBridge', captureBridge)
contextBridge.exposeInMainWorld('productBridge', productBridge)
contextBridge.exposeInMainWorld('publishBridge', publishBridge)
contextBridge.exposeInMainWorld('dashboardBridge', dashboardBridge)
contextBridge.exposeInMainWorld('opsBridge', opsBridge)
contextBridge.exposeInMainWorld('settingsBridge', settingsBridge)
