export const INTERNAL_CAPTURE_STORE_NAME_PREFIX = 'capture-internal::'

export function isInternalCaptureStoreName(name: string): boolean {
  return name.startsWith(INTERNAL_CAPTURE_STORE_NAME_PREFIX)
}
