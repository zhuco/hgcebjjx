import { describe, expect, it, vi } from 'vitest'
import { CAPTURE_IPC_CHANNELS, type CaptureBridgeApi } from '../../../src/main/ipc/contracts/capture'
import { PUBLISH_IPC_CHANNELS, type PublishBridgeApi } from '../../../src/main/ipc/contracts/publish'
import { PRODUCTS_IPC_CHANNELS, type ProductBridgeApi } from '../../../src/main/ipc/contracts/products'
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

    expect(exposeInMainWorldMock).toHaveBeenCalledTimes(4)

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

    const productBridgeCall = exposeInMainWorldMock.mock.calls.find(
      (call) => call[0] === 'productBridge'
    ) as [string, ProductBridgeApi] | undefined
    expect(productBridgeCall).toBeDefined()
    expect(productBridgeCall?.[1]).toEqual(
      expect.objectContaining({
        listProducts: expect.any(Function),
        getProductDetail: expect.any(Function),
        updateProduct: expect.any(Function),
        batchUpdateProducts: expect.any(Function)
      })
    )
    const productBridge = productBridgeCall?.[1] as ProductBridgeApi

    const publishBridgeCall = exposeInMainWorldMock.mock.calls.find(
      (call) => call[0] === 'publishBridge'
    ) as [string, PublishBridgeApi] | undefined
    expect(publishBridgeCall).toBeDefined()
    expect(publishBridgeCall?.[1]).toEqual(
      expect.objectContaining({
        listPublishRecords: expect.any(Function),
        getPublishDetail: expect.any(Function),
        createPublishRecord: expect.any(Function),
        retryPublishRecord: expect.any(Function)
      })
    )
    const publishBridge = publishBridgeCall?.[1] as PublishBridgeApi

    await storeBridge.listStores()
    await storeBridge.createDemoStore()
    await storeBridge.updateStore({ storeId: '1', name: 'test' })
    await storeBridge.deleteStore('1')
    await storeBridge.getAuthorizeUrl('1')
    await storeBridge.refreshAuthorization('1')
    await captureBridge.submitCapture({ sourceUrl: 'https://item.taobao.com/item.htm?id=1' })
    await captureBridge.listCaptureHistory()
    await productBridge.listProducts()
    await productBridge.getProductDetail('1')
    await productBridge.updateProduct({
      productId: '1',
      patch: {
        title: '测试商品'
      }
    })
    await productBridge.batchUpdateProducts({
      productIds: ['1'],
      rerunPrecheck: true
    })
    await publishBridge.listPublishRecords()
    await publishBridge.getPublishDetail('1')
    await publishBridge.createPublishRecord({
      productId: '1',
      storeId: '2',
      manualConfirmYellow: true
    })
    await publishBridge.retryPublishRecord('1')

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
    expect(invokeMock).toHaveBeenCalledWith(PRODUCTS_IPC_CHANNELS.list)
    expect(invokeMock).toHaveBeenCalledWith(PRODUCTS_IPC_CHANNELS.detail, {
      productId: '1'
    })
    expect(invokeMock).toHaveBeenCalledWith(PRODUCTS_IPC_CHANNELS.update, {
      productId: '1',
      patch: {
        title: '测试商品'
      }
    })
    expect(invokeMock).toHaveBeenCalledWith(PRODUCTS_IPC_CHANNELS.batchUpdate, {
      productIds: ['1'],
      rerunPrecheck: true
    })
    expect(invokeMock).toHaveBeenCalledWith(PUBLISH_IPC_CHANNELS.list)
    expect(invokeMock).toHaveBeenCalledWith(PUBLISH_IPC_CHANNELS.detail, {
      publishRecordId: '1'
    })
    expect(invokeMock).toHaveBeenCalledWith(PUBLISH_IPC_CHANNELS.create, {
      productId: '1',
      storeId: '2',
      manualConfirmYellow: true
    })
    expect(invokeMock).toHaveBeenCalledWith(PUBLISH_IPC_CHANNELS.retry, {
      publishRecordId: '1'
    })
  })
})
