import type { AppDatabase } from '../db/client'
import { rerunProductPrecheck } from '../services/precheck/precheck-service'

export async function runPrecheckTask(db: AppDatabase, productId: number): Promise<boolean> {
  return rerunProductPrecheck(db, productId)
}
