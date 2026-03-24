import { Alert, Card, Col, Row, Space, Statistic, Tag, Typography } from 'antd'
import { RuleSectionTabs } from '../components/RuleSectionTabs'

const overviewCards = [
  {
    title: '已接入规则',
    value: 4,
    suffix: '类'
  },
  {
    title: '当前执行模式',
    value: '规则驱动 V1'
  },
  {
    title: '下一步重点',
    value: '配置化与词库扩展'
  }
] as const

export function RuleCenterPage() {
  return (
    <Space direction="vertical" size={20} style={{ width: '100%' }}>
      <Space direction="vertical" size={6}>
        <Space align="center" wrap>
          <Typography.Title level={4} style={{ margin: 0 }}>
            规则中心
          </Typography.Title>
          <Tag color="blue">规则驱动 V1</Tag>
          <Tag>接口级预留已保留</Tag>
        </Space>
        <Typography.Text type="secondary">
          用统一视图查看一期规则能力的覆盖范围、触发提示与后续扩展方向。
        </Typography.Text>
      </Space>

      <Alert
        type="info"
        showIcon
        message="当前版本以规则驱动 V1 为主，后续会接入更完整的规则配置、词库管理与审核联动能力。"
      />

      <Row gutter={[16, 16]}>
        {overviewCards.map((item) => (
          <Col key={item.title} xs={24} md={8}>
            <Card bordered={false} style={{ background: '#fcfcfd' }}>
              {'suffix' in item ? (
                <Statistic title={item.title} value={item.value} suffix={item.suffix} />
              ) : (
                <Space direction="vertical" size={8}>
                  <Typography.Text type="secondary">{item.title}</Typography.Text>
                  <Typography.Title level={4} style={{ margin: 0 }}>
                    {item.value}
                  </Typography.Title>
                </Space>
              )}
            </Card>
          </Col>
        ))}
      </Row>

      <Card
        title="规则分区"
        extra={<Typography.Text type="secondary">按默认值、价格、库存、违禁词四个方向展开</Typography.Text>}
      >
        <RuleSectionTabs />
      </Card>
    </Space>
  )
}
