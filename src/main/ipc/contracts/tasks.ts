import type { PersistedTask, TaskStatus } from '../../tasks/types'

export const TASKS_IPC_CHANNELS = {
  list: 'tasks:list'
} as const

export interface ListTasksQuery {
  status?: TaskStatus
}

export type ListTasksResult = PersistedTask[]
