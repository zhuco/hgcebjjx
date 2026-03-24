import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Checkbox, Col, Row, Space, Statistic, Typography, message } from 'antd'
import { useState } from 'react'
import type { PublishBridgeApi, PublishListItem } from '../../../../../main/ipc/contracts/publish'
import type { ProductBridgeApi } from '../../../../../main/ipc/contracts/products'
import type { StoreBridgeApi } from '../../../../../main/ipc/contracts/stores'
import { PublishDetailPanel } from '../components/PublishDetailPanel'
import { PublishTaskTable } from '../components/PublishTaskTable'

const fallbackPublishBridge: PublishBridgeApi = {
  listPublishRecords: async () => {
    throw new Error('publishBridge is not available in renderer context')
  },
  getPublishDetail: async () => {
    throw new Error('publishBridge is not available in renderer context')
  },
  createPublishRecord: async () => {
    throw new Error('publishBridge is not available in renderer context')
  },
  retryPublishRecord: async () => {
    throw new Error('publishBridge is not available in renderer context')
  }
}

const fallbackProductBridge: ProductBridgeApi = {
  listProducts: async () => {
    throw new Error('productBridge is not available in renderer context')
  },
  getProductDetail: async () => {
    throw new Error('productBridge is not available in renderer context')
  },
  updateProduct: async () => {
    throw new Error('productBridge is not available in renderer context')
  },
  batchUpdateProducts: async () => {
    throw new Error('productBridge is not available in renderer context')
  }
}

