import { Button, Form, Input, Space } from 'antd'
import { useEffect } from 'react'
import type { PathSettings } from '../../../../../main/ipc/contracts/settings'

export interface PathSettingsFormProps {
  initialValues: PathSettings
  saving: boolean
  onSubmit(values: PathSettings): void
}

const fieldMetas: Array<{ name: keyof PathSettings; label: string }> = [
  { name: 'rootDir', label: '应用根目录' },
  { name: 'dataRootPath', label: '数据目录' },
  { name: 'imageRootPath', label: '图片目录' },
  { name: 'snapshotRootPath', label: '快照目录' },
  { name: 'logRootPath', label: '日志目录' },
  { name: 'backupRootPath', label: '备份目录' }
]

export function PathSettingsForm({ initialValues, saving, onSubmit }: PathSettingsFormProps) {
  const [form] = Form.useForm<PathSettings>()

  useEffect(() => {
    form.setFieldsValue(initialValues)
  }, [form, initialValues])

  return (
    <Form<PathSettings>
      form={form}
      layout="vertical"
      initialValues={initialValues}
      onFinish={(values) => onSubmit({ ...initialValues, ...values })}
    >
      {fieldMetas.map((field) => (
        <Form.Item<PathSettings>
          key={field.name}
          name={field.name}
          label={field.label}
          rules={[{ required: true, message: `请填写${field.label}` }]}
        >
          <Input />
        </Form.Item>
      ))}

      <Space>
        <Button type="primary" htmlType="submit" loading={saving}>
          保存设置
        </Button>
        <Button onClick={() => form.resetFields()}>恢复当前值</Button>
      </Space>
    </Form>
  )
}
