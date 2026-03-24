import { Button, Form, Input, InputNumber, Select, Space, Typography } from 'antd'
import type { SourcePlatform } from '../../../../../main/platform/sources/base-source-adapter'
import type { BatchCaptureListingFormValues } from '../hooks/useBatchCaptureSession'

export interface BatchCaptureListingFormProps {
  loading: boolean
  onSubmit(values: BatchCaptureListingFormValues): Promise<void> | void
}

const sourcePlatformOptions: Array<{ value: SourcePlatform; label: string }> = [
  { value: 'taobao', label: '淘宝' },
  { value: 'pdd', label: '拼多多' },
  { value: '1688', label: '1688' },
  { value: 'douyin', label: '抖音' }
]

export function BatchCaptureListingForm({ loading, onSubmit }: BatchCaptureListingFormProps) {
  const [form] = Form.useForm<BatchCaptureListingFormValues>()

  return (
    <Form<BatchCaptureListingFormValues>
      form={form}
      layout="vertical"
      initialValues={{
        listingUrl: '',
        sourcePlatform: undefined,
        pageLimit: 3
      }}
      onFinish={onSubmit}
    >
      <Form.Item<BatchCaptureListingFormValues>
        label="列表页 URL"
        name="listingUrl"
        rules={[
          {
            required: true,
            message: '请输入列表页 URL'
          }
        ]}
      >
        <Input placeholder="例如：https://s.taobao.com/search?q=运动鞋" allowClear />
      </Form.Item>

      <Form.Item<BatchCaptureListingFormValues> label="平台（可选，留空则自动识别）" name="sourcePlatform">
        <Select allowClear placeholder="自动识别" options={sourcePlatformOptions} />
      </Form.Item>

      <Form.Item<BatchCaptureListingFormValues>
        label="最大翻页 / 滚动加载数量"
        name="pageLimit"
        rules={[
          {
            required: true,
            message: '请输入翻页 / 滚动上限'
          }
        ]}
      >
        <InputNumber min={1} precision={0} style={{ width: '100%' }} />
      </Form.Item>

      <Typography.Paragraph type="secondary" style={{ marginBottom: 12 }}>
        列表页阶段只负责发现详情链接，详情采集会在入队后异步执行。
      </Typography.Paragraph>
      <Typography.Paragraph type="secondary" style={{ marginBottom: 16 }}>
        翻页 / 滚动上限由你本次手动填写，系统不会默认无限抓取。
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
