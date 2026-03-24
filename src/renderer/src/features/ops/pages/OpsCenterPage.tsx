import { useMutation, useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Alert, Button, Card, Col, Input, List, Row, Select, Space, Table, Tag, Typography, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import type { OpsBridgeApi, RecoveryOutcomeFilter } from '../../../../../main/ipc/contracts/ops'
import type { PersistedTask, TaskStatus } from '../../../../../main/tasks/types'

const fallbackOpsBridge: OpsBridgeApi = {
  getDiagnostics: async () => {
    throw new Error('opsBridge 未在渲染进程上下文中注入')
  },
  exportDiagnosticBundle: async () => {
    throw new Error('opsBridge 未在渲染进程上下文中注入')
  }
}

function getOpsBridge(): OpsBridgeApi {
  return window.opsBridge ?? fallbackOpsBridge
}

const taskColumns: ColumnsType<PersistedTask> = [
  { title: '任务编号', dataIndex: 'id', key: 'id' },
  { title: '任务类型', dataIndex: 'type', key: 'type' },
  { title: '实体编号', dataIndex: 'entityId', key: 'entityId' },
  {
    title: '状态',
    dataIndex: 'status',
    key: 'status',
    render: (status: TaskStatus) => <Tag>{status}</Tag>
  },
  {
    title: '错误原因',
    dataIndex: 'lastError',
    key: 'lastError',
    render: (value: string | null) => value ?? '-'
  },
  { title: '更新时间', dataIndex: 'updatedAt', key: 'updatedAt' }
]

export function OpsCenterPage() {
  const [messageApi, messageContextHolder] = message.useMessage()
  const [status, setStatus] = useState<TaskStatus | undefined>(undefined)
  const [taskType, setTaskType] = useState<string | undefined>(undefined)
  const [entityIdKeyword, setEntityIdKeyword] = useState('')
  const [failureReason, setFailureReason] = useState<string | undefined>(undefined)
  const [recoveryOutcome, setRecoveryOutcome] = useState<RecoveryOutcomeFilter | undefined>(undefined)

  const filterPreviewQuery = useQuery({
    queryKey: ['ops', 'diagnostics-preview', status ?? 'all', taskType ?? 'all', entityIdKeyword, recoveryOutcome ?? 'all'],
    queryFn: () =>
      getOpsBridge().getDiagnostics({
        status,
        taskType,
        entityIdKeyword: entityIdKeyword.trim() || undefined,
        recoveryOutcome
      })
  })

  const diagnosticsQuery = useQuery({
    queryKey: [
      'ops',
      'diagnostics',
      status ?? 'all',
      taskType ?? 'all',
      entityIdKeyword,
      failureReason ?? 'all',
      recoveryOutcome ?? 'all'
    ],
    queryFn: () =>
      getOpsBridge().getDiagnostics({
        status,
        taskType,
        entityIdKeyword: entityIdKeyword.trim() || undefined,
        failureReason,
        recoveryOutcome
      })
  })

  const exportMutation = useMutation({
    mutationFn: () => getOpsBridge().exportDiagnosticBundle(),
    onSuccess: (result) => {
      messageApi.success(`诊断包已导出：${result.fileName}`)
    },
    onError: (error) => {
      messageApi.error((error as Error).message)
    }
  })

  const diagnostics = diagnosticsQuery.data
  const taskTypeOptions = useMemo(() => {
    const values = new Set((filterPreviewQuery.data?.tasks ?? []).map((task) => task.type))
    return Array.from(values).map((value) => ({ value, label: value }))
  }, [filterPreviewQuery.data?.tasks])
  const failureReasonOptions = (filterPreviewQuery.data?.failureClusters ?? []).map((cluster) => ({
    value: cluster.reason,
    label: `${cluster.reason} (${cluster.count})`
  }))

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      {messageContextHolder}
      <Space style={{ width: '100%', justifyContent: 'space-between' }} align="start">
        <Space direction="vertical" size={4}>
          <Typography.Title level={4} style={{ margin: 0 }}>
            任务与诊断
          </Typography.Title>
          <Typography.Text type="secondary">
            支持按任务状态、任务类型、实体编号、错误聚类和恢复结果进行强筛选。
          </Typography.Text>
        </Space>
        <Button type="primary" loading={exportMutation.isPending} onClick={() => void exportMutation.mutateAsync()}>
          导出诊断包
        </Button>
      </Space>

      <Card title="筛选条件">
        <Space wrap>
          <Select<TaskStatus | undefined>
            value={status}
            placeholder="按状态筛选"
            allowClear
            style={{ width: 160 }}
            onChange={(value) => setStatus(value)}
            options={[
              { value: 'queued', label: 'queued' },
              { value: 'running', label: 'running' },
              { value: 'succeeded', label: 'succeeded' },
              { value: 'failed', label: 'failed' },
              { value: 'paused', label: 'paused' }
            ]}
          />
          <Select<string | undefined>
            value={taskType}
            placeholder="按任务类型筛选"
            allowClear
            style={{ width: 180 }}
            onChange={(value) => setTaskType(value)}
            options={taskTypeOptions}
          />
          <Input
            value={entityIdKeyword}
            placeholder="按实体编号筛选"
            style={{ width: 220 }}
            onChange={(event) => setEntityIdKeyword(event.target.value)}
          />
          <Select<string | undefined>
            value={failureReason}
            placeholder="按错误聚类筛选"
            allowClear
            style={{ width: 240 }}
            onChange={(value) => setFailureReason(value)}
            options={failureReasonOptions}
          />
          <Select<RecoveryOutcomeFilter | undefined>
            value={recoveryOutcome}
            placeholder="按恢复结果筛选"
            allowClear
            style={{ width: 180 }}
            onChange={(value) => setRecoveryOutcome(value)}
            options={[
              { value: 'queued', label: '恢复后回到队列' },
              { value: 'failed', label: '恢复后失败' },
              { value: 'not_recovered', label: '未命中恢复记录' }
            ]}
          />
        </Space>
      </Card>

      {diagnosticsQuery.error ? <Alert type="error" showIcon message={(diagnosticsQuery.error as Error).message} /> : null}

      <Row gutter={[16, 16]} align="top">
        <Col xs={24} xl={15}>
          <Card title="任务列表" loading={diagnosticsQuery.isLoading}>
            <Table<PersistedTask>
              rowKey={(record) => record.id}
              columns={taskColumns}
              dataSource={diagnostics?.tasks ?? []}
              pagination={{ pageSize: 8 }}
            />
          </Card>
        </Col>

        <Col xs={24} xl={9}>
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <Card title="错误聚类" loading={diagnosticsQuery.isLoading}>
              <List
                dataSource={diagnostics?.failureClusters ?? []}
                locale={{ emptyText: '暂无失败任务' }}
                renderItem={(item) => (
                  <List.Item>
                    <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                      <Typography.Text>{item.reason}</Typography.Text>
                      <Tag color="error">{item.count}</Tag>
                    </Space>
                  </List.Item>
                )}
              />
            </Card>

            <Card title="恢复记录" loading={diagnosticsQuery.isLoading}>
              <List
                dataSource={diagnostics?.recoverySummary.records ?? []}
                locale={{ emptyText: '暂无恢复记录' }}
                renderItem={(item) => (
                  <List.Item>
                    <Space direction="vertical" size={2}>
                      <Typography.Text strong>{item.taskId}</Typography.Text>
                      <Typography.Text type="secondary">
                        {item.fromStatus} {'->'} {item.toStatus}
                      </Typography.Text>
                      <Typography.Text>{item.reason}</Typography.Text>
                    </Space>
                  </List.Item>
                )}
              />
            </Card>
          </Space>
        </Col>
      </Row>
    </Space>
  )
}
