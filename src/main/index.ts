import { app, BrowserWindow } from 'electron'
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
      isPackaged: app.isPackaged
    })
    appDatabase = openAppDatabase(app.getPath('userData'), { migrationsFolder })
    taskQueue = createTaskQueue({ db: appDatabase.db })

    const recovered = await recoverInterruptedTasks({ db: appDatabase.db })
    console.info(`Task recovery completed, recovered ${recovered.length} task(s).`)

    disposeIpcRoutes = registerIpcRoutes({
      taskQueue,
      db: appDatabase.db,
      paths: appDatabase.paths
    })
    mainWindow = createMainWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow()
      }
    })
  })
  .catch((error: unknown) => {
    console.error('Main process startup failed', error)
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
