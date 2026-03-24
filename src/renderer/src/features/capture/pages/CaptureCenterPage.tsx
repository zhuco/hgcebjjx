import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Space, Table, Tag, Typography, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import type {
  CaptureHistoryRecord,
  SubmitCapturePayload
} from '../../../../../main/ipc/contracts/capture'
import { BatchCaptureWorkbench } from '../components/BatchCaptureWorkbench'
import { CaptureForm, type CaptureFormValues } from '../components/CaptureForm'
import { getCaptureBridge } from '../bridge'

const platformTagColor: Record<string, string> = {
  taobao: 'orange',
  pdd: 'red',
  '1688': 'gold',
  douyin: 'geekblue'
}

function formatPlatform(platform: CaptureHistoryRecord['sourcePlatform']) {
  if (!platform) {
    return '-'
  }
  const labelMap: Record<NonNullable<CaptureHistoryRecord['sourcePlatform']>, string> = {
    taobao: '淘宝',
    pdd: '拼多多',
    '1688': '1688',
    douyin: '抖音'
  }
  return (
    <Tag color={platformTagColor[platform] ?? 'default'} style={{ marginInlineEnd: 0 }}>
      {labelMap[platform]}
    </Tag>
  )
}

export function CaptureCenterPage() {
  const queryClient = useQueryClient()
  const [messageApi, messageContextHolder] = message.useMessage()

  const historyQuery = useQuery({
    queryKey: ['capture', 'history'],
    queryFn: () => getCaptureBridge().listCaptureHistory()
  })

  const submitMutation = useMutation({
    mutationFn: (payload: SubmitCapturePayload) => getCaptureBridge().submitCapture(payload),
    onSuccess: async (result) => {
      messageApi.success(`采集完成，已生成标准商品 #${result.productId}`)
      await queryClient.invalidateQueries({ queryKey: ['capture', 'history'] })
    },
    onError: (error) => {
      messageApi.error((error as Error).message)
    }
  })

  const columns: ColumnsType<CaptureHistoryRecord> = [
    {
      title: '平台',
      dataIndex: 'sourcePlatform',
      key: 'sourcePlatform',
      render: (value: CaptureHistoryRecord['sourcePlatform']) => formatPlatform(value)
    },
    {
      title: '标题',
      dataIndex: 'title',
      key: 'title'
    },
    {
      title: '来源链接',
      dataIndex: 'sourceUrl',
      key: 'sourceUrl',
      render: (value: string | null) => value ?? '-'
    },
    {
      title: '来源ID',
      dataIndex: 'sourceExternalId',
      key: 'sourceExternalId'
    },
    {
      title: '标准商品ID',
      dataIndex: 'productId',
      key: 'productId',
      render: (value: number | null) => value ?? '-'
    },
    {
      title: '采集时间',
      dataIndex: 'capturedAt',
      key: 'capturedAt'
    }
  ]

  const handleSubmit = async (values: CaptureFormValues) => {
    await submitMutation.mutateAsync({
      sourceUrl: values.sourceUrl,
      sourcePlatform: values.sourcePlatform
    })
  }

  return (
    <Space orientation="vertical" size={16} style={{ width: '100%' }}>
      {messageContextHolder}
      <Typography.Title level={4} style={{ margin: 0 }}>
        采集中心
      </Typography.Title>
      <CaptureForm loading={submitMutation.isPending} onSubmit={handleSubmit} />
      <BatchCaptureWorkbench />
      <div data-testid="capture-history-table">
        <Table<CaptureHistoryRecord>
          rowKey={(record) => String(record.sourceProductId)}
          columns={columns}
          dataSource={historyQuery.data ?? []}
          loading={historyQuery.isLoading}
          pagination={false}
        />
      </div>
    </Space>
  )
}
