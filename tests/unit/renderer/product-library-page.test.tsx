import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  ProductBridgeApi,
  ProductDetailRecord,
  ProductListItem
} from '../../../src/main/ipc/contracts/products'
import { ProductLibraryPage } from '../../../src/renderer/src/features/products/pages/ProductLibraryPage'

declare global {
  interface Window {
    productBridge?: ProductBridgeApi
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

describe('ProductLibraryPage', () => {
  beforeEach(() => {
    const nativeGetComputedStyle = window.getComputedStyle.bind(window)
    Object.defineProperty(window, 'getComputedStyle', {
      writable: true,
      value: (element: Element) => nativeGetComputedStyle(element)
    })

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

    const products: ProductListItem[] = [
      {
        id: '101',
        title: '测试商品 A',
        sourcePlatform: 'taobao',
        targetStoreName: '演示店铺 A',
        autoStatus: '待处理',
        precheckStatus: '未开始',
        updatedAt: '2026-03-24T00:00:00.000Z',
        manualLocks: ['brand']
      }
    ]

    const details = new Map<string, ProductDetailRecord>([
      [
        '101',
        {
          id: '101',
          title: '测试商品 A',
          description: null,
          brand: '原品牌',
          targetCategoryId: null,
          sourcePlatform: 'taobao',
          targetStoreName: '演示店铺 A',
          autoStatus: '待处理',
          precheckStatus: '未开始',
          updatedAt: '2026-03-24T00:00:00.000Z',
          manualLocks: ['brand'],
          fieldSources: [
            {
              field: 'brand',
              source: 'manual'
            }
          ],
          matchedRules: ['默认品牌规则'],
          recommendedActions: [],
          blockReasons: [],
          missingFields: []
        }
      ]
    ])

    window.productBridge = {
      listProducts: vi.fn(async () => products.map((item) => ({ ...item }))),
      getProductDetail: vi.fn(async (productId: string) => {
        const detail = details.get(productId)
        if (!detail) {
          throw new Error(`商品不存在: ${productId}`)
        }

        return { ...detail }
      }),
      updateProduct: vi.fn(async ({ productId, patch }) => {
        const detail = details.get(productId)
        if (!detail) {
          throw new Error(`商品不存在: ${productId}`)
        }

        const nextManualLocks = patch.manualLocks ?? detail.manualLocks
        const updated: ProductDetailRecord = {
          ...detail,
          title: patch.title ?? detail.title,
          brand: patch.brand ?? detail.brand,
          targetCategoryId: patch.targetCategoryId ?? detail.targetCategoryId,
          manualLocks: nextManualLocks
        }
        details.set(productId, updated)
        return { ...updated }
      }),
      batchUpdateProducts: vi.fn(async () => ({
        updatedCount: 0
      }))
    }
  })

  it('能渲染只补空值批量动作', async () => {
    const queryClient = createTestQueryClient()

    render(
      <QueryClientProvider client={queryClient}>
        <ProductLibraryPage />
      </QueryClientProvider>
    )

    await waitFor(() => expect(screen.getByText('测试商品 A')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: '只补空值' })).toBeInTheDocument()
  })

  it('打开详情抽屉后能看到手工锁定', async () => {
    const queryClient = createTestQueryClient()

    render(
      <QueryClientProvider client={queryClient}>
        <ProductLibraryPage />
      </QueryClientProvider>
    )

    await waitFor(() => expect(screen.getByText('测试商品 A')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /详\s*情/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('手工锁定')).toBeInTheDocument()
  })
})
