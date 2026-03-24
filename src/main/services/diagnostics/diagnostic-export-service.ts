import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { AppPaths } from '../../../shared/models/app-paths'
import type { PersistedTask } from '../../tasks/types'
import { buildBackupManifest, type BackupManifest } from '../../storage/backup-service'

export interface RecoveryRecord {
  taskId: string
  fromStatus: string
  toStatus: string
  reason: string
  recordedAt?: string
}

export interface RecoverySummary {
  recoveredCount: number
  failedAfterRecoveryCount: number
  latestRecoveryAt: string | null
  records: RecoveryRecord[]
}

export interface ExportDiagnosticBundleOptions {
  outputDir: string
  paths: AppPaths
  failedTasks: PersistedTask[]
  recoverySummary: RecoverySummary
  generatedAt?: string
}

export interface DiagnosticBundleExportResult {
  filePath: string
  fileName: string
  exportedAt: string
  backupManifest: BackupManifest
}

export async function exportDiagnosticBundle(
  options: ExportDiagnosticBundleOptions
): Promise<DiagnosticBundleExportResult> {
  const exportedAt = options.generatedAt ?? new Date().toISOString()
  const safeTimestamp = exportedAt.replace(/[:.]/g, '-')
  const fileName = `diagnostic-bundle-${safeTimestamp}.json`
  const filePath = join(options.outputDir, fileName)
  const backupManifest = buildBackupManifest(options.paths)

  await mkdir(options.outputDir, { recursive: true })
  await writeFile(
    filePath,
    JSON.stringify(
      {
        exportedAt,
        paths: options.paths,
        backupManifest,
        failedTasks: options.failedTasks,
        recoverySummary: options.recoverySummary
      },
      null,
      2
    ),
    'utf8'
  )

  return {
    filePath,
    fileName,
    exportedAt,
    backupManifest
  }
}
