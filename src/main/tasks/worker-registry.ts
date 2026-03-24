import type { PersistedTask } from './types'

export type TaskWorker = (task: PersistedTask) => Promise<void>

export interface WorkerRegistry {
  register(taskType: string, worker: TaskWorker): void
  get(taskType: string): TaskWorker | undefined
  has(taskType: string): boolean
  listTypes(): string[]
}

export function createWorkerRegistry(): WorkerRegistry {
  const workers = new Map<string, TaskWorker>()

  return {
    register(taskType, worker) {
      if (workers.has(taskType)) {
        throw new Error(`Task worker already registered: ${taskType}`)
      }
      workers.set(taskType, worker)
    },

    get(taskType) {
      return workers.get(taskType)
    },

    has(taskType) {
      return workers.has(taskType)
    },

    listTypes() {
      return [...workers.keys()]
    }
  }
}

