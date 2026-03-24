import { contextBridge } from 'electron'

contextBridge.exposeInMainWorld('desktopShell', {
  appName: '恒策搬家',
  version: '0.1.0'
})
