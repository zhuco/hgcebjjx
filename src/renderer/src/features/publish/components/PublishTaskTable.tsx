import { Button, Table, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import type { PublishListItem } from '../../../../../main/ipc/contracts/publish'

const publishStatusLabelMap: Record<PublishListItem['publishStatus'], string> = {
  ready: '待发布',
  publishing: '发布中',
  reviewing: '审核中',
  published: '已发布',
  failed: '失败'
}

const publishStatusColorMap: Record<PublishListItem['publishStatus'], string> = {
  ready: 'default',
  publishing: 'processing',
  reviewing: 'warning',
  published: 'success',
  failed: 'error'
}

export interface PublishTaskTableProps {
  items: PublishListItem[]
  loading?: boolean
  onViewDetail: (record: PublishListItem) => void
}

export function PublishTaskTable({ items, loading, onViewDetail }: PublishTaskTableProps) {
  const columns: ColumnsType<PublishListItem> = [
    {
      title: '商品',
      dataIndex: 'productTitle',
      key: 'productTitle'
    },
    {
      title: '店铺',
      dataIndex: 'storeName',
      key: 'storeName'
    },
    {
      title: '平台',
      dataIndex: 'platform',
      key: 'platform'
    },
    {
      title: '状态',
      dataIndex: 'publishStatus',
      key: 'publishStatus',
      render: (status: PublishListItem['publishStatus']) => (
        <Tag color={publishStatusColorMap[status]}>{publishStatusLabelMap[status]}</Tag>
      )
    },
    {
      title: '当前步骤',
      dataIndex: 'currentStep',
      key: 'currentStep'
    },
    {
      title: '剩余重试',
      dataIndex: 'remainingRetries',
      key: 'remainingRetries'
    },
    {
      title: '错误摘要',
      dataIndex: 'errorSummary',
      key: 'errorSummary',
      render: (value: string | null) => (value ? `摘要：${value}` : '-')
    },
    {
      title: '操作',
      key: 'actions',
      render: (_value, record) => <Button onClick={() => onViewDetail(record)}>查看详情</Button>
    }
  ]

  return (
    <Table<PublishListItem>
      rowKey={(record) => record.id}
      loading={loading}
      columns={columns}
      dataSource={items}
      pagination={false}
    />
  )
}
