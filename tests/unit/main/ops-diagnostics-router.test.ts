import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppDatabaseConnection } from '../../../src/main/db/client'
import { openAppDatabase } from '../../../src/main/db/client'
import { OPS_IPC_CHANNELS } from '../../../src/main/ipc/contracts/ops'
import { registerIpcRoutes } from '../../../src/main/ipc/router'
import { createTaskQueue } from '../../../src/main/tasks/queue'

const { ipcHandlers } = vi.hoisted(() => {
  return {
    ipcHandlers: new Map<string, (...args: unknown[]) => unknown>()
  }
})

vi.mock('electron', () => {
  return {
    ipcMain: {
      handle: (channel: string, handler: (...args: unknown[]) => unknown) => {
        ipcHandlers.set(channel, handler)
      },
      removeHandler: (channel: string) => {
        ipcHandlers.delete(channel)
      }
    }
  }
})

describe('任务与诊断筛选', () => {
  beforeEach(() => {
    ipcHandlers.clear()
  })

  it('支持按任务类型、实体编号、错误聚类和恢复结果联合筛选', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-ops-filter-'))
    const migrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null
    let disposeRoutes: (() => void) | null = null

    try {
      client = openAppDatabase(rootDir, { migrationsFolder })
      const taskQueue = createTaskQueue({ db: client.db })
      disposeRoutes = registerIpcRoutes({
        db: client.db,
        taskQueue,
        paths: client.paths
      })

      const targetTask = await taskQueue.enqueue({
        type: 'publish',
        entityId: 'product-42'
      })
      await client.sqlite
        .prepare("UPDATE publish_tasks SET status = 'failed', last_error = '平台限流', retry_count = 1 WHERE id = ?")
        .run(targetTask.id)
      await client.sqlite
        .prepare(
          "INSERT INTO operation_logs (level, action, operator, details) VALUES ('warn', '任务恢复', '系统', ?)"
        )
        .run(
          JSON.stringify({
            taskId: targetTask.id,
            fromStatus: 'running',
            toStatus: 'failed',
            reason: '应用重启后超过最大重试次数'
          })
        )

      const otherTask = await taskQueue.enqueue({
        type: 'capture',
        entityId: 'source-99'
      })
      await client.sqlite
        .prepare("UPDATE publish_tasks SET status = 'failed', last_error = '网络异常', retry_count = 1 WHERE id = ?")
        .run(otherTask.id)

      const diagnosticsHandler = ipcHandlers.get(OPS_IPC_CHANNELS.diagnostics)
      expect(diagnosticsHandler).toBeTypeOf('function')

      const result = (await diagnosticsHandler?.(
        {},
        {
          status: 'failed',
          taskType: 'publish',
          entityIdKeyword: '42',
          failureReason: '平台限流',
          recoveryOutcome: 'failed'
        }
      )) as {
        tasks: Array<{ id: string }>
        failureClusters: Array<{ reason: string }>
        recoverySummary: { records: Array<{ taskId: string }> }
      }

      expect(result.tasks).toEqual([
        expect.objectContaining({
          id: targetTask.id
        })
      ])
      expect(result.failureClusters).toEqual([
        expect.objectContaining({
          reason: '平台限流'
        })
      ])
      expect(result.recoverySummary.records).toEqual([
        expect.objectContaining({
          taskId: targetTask.id
        })
      ])
    } finally {
      disposeRoutes?.()
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
