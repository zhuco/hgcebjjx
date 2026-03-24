import { eq } from 'drizzle-orm'
import type { AppDatabase } from '../../db/client'
import { defaultValueRules } from '../../db/schema'

export interface DefaultValueSuggestion {
  field: string
  value: string
  ruleName: string
}

export function resolveDefaultValueSuggestions(
  db: AppDatabase,
  input: {
    existingValues: Record<string, string | null | undefined>
    manualLocks: string[]
    allowFields?: string[]
  }
): DefaultValueSuggestion[] {
  const allowFieldSet = input.allowFields ? new Set(input.allowFields) : null
  const manualLocks = new Set(input.manualLocks)
  const rows = db
    .select({
      targetField: defaultValueRules.targetField,
      defaultValue: defaultValueRules.defaultValue
    })
    .from(defaultValueRules)
    .where(eq(defaultValueRules.enabled, true))
    .all()

  return rows.flatMap((row) => {
    const field = row.targetField.trim()
    if (!field || manualLocks.has(field)) {
      return []
    }
    if (allowFieldSet && !allowFieldSet.has(field)) {
      return []
    }
    if (input.existingValues[field]?.trim()) {
      return []
    }

    return [
      {
        field,
        value: row.defaultValue.trim(),
        ruleName: '默认值规则'
      }
    ]
  })
}
