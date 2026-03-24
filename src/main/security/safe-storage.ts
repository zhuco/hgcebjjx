import { safeStorage } from 'electron'

const FALLBACK_PREFIX = 'plain-base64:'

function canUseElectronSafeStorage(): boolean {
  return Boolean(safeStorage?.isEncryptionAvailable?.())
}

export function encryptToken(token: string): string {
  if (canUseElectronSafeStorage()) {
    return safeStorage.encryptString(token).toString('base64')
  }

  return `${FALLBACK_PREFIX}${Buffer.from(token, 'utf8').toString('base64')}`
}

export function decryptToken(encryptedToken: string): string {
  if (encryptedToken.startsWith(FALLBACK_PREFIX)) {
    return Buffer.from(encryptedToken.slice(FALLBACK_PREFIX.length), 'base64').toString('utf8')
  }

  if (canUseElectronSafeStorage()) {
    return safeStorage.decryptString(Buffer.from(encryptedToken, 'base64'))
  }

  return Buffer.from(encryptedToken, 'base64').toString('utf8')
}
