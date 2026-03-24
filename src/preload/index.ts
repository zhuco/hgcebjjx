import { contextBridge, ipcRenderer } from 'electron'
import { STORES_IPC_CHANNELS, type StoreBridgeApi } from '../main/ipc/contracts/stores'

const storeBridge: StoreBridgeApi = {
  listStores: () => ipcRenderer.invoke(STORES_IPC_CHANNELS.list),
  createDemoStore: () => ipcRenderer.invoke(STORES_IPC_CHANNELS.createDemoStore),
  updateStore: (payload) => ipcRenderer.invoke(STORES_IPC_CHANNELS.updateStore, payload),
  deleteStore: (storeId) => ipcRenderer.invoke(STORES_IPC_CHANNELS.deleteStore, { storeId }),
  getAuthorizeUrl: (storeId) =>
    ipcRenderer.invoke(STORES_IPC_CHANNELS.getAuthorizeUrl, { storeId }),
  refreshAuthorization: (storeId) =>
    ipcRenderer.invoke(STORES_IPC_CHANNELS.refreshAuthorization, { storeId })
}

contextBridge.exposeInMainWorld('storeBridge', storeBridge)
