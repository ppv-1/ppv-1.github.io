// Small values kept in this browser under `gravity.*`.

export function readStored(key: string): string | null {
  try {
    return localStorage.getItem(`gravity.${key}`)
  } catch {
    return null
  }
}

/** Returns false when the browser did not keep it. */
export function writeStored(key: string, value: string): boolean {
  try {
    localStorage.setItem(`gravity.${key}`, value)
    return true
  } catch {
    // Storage is blocked or full: the value still holds until the page closes.
    return false
  }
}

export const MIN_LOOK = 0.2
export const MAX_LOOK = 3

/** Mouse sensitivity as a factor of the standard speed. */
export function parseLook(text: string | null): number {
  const value = Number(text ?? 1)
  return value >= MIN_LOOK && value <= MAX_LOOK ? value : 1
}
