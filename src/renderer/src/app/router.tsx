import { Navigate, createHashRouter } from 'react-router-dom'
import { CaptureCenterPage } from '../features/capture/pages/CaptureCenterPage'
import { PublishCenterPage } from '../features/publish/pages/PublishCenterPage'
import { ProductLibraryPage } from '../features/products/pages/ProductLibraryPage'
import { RuleCenterPage } from '../features/rules/pages/RuleCenterPage'
import { StoreListPage } from '../features/stores/pages/StoreListPage'
import { DesktopLayout } from './layout/DesktopLayout'

const PlaceholderPage = ({ title }: { title: string }) => {
  return <div>{title} 页面占位</div>
}

export const appRouter = createHashRouter([
  {
    path: '/',
    element: <DesktopLayout />,
    children: [
      { index: true, element: <PlaceholderPage title="首页仪表盘" /> },
      { path: 'capture', element: <CaptureCenterPage /> },
      { path: 'products', element: <ProductLibraryPage /> },
      { path: 'rules', element: <RuleCenterPage /> },
      { path: 'publish', element: <PublishCenterPage /> },
      { path: 'stores', element: <StoreListPage /> },
      { path: '*', element: <Navigate to="/" replace /> }
    ]
  }
])
