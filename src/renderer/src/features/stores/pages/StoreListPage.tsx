import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Space, Table, Typography, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useEffect, useState } from 'react'
import type { StoreBridgeApi, StoreRecord } from '../../../../../main/ipc/contracts/stores'
import { StoreAuthDrawer } from '../components/StoreAuthDrawer'

const platformLabelMap: Record<StoreRecord['platform'], string> = {
  pdd: '拼多多',
  douyin: '抖音'
}

const fallbackBridge: StoreBridgeApi = {
  listStores: async () => {
    throw new Error('storeBridge is not available in renderer context')
  },
  createDemoStore: async () => {
    throw new Error('storeBridge is not available in renderer context')
  },
  updateStore: async () => {
    throw new Error('storeBridge is not available in renderer context')
  },
  deleteStore: async () => {
    throw new Error('storeBridge is not available in renderer context')
  },
  getAuthorizeUrl: async () => {
    throw new Error('storeBridge is not available in renderer context')
  },
  refreshAuthorization: async () => {
    throw new Error('storeBridge is not available in renderer context')
  }
}

function getStoreBridge(): StoreBridgeApi {
  return window.storeBridge ?? fallbackBridge
}

export function StoreListPage() {
  const queryClient = useQueryClient()
  const [messageApi, messageContextHolder] = message.useMessage()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [selectedStore, setSelectedStore] = useState<StoreRecord | null>(null)
  const [authorizeUrl, setAuthorizeUrl] = useState<string | null>(null)

  const storesQuery = useQuery({
    queryKey: ['stores', 'list'],
    queryFn: () => getStoreBridge().listStores()
  })

  const createDemoStoreMutation = useMutation({
    mutationFn: () => getStoreBridge().createDemoStore(),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['stores', 'list'] })
    }
  })

  const refreshAuthorizationMutation = useMutation({
    mutationFn: (storeId: string) => getStoreBridge().refreshAuthorization(storeId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['stores', 'list'] })
    }
  })

  useEffect(() => {
    if (!selectedStore) {
      return
    }

    const latestStore = storesQuery.data?.find((store) => store.id === selectedStore.id)
    if (!latestStore) {
      setSelectedStore(null)
      setDrawerOpen(false)
      return
    }

    const changed =
      latestStore.name !== selectedStore.name ||
      latestStore.platform !== selectedStore.platform ||
      latestStore.authStatus !== selectedStore.authStatus ||
      latestStore.expiresAt !== selectedStore.expiresAt

    if (changed) {
      setSelectedStore(latestStore)
    }
  }, [selectedStore, storesQuery.data])

  const updateStoreMutation = useMutation({
    mutationFn: (payload: { storeId: string; name: string }) => getStoreBridge().updateStore(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['stores', 'list'] })
    }
  })

  const deleteStoreMutation = useMutation({
    mutationFn: (storeId: string) => getStoreBridge().deleteStore(storeId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['stores', 'list'] })
    }
  })

  const columns: ColumnsType<StoreRecord> = [
    {
      title: '平台',
      dataIndex: 'platform',
      key: 'platform',
      render: (platform: StoreRecord['platform']) => platformLabelMap[platform]
    },
    {
      title: '店铺名',
      dataIndex: 'name',
      key: 'name'
    },
    {
      title: '授权状态',
      dataIndex: 'authStatus',
      key: 'authStatus'
    },
    {
      title: '到期时间',
      dataIndex: 'expiresAt',
      key: 'expiresAt',
      render: (expiresAt: string | null) => expiresAt ?? '-'
    },
    {
      title: '操作',
      key: 'actions',
      render: (_value, store) => (
        <Space>
          <Button
            onClick={() => {
              setSelectedStore(store)
              setAuthorizeUrl(null)
              setDrawerOpen(true)
            }}
          >
            授权
          </Button>
          <Button
            onClick={async () => {
              const nextName = window.prompt('请输入新的店铺名称', store.name)
              if (!nextName || nextName.trim() === store.name) {
                return
              }

              try {
                await updateStoreMutation.mutateAsync({ storeId: store.id, name: nextName })
                messageApi.success('店铺名称已更新')
              } catch (error) {
                messageApi.error((error as Error).message)
              }
            }}
          >
            重命名
          </Button>
          <Button
            danger
            onClick={async () => {
              try {
                await deleteStoreMutation.mutateAsync(store.id)
                if (selectedStore?.id === store.id) {
                  setDrawerOpen(false)
                  setSelectedStore(null)
                }
                messageApi.success('店铺已删除')
              } catch (error) {
                messageApi.error((error as Error).message)
              }
            }}
          >
            删除
          </Button>
        </Space>
      )
    }
  ]

  const callbackAddress = selectedStore
    ? `https://localhost/callback/${selectedStore.platform}/${selectedStore.id}`
    : ''

  const handleCreateDemoStore = async () => {
    try {
      await createDemoStoreMutation.mutateAsync()
      messageApi.success('演示店铺已创建')
    } catch (error) {
      messageApi.error((error as Error).message)
    }
  }

  const handleAuthorize = async () => {
    if (!selectedStore) {
      return
    }

    try {
      const url = await getStoreBridge().getAuthorizeUrl(selectedStore.id)
      setAuthorizeUrl(url)
      messageApi.info('授权链接已生成（基础桩）')
    } catch (error) {
      messageApi.error((error as Error).message)
    }
  }

  const handleRefreshAuthorization = async () => {
    if (!selectedStore) {
      return
    }

    try {
      await refreshAuthorizationMutation.mutateAsync(selectedStore.id)
      messageApi.success('授权状态已刷新')
    } catch (error) {
      messageApi.error((error as Error).message)
    }
  }

  const handleCopyCallbackAddress = async () => {
    if (!callbackAddress) {
      return
    }

    if (!navigator.clipboard?.writeText) {
      messageApi.warning('当前环境不支持剪贴板复制')
      return
    }

    try {
      await navigator.clipboard.writeText(callbackAddress)
      messageApi.success('回调地址已复制')
    } catch (error) {
      messageApi.error((error as Error).message)
    }
  }

  return (
    <Space orientation="vertical" size={16} style={{ width: '100%' }}>
      {messageContextHolder}
      <Space style={{ width: '100%', justifyContent: 'space-between' }}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          店铺中心
        </Typography.Title>
        <Button type="primary" onClick={handleCreateDemoStore} loading={createDemoStoreMutation.isPending}>
          新增演示店铺
        </Button>
      </Space>

      <Table<StoreRecord>
        rowKey={(record) => record.id}
        loading={storesQuery.isLoading}
        columns={columns}
        dataSource={storesQuery.data ?? []}
        pagination={false}
      />

      <StoreAuthDrawer
        open={drawerOpen}
        store={selectedStore}
        authorizeUrl={authorizeUrl}
        onClose={() => setDrawerOpen(false)}
        onAuthorize={handleAuthorize}
        onRefresh={handleRefreshAuthorization}
        onCopyCallbackAddress={handleCopyCallbackAddress}
      />
    </Space>
  )
}
