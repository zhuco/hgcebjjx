import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  PublishBridgeApi,
  PublishDetailRecord,
  PublishListItem
} from '../../../src/main/ipc/contracts/publish'
import type { ProductBridgeApi } from '../../../src/main/ipc/contracts/products'
import type { StoreBridgeApi } from '../../../src/main/ipc/contracts/stores'
import { PublishCenterPage } from '../../../src/renderer/src/features/publish/pages/PublishCenterPage'

declare global {
  interface Window {
    publishBridge?: PublishBridgeApi
    productBridge?: ProductBridgeApi
    storeBridge?: StoreBridgeApi
  }
}

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false
      }
    }
  })
}

function renderPage() {
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <PublishCenterPage />
    </QueryClientProvider>
  )
}

describe('PublishCenterPage', () => {
  beforeEach(() => {
    if (!window.matchMedia) {
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
        value: vi.fn().mockImplementation((query: string) => ({
          matches: false,
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn()
        }))
      })
    }
  })

  it('renders swimlanes, task table, detail panel, and retry entry without auto creating tasks', async () => {
    const publishItems: PublishListItem[] = [
      {
        id: '901',
        productId: '101',
        productTitle: '重试发布商品',
        storeId: '201',
        storeName: '演示店铺 PDD',
        platform: 'pdd',
        publishStatus: 'failed',
        taskStatus: 'failed',
        currentStep: '提交平台',
        remainingRetries: 1,
        errorSummary: '平台限流，等待重试',
        targetProductId: null,
        updatedAt: '2026-03-24T00:00:00.000Z',
        precheckLevel: 'green'
      }
    ]

    const publishDetails = new Map<string, PublishDetailRecord>([
      [
        '901',
        {
          ...publishItems[0],
          payloadSnapshot: {
            title: '重试发布商品',
            brand: '演示品牌'
          },
          platformReceipt: null,
          nextSuggestions: ['检查店铺限流并再次重试'],
          attempts: [
            {
              attemptNumber: 1,
              result: 'retryable_failure',
              errorMessage: '平台限流',
              at: '2026-03-24T00:00:00.000Z'
            }
          ]
        }
      ]
    ])

    const createPublishRecord = vi.fn(async () => ({ ...publishDetails.get('901')! }))
    const retryPublishRecord = vi.fn(async () => ({ ...publishDetails.get('901')! }))

    window.productBridge = {
      listProducts: vi.fn(async () => [
        {
          id: '101',
          title: '重试发布商品',
          sourcePlatform: 'taobao' as const,
          targetStoreName: null,
          autoStatus: '自动补全完成',
          precheckStatus: 'green-可直接发布，建议做发布前抽检',
          updatedAt: '2026-03-24T00:00:00.000Z',
          manualLocks: []
        }
      ]),
      getProductDetail: vi.fn(async () => {
        throw new Error('not implemented in this test')
      }),
      updateProduct: vi.fn(async () => {
        throw new Error('not implemented in this test')
      }),
      batchUpdateProducts: vi.fn(async () => ({ updatedCount: 0 }))
    }

    window.storeBridge = {
      listStores: vi.fn(async () => [
        {
          id: '201',
          name: '演示店铺 PDD',
          platform: 'pdd' as const,
          authStatus: 'valid' as const,
          expiresAt: null
        }
      ]),
      createDemoStore: vi.fn(async () => {
        throw new Error('not implemented in this test')
      }),
      updateStore: vi.fn(async () => {
        throw new Error('not implemented in this test')
      }),
      deleteStore: vi.fn(async () => ({ deleted: true })),
      getAuthorizeUrl: vi.fn(async () => 'https://example.com'),
      refreshAuthorization: vi.fn(async () => ({ expiresAt: '2027-01-01T00:00:00.000Z' }))
    }

    window.publishBridge = {
      listPublishRecords: vi.fn(async () => publishItems.map((item) => ({ ...item }))),
      getPublishDetail: vi.fn(async (publishRecordId: string) => {
        const detail = publishDetails.get(publishRecordId)
        if (!detail) {
          throw new Error(`发布记录不存在: ${publishRecordId}`)
        }
        return { ...detail }
      }),
      createPublishRecord,
      retryPublishRecord
    }

    renderPage()

    await waitFor(() => expect(screen.getByText('发布中心')).toBeInTheDocument())
    expect(screen.getByText('待发布')).toBeInTheDocument()
    expect(screen.getByText('发布中')).toBeInTheDocument()
    expect(screen.getByText('审核中')).toBeInTheDocument()
    expect(screen.getByText('失败')).toBeInTheDocument()

    await waitFor(() => expect(screen.getByRole('cell', { name: '重试发布商品' })).toBeInTheDocument())
    expect(createPublishRecord).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '查看详情' }))
    await waitFor(() => expect(screen.getByText('检查店铺限流并再次重试')).toBeInTheDocument())
    expect(screen.getByText('平台限流，等待重试')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '重新发布' }))
    await waitFor(() => expect(retryPublishRecord).toHaveBeenCalledWith('901'))
  })

  it('shows the explicit create area and does not auto create when there are no records', async () => {
    const createPublishRecord = vi.fn(async () => {
      throw new Error('not expected to resolve in this test')
    })

    window.productBridge = {
      listProducts: vi.fn(async () => [
        {
          id: '101',
          title: '黄色待确认商品',
          sourcePlatform: 'taobao' as const,
          targetStoreName: null,
          autoStatus: '自动补全完成',
          precheckStatus: 'yellow-仍需补齐关键信息后再发布',
          updatedAt: '2026-03-24T00:00:00.000Z',
          manualLocks: []
        }
      ]),
      getProductDetail: vi.fn(async () => {
        throw new Error('not implemented in this test')
      }),
      updateProduct: vi.fn(async () => {
        throw new Error('not implemented in this test')
      }),
      batchUpdateProducts: vi.fn(async () => ({ updatedCount: 0 }))
    }

    window.storeBridge = {
      listStores: vi.fn(async () => [
        {
          id: '201',
          name: '演示店铺 PDD',
          platform: 'pdd' as const,
          authStatus: 'valid' as const,
          expiresAt: null
        }
      ]),
      createDemoStore: vi.fn(async () => {
        throw new Error('not implemented in this test')
      }),
      updateStore: vi.fn(async () => {
        throw new Error('not implemented in this test')
      }),
      deleteStore: vi.fn(async () => ({ deleted: true })),
      getAuthorizeUrl: vi.fn(async () => 'https://example.com'),
      refreshAuthorization: vi.fn(async () => ({ expiresAt: '2027-01-01T00:00:00.000Z' }))
    }

    window.publishBridge = {
      listPublishRecords: vi.fn(async () => []),
      getPublishDetail: vi.fn(async () => {
        throw new Error('not implemented in this test')
      }),
      createPublishRecord,
      retryPublishRecord: vi.fn(async () => {
        throw new Error('not implemented in this test')
      })
    }

    renderPage()

    await waitFor(() => expect(screen.getByRole('button', { name: '创建发布任务' })).toBeInTheDocument())
    expect(createPublishRecord).not.toHaveBeenCalled()
    expect(screen.getByLabelText('选择商品')).toBeInTheDocument()
    expect(screen.getByLabelText('选择店铺')).toBeInTheDocument()
    expect(screen.queryByLabelText('已人工确认 yellow 商品可继续发布')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '创建发布任务' }))
    await waitFor(() => expect(createPublishRecord).not.toHaveBeenCalled())
  })

  it('disables creating a publish task for unknown precheck level products', async () => {
    const createPublishRecord = vi.fn(async () => {
      throw new Error('not expected to resolve in this test')
    })

    window.productBridge = {
      listProducts: vi.fn(async () => [
        {
          id: '101',
          title: '未知预检商品',
          sourcePlatform: 'taobao' as const,
          targetStoreName: null,
          autoStatus: '自动补全完成',
          precheckStatus: 'pending-review',
          updatedAt: '2026-03-24T00:00:00.000Z',
          manualLocks: []
        }
      ]),
      getProductDetail: vi.fn(async () => {
        throw new Error('not implemented in this test')
      }),
      updateProduct: vi.fn(async () => {
        throw new Error('not implemented in this test')
      }),
      batchUpdateProducts: vi.fn(async () => ({ updatedCount: 0 }))
    }

    window.storeBridge = {
      listStores: vi.fn(async () => [
        {
          id: '201',
          name: '演示店铺 PDD',
          platform: 'pdd' as const,
          authStatus: 'valid' as const,
          expiresAt: null
        }
      ]),
      createDemoStore: vi.fn(async () => {
        throw new Error('not implemented in this test')
      }),
      updateStore: vi.fn(async () => {
        throw new Error('not implemented in this test')
      }),
      deleteStore: vi.fn(async () => ({ deleted: true })),
      getAuthorizeUrl: vi.fn(async () => 'https://example.com'),
      refreshAuthorization: vi.fn(async () => ({ expiresAt: '2027-01-01T00:00:00.000Z' }))
    }

    window.publishBridge = {
      listPublishRecords: vi.fn(async () => []),
      getPublishDetail: vi.fn(async () => {
        throw new Error('not implemented in this test')
      }),
      createPublishRecord,
      retryPublishRecord: vi.fn(async () => {
        throw new Error('not implemented in this test')
      })
    }

    renderPage()

    const createButton = await screen.findByRole('button', { name: '创建发布任务' })
    const [productSelect, storeSelect] = await screen.findAllByRole('combobox')

    fireEvent.change(productSelect, { target: { value: '101' } })
    fireEvent.change(storeSelect, { target: { value: '201' } })

    expect(createButton).toBeDisabled()
    fireEvent.click(createButton)
    await waitFor(() => expect(createPublishRecord).not.toHaveBeenCalled())
  })
})
