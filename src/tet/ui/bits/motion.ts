// Shared by the adapted React Bits effects (ui.md rule 16.7): they run only when motion is allowed.

/** False under the Reduce motion setting or `prefers-reduced-motion: reduce`. */
export function motionAllowed(reduceMotionSetting: boolean): boolean {
  if (reduceMotionSetting) return false
  try {
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return true
  }
}

/** Resolve colour tokens (CSS custom property names such as `--mino-i`) from `src/tet/style.css`. */
export function tokenColors(tokens: readonly string[]): string[] {
  const style = getComputedStyle(document.documentElement)
  return tokens.map((name) => style.getPropertyValue(name).trim()).filter((value) => value !== '')
}
