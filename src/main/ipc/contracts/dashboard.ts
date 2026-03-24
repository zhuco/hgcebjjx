export const DASHBOARD_IPC_CHANNELS = {
  summary: 'dashboard:summary'
} as const

export interface DashboardStatusCard {
  key: 'pendingCompletion' | 'pendingPublish' | 'failedTasks' | 'authorizationWarnings'
  label: string
  value: number
  tone: 'default' | 'warning' | 'danger'
}

export interface DashboardSummary {
  cards: DashboardStatusCard[]
  pendingTaskCount: number
  failedReasonTopList: Array<{ reason: string; count: number }>
  quickEntries: Array<{ key: string; label: string; path: string }>
}

export interface DashboardBridgeApi {
  getSummary(): Promise<DashboardSummary>
}
