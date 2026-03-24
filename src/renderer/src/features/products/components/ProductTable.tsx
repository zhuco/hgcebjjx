import { Button, Space, Table, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import type { ProductListItem } from '../../../../../main/ipc/contracts/products'

export interface ProductTableProps {
  dataSource: ProductListItem[]
  loading: boolean
  selectedRowKeys: string[]
  onSelectionChange: (productIds: string[]) => void
  onOpenDetail: (productId: string) => void
}

const platformLabelMap: Record<NonNullable<ProductListItem['sourcePlatform']>, string> = {
  taobao: '淘宝',
  pdd: '拼多多',
  '1688': '1688',
  douyin: '抖音'
}

function renderPlatform(platform: ProductListItem['sourcePlatform']) {
  if (!platform) {
    return '-'
  }

  return <Tag>{platformLabelMap[platform]}</Tag>
}

function renderManualLocks(manualLocks: string[]) {
  if (manualLocks.length === 0) {
    return '-'
  }

  return `${manualLocks.length} 个字段`
}

export function ProductTable({
  dataSource,
  loading,
  selectedRowKeys,
  onSelectionChange,
  onOpenDetail
}: ProductTableProps) {
  const columns: ColumnsType<ProductListItem> = [
    {
      title: '来源平台',
      dataIndex: 'sourcePlatform',
      key: 'sourcePlatform',
      render: (value: ProductListItem['sourcePlatform']) => renderPlatform(value)
    },
    {
      title: '标题',
      dataIndex: 'title',
      key: 'title'
    },
    {
      title: '目标店铺',
      dataIndex: 'targetStoreName',
      key: 'targetStoreName',
      render: (value: string | null) => value ?? '待分配'
    },
    {
      title: '自动状态',
      dataIndex: 'autoStatus',
      key: 'autoStatus'
    },
    {
      title: '预检状态',
      dataIndex: 'precheckStatus',
      key: 'precheckStatus'
    },
    {
      title: '手工锁定',
      dataIndex: 'manualLocks',
      key: 'manualLocks',
      render: (value: string[]) => renderManualLocks(value)
    },
    {
      title: '更新时间',
      dataIndex: 'updatedAt',
      key: 'updatedAt'
    },
    {
      title: '操作',
      key: 'actions',
      render: (_value, record) => (
        <Space>
          <Button onClick={() => onOpenDetail(record.id)}>详情</Button>
        </Space>
      )
    }
  ]

  return (
    <Table<ProductListItem>
      rowKey={(record) => record.id}
      loading={loading}
      dataSource={dataSource}
      columns={columns}
      pagination={false}
      rowSelection={{
        selectedRowKeys,
        onChange: (keys) => onSelectionChange(keys.map((item) => String(item)))
      }}
    />
  )
}
