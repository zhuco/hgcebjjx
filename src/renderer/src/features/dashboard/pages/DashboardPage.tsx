import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Card, Col, List, Row, Space, Statistic, Tag, Typography } from 'antd'
import { Link } from 'react-router-dom'
import type { DashboardBridgeApi, DashboardStatusCard } from '../../../../../main/ipc/contracts/dashboard'

const toneColorMap: Record<DashboardStatusCard['tone'], string> = {
  default: '#1677ff',
  warning: '#d48806',
  danger: '#cf1322'
}

const fallbackDashboardBridge: DashboardBridgeApi = {
  getSummary: async () => {
    throw new Error('dashboardBridge 未在渲染进程上下文中注入')
  }
}

function getDashboardBridge(): DashboardBridgeApi {
  return window.dashboardBridge ?? fallbackDashboardBridge
}

export function DashboardPage() {
  const summaryQuery = useQuery({
    queryKey: ['dashboard', 'summary'],
    queryFn: () => getDashboardBridge().getSummary()
  })

  const summary = summaryQuery.data

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Space direction="vertical" size={4}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          首页仪表盘
        </Typography.Title>
        <Typography.Text type="secondary">先看任务压力，再看异常聚合和快捷入口。</Typography.Text>
      </Space>

      {summaryQuery.error ? <Alert type="error" showIcon message={(summaryQuery.error as Error).message} /> : null}

      <Row gutter={[16, 16]}>
        {(summary?.cards ?? []).map((card) => (
          <Col key={card.key} xs={24} sm={12} lg={6}>
            <Card>
              <Statistic title={card.label} value={card.value} valueStyle={{ color: toneColorMap[card.tone] }} />
            </Card>
          </Col>
        ))}
      </Row>

      <Row gutter={[16, 16]} align="top">
        <Col xs={24} lg={14}>
          <Card title="任务分发台" loading={summaryQuery.isLoading}>
            <Space direction="vertical" size={12} style={{ width: '100%' }}>
              <Typography.Text>
                当前需要优先处理的任务总数：<Typography.Text strong>{summary?.pendingTaskCount ?? 0}</Typography.Text>
              </Typography.Text>
              <Space wrap>
                <Button type="primary">
                  <Link to="/ops">进入任务与诊断</Link>
                </Button>
                <Button>
                  <Link to="/publish">进入发布中心</Link>
                </Button>
              </Space>
            </Space>
          </Card>
        </Col>

        <Col xs={24} lg={10}>
          <Card title="异常聚合台" loading={summaryQuery.isLoading}>
            <List
              dataSource={summary?.failedReasonTopList ?? []}
              locale={{ emptyText: '暂无失败聚类' }}
              renderItem={(item) => (
                <List.Item>
                  <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                    <Typography.Text>{item.reason}</Typography.Text>
                    <Tag color="error">{item.count} 条</Tag>
                  </Space>
                </List.Item>
              )}
            />
          </Card>
        </Col>
      </Row>

      <Card title="快捷入口" loading={summaryQuery.isLoading}>
        <Space wrap>
          {(summary?.quickEntries ?? []).map((entry) => (
            <Button key={entry.key}>
              <Link to={entry.path}>{entry.label}</Link>
            </Button>
          ))}
        </Space>
      </Card>
    </Space>
  )
}
