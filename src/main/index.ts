import { app, BrowserWindow } from 'electron'
import { loadPersistedRuntimePaths } from './bootstrap/runtime-path-config'
import { resolveMigrationsFolder } from './bootstrap/migrations-path'
import { createMainWindow } from './bootstrap/window'
import type { AppDatabaseConnection } from './db/client'
import { openAppDatabase } from './db/client'
import { registerIpcRoutes } from './ipc/router'
import { createTaskQueue, type TaskQueue } from './tasks/queue'
import { recoverInterruptedTasks } from './tasks/recovery'

let mainWindow: BrowserWindow | null = null
let appDatabase: AppDatabaseConnection | null = null
let taskQueue: TaskQueue | null = null
let disposeIpcRoutes: (() => void) | null = null

function resolveUserDataRoot() {
  return process.env.HGCEBJJX_USER_DATA_PATH?.trim() || app.getPath('userData')
}

function cleanupResources() {
  disposeIpcRoutes?.()
  disposeIpcRoutes = null

  appDatabase?.sqlite.close()
  appDatabase = null
  taskQueue = null
}

app.whenReady()
  .then(async () => {
    const migrationsFolder = resolveMigrationsFolder({
      appPath: app.getAppPath(),
      resourcesPath: process.resourcesPath,
      isPackaged: app.isPackaged,
      cwd: process.cwd()
    })
    const userDataRoot = resolveUserDataRoot()
    const runtimePaths = loadPersistedRuntimePaths(userDataRoot)
    appDatabase = openAppDatabase(runtimePaths, { migrationsFolder })
    taskQueue = createTaskQueue({ db: appDatabase.db })

    const recovered = await recoverInterruptedTasks({ db: appDatabase.db })
    console.info(`任务恢复完成，本次恢复 ${recovered.length} 个任务。`)

    disposeIpcRoutes = registerIpcRoutes({
      taskQueue,
      db: appDatabase.db,
      paths: appDatabase.paths,
      baseUserDataPath: userDataRoot
    })
    mainWindow = createMainWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow()
      }
    })
  })
  .catch((error: unknown) => {
    console.error('主进程启动失败', error)
    cleanupResources()
    app.quit()
  })

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
    mainWindow = null
  }
})

app.on('before-quit', () => {
  cleanupResources()
})
