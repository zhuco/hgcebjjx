import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { BatchCapturePreviewSession } from '../../../src/main/ipc/contracts/capture'
import { BatchCaptureSessionSummary } from '../../../src/renderer/src/features/capture/components/BatchCaptureSessionSummary'
import type { RecentBatchCaptureSummary } from '../../../src/renderer/src/features/capture/hooks/useBatchCaptureSession'

describe('BatchCaptureSessionSummary', () => {
  it('renders current session counts and recent submit summary', () => {
    const session: BatchCapturePreviewSession = {
      sessionId: 'session-1',
      mode: 'manual',
      status: 'submitted',
      sourcePlatform: 'taobao',
      createdAt: '2026-03-24T10:00:00.000Z',
      parsedAt: '2026-03-24T10:00:05.000Z',
      submittedAt: '2026-03-24T10:01:00.000Z',
      duplicatePolicy: 'skip',
      totalCount: 3,
      selectableCount: 2,
      selectedCount: 2,
      newCount: 1,
      duplicateCount: 1,
      invalidCount: 1,
      queuedCount: 1,
      skippedCount: 1,
      failedCount: 0,
      items: []
    }

    const recentSummary: RecentBatchCaptureSummary = {
      sessionId: 'session-1',
      queuedCount: 1,
      skippedCount: 1,
      failedCount: 0,
      taskIds: ['task-1'],
      failedItems: [],
      mode: 'manual',
      duplicatePolicy: 'skip',
      submittedAt: '2026-03-24T10:01:00.000Z'
    }

    const view = render(<BatchCaptureSessionSummary session={session} recentSummary={recentSummary} />)

    expect(screen.getByText('当前会话与最近提交')).toBeInTheDocument()
    expect(view.container.textContent).toContain('已选 2 条')
    expect(view.container.textContent).toContain('新增 1 条')
    expect(view.container.textContent).toContain('重复 1 条')
    expect(view.container.textContent).toContain('无效 1 条')
    expect(view.container.textContent).toContain('最近一次提交：模式 manual，规则 skip')
    expect(view.container.textContent).toContain('已入队 1 条')
    expect(view.container.textContent).toContain('跳过重复 1 条')
    expect(view.container.textContent).toContain('入队失败 0 条')
  })
})
