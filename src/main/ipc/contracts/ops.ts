import type { PersistedTask, TaskStatus } from '../../tasks/types'
import type { DiagnosticBundleExportResult, RecoveryRecord, RecoverySummary } from '../../services/diagnostics/diagnostic-export-service'

export const OPS_IPC_CHANNELS = {
  diagnostics: 'ops:diagnostics',
  exportBundle: 'ops:export-bundle'
} as const

export type RecoveryOutcomeFilter = 'queued' | 'failed' | 'not_recovered'

export interface OpsDiagnosticsQuery {
  status?: TaskStatus
  taskType?: string
  entityIdKeyword?: string
  failureReason?: string
  recoveryOutcome?: RecoveryOutcomeFilter
}

export interface FailureCluster {
  reason: string
  count: number
  taskIds: string[]
}

export interface OpsDiagnosticsResult {
  tasks: PersistedTask[]
  failureClusters: FailureCluster[]
  recoverySummary: RecoverySummary
}

export interface ExportDiagnosticBundlePayload {
  outputDir?: string
}

export interface ExportDiagnosticBundleResponse extends DiagnosticBundleExportResult {}

export interface OpsBridgeApi {
  getDiagnostics(query?: OpsDiagnosticsQuery): Promise<OpsDiagnosticsResult>
  exportDiagnosticBundle(payload?: ExportDiagnosticBundlePayload): Promise<ExportDiagnosticBundleResponse>
}

export type { RecoveryRecord }
