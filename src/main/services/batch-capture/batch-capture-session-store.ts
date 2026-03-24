import type { BatchCapturePreviewSession } from '../../ipc/contracts/capture'

export interface BatchCaptureSessionStore {
  save(session: BatchCapturePreviewSession): BatchCapturePreviewSession
  get(sessionId: string): BatchCapturePreviewSession | undefined
  remove(sessionId: string): void
  clearExpired(now?: number): void
}

export interface CreateBatchCaptureSessionStoreOptions {
  ttlMs?: number
}

interface StoredSessionRecord {
  expiresAt: number
  session: BatchCapturePreviewSession
}

const DEFAULT_SESSION_TTL_MS = 30 * 60 * 1000

export function createBatchCaptureSessionStore(
  options: CreateBatchCaptureSessionStoreOptions = {}
): BatchCaptureSessionStore {
  const ttlMs = options.ttlMs ?? DEFAULT_SESSION_TTL_MS
  const sessions = new Map<string, StoredSessionRecord>()

  function clearExpired(now = Date.now()) {
    for (const [sessionId, record] of sessions) {
      if (record.expiresAt <= now) {
        sessions.delete(sessionId)
      }
    }
  }

  return {
    save(session) {
      clearExpired()
      sessions.set(session.sessionId, {
        session,
        expiresAt: Date.now() + ttlMs
      })
      return session
    },
    get(sessionId) {
      clearExpired()
      return sessions.get(sessionId)?.session
    },
    remove(sessionId) {
      sessions.delete(sessionId)
    },
    clearExpired
  }
}
