import { Layout, Menu, Typography } from 'antd'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { primaryNavItems } from '../navigation'

const { Content, Header, Sider } = Layout

export function DesktopLayout() {
  const navigate = useNavigate()
  const location = useLocation()

  const selectedKey = primaryNavItems.find((item) => item.path === location.pathname)?.key ?? 'dashboard'

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider width={232} theme="light">
        <div
          style={{
            height: 64,
            display: 'flex',
            alignItems: 'center',
            padding: '0 16px',
            fontSize: 18,
            fontWeight: 600
          }}
        >
          恒策搬家
        </div>
        <Menu
          mode="inline"
          selectedKeys={[selectedKey]}
          items={primaryNavItems.map((item) => ({ key: item.key, label: item.label }))}
          onClick={({ key }) => {
            const target = primaryNavItems.find((item) => item.key === key)
            if (target) {
              navigate(target.path)
            }
          }}
        />
      </Sider>
      <Layout>
        <Header
          style={{
            background: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            padding: '0 24px',
            borderBottom: '1px solid #f0f0f0'
          }}
        >
          <Typography.Text type="secondary">诊断、设置与发布前加固版</Typography.Text>
        </Header>
        <Content
          style={{
            margin: 24,
            padding: 24,
            background: '#ffffff',
            borderRadius: 12
          }}
        >
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  )
}
