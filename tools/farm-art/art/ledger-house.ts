// House colours the farm opens with stamps (specs/farm/ledger.md rules 6.1 and 12.1).
import type { Drawing } from '../sprite.ts'

/** Wall key and the key of its shaded rows under the eaves. `plain` is the drawing itself, id `house`. */
export const HOUSE_PAINT = {
  meadow: ['v', 'l'],
  pond: ['a', 'q'],
  honey: ['u', 'o'],
  slate: ['i', 'N'],
  peach: ['E', 'e'],
} as const

export const HOUSE_COLOURS = Object.keys(HOUSE_PAINT) as readonly (keyof typeof HOUSE_PAINT)[]

/** Rows of the house drawing: the walls start under the thatch and end at the stone footing. */
const WALL_TOP = 32
const SHADE_ROWS = 2
const FOOT_TOP = 59

/**
 * The plain house in every other colour. Only wall paint changes: window sills and the footing hold the shade key
 * too, so a colour swap over the whole drawing would paint the stones.
 */
export function houseColourArt(plain: Drawing): Record<string, Drawing> {
  return Object.fromEntries(
    HOUSE_COLOURS.map((colour) => {
      const [wall, shade] = HOUSE_PAINT[colour]
      const paint = (key: string, y: number): string => {
        if (key === 'p') return wall
        return key === 'i' && y < WALL_TOP + SHADE_ROWS ? shade : key
      }
      const painted = plain.map((rows) =>
        rows.map((row, y) => (y < WALL_TOP || y >= FOOT_TOP ? row : [...row].map((key) => paint(key, y)).join(''))),
      )
      return [`house.${colour}`, painted]
    }),
  )
}
