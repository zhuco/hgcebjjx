import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SettingsBridgeApi } from '../../../src/main/ipc/contracts/settings'
import { SettingsPage } from '../../../src/renderer/src/features/settings/pages/SettingsPage'

declare global {
  interface Window {
    settingsBridge?: SettingsBridgeApi
  }
}

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false
      }
    }
  })
}

describe('SettingsPage', () => {
  beforeEach(() => {
    if (!window.matchMedia) {
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
        value: vi.fn().mockImplementation((query: string) => ({
          matches: false,
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn()
        }))
      })
    }

    window.settingsBridge = {
      getPathSettings: vi.fn(async () => ({
        paths: {
          rootDir: 'C:/tmp/hgcebjjx',
          dataRootPath: 'C:/tmp/hgcebjjx/data',
          dbPath: 'C:/tmp/hgcebjjx/data/app.db',
          imageRootPath: 'C:/tmp/hgcebjjx/images',
          snapshotRootPath: 'C:/tmp/hgcebjjx/snapshots',
          logRootPath: 'C:/tmp/hgcebjjx/logs',
          backupRootPath: 'C:/tmp/hgcebjjx/backups'
        },
        restartRequired: false
      })),
      savePathSettings: vi.fn(async () => ({
        paths: {
          rootDir: 'C:/tmp/hgcebjjx',
          dataRootPath: 'C:/tmp/hgcebjjx/data',
          dbPath: 'C:/tmp/hgcebjjx/data/app.db',
          imageRootPath: 'C:/tmp/hgcebjjx/images',
          snapshotRootPath: 'C:/tmp/hgcebjjx/snapshots',
          logRootPath: 'C:/tmp/hgcebjjx/logs',
          backupRootPath: 'C:/tmp/hgcebjjx/backups'
        },
        restartRequired: false
      })),
      getBackupManifest: vi.fn(async () => ({
        rootDir: 'C:/tmp/hgcebjjx',
        generatedAt: '2026-03-24T00:00:00.000Z',
        items: []
      }))
    }
  })

  it('展示数据目录字段而不是数据库文件字段', async () => {
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <SettingsPage />
      </QueryClientProvider>
    )

    await waitFor(() => expect(screen.getByLabelText('数据目录')).toBeInTheDocument())
    expect(screen.queryByLabelText('数据库文件')).not.toBeInTheDocument()
  })
})
