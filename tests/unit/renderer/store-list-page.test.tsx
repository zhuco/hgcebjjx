import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { StoreListPage } from '../../../src/renderer/src/features/stores/pages/StoreListPage'
import type { StoreRecord } from '../../../src/main/ipc/contracts/stores'

interface StoreBridge {
  listStores: () => Promise<StoreRecord[]>
  createDemoStore: () => Promise<StoreRecord>
  getAuthorizeUrl: (storeId: string) => Promise<string>
  refreshAuthorization: (storeId: string) => Promise<{ expiresAt: string }>
}

declare global {
  interface Window {
    storeBridge?: StoreBridge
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
      listStores: vi.fn(async () => stores),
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
      getAuthorizeUrl: vi.fn(async (storeId: string) => `https://mock-auth.local/${storeId}`),
      refreshAuthorization: vi.fn(async () => ({ expiresAt: '2027-01-01T00:00:00.000Z' }))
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

  it('opens authorization drawer and exposes foundation actions', async () => {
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
  })
})
