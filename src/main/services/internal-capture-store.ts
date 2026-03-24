import type { SourcePlatform } from '../platform/sources/base-source-adapter'

export const INTERNAL_CAPTURE_STORE_NAME_PREFIX = 'capture-internal::'

function normalizeStoreName(name: string): string {
  return name.trim().toLowerCase()
}

export function isInternalCaptureStoreName(name: string): boolean {
  return normalizeStoreName(name).startsWith(INTERNAL_CAPTURE_STORE_NAME_PREFIX)
}

export function resolveInternalCaptureStoreName(sourcePlatform: SourcePlatform): string {
  return `${INTERNAL_CAPTURE_STORE_NAME_PREFIX}${sourcePlatform}`
}
