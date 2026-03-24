import { Button, Form, Input, Select, Space } from 'antd'
import type { SourcePlatform } from '../../../../../main/platform/sources/base-source-adapter'

export interface CaptureFormValues {
  sourceUrl: string
  sourcePlatform?: SourcePlatform
}

export interface CaptureFormProps {
  loading: boolean
  onSubmit(values: CaptureFormValues): Promise<void> | void
}

const sourcePlatformOptions: Array<{ value: SourcePlatform; label: string }> = [
  { value: 'taobao', label: '淘宝' },
  { value: 'pdd', label: '拼多多' },
  { value: '1688', label: '1688' },
  { value: 'douyin', label: '抖音' }
]

export function CaptureForm({ loading, onSubmit }: CaptureFormProps) {
  const [form] = Form.useForm<CaptureFormValues>()

  return (
    <Form<CaptureFormValues>
      form={form}
      layout="vertical"
      initialValues={{
        sourceUrl: '',
        sourcePlatform: undefined
      }}
      onFinish={onSubmit}
    >
      <Form.Item<CaptureFormValues>
        label="来源链接"
        name="sourceUrl"
        rules={[
          {
            required: true,
            message: '请输入商品链接'
          }
        ]}
      >
        <Input placeholder="例如：https://item.taobao.com/item.htm?id=10001" allowClear />
      </Form.Item>

      <Form.Item<CaptureFormValues> label="平台（可选，留空则自动识别）" name="sourcePlatform">
        <Select
          allowClear
          placeholder="自动识别"
          options={sourcePlatformOptions}
          style={{ width: 220 }}
        />
      </Form.Item>

      <Space>
        <Button type="primary" htmlType="submit" loading={loading}>
          开始采集
        </Button>
        <Button onClick={() => form.resetFields()} disabled={loading}>
          清空
        </Button>
      </Space>
    </Form>
  )
}
