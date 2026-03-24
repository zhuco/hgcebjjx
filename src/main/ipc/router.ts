import { ipcMain } from 'electron'
import { TASKS_IPC_CHANNELS, type ListTasksQuery } from './contracts/tasks'
import type { TaskQueue } from '../tasks/queue'

export interface RegisterIpcRoutesOptions {
  taskQueue: TaskQueue
}

export function registerIpcRoutes({ taskQueue }: RegisterIpcRoutesOptions): () => void {
  ipcMain.handle(TASKS_IPC_CHANNELS.list, async (_event, query?: ListTasksQuery) => {
    return taskQueue.list(query?.status)
  })

  return () => {
    ipcMain.removeHandler(TASKS_IPC_CHANNELS.list)
  }
}
