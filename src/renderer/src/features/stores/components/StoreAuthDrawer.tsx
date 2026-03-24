import { Button, Divider, Drawer, Space, Tag, Typography } from 'antd'
import type { StoreRecord } from '../../../../../main/ipc/contracts/stores'

export interface StoreAuthDrawerProps {
  open: boolean
  store: StoreRecord | null
  authorizeUrl: string | null
  onClose: () => void
  onAuthorize: () => void
  onRefresh: () => void
  onCopyCallbackAddress: () => void
}

function getPlatformLabel(platform: StoreRecord['platform']): string {
  if (platform === 'douyin') {
    return '抖音'
  }

  return '拼多多'
}

export function StoreAuthDrawer({
  open,
  store,
  authorizeUrl,
  onClose,
  onAuthorize,
  onRefresh,
  onCopyCallbackAddress
}: StoreAuthDrawerProps) {
  return (
    <Drawer
      title={store ? `${store.name} 授权管理` : '授权管理'}
      placement="right"
      open={open}
      onClose={onClose}
    >
      <Space orientation="vertical" size={12} style={{ width: '100%' }}>
        <Typography.Text type="secondary">平台</Typography.Text>
        <Typography.Text>{store ? getPlatformLabel(store.platform) : '-'}</Typography.Text>

        <Typography.Text type="secondary">授权状态</Typography.Text>
        <Tag>{store?.authStatus ?? 'expired'}</Tag>

        <Typography.Text type="secondary">授权链接（基础桩）</Typography.Text>
        <Typography.Paragraph>{authorizeUrl ?? '点击「去授权」后生成链接'}</Typography.Paragraph>

        <Divider style={{ margin: '8px 0' }} />

        <Space wrap>
          <Button type="primary" onClick={onAuthorize}>
            去授权
          </Button>
          <Button onClick={onRefresh}>刷新</Button>
          <Button onClick={onCopyCallbackAddress}>复制回调地址</Button>
        </Space>
      </Space>
    </Drawer>
  )
}
