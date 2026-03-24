import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DashboardBridgeApi, DashboardSummary } from '../../../src/main/ipc/contracts/dashboard'
import { App } from '../../../src/renderer/src/App'

declare global {
  interface Window {
    dashboardBridge?: DashboardBridgeApi
  }
}

describe('App shell', () => {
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

    const dashboardSummary: DashboardSummary = {
      cards: [
        { key: 'pendingCompletion', label: '待补全', value: 1, tone: 'warning' },
        { key: 'pendingPublish', label: '待发布', value: 2, tone: 'default' },
        { key: 'failedTasks', label: '失败任务', value: 0, tone: 'danger' },
        { key: 'authorizationWarnings', label: '授权预警', value: 0, tone: 'warning' }
      ],
      pendingTaskCount: 2,
      failedReasonTopList: [],
      quickEntries: []
    }

    window.dashboardBridge = {
      getSummary: vi.fn(async () => dashboardSummary)
    }
  })

  it('renders the primary navigation labels', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <App />
      </QueryClientProvider>
    )

    expect(screen.getAllByText('首页仪表盘').length).toBeGreaterThan(0)
    expect(screen.getByText('采集中心')).toBeInTheDocument()
    expect(screen.getByText('商品库')).toBeInTheDocument()
    expect(screen.getByText('发布中心')).toBeInTheDocument()
    expect(screen.getByText('任务与诊断')).toBeInTheDocument()
    expect(screen.getByText('设置与数据')).toBeInTheDocument()
  })
})
