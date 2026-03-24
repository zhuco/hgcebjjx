import { Button, Empty, Radio, Space, Table, Tag, Typography } from 'antd'
import type { ColumnsType, TableRowSelection } from 'antd/es/table/interface'
import type {
  BatchCaptureDuplicatePolicy,
  BatchCapturePreviewItem,
  BatchCapturePreviewSession
} from '../../../../../main/ipc/contracts/capture'

const statusLabelMap: Record<BatchCapturePreviewItem['status'], string> = {
  new: '新条目',
  duplicate: '重复',
  invalid: '无效'
}

const statusColorMap: Record<BatchCapturePreviewItem['status'], string> = {
  new: 'green',
  duplicate: 'orange',
  invalid: 'red'
}

const platformLabelMap: Record<string, string> = {
  taobao: '淘宝',
  pdd: '拼多多',
  '1688': '1688',
  douyin: '抖音'
}

export interface BatchCapturePreviewTableProps {
  session: BatchCapturePreviewSession | null
  parsing: boolean
  submitting: boolean
  onDuplicatePolicyChange(policy: BatchCaptureDuplicatePolicy): void
  onSelectAllValid(): void
  onClearSelection(): void
  onReplaceSelectedItemIds(itemIds: string[]): void
  onSubmitSelected(): Promise<void> | void
}

function renderPlatform(platform?: string) {
  if (!platform) {
    return '-'
  }

  return platformLabelMap[platform] ?? platform
}

export function BatchCapturePreviewTable({
  session,
  parsing,
  submitting,
  onDuplicatePolicyChange,
  onSelectAllValid,
  onClearSelection,
  onReplaceSelectedItemIds,
  onSubmitSelected
}: BatchCapturePreviewTableProps) {
  const columns: ColumnsType<BatchCapturePreviewItem> = [
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      render: (value: BatchCapturePreviewItem['status']) => (
        <Tag color={statusColorMap[value]}>{statusLabelMap[value]}</Tag>
      )
    },
    {
      title: '平台',
      dataIndex: 'sourcePlatform',
      key: 'sourcePlatform',
      render: (value?: string) => renderPlatform(value)
    },
    {
      title: '来源商品 ID',
      dataIndex: 'sourceExternalId',
      key: 'sourceExternalId',
      render: (value?: string) => value ?? '-'
    },
    {
      title: '标题',
      dataIndex: 'title',
      key: 'title',
      render: (value?: string) => value ?? '-'
    },
    {
      title: '来源链接',
      dataIndex: 'sourceUrl',
      key: 'sourceUrl'
    },
    {
      title: '重复命中',
      key: 'duplicateHit',
      render: (_value, record) => (record.duplicateProductId ? `标准商品 #${record.duplicateProductId}` : '-')
    },
    {
      title: '提示',
      dataIndex: 'message',
      key: 'message',
      render: (value?: string) => value ?? '-'
    }
  ]

  const rowSelection: TableRowSelection<BatchCapturePreviewItem> | undefined = session
    ? {
        selectedRowKeys: session.items.filter((item) => item.selected).map((item) => item.itemId),
        onChange: (selectedRowKeys) => {
          onReplaceSelectedItemIds(selectedRowKeys.map((item) => String(item)))
        },
        getCheckboxProps: (record) => ({
          disabled: record.status === 'invalid'
        })
      }
    : undefined

  return (
    <Space orientation="vertical" size={16} style={{ width: '100%' }}>
      <Space orientation="vertical" size={4} style={{ width: '100%' }}>
        <Typography.Text strong>
          {session ? `当前状态：${session.status}` : '当前状态：待解析'}
        </Typography.Text>
        <Typography.Text type="secondary">
          {session
            ? `已选 ${session.selectedCount} 条，新增 ${session.newCount} 条，重复 ${session.duplicateCount} 条，无效 ${session.invalidCount} 条`
            : '先解析预览，再决定是否入队'}
        </Typography.Text>
      </Space>

      <Space wrap>
        <Radio.Group
          value={session?.duplicatePolicy ?? 'skip'}
          onChange={(event) => onDuplicatePolicyChange(event.target.value as BatchCaptureDuplicatePolicy)}
          disabled={!session || submitting}
        >
          <Radio.Button value="skip">重复项全部跳过</Radio.Button>
          <Radio.Button value="overwrite">重复项全部覆盖</Radio.Button>
        </Radio.Group>

        <Button onClick={onSelectAllValid} disabled={!session || submitting}>
          全选有效项
        </Button>
        <Button onClick={onClearSelection} disabled={!session || submitting}>
          清空选择
        </Button>
        <Button type="primary" loading={submitting} disabled={!session} onClick={() => onSubmitSelected()}>
          将所选条目加入采集队列
        </Button>
      </Space>

      <div data-testid="batch-capture-preview-table">
        {session ? (
          <Table<BatchCapturePreviewItem>
            rowKey={(record) => record.itemId}
            columns={columns}
            dataSource={session.items}
            rowSelection={rowSelection}
            loading={parsing}
            pagination={false}
          />
        ) : (
          <Empty description="请先解析预览" />
        )}
      </div>
    </Space>
  )
}
