import { Button, Form, Input, Space, Typography } from 'antd'
import type { BatchCaptureManualFormValues } from '../hooks/useBatchCaptureSession'

const { TextArea } = Input

export interface BatchCaptureManualFormProps {
  loading: boolean
  onSubmit(values: BatchCaptureManualFormValues): Promise<void> | void
}

export function BatchCaptureManualForm({ loading, onSubmit }: BatchCaptureManualFormProps) {
  const [form] = Form.useForm<BatchCaptureManualFormValues>()

  return (
    <Form<BatchCaptureManualFormValues>
      form={form}
      layout="vertical"
      initialValues={{
        manualUrlsText: ''
      }}
      onFinish={onSubmit}
    >
      <Form.Item<BatchCaptureManualFormValues>
        label="多商品 URL"
        name="manualUrlsText"
        rules={[
          {
            required: true,
            message: '请输入至少一条商品链接'
          }
        ]}
      >
        <TextArea
          rows={9}
          placeholder={[
            '每行一个商品详情链接',
            'https://item.taobao.com/item.htm?id=10001',
            'https://item.taobao.com/item.htm?id=10002'
          ].join('\n')}
          allowClear
        />
      </Form.Item>

      <Typography.Paragraph type="secondary" style={{ marginBottom: 12 }}>
        支持淘宝、1688、拼多多、抖音商品详情链接。
      </Typography.Paragraph>
      <Typography.Paragraph type="secondary" style={{ marginBottom: 16 }}>
        系统会自动去除空行、重复输入和无效 URL。
      </Typography.Paragraph>

      <Space>
        <Button type="primary" htmlType="submit" loading={loading}>
          解析预览
        </Button>
        <Button onClick={() => form.resetFields()} disabled={loading}>
          清空
        </Button>
      </Space>
    </Form>
  )
}
