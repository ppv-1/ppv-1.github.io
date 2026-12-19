// Night tint (ui.md rule 5.6). Colour, alpha and blend wait for rule 15; change the constants here.
export const NIGHT_START_MINUTE = 1080
export const NIGHT_FULL_MINUTE = 1559
export const NIGHT_REDUCED_MINUTE = 1200
/** Alpha of the night sprite at full night. */
export const NIGHT_MAX_ALPHA = 0.6
/** Palette role `night`. */
export const NIGHT_COLOR = 0x2e3a4f
const REDUCED_LEVEL = 2 / 3

/** 0..1 darkness for a day minute (360..1559). Reduced motion: one step, no gradual change. */
export function nightLevel(dayMinute: number, reduced: boolean): number {
  if (reduced) return dayMinute >= NIGHT_REDUCED_MINUTE ? REDUCED_LEVEL : 0
  const t = (dayMinute - NIGHT_START_MINUTE) / (NIGHT_FULL_MINUTE - NIGHT_START_MINUTE)
  return t < 0 ? 0 : t > 1 ? 1 : t
}

export function nightAlpha(dayMinute: number, reduced: boolean): number {
  return nightLevel(dayMinute, reduced) * NIGHT_MAX_ALPHA
}
