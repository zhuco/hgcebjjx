import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Card, List, Space, Typography, message } from 'antd'
import type { SettingsBridgeApi } from '../../../../../main/ipc/contracts/settings'
import { PathSettingsForm } from '../components/PathSettingsForm'

const fallbackSettingsBridge: SettingsBridgeApi = {
  getPathSettings: async () => {
    throw new Error('settingsBridge 未在渲染进程上下文中注入')
  },
  savePathSettings: async () => {
    throw new Error('settingsBridge 未在渲染进程上下文中注入')
  },
  getBackupManifest: async () => {
    throw new Error('settingsBridge 未在渲染进程上下文中注入')
  }
}

function getSettingsBridge(): SettingsBridgeApi {
  return window.settingsBridge ?? fallbackSettingsBridge
}

export function SettingsPage() {
  const queryClient = useQueryClient()
  const [messageApi, messageContextHolder] = message.useMessage()

  const pathSettingsQuery = useQuery({
    queryKey: ['settings', 'paths'],
    queryFn: () => getSettingsBridge().getPathSettings()
  })

  const backupManifestQuery = useQuery({
    queryKey: ['settings', 'backup-manifest'],
    queryFn: () => getSettingsBridge().getBackupManifest()
  })

  const saveMutation = useMutation({
    mutationFn: (values: Awaited<ReturnType<SettingsBridgeApi['savePathSettings']>>['paths']) =>
      getSettingsBridge().savePathSettings(values),
    onSuccess: async (result) => {
      messageApi.success(result.restartRequired ? '设置已保存，数据目录将在重启后生效。' : '设置已保存。')
      await queryClient.invalidateQueries({ queryKey: ['settings', 'paths'] })
      await queryClient.invalidateQueries({ queryKey: ['settings', 'backup-manifest'] })
    },
    onError: (error) => {
      messageApi.error((error as Error).message)
    }
  })

  const currentPaths = pathSettingsQuery.data?.paths

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      {messageContextHolder}
      <Space direction="vertical" size={4}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          设置与数据
        </Typography.Title>
        <Typography.Text type="secondary">
          配置本地数据目录、图片目录、快照目录、日志目录和备份目录。
        </Typography.Text>
      </Space>

      {pathSettingsQuery.error ? <Alert type="error" showIcon message={(pathSettingsQuery.error as Error).message} /> : null}
      {pathSettingsQuery.data?.restartRequired ? (
        <Alert type="warning" showIcon message="数据目录变更将在应用重启后生效，其余目录立即生效。" />
      ) : null}

      {currentPaths ? (
        <Card title="路径设置" loading={pathSettingsQuery.isLoading}>
          <PathSettingsForm
            initialValues={currentPaths}
            saving={saveMutation.isPending}
            onSubmit={(values) => {
              void saveMutation.mutateAsync(values)
            }}
          />
        </Card>
      ) : null}

      <Card title="备份清单" loading={backupManifestQuery.isLoading}>
        <List
          dataSource={backupManifestQuery.data?.items ?? []}
          locale={{ emptyText: '暂无备份清单' }}
          renderItem={(item) => (
            <List.Item>
              <Space direction="vertical" size={2}>
                <Typography.Text strong>{item.label}</Typography.Text>
                <Typography.Text code>{item.path}</Typography.Text>
              </Space>
            </List.Item>
          )}
        />
      </Card>
    </Space>
  )
}
