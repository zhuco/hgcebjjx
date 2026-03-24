import { Alert, Card, Col, Row, Tabs, Typography, message } from 'antd'
import type { TabsProps } from 'antd'
import { BatchCaptureListingForm } from './BatchCaptureListingForm'
import { BatchCaptureManualForm } from './BatchCaptureManualForm'
import { BatchCapturePreviewTable } from './BatchCapturePreviewTable'
import { BatchCaptureSessionSummary } from './BatchCaptureSessionSummary'
import { useBatchCaptureSession } from '../hooks/useBatchCaptureSession'

function buildSubmitSummaryMessage(input: {
  queuedCount: number
  skippedCount: number
  failedCount: number
}) {
  return `已加入采集队列 ${input.queuedCount} 条，跳过重复 ${input.skippedCount} 条，入队失败 ${input.failedCount} 条`
}

export function BatchCaptureWorkbench() {
  const [messageApi, messageContextHolder] = message.useMessage()
  const {
    activeMode,
    setActiveMode,
    session,
    recentSummary,
    isParsing,
    isSubmitting,
    previewListing,
    previewManual,
    replaceSelectedItemIds,
    selectAllSelectable,
    clearSelection,
    setDuplicatePolicy,
    submitSelected
  } = useBatchCaptureSession()

  const tabItems: TabsProps['items'] = [
    {
      key: 'listing',
      label: '列表页 URL',
      children: (
        <BatchCaptureListingForm
          loading={isParsing}
          onSubmit={async (values) => {
            try {
              await previewListing(values)
            } catch (error) {
              messageApi.error((error as Error).message)
            }
          }}
        />
      )
    },
    {
      key: 'manual',
      label: '多商品 URL',
      children: (
        <BatchCaptureManualForm
          loading={isParsing}
          onSubmit={async (values) => {
            try {
              await previewManual(values)
            } catch (error) {
              messageApi.error((error as Error).message)
            }
          }}
        />
      )
    }
  ]

  return (
    <Card
      title={
        <Typography.Text strong style={{ fontSize: 16 }}>
          批量采集工作台
        </Typography.Text>
      }
    >
      {messageContextHolder}

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={8}>
          <Tabs activeKey={activeMode} items={tabItems} onChange={(value) => setActiveMode(value as 'listing' | 'manual')} />
        </Col>

        <Col xs={24} xl={16}>
          <div style={{ display: 'grid', gap: 16 }}>
            {recentSummary ? (
              <Alert
                data-testid="batch-capture-submit-alert"
                type="success"
                showIcon
                title={buildSubmitSummaryMessage({
                  queuedCount: recentSummary.queuedCount,
                  skippedCount: recentSummary.skippedCount,
                  failedCount: recentSummary.failedCount
                })}
              />
            ) : null}

            <BatchCapturePreviewTable
              session={session}
              parsing={isParsing}
              submitting={isSubmitting}
              onDuplicatePolicyChange={setDuplicatePolicy}
              onSelectAllValid={selectAllSelectable}
              onClearSelection={clearSelection}
              onReplaceSelectedItemIds={replaceSelectedItemIds}
              onSubmitSelected={async () => {
                try {
                  await submitSelected()
                } catch (error) {
                  messageApi.error((error as Error).message)
                }
              }}
            />

            <BatchCaptureSessionSummary session={session} recentSummary={recentSummary} />
          </div>
        </Col>
      </Row>
    </Card>
  )
}
