import { describe, expect, it, vi } from 'vitest'
import { STORES_IPC_CHANNELS, type StoreBridgeApi } from '../../../src/main/ipc/contracts/stores'

const { exposeInMainWorldMock, invokeMock } = vi.hoisted(() => {
  return {
    exposeInMainWorldMock: vi.fn(),
    invokeMock: vi.fn()
  }
})

vi.mock('electron', () => {
  return {
    contextBridge: {
      exposeInMainWorld: exposeInMainWorldMock
    },
    ipcRenderer: {
      invoke: invokeMock
    }
  }
})

describe('preload shell boundary', () => {
  it('exposes only store bridge api contracts to renderer', async () => {
    vi.resetModules()
    exposeInMainWorldMock.mockReset()
    invokeMock.mockReset()

    await import('../../../src/preload/index')

    expect(exposeInMainWorldMock).toHaveBeenCalledTimes(1)
    const [apiKey, api] = exposeInMainWorldMock.mock.calls[0] as [string, StoreBridgeApi]
    expect(apiKey).toBe('storeBridge')
    expect(api).toEqual(
      expect.objectContaining({
        listStores: expect.any(Function),
        createDemoStore: expect.any(Function),
        updateStore: expect.any(Function),
        deleteStore: expect.any(Function),
        getAuthorizeUrl: expect.any(Function),
        refreshAuthorization: expect.any(Function)
      })
    )

    await api.listStores()
    await api.createDemoStore()
    await api.updateStore({ storeId: '1', name: 'test' })
    await api.deleteStore('1')
    await api.getAuthorizeUrl('1')
    await api.refreshAuthorization('1')

    expect(invokeMock).toHaveBeenCalledWith(STORES_IPC_CHANNELS.list)
    expect(invokeMock).toHaveBeenCalledWith(STORES_IPC_CHANNELS.createDemoStore)
    expect(invokeMock).toHaveBeenCalledWith(STORES_IPC_CHANNELS.updateStore, {
      storeId: '1',
      name: 'test'
    })
    expect(invokeMock).toHaveBeenCalledWith(STORES_IPC_CHANNELS.deleteStore, {
      storeId: '1'
    })
    expect(invokeMock).toHaveBeenCalledWith(STORES_IPC_CHANNELS.getAuthorizeUrl, {
      storeId: '1'
    })
    expect(invokeMock).toHaveBeenCalledWith(STORES_IPC_CHANNELS.refreshAuthorization, {
      storeId: '1'
    })
  })
})
