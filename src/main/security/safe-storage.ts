import { app, safeStorage } from 'electron'

const SAFE_TOKEN_PREFIX = 'safe:v1:'
const PLAIN_TOKEN_PREFIX = 'plain:v1:'
const BASE64_PAYLOAD_PATTERN =
  /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/

function canUseElectronSafeStorage(): boolean {
  return Boolean(safeStorage?.isEncryptionAvailable?.())
}

function canUsePlainFallback(): boolean {
  if (process.env.HGCEBJJX_ALLOW_PLAIN_TOKEN_FALLBACK === '1') {
    return true
  }

  if (process.env.NODE_ENV === 'test') {
    return true
  }

  const isProductionRuntime = process.env.NODE_ENV === 'production' || app?.isPackaged === true
  return !isProductionRuntime
}

function decodeBase64Strict(base64Payload: string, field: string): Buffer {
  if (!base64Payload || !BASE64_PAYLOAD_PATTERN.test(base64Payload)) {
    throw new Error(`Invalid base64 payload in ${field}`)
  }

  return Buffer.from(base64Payload, 'base64')
}

export function encryptToken(token: string): string {
  if (canUseElectronSafeStorage()) {
    const encrypted = safeStorage.encryptString(token).toString('base64')
    return `${SAFE_TOKEN_PREFIX}${encrypted}`
  }

  if (!canUsePlainFallback()) {
    throw new Error('safeStorage is unavailable and plain token fallback is disabled')
  }

  // Non-production fallback for environments without OS-level secret storage.
  return `${PLAIN_TOKEN_PREFIX}${Buffer.from(token, 'utf8').toString('base64')}`
}

export function decryptToken(encryptedToken: string): string {
  if (encryptedToken.startsWith(SAFE_TOKEN_PREFIX)) {
    if (!canUseElectronSafeStorage()) {
      throw new Error('Safe-storage token cannot be decrypted because encryption is unavailable')
    }

    const payload = encryptedToken.slice(SAFE_TOKEN_PREFIX.length)
    const decryptedBuffer = decodeBase64Strict(payload, 'safe token')
    return safeStorage.decryptString(decryptedBuffer)
  }

  if (encryptedToken.startsWith(PLAIN_TOKEN_PREFIX)) {
    const payload = encryptedToken.slice(PLAIN_TOKEN_PREFIX.length)
    return decodeBase64Strict(payload, 'plain token').toString('utf8')
  }

  throw new Error('Unsupported token storage format')
}
