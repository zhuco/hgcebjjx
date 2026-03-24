import { Card, List, Space, Tag, Tabs, Typography } from 'antd'

interface RuleExample {
  title: string
  status: string
  statusColor: string
  tips: string[]
}

interface RuleSection {
  key: string
  label: string
  summary: string
  scope: string
  examples: RuleExample[]
}

const sections: RuleSection[] = [
  {
    key: 'default-value',
    label: '默认值',
    summary: '为品牌、基础属性等空字段提供规则驱动的自动补全。',
    scope: '用于“只补空值”和重跑预检阶段，避免覆盖手工锁定字段。',
    examples: [
      {
        title: '品牌默认值',
        status: '已接入',
        statusColor: 'success',
        tips: ['读取 `default_value_rules` 表', '仅在字段为空且未锁定时生效', '命中后写入字段来源“自动补全”']
      },
      {
        title: '模板兜底值',
        status: '接口预留',
        statusColor: 'processing',
        tips: ['后续可按类目模板补齐颜色、尺码、季节等默认项', '当前版本先聚焦品牌与基础映射']
      }
    ]
  },
  {
    key: 'price',
    label: '价格',
    summary: '检查价格是否合法，避免零价、负价或缺失价格进入发布环节。',
    scope: '当前 V1 只做轻量判断，不拦截未提供价格的历史数据。',
    examples: [
      {
        title: '价格有效性',
        status: '已接入',
        statusColor: 'success',
        tips: ['支持读取 `price` / `minPrice` / `skuPrice`', '值小于等于 0 时标记为失败', '建议动作会提示检查 SKU 价格']
      },
      {
        title: '活动价策略',
        status: '规划中',
        statusColor: 'warning',
        tips: ['后续可增加最低毛利、促销价带、平台限价等校验']
      }
    ]
  },
  {
    key: 'inventory',
    label: '库存',
    summary: '识别库存为空、零库存或异常库存，避免无货商品误发布。',
    scope: '当前 V1 读取基础库存字段，给出预检阻塞原因与建议动作。',
    examples: [
      {
        title: '库存下限',
        status: '已接入',
        statusColor: 'success',
        tips: ['支持读取 `stock` / `inventory` / `skuStock`', '库存小于等于 0 时触发拦截', '预检状态会同步显示“需人工处理”或“待补充信息”']
      },
      {
        title: '多仓聚合',
        status: '接口预留',
        statusColor: 'processing',
        tips: ['后续可按仓库、店铺、渠道维度聚合库存状态']
      }
    ]
  },
  {
    key: 'forbidden-words',
    label: '违禁词',
    summary: '扫描标题、描述和卖点文案中的高风险措辞，阻止违规内容进入发布。',
    scope: '当前 V1 内置静态词表，先覆盖最常见高风险宣传词。',
    examples: [
      {
        title: '标题与卖点扫描',
        status: '已接入',
        statusColor: 'success',
        tips: ['命中后预检等级直接转为红色', '建议动作提示修改标题或卖点文案', '可追溯到规则命中列表']
      },
      {
        title: '行业词库',
        status: '规划中',
        statusColor: 'warning',
        tips: ['后续支持按平台、类目、行业分层维护词库']
      }
    ]
  }
]

export function RuleSectionTabs() {
  return (
    <Tabs
      items={sections.map((section) => ({
        key: section.key,
        label: section.label,
        children: (
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <Card bordered={false} style={{ background: '#f8fafc' }}>
              <Space direction="vertical" size={8}>
                <Typography.Title level={5} style={{ margin: 0 }}>
                  规则目标
                </Typography.Title>
                <Typography.Paragraph style={{ marginBottom: 0 }}>{section.summary}</Typography.Paragraph>
                <Typography.Text type="secondary">{section.scope}</Typography.Text>
              </Space>
            </Card>

            <List
              grid={{ gutter: 16, xs: 1, sm: 1, md: 2, lg: 2, xl: 2, xxl: 2 }}
              dataSource={section.examples}
              renderItem={(item) => (
                <List.Item>
                  <Card
                    title={item.title}
                    extra={
                      <Tag color={item.statusColor} bordered={false}>
                        {item.status}
                      </Tag>
                    }
                  >
                    <Space direction="vertical" size={8} style={{ width: '100%' }}>
                      {item.tips.map((tip) => (
                        <Typography.Text key={tip}>{tip}</Typography.Text>
                      ))}
                    </Space>
                  </Card>
                </List.Item>
              )}
            />
          </Space>
        )
      }))}
    />
  )
}
