import { Navigate, createHashRouter } from 'react-router-dom'
import { CaptureCenterPage } from '../features/capture/pages/CaptureCenterPage'
import { DashboardPage } from '../features/dashboard/pages/DashboardPage'
import { OpsCenterPage } from '../features/ops/pages/OpsCenterPage'
import { PublishCenterPage } from '../features/publish/pages/PublishCenterPage'
import { ProductLibraryPage } from '../features/products/pages/ProductLibraryPage'
import { RuleCenterPage } from '../features/rules/pages/RuleCenterPage'
import { SettingsPage } from '../features/settings/pages/SettingsPage'
import { StoreListPage } from '../features/stores/pages/StoreListPage'
import { DesktopLayout } from './layout/DesktopLayout'

export const appRouter = createHashRouter([
  {
    path: '/',
    element: <DesktopLayout />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'capture', element: <CaptureCenterPage /> },
      { path: 'products', element: <ProductLibraryPage /> },
      { path: 'rules', element: <RuleCenterPage /> },
      { path: 'publish', element: <PublishCenterPage /> },
      { path: 'stores', element: <StoreListPage /> },
      { path: 'ops', element: <OpsCenterPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: '*', element: <Navigate to="/" replace /> }
    ]
  }
])
