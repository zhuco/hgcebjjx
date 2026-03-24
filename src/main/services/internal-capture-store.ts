export const INTERNAL_CAPTURE_STORE_NAME_PREFIX = 'capture-internal::'

function normalizeStoreName(name: string): string {
  return name.trim().toLowerCase()
}

export function isInternalCaptureStoreName(name: string): boolean {
  return normalizeStoreName(name).startsWith(INTERNAL_CAPTURE_STORE_NAME_PREFIX)
}
