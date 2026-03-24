import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { StoreListPage } from '../../../src/renderer/src/features/stores/pages/StoreListPage'
import type { StoreBridgeApi, StoreRecord } from '../../../src/main/ipc/contracts/stores'

declare global {
  interface Window {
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

describe('StoreListPage', () => {
  beforeEach(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn(async () => undefined)
      }
    })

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

    const stores: StoreRecord[] = [
      {
        id: 'store-1',
        name: '演示店铺A',
        platform: 'pdd',
        authStatus: 'valid',
        expiresAt: '2026-12-31T23:59:59.000Z'
      }
    ]

    window.storeBridge = {
      listStores: vi.fn(async () => stores.map((store) => ({ ...store }))),
      createDemoStore: vi.fn(async () => {
        const demoStore: StoreRecord = {
          id: 'store-2',
          name: '演示店铺B',
          platform: 'douyin',
          authStatus: 'expiring',
          expiresAt: '2026-10-01T00:00:00.000Z'
        }
        stores.push(demoStore)
        return demoStore
      }),
      updateStore: vi.fn(async ({ storeId, name }: { storeId: string; name: string }) => {
        const target = stores.find((store) => store.id === storeId)
        if (!target) {
          throw new Error(`Store not found: ${storeId}`)
        }
        target.name = name
        return target
      }),
      deleteStore: vi.fn(async (storeId: string) => {
        const index = stores.findIndex((store) => store.id === storeId)
        if (index >= 0) {
          stores.splice(index, 1)
        }
        return { deleted: true }
      }),
      getAuthorizeUrl: vi.fn(async (storeId: string) => `https://mock-auth.local/${storeId}`),
      refreshAuthorization: vi.fn(async (storeId: string) => {
        const target = stores.find((store) => store.id === storeId)
        if (!target) {
          throw new Error(`Store not found: ${storeId}`)
        }
        target.authStatus = 'expiring'
        target.expiresAt = '2027-01-01T00:00:00.000Z'
        return { expiresAt: target.expiresAt }
      })
    }
  })

  it('renders store rows and auth status from query', async () => {
    const queryClient = createTestQueryClient()

    render(
      <QueryClientProvider client={queryClient}>
        <StoreListPage />
      </QueryClientProvider>
    )

    expect(screen.getByText('店铺中心')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('演示店铺A')).toBeInTheDocument())
    expect(screen.getByText('拼多多')).toBeInTheDocument()
    expect(screen.getByText('valid')).toBeInTheDocument()
  })

  it('invokes drawer actions through bridge and refreshes drawer data', async () => {
    const queryClient = createTestQueryClient()

    render(
      <QueryClientProvider client={queryClient}>
        <StoreListPage />
      </QueryClientProvider>
    )

    await waitFor(() => expect(screen.getByText('演示店铺A')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /授\s*权/ }))

    expect(await screen.findByText('去授权')).toBeInTheDocument()
    expect(screen.getByText(/刷\s*新/)).toBeInTheDocument()
    expect(screen.getByText('复制回调地址')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '去授权' }))
    await waitFor(() => {
      expect(window.storeBridge?.getAuthorizeUrl).toHaveBeenCalledWith('store-1')
    })
    expect(screen.getByText('https://mock-auth.local/store-1')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /刷\s*新/ }))
    await waitFor(() => {
      expect(window.storeBridge?.refreshAuthorization).toHaveBeenCalledWith('store-1')
    })
    await waitFor(() => {
      expect(window.storeBridge?.listStores).toHaveBeenCalledTimes(2)
    })
    const dialog = screen.getByRole('dialog')
    expect(await within(dialog).findByText('expiring')).toBeInTheDocument()
  })

  it('does not report copy success when clipboard API is unavailable', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: undefined
    })

    const queryClient = createTestQueryClient()

    render(
      <QueryClientProvider client={queryClient}>
        <StoreListPage />
      </QueryClientProvider>
    )

    await waitFor(() => expect(screen.getByText('演示店铺A')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /授\s*权/ }))
    fireEvent.click(await screen.findByRole('button', { name: '复制回调地址' }))

    expect(await screen.findByText('当前环境不支持剪贴板复制')).toBeInTheDocument()
    expect(screen.queryByText('回调地址已复制')).not.toBeInTheDocument()
  })
})
