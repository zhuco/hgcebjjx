import type { EnqueueTaskInput, PersistedTask, TaskStatus } from '../../tasks/types'

export const TASKS_IPC_CHANNELS = {
  list: 'tasks:list',
  enqueue: 'tasks:enqueue',
  cancel: 'tasks:cancel'
} as const

export interface ListTasksQuery {
  status?: TaskStatus
}

export type EnqueueTaskCommand = EnqueueTaskInput

export interface CancelTaskCommand {
  id: string
}

export type ListTasksResult = PersistedTask[]
export type EnqueueTaskResult = PersistedTask
export type CancelTaskResult = PersistedTask

