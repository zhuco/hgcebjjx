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
    } finally {
      client?.sqlite.close()
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
