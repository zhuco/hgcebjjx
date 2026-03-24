import { describe, expect, it, vi } from 'vitest'
import { CAPTURE_IPC_CHANNELS, type CaptureBridgeApi } from '../../../src/main/ipc/contracts/capture'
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
  it('exposes only approved bridge api contracts to renderer', async () => {
    vi.resetModules()
    exposeInMainWorldMock.mockReset()
    invokeMock.mockReset()

    await import('../../../src/preload/index')

    expect(exposeInMainWorldMock).toHaveBeenCalledTimes(2)

    const storeBridgeCall = exposeInMainWorldMock.mock.calls.find(
      (call) => call[0] === 'storeBridge'
    ) as [string, StoreBridgeApi] | undefined
    expect(storeBridgeCall).toBeDefined()
    expect(storeBridgeCall?.[1]).toEqual(
      expect.objectContaining({
        listStores: expect.any(Function),
        createDemoStore: expect.any(Function),
        updateStore: expect.any(Function),
        deleteStore: expect.any(Function),
        getAuthorizeUrl: expect.any(Function),
        refreshAuthorization: expect.any(Function)
      })
    )
    const storeBridge = storeBridgeCall?.[1] as StoreBridgeApi

    const captureBridgeCall = exposeInMainWorldMock.mock.calls.find(
      (call) => call[0] === 'captureBridge'
    ) as [string, CaptureBridgeApi] | undefined
    expect(captureBridgeCall).toBeDefined()
    expect(captureBridgeCall?.[1]).toEqual(
      expect.objectContaining({
        submitCapture: expect.any(Function),
        listCaptureHistory: expect.any(Function)
      })
    )
    const captureBridge = captureBridgeCall?.[1] as CaptureBridgeApi

    await storeBridge.listStores()
    await storeBridge.createDemoStore()
    await storeBridge.updateStore({ storeId: '1', name: 'test' })
    await storeBridge.deleteStore('1')
    await storeBridge.getAuthorizeUrl('1')
    await storeBridge.refreshAuthorization('1')
    await captureBridge.submitCapture({ sourceUrl: 'https://item.taobao.com/item.htm?id=1' })
    await captureBridge.listCaptureHistory()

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
    expect(invokeMock).toHaveBeenCalledWith(CAPTURE_IPC_CHANNELS.submit, {
      sourceUrl: 'https://item.taobao.com/item.htm?id=1'
    })
    expect(invokeMock).toHaveBeenCalledWith(CAPTURE_IPC_CHANNELS.listHistory)
  })
})
