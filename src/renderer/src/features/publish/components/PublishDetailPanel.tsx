import { Button, Card, Descriptions, Empty, List, Space, Typography } from 'antd'
import type { PublishDetailRecord } from '../../../../../main/ipc/contracts/publish'

export interface PublishDetailPanelProps {
  detail: PublishDetailRecord | null
  retrying?: boolean
  onRetry?: (detail: PublishDetailRecord) => void
}

function renderJson(value: unknown) {
  return (
    <pre
      style={{
        margin: 0,
        padding: 12,
        borderRadius: 8,
        background: '#f7f7f7',
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-all'
      }}
    >
      {JSON.stringify(value, null, 2)}
    </pre>
  )
}

export function PublishDetailPanel({ detail, retrying, onRetry }: PublishDetailPanelProps) {
  if (!detail) {
    return (
      <Card title="详情面板">
        <Empty description="请选择一条发布记录" />
      </Card>
    )
  }

  const canRetry = detail.publishStatus === 'failed'

  return (
    <Space orientation="vertical" size={16} style={{ width: '100%' }}>
      <Card
        title="详情面板"
        extra={
          canRetry ? (
            <Button type="primary" loading={retrying} onClick={() => onRetry?.(detail)}>
              重新发布
            </Button>
          ) : null
        }
      >
        <Descriptions column={1} size="small">
          <Descriptions.Item label="商品">{detail.productTitle}</Descriptions.Item>
          <Descriptions.Item label="当前步骤">{detail.currentStep}</Descriptions.Item>
          <Descriptions.Item label="错误摘要">{detail.errorSummary ?? '-'}</Descriptions.Item>
        </Descriptions>
      </Card>

      <Card title="下一步建议">
        <List
          dataSource={detail.nextSuggestions}
          locale={{ emptyText: '暂无建议' }}
          renderItem={(item) => <List.Item>{item}</List.Item>}
        />
      </Card>

      <Card title="Payload 快照">{renderJson(detail.payloadSnapshot)}</Card>

      <Card title="平台回执">
        {detail.platformReceipt ? (
          renderJson(detail.platformReceipt)
        ) : (
          <Typography.Text type="secondary">暂无回执</Typography.Text>
        )}
      </Card>

      <Card title="尝试记录">
        <List
          dataSource={detail.attempts}
          locale={{ emptyText: '暂无尝试记录' }}
          renderItem={(attempt) => (
            <List.Item>
              第 {attempt.cycleNumber ?? 1} 轮 / 第 {attempt.attemptNumber} 次: {attempt.result}
              {attempt.errorMessage ? ` / ${attempt.errorMessage}` : ''}
            </List.Item>
          )}
        />
      </Card>
    </Space>
  )
}
