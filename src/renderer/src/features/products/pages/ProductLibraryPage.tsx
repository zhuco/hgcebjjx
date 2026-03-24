import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Space, Typography, message } from 'antd'
import { useState } from 'react'
import type {
  BatchUpdateProductsPayload,
  ProductBridgeApi,
  ProductPatch
} from '../../../../../main/ipc/contracts/products'
import { BatchEditBar } from '../components/BatchEditBar'
import { ProductDetailDrawer } from '../components/ProductDetailDrawer'
import { ProductTable } from '../components/ProductTable'

const fallbackBridge: ProductBridgeApi = {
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

function getProductBridge(): ProductBridgeApi {
  return window.productBridge ?? fallbackBridge
}

export function ProductLibraryPage() {
  const queryClient = useQueryClient()
  const [messageApi, messageContextHolder] = message.useMessage()
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([])
  const [drawerProductId, setDrawerProductId] = useState<string | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [categoryValue, setCategoryValue] = useState('')

  const productsQuery = useQuery({
    queryKey: ['products', 'list'],
    queryFn: () => getProductBridge().listProducts()
  })

  const productDetailQuery = useQuery({
    queryKey: ['products', 'detail', drawerProductId],
    queryFn: () => getProductBridge().getProductDetail(drawerProductId ?? ''),
    enabled: drawerOpen && drawerProductId !== null
  })

  const saveMutation = useMutation({
    mutationFn: (payload: { productId: string; patch: ProductPatch }) =>
      getProductBridge().updateProduct(payload),
    onSuccess: async (detail) => {
      messageApi.success('商品保存成功')
      await queryClient.invalidateQueries({ queryKey: ['products', 'list'] })
      await queryClient.invalidateQueries({ queryKey: ['products', 'detail', detail.id] })
    },
    onError: (error) => {
      messageApi.error((error as Error).message)
    }
  })

  const batchMutation = useMutation({
    mutationFn: (payload: BatchUpdateProductsPayload) => getProductBridge().batchUpdateProducts(payload),
    onSuccess: async (result, payload) => {
      if (payload.rerunPrecheck) {
        messageApi.success(`已将 ${result.updatedCount} 个商品设为待重跑预检`)
      } else {
        messageApi.success(`批量处理完成，影响 ${result.updatedCount} 个商品`)
      }

      await queryClient.invalidateQueries({ queryKey: ['products', 'list'] })
      if (drawerProductId) {
        await queryClient.invalidateQueries({ queryKey: ['products', 'detail', drawerProductId] })
      }
    },
    onError: (error) => {
      messageApi.error((error as Error).message)
    }
  })

  const requireSelectedProducts = () => {
    if (selectedRowKeys.length === 0) {
      messageApi.warning('请先选择商品')
      return false
    }

    return true
  }

  const requireCategoryValue = () => {
    if (!categoryValue.trim()) {
      messageApi.warning('请输入目标类目ID')
      return false
    }

    return true
  }

  const handleOnlyFillEmpty = async () => {
    if (!requireSelectedProducts() || !requireCategoryValue()) {
      return
    }

    await batchMutation.mutateAsync({
      productIds: selectedRowKeys,
      patch: {
        targetCategoryId: categoryValue
      },
      onlyFillEmpty: true
    })
  }

  const handleChangeCategory = async () => {
    if (!requireSelectedProducts() || !requireCategoryValue()) {
      return
    }

    await batchMutation.mutateAsync({
      productIds: selectedRowKeys,
      patch: {
        targetCategoryId: categoryValue
      }
    })
  }

  const handleRerunPrecheck = async () => {
    if (!requireSelectedProducts()) {
      return
    }

    await batchMutation.mutateAsync({
      productIds: selectedRowKeys,
      rerunPrecheck: true
    })
  }

  const handleSaveProduct = async (patch: ProductPatch) => {
    if (!drawerProductId) {
      return
    }

    await saveMutation.mutateAsync({
      productId: drawerProductId,
      patch
    })
  }

  return (
    <Space orientation="vertical" size={16} style={{ width: '100%' }}>
      {messageContextHolder}

      <Space style={{ width: '100%', justifyContent: 'space-between' }}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          商品库
        </Typography.Title>
        <Typography.Text type="secondary">
          以高密度表格和侧边抽屉为主，集中完成商品查看、修改和批量处理。
        </Typography.Text>
      </Space>

      <BatchEditBar
        selectedCount={selectedRowKeys.length}
        categoryValue={categoryValue}
        loading={batchMutation.isPending}
        onCategoryChange={setCategoryValue}
        onOnlyFillEmpty={handleOnlyFillEmpty}
        onChangeCategory={handleChangeCategory}
        onRerunPrecheck={handleRerunPrecheck}
      />

      <ProductTable
        dataSource={productsQuery.data ?? []}
        loading={productsQuery.isLoading}
        selectedRowKeys={selectedRowKeys}
        onSelectionChange={setSelectedRowKeys}
        onOpenDetail={(productId) => {
          setDrawerProductId(productId)
          setDrawerOpen(true)
        }}
      />

      <ProductDetailDrawer
        open={drawerOpen}
        product={productDetailQuery.data ?? null}
        loading={productDetailQuery.isLoading}
        saving={saveMutation.isPending}
        onClose={() => setDrawerOpen(false)}
        onSave={handleSaveProduct}
      />
    </Space>
  )
}
