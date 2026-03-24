import { Button, Input, Space, Typography } from 'antd'

export interface BatchEditBarProps {
  selectedCount: number
  categoryValue: string
  loading: boolean
  onCategoryChange: (value: string) => void
  onOnlyFillEmpty: () => void
  onChangeCategory: () => void
  onRerunPrecheck: () => void
}

export function BatchEditBar({
  selectedCount,
  categoryValue,
  loading,
  onCategoryChange,
  onOnlyFillEmpty,
  onChangeCategory,
  onRerunPrecheck
}: BatchEditBarProps) {
  const disabled = selectedCount === 0 || loading

  return (
    <Space
      orientation="vertical"
      size={12}
      style={{
        width: '100%',
        padding: 16,
        border: '1px solid #f0f0f0',
        borderRadius: 12,
        background: '#fafafa'
      }}
    >
      <Space style={{ width: '100%', justifyContent: 'space-between' }}>
        <Typography.Title level={5} style={{ margin: 0 }}>
          批量工具条
        </Typography.Title>
        <Typography.Text type="secondary">已选中 {selectedCount} 个商品</Typography.Text>
      </Space>

      <Space wrap>
        <Input
          value={categoryValue}
          onChange={(event) => onCategoryChange(event.target.value)}
          placeholder="请输入目标类目ID"
          style={{ width: 240 }}
          disabled={loading}
        />
        <Button onClick={onOnlyFillEmpty} disabled={disabled}>
          只补空值
        </Button>
        <Button onClick={onChangeCategory} disabled={disabled}>
          改类目
        </Button>
        <Button onClick={onRerunPrecheck} disabled={disabled}>
          重跑预检
        </Button>
      </Space>

      <Typography.Text type="secondary">
        一期先提供只补空值、批量改类目和重跑预检入口，后续再接入规则与更完整的批处理流程。
      </Typography.Text>
    </Space>
  )
}
