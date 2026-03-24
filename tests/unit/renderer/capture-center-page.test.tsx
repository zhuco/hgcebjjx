import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  BatchCapturePreviewSession,
  BatchCaptureSubmitResult,
  CaptureBridgeApi,
  CaptureHistoryRecord,
  SubmitCaptureResult
} from '../../../src/main/ipc/contracts/capture'
import { CaptureCenterPage } from '../../../src/renderer/src/features/capture/pages/CaptureCenterPage'

declare global {
  interface Window {
    captureBridge?: CaptureBridgeApi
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

describe('CaptureCenterPage', () => {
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

    if (!globalThis.ResizeObserver) {
      globalThis.ResizeObserver = class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }

    const historyRows: CaptureHistoryRecord[] = [
      {
        sourceProductId: 1,
        sourceExternalId: 'tb-90001',
        productId: 101,
        sourcePlatform: 'taobao',
        sourceUrl: 'https://item.taobao.com/item.htm?id=90001',
        title: '历史商品',
        capturedAt: '2026-03-24T10:00:00.000Z',
        snapshotPath: null,
        downloadedImagePaths: []
      }
    ]

    const previewSession: BatchCapturePreviewSession = {
      sessionId: 'session-1',
      mode: 'manual',
      status: 'parsed',
      sourcePlatform: 'taobao',
      createdAt: '2026-03-24T10:00:00.000Z',
      parsedAt: '2026-03-24T10:00:05.000Z',
      duplicatePolicy: 'skip',
      totalCount: 3,
      selectableCount: 2,
      selectedCount: 0,
      newCount: 1,
      duplicateCount: 1,
      invalidCount: 1,
      items: [
        {
          itemId: 'item-1',
          mode: 'manual',
          sourcePlatform: 'taobao',
          sourceExternalId: 'tb-10001',
          sourceUrl: 'https://item.taobao.com/item.htm?id=10001',
          status: 'new',
          selected: false
        },
        {
          itemId: 'item-2',
          mode: 'manual',
          sourcePlatform: 'taobao',
          sourceExternalId: 'tb-20001',
          sourceUrl: 'https://item.taobao.com/item.htm?id=20001',
          status: 'duplicate',
          duplicateProductId: 201,
          duplicateSourceProductRowId: 301,
          selected: false
        },
        {
          itemId: 'item-3',
          mode: 'manual',
          sourceUrl: 'not-a-url',
          status: 'invalid',
          message: 'Invalid source URL: not-a-url',
          selected: false
        }
      ]
    }

    const submitBatchResult: BatchCaptureSubmitResult = {
      sessionId: 'session-1',
      queuedCount: 1,
      skippedCount: 1,
      failedCount: 0,
      taskIds: ['task-1'],
      failedItems: []
    }

    const submitCaptureResult: SubmitCaptureResult = {
        taskId: 'task-single-1',
        sourceProductId: 1,
        productId: 101,
        sourcePlatform: 'taobao',
        sourceUrl: 'https://item.taobao.com/item.htm?id=90001',
        title: '历史商品'
      }

    window.captureBridge = {
      submitCapture: vi.fn(async () => submitCaptureResult),
      listCaptureHistory: vi.fn(async () => historyRows),
      previewBatchCapture: vi.fn(async () => ({
        ...previewSession
      })),
      submitBatchCapture: vi.fn(async () => ({
        ...submitBatchResult
      }))
    }
  })

  it('renders single capture section and batch workbench tabs', async () => {
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <CaptureCenterPage />
      </QueryClientProvider>
    )

    expect(screen.getByText('采集中心')).toBeInTheDocument()
    expect(screen.getByText('批量采集工作台')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: '列表页 URL' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: '多商品 URL' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: '多商品 URL' }))
    expect(await screen.findByRole('textbox', { name: '多商品 URL' })).toBeInTheDocument()
  })

  it('parses preview items, selects valid rows, and submits batch capture', async () => {
    const view = render(
      <QueryClientProvider client={createTestQueryClient()}>
        <CaptureCenterPage />
      </QueryClientProvider>
    )

    fireEvent.click(screen.getByRole('tab', { name: '多商品 URL' }))
    fireEvent.change(await screen.findByRole('textbox', { name: '多商品 URL' }), {
      target: {
        value: [
          'https://item.taobao.com/item.htm?id=10001',
          'https://item.taobao.com/item.htm?id=20001',
          'not-a-url'
        ].join('\n')
      }
    })
    fireEvent.click(screen.getByRole('button', { name: '解析预览' }))

    await waitFor(() => {
      expect(window.captureBridge?.previewBatchCapture).toHaveBeenCalled()
    })

    expect(await screen.findByText('新条目')).toBeInTheDocument()
    expect(screen.getByText('重复')).toBeInTheDocument()
    expect(screen.getByText('无效')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '全选有效项' }))
    expect(screen.getByText('已选 2 条')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '将所选条目加入采集队列' }))

    await waitFor(() => {
      expect(window.captureBridge?.submitBatchCapture).toHaveBeenCalledWith({
        sessionId: 'session-1',
        duplicatePolicy: 'skip',
        selectedItemIds: ['item-1', 'item-2']
      })
    })

    view.unmount()
  }, 15000)
})
