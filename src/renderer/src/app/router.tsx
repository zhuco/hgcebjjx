import { Navigate, createHashRouter } from 'react-router-dom'
import { DesktopLayout } from './layout/DesktopLayout'

export const primaryNavItems = [
  { key: 'dashboard', label: '首页仪表盘', path: '/' },
  { key: 'capture', label: '采集中心', path: '/capture' },
  { key: 'products', label: '商品库', path: '/products' },
  { key: 'publish', label: '发布中心', path: '/publish' }
]

const PlaceholderPage = ({ title }: { title: string }) => {
  return <div>{title} 页面占位</div>
}

export const appRouter = createHashRouter([
  {
    path: '/',
    element: <DesktopLayout />,
    children: [
      { index: true, element: <PlaceholderPage title="首页仪表盘" /> },
      { path: 'capture', element: <PlaceholderPage title="采集中心" /> },
      { path: 'products', element: <PlaceholderPage title="商品库" /> },
      { path: 'publish', element: <PlaceholderPage title="发布中心" /> },
      { path: '*', element: <Navigate to="/" replace /> }
    ]
  }
])
