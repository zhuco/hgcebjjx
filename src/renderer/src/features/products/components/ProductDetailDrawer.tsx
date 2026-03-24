import { Button, Checkbox, Divider, Drawer, Form, Input, Space, Tag, Typography } from 'antd'
import { useEffect } from 'react'
import type { ProductDetailRecord, ProductPatch } from '../../../../../main/ipc/contracts/products'

interface ProductDetailFormValues {
  title: string
  brand: string
  targetCategoryId: string
  manualLocks: string[]
}

export interface ProductDetailDrawerProps {
  open: boolean
  product: ProductDetailRecord | null
  loading: boolean
  saving: boolean
  onClose: () => void
  onSave: (patch: ProductPatch) => Promise<void> | void
}

const manualLockOptions = [
  { label: '标题', value: 'title' },
  { label: '品牌', value: 'brand' },
  { label: '目标类目', value: 'targetCategoryId' }
]

const fieldLabelMap: Record<string, string> = {
  title: '标题',
  brand: '品牌',
  targetCategoryId: '目标类目'
}

const platformLabelMap = {
  taobao: '淘宝',
  pdd: '拼多多',
  '1688': '1688',
  douyin: '抖音'
} as const

function renderPlatform(platform: ProductDetailRecord['sourcePlatform']) {
  if (!platform) {
    return '未知平台'
  }

  return platformLabelMap[platform]
}

function renderFieldLabel(field: string) {
  return fieldLabelMap[field] ?? field
}

export function ProductDetailDrawer({
  open,
  product,
  loading,
  saving,
  onClose,
  onSave
}: ProductDetailDrawerProps) {
  const [form] = Form.useForm<ProductDetailFormValues>()

  useEffect(() => {
    if (!product) {
      form.resetFields()
      return
    }

    form.setFieldsValue({
      title: product.title,
      brand: product.brand ?? '',
      targetCategoryId: product.targetCategoryId ?? '',
      manualLocks: product.manualLocks
    })
  }, [form, product])

  const handleFinish = async (values: ProductDetailFormValues) => {
    await onSave({
      title: values.title,
      brand: values.brand,
      targetCategoryId: values.targetCategoryId,
      manualLocks: values.manualLocks ?? []
    })
  }

  return (
    <Drawer
      title={product ? `${product.title} 详情` : '商品详情'}
      placement="right"
      forceRender
      open={open}
      onClose={onClose}
    >
      <Space orientation="vertical" size={16} style={{ width: '100%' }}>
        <Typography.Text type="secondary">基础信息</Typography.Text>
        <Space wrap>
          <Tag>{renderPlatform(product?.sourcePlatform ?? null)}</Tag>
          <Tag>{product?.autoStatus ?? '待处理'}</Tag>
          <Tag>{product?.precheckStatus ?? '未开始'}</Tag>
        </Space>
        <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
          目标店铺：{product?.targetStoreName ?? '待分配'}
        </Typography.Paragraph>
        <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
          最近更新：{product?.updatedAt ?? '-'}
        </Typography.Paragraph>

        <Divider style={{ margin: '4px 0' }} />

        <Form<ProductDetailFormValues> form={form} layout="vertical" onFinish={handleFinish}>
          <Form.Item<ProductDetailFormValues>
            label="标题"
            name="title"
            rules={[
              {
                required: true,
                message: '请输入商品标题'
              }
            ]}
          >
            <Input />
          </Form.Item>

          <Form.Item<ProductDetailFormValues> label="品牌" name="brand">
            <Input allowClear />
          </Form.Item>

          <Form.Item<ProductDetailFormValues> label="目标类目" name="targetCategoryId">
            <Input allowClear />
          </Form.Item>

          <Form.Item<ProductDetailFormValues> label="手工锁定" name="manualLocks">
            <Checkbox.Group options={manualLockOptions} />
          </Form.Item>

          <Space wrap>
            <Button type="primary" htmlType="submit" loading={saving} disabled={loading || !product}>
              保存
            </Button>
            <Button onClick={onClose}>关闭</Button>
          </Space>
        </Form>

        <Divider style={{ margin: '4px 0' }} />

        <Typography.Title level={5} style={{ margin: 0 }}>
          字段来源
        </Typography.Title>
        <Space
          orientation="vertical"
          size={8}
          style={{
            width: '100%',
            padding: 12,
            border: '1px solid #f0f0f0',
            borderRadius: 8
          }}
        >
          {(product?.fieldSources.length ?? 0) > 0 ? (
            product?.fieldSources.map((item) => (
              <Space key={item.field} style={{ width: '100%', justifyContent: 'space-between' }}>
                <Typography.Text>{item.field}</Typography.Text>
                <Typography.Text type="secondary">{item.source}</Typography.Text>
              </Space>
            ))
          ) : (
            <Typography.Text type="secondary">
              {loading ? '正在加载字段来源' : '暂无字段来源'}
            </Typography.Text>
          )}
        </Space>

        <Typography.Title level={5} style={{ margin: 0 }}>
          规则命中
        </Typography.Title>
        <Space wrap>
          {(product?.matchedRules.length ?? 0) > 0 ? (
            product?.matchedRules.map((rule) => <Tag key={rule}>{rule}</Tag>)
          ) : (
            <Typography.Text type="secondary">暂无规则命中</Typography.Text>
          )}
        </Space>

        <Typography.Title level={5} style={{ margin: 0 }}>
          待补字段
        </Typography.Title>
        <Space wrap>
          {(product?.missingFields.length ?? 0) > 0 ? (
            product?.missingFields.map((field) => <Tag key={field}>{renderFieldLabel(field)}</Tag>)
          ) : (
            <Typography.Text type="secondary">当前无必填缺口</Typography.Text>
          )}
        </Space>

        <Typography.Title level={5} style={{ margin: 0 }}>
          阻塞原因
        </Typography.Title>
        <Space wrap>
          {(product?.blockReasons.length ?? 0) > 0 ? (
            product?.blockReasons.map((reason) => (
              <Tag key={reason} color="error">
                {reason}
              </Tag>
            ))
          ) : (
            <Typography.Text type="secondary">当前无阻塞项</Typography.Text>
          )}
        </Space>

        <Typography.Title level={5} style={{ margin: 0 }}>
          建议动作
        </Typography.Title>
        <Space wrap>
          {(product?.recommendedActions.length ?? 0) > 0 ? (
            product?.recommendedActions.map((action) => (
              <Tag key={action} color="processing">
                {action}
              </Tag>
            ))
          ) : (
            <Typography.Text type="secondary">暂无建议动作</Typography.Text>
          )}
        </Space>

        <Typography.Title level={5} style={{ margin: 0 }}>
          描述
        </Typography.Title>
        <Typography.Paragraph type="secondary">
          {product?.description?.trim() ? product.description : '暂无描述'}
        </Typography.Paragraph>
      </Space>
    </Drawer>
  )
}
