import { Card, Space, Tag, Typography } from 'antd'
import type { BatchCapturePreviewSession } from '../../../../../main/ipc/contracts/capture'
import type { RecentBatchCaptureSummary } from '../hooks/useBatchCaptureSession'

export interface BatchCaptureSessionSummaryProps {
  session: BatchCapturePreviewSession | null
  recentSummary: RecentBatchCaptureSummary | null
}

export function BatchCaptureSessionSummary({
  session,
  recentSummary
}: BatchCaptureSessionSummaryProps) {
  return (
    <Card size="small" title="当前会话与最近提交">
      <Space wrap size={[8, 8]}>
        <Tag color="blue">已选 {session?.selectedCount ?? 0} 条</Tag>
        <Tag color="green">新增 {session?.newCount ?? 0} 条</Tag>
        <Tag color="orange">重复 {session?.duplicateCount ?? 0} 条</Tag>
        <Tag color="red">无效 {session?.invalidCount ?? 0} 条</Tag>
      </Space>

      <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 8 }}>
        列表页只发现链接，不直接抓详情；重复规则会对本次所选条目统一生效。
      </Typography.Paragraph>

      {recentSummary ? (
        <Typography.Paragraph style={{ marginBottom: 0 }}>
          最近一次提交：模式 {recentSummary.mode}，规则 {recentSummary.duplicatePolicy}，已入队{' '}
          {recentSummary.queuedCount} 条，跳过重复 {recentSummary.skippedCount} 条，入队失败{' '}
          {recentSummary.failedCount} 条。
        </Typography.Paragraph>
      ) : (
        <Typography.Paragraph style={{ marginBottom: 0 }} type="secondary">
          还没有批量提交记录。
        </Typography.Paragraph>
      )}
    </Card>
  )
}
