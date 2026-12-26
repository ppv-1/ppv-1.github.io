// Farmer coats: shirt-only frames laid over the player's own body frame (specs/farm/ledger.md rules 6 and 12.6).
import type { Drawing } from '../sprite.ts'

/** Shirt key and shirt shade key. `own` is the body's own shirt and has no frames. */
export const COAT_PAINT = {
  rust: ['o', 'c'],
  spruce: ['G', 'w'],
  rain: ['a', 'q'],
  chalk: ['n', 'i'],
  dusk: ['m', 'N'],
} as const

export const COATS = Object.keys(COAT_PAINT) as readonly (keyof typeof COAT_PAINT)[]

/** `player.{player}.<pose>` drawings to `coat.<coat>.<pose>`: q and Q are the shirt (art.md rule 4.2), all else is clear. */
export function coatArt(players: Readonly<Record<string, Drawing>>): Record<string, Drawing> {
  return Object.fromEntries(
    COATS.flatMap((coat) => {
      const [shirt, shade] = COAT_PAINT[coat]
      const keep = (key: string): string => (key === 'q' ? shirt : key === 'Q' ? shade : '.')
      return Object.entries(players).map(([id, drawing]): [string, Drawing] => [
        id.replace('player.{player}', `coat.${coat}`),
        drawing.map((rows) => rows.map((row) => [...row].map(keep).join(''))),
      ])
    }),
  )
}