const fallbackStoreBridge: StoreBridgeApi = {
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

function getPublishBridge() {
  return window.publishBridge ?? fallbackPublishBridge
}

function getProductBridge() {
  return window.productBridge ?? fallbackProductBridge
}

function getStoreBridge() {
  return window.storeBridge ?? fallbackStoreBridge
}

function countLane(items: PublishListItem[], status: PublishListItem['publishStatus']) {
  return items.filter((item) => item.publishStatus === status).length
}

function parsePrecheckLevel(precheckStatus: string): 'green' | 'yellow' | 'red' | 'unknown' {
  const normalized = precheckStatus.trim().toLowerCase()
  if (normalized.startsWith('green')) {
    return 'green'
  }
  if (normalized.startsWith('yellow')) {
    return 'yellow'
  }
  if (normalized.startsWith('red')) {
    return 'red'
  }
  return 'unknown'
}

export function PublishCenterPage() {
  const queryClient = useQueryClient()
  const [messageApi, messageContextHolder] = message.useMessage()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selectedProductId, setSelectedProductId] = useState('')
  const [selectedStoreId, setSelectedStoreId] = useState('')
  const [selectedProductPrecheckLevel, setSelectedProductPrecheckLevel] = useState<'green' | 'yellow' | 'red' | 'unknown'>(
    'unknown'
  )
  const [manualConfirmYellow, setManualConfirmYellow] = useState(false)

  const publishRecordsQuery = useQuery({
    queryKey: ['publish', 'list'],
    queryFn: () => getPublishBridge().listPublishRecords()
  })

  const productsQuery = useQuery({
    queryKey: ['products', 'list'],
    queryFn: () => getProductBridge().listProducts()
  })

  const storesQuery = useQuery({
    queryKey: ['stores', 'list'],
    queryFn: () => getStoreBridge().listStores()
  })

  const detailQuery = useQuery({
    queryKey: ['publish', 'detail', selectedId],
    queryFn: () => getPublishBridge().getPublishDetail(selectedId as string),
    enabled: selectedId !== null
  })

  const requiresManualConfirm = selectedProductPrecheckLevel === 'yellow'
  const isPublishablePrecheckLevel =
    selectedProductPrecheckLevel === 'green' || selectedProductPrecheckLevel === 'yellow'
  const canCreatePublishTask =
    selectedProductId.length > 0 &&
    selectedStoreId.length > 0 &&
    isPublishablePrecheckLevel &&
    (!requiresManualConfirm || manualConfirmYellow)

  const createMutation = useMutation({
    mutationFn: (payload: { productId: string; storeId: string; manualConfirmYellow?: boolean }) =>
      getPublishBridge().createPublishRecord(payload),
    onSuccess: async (detail) => {
      setSelectedId(detail.id)
      await queryClient.invalidateQueries({ queryKey: ['publish', 'list'] })
      await queryClient.invalidateQueries({ queryKey: ['publish', 'detail', detail.id] })
    },
    onError: (error) => {
      void queryClient.invalidateQueries({ queryKey: ['publish', 'list'] })
      if (selectedId) {
        void queryClient.invalidateQueries({ queryKey: ['publish', 'detail', selectedId] })
      }
      messageApi.error((error as Error).message)
    }
  })

  const retryMutation = useMutation({
    mutationFn: (publishRecordId: string) => getPublishBridge().retryPublishRecord(publishRecordId),
    onSuccess: async (detail) => {
      setSelectedId(detail.id)
      await queryClient.invalidateQueries({ queryKey: ['publish', 'list'] })
      await queryClient.invalidateQueries({ queryKey: ['publish', 'detail', detail.id] })
    },
    onError: (error) => {
      void queryClient.invalidateQueries({ queryKey: ['publish', 'list'] })
      if (selectedId) {
        void queryClient.invalidateQueries({ queryKey: ['publish', 'detail', selectedId] })
      }
      messageApi.error((error as Error).message)
    }
  })

  const items = publishRecordsQuery.data ?? []

  return (
    <Space orientation="vertical" size={16} style={{ width: '100%' }}>
      {messageContextHolder}
      <Typography.Title level={4} style={{ margin: 0 }}>
        发布中心
      </Typography.Title>

      <Card title="创建发布任务">
        <Space orientation="vertical" size={12} style={{ width: '100%' }}>
          <label>
            选择商品
            <select
              aria-label="选择商品"
              value={selectedProductId}
              onChange={(event) => {
                const nextProductId = event.target.value
                const nextProduct = productsQuery.data?.find((product) => product.id === nextProductId) ?? null
                setSelectedProductId(nextProductId)
                setSelectedProductPrecheckLevel(nextProduct ? parsePrecheckLevel(nextProduct.precheckStatus) : 'unknown')
                setManualConfirmYellow(false)
              }}
              style={{ display: 'block', width: '100%', marginTop: 8 }}
            >
              <option value="">请选择商品</option>
              {(productsQuery.data ?? []).map((product) => (
                <option key={product.id} value={product.id}>
                  {product.title}
                </option>
              ))}
            </select>
          </label>

          <label>
            选择店铺
            <select
              aria-label="选择店铺"
              value={selectedStoreId}
              onChange={(event) => {
                setSelectedStoreId(event.target.value)
              }}
              style={{ display: 'block', width: '100%', marginTop: 8 }}
            >
              <option value="">请选择店铺</option>
              {(storesQuery.data ?? []).map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </select>
          </label>

          {selectedProductId.length > 0 && selectedProductPrecheckLevel === 'yellow' ? (
            <Checkbox
              checked={manualConfirmYellow}
              onChange={(event) => {
                setManualConfirmYellow(event.target.checked)
              }}
            >
              已人工确认 yellow 商品可继续发布
            </Checkbox>
          ) : null}

          {selectedProductId.length > 0 && selectedProductPrecheckLevel === 'red' ? (
            <Alert type="error" showIcon message="当前商品为 red，不能创建发布任务" />
          ) : null}

          <Button
            type="primary"
            loading={createMutation.isPending}
            disabled={!canCreatePublishTask}
            onClick={() => {
              void createMutation.mutateAsync({
                productId: selectedProductId,
                storeId: selectedStoreId,
                manualConfirmYellow: manualConfirmYellow || undefined
              })
            }}
          >
            创建发布任务
          </Button>
        </Space>
      </Card>

      <Row gutter={16}>
        <Col span={6}>
          <Card>
            <Statistic title="待发布" value={countLane(items, 'ready')} />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic title="发布中" value={countLane(items, 'publishing')} />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic title="审核中" value={countLane(items, 'reviewing')} />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic title="失败" value={countLane(items, 'failed')} />
          </Card>
        </Col>
      </Row>

      <Row gutter={16} align="top">
        <Col span={15}>
          <PublishTaskTable
            items={items}
            loading={publishRecordsQuery.isLoading}
            onViewDetail={(record) => {
              setSelectedId(record.id)
            }}
          />
        </Col>
        <Col span={9}>
          <PublishDetailPanel
            detail={detailQuery.data ?? null}
            retrying={retryMutation.isPending}
            onRetry={(detail) => {
              void retryMutation.mutateAsync(detail.id)
            }}
          />
        </Col>
      </Row>
    </Space>
  )
}
