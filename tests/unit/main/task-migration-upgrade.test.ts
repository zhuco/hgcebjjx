import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { openAppDatabase } from '../../../src/main/db/client'
import type { AppDatabaseConnection } from '../../../src/main/db/client'

const LEGACY_JOURNAL = {
  version: '7',
  dialect: 'sqlite',
  entries: [
    {
      idx: 0,
      version: '6',
      when: 1774320096045,
      tag: '0000_medical_hammerhead',
      breakpoints: true
    }
  ]
}

const LEGACY_BASELINE_SQL = `
CREATE TABLE \`publish_tasks\` (
  \`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  \`publish_product_id\` integer NOT NULL,
  \`task_type\` text DEFAULT 'publish' NOT NULL,
  \`status\` text DEFAULT 'pending' NOT NULL,
  \`retry_count\` integer DEFAULT 0 NOT NULL,
  \`last_error\` text,
  \`scheduled_at\` text,
  \`executed_at\` text,
  \`created_at\` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
`

describe('migration upgrade', () => {
  it('upgrades legacy publish_tasks schema for existing installs', () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'hgcebjjx-upgrade-'))
    const legacyMigrationsFolder = join(rootDir, 'legacy-drizzle')
    const legacyMetaFolder = join(legacyMigrationsFolder, 'meta')
    const currentMigrationsFolder = join(process.cwd(), 'drizzle')
    let client: AppDatabaseConnection | null = null

    try {
      mkdirSync(legacyMetaFolder, { recursive: true })
      writeFileSync(join(legacyMetaFolder, '_journal.json'), JSON.stringify(LEGACY_JOURNAL, null, 2), 'utf8')
      writeFileSync(join(legacyMigrationsFolder, '0000_medical_hammerhead.sql'), LEGACY_BASELINE_SQL, 'utf8')

      client = openAppDatabase(rootDir, { migrationsFolder: legacyMigrationsFolder })
      client.sqlite
        .prepare(
          `
          INSERT INTO publish_tasks (publish_product_id, task_type, status, retry_count, last_error, scheduled_at, executed_at, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `
        )
        .run(42, 'capture', 'pending', 2, null, '2026-03-01 10:00:00', '2026-03-01 10:05:00', '2026-03-01 10:00:00')
      client.sqlite
        .prepare(
          `
          INSERT INTO publish_tasks (publish_product_id, task_type, status, retry_count, last_error, scheduled_at, executed_at, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `
        )
        .run(
          99,
          'publish',
          'succeeded',
          1,
          'legacy warning',
          '2026-03-01 11:00:00',
          '2026-03-01 11:20:00',
          '2026-03-01 11:00:00'
        )
      client.sqlite.close()
      client = null

      client = openAppDatabase(rootDir, { migrationsFolder: currentMigrationsFolder })

      const columns = client.sqlite
        .prepare("SELECT name FROM pragma_table_info('publish_tasks')")
        .all() as Array<{ name: string }>
      const columnNames = columns.map((column) => column.name)

      expect(columnNames).toContain('entity_id')
      expect(columnNames).toContain('started_at')
      expect(columnNames).toContain('completed_at')
      expect(columnNames).toContain('updated_at')
      expect(columnNames).not.toContain('publish_product_id')
      expect(columnNames).not.toContain('scheduled_at')
      expect(columnNames).not.toContain('executed_at')

      const rows = client.sqlite
        .prepare(
          `
          SELECT id, task_type AS taskType, entity_id AS entityId, status, retry_count AS retryCount, last_error AS lastError,
                 started_at AS startedAt, completed_at AS completedAt, created_at AS createdAt, updated_at AS updatedAt
          FROM publish_tasks
          ORDER BY CAST(id AS INTEGER)
        `
        )
        .all() as Array<{
        id: string
        taskType: string
        entityId: string
        status: string
        retryCount: number
        lastError: string | null
        startedAt: string | null
        completedAt: string | null
        createdAt: string
        updatedAt: string
      }>

      expect(rows).toHaveLength(2)
      expect(rows[0]).toEqual({
        id: '1',
        taskType: 'capture',
        entityId: '42',
        status: 'queued',
        retryCount: 2,
        lastError: null,
        startedAt: '2026-03-01 10:05:00',
        completedAt: null,
        createdAt: '2026-03-01 10:00:00',
        updatedAt: '2026-03-01 10:00:00'
      })
      expect(rows[1]).toEqual({
        id: '2',
        taskType: 'publish',
        entityId: '99',
        status: 'succeeded',
        retryCount: 1,
        lastError: 'legacy warning',
        startedAt: '2026-03-01 11:20:00',
        completedAt: '2026-03-01 11:20:00',
        createdAt: '2026-03-01 11:00:00',
        updatedAt: '2026-03-01 11:00:00'
      })
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
