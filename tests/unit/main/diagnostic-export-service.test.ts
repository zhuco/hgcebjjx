import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { exportDiagnosticBundle } from '../../../src/main/services/diagnostics/diagnostic-export-service'

describe('诊断包导出', () => {
  it('会在目标目录生成包含失败任务与恢复摘要的诊断 JSON', async () => {
    const outputDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-diagnostic-export-'))

    try {
      const result = await exportDiagnosticBundle({
        outputDir,
        paths: {
          rootDir: 'C:/tmp/hgcebjjx',
          dataRootPath: 'C:/tmp/hgcebjjx/data',
          dbPath: 'C:/tmp/hgcebjjx/data/app.db',
          imageRootPath: 'C:/tmp/hgcebjjx/images',
          snapshotRootPath: 'C:/tmp/hgcebjjx/snapshots',
          logRootPath: 'C:/tmp/hgcebjjx/logs',
          backupRootPath: 'C:/tmp/hgcebjjx/backups'
        },
        failedTasks: [
          {
            id: 'task-1',
            type: 'publish',
            entityId: 'product-1',
            status: 'failed',
            retryCount: 3,
            lastError: '发布失败：平台限流',
            startedAt: '2026-03-24T08:00:00.000Z',
            completedAt: '2026-03-24T08:01:00.000Z',
            createdAt: '2026-03-24T07:59:00.000Z',
            updatedAt: '2026-03-24T08:01:00.000Z'
          }
        ],
        recoverySummary: {
          recoveredCount: 1,
          failedAfterRecoveryCount: 1,
          latestRecoveryAt: '2026-03-24T08:02:00.000Z',
          records: [
            {
              taskId: 'task-1',
              fromStatus: 'running',
              toStatus: 'failed',
              reason: '应用重启后超过最大重试次数'
            }
          ]
        }
      })

      expect(result.filePath).toMatch(/diagnostic-bundle-.*\.json$/)
      expect(result.fileName).toMatch(/diagnostic-bundle-.*\.json$/)

      const exported = JSON.parse(readFileSync(result.filePath, 'utf8')) as {
        failedTasks: Array<{ id: string; lastError: string | null }>
        recoverySummary: { recoveredCount: number; records: Array<{ taskId: string }> }
        backupManifest: { items: Array<{ type: string }> }
      }

      expect(exported.failedTasks).toEqual([
        expect.objectContaining({
          id: 'task-1',
          lastError: '发布失败：平台限流'
        })
      ])
      expect(exported.recoverySummary.recoveredCount).toBe(1)
      expect(exported.recoverySummary.records).toEqual([
        expect.objectContaining({
          taskId: 'task-1'
        })
      ])
      expect(exported.backupManifest.items).toContainEqual(
        expect.objectContaining({
          type: 'database'
        })
      )
    } finally {
      rmSync(outputDir, { recursive: true, force: true })
    }
  })
})
