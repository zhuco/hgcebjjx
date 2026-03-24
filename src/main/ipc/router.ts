import { ipcMain } from 'electron'
import {
  TASKS_IPC_CHANNELS,
  type CancelTaskCommand,
  type EnqueueTaskCommand,
  type ListTasksQuery
} from './contracts/tasks'
import type { TaskQueue } from '../tasks/queue'

export interface RegisterIpcRoutesOptions {
  taskQueue: TaskQueue
}

export function registerIpcRoutes({ taskQueue }: RegisterIpcRoutesOptions): () => void {
  ipcMain.handle(TASKS_IPC_CHANNELS.list, async (_event, query?: ListTasksQuery) => {
    return taskQueue.list(query?.status)
  })

  ipcMain.handle(TASKS_IPC_CHANNELS.enqueue, async (_event, command: EnqueueTaskCommand) => {
    return taskQueue.enqueue(command)
  })

  ipcMain.handle(TASKS_IPC_CHANNELS.cancel, async (_event, command: CancelTaskCommand) => {
    return taskQueue.cancel(command.id)
  })

  return () => {
    ipcMain.removeHandler(TASKS_IPC_CHANNELS.list)
    ipcMain.removeHandler(TASKS_IPC_CHANNELS.enqueue)
    ipcMain.removeHandler(TASKS_IPC_CHANNELS.cancel)
  }
}

