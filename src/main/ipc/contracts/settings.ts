import type { AppPaths } from '../../../shared/models/app-paths'
import type { BackupManifest } from '../../storage/backup-service'

export const SETTINGS_IPC_CHANNELS = {
  getPaths: 'settings:get-paths',
  savePaths: 'settings:save-paths',
  backupManifest: 'settings:backup-manifest'
} as const

export interface PathSettings extends AppPaths {}

export interface PathSettingsState {
  paths: PathSettings
  restartRequired: boolean
}

export interface SettingsBridgeApi {
  getPathSettings(): Promise<PathSettingsState>
  savePathSettings(payload: PathSettings): Promise<PathSettingsState>
  getBackupManifest(): Promise<BackupManifest>
}
