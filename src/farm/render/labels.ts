// Name plate placement (ui.md rule 15.11): plates never merge. Pure, screen px.

/** Clear space between two plates after one moves. */
export const LABEL_CLEAR_PX = 2

/** A plate in screen px: centre x, bottom edge, size. */
export interface Plate {
  readonly id: string
  readonly x: number
  readonly bottom: number
  readonly w: number
  readonly h: number
}

function overlaps(a: Plate, aBottom: number, b: Plate, bBottom: number): boolean {
  const xClash = Math.abs(a.x - b.x) * 2 < a.w + b.w
  const yClash = aBottom - a.h < bBottom + LABEL_CLEAR_PX && bBottom - b.h < aBottom + LABEL_CLEAR_PX
  return xClash && yClash
}

/**
 * Bottom edge of each plate after placement. The plate lowest on screen stays; each plate higher up (smaller
 * bottom; on a tie the smaller id counts as higher) moves up until it is LABEL_CLEAR_PX clear of every plate
 * already placed below it.
 */
export function placeLabels(plates: readonly Plate[]): Map<string, number> {
  const order = plates.slice().sort((a, b) => b.bottom - a.bottom || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0))
  const placed: { plate: Plate; bottom: number }[] = []
  const out = new Map<string, number>()
  for (const plate of order) {
    let bottom = plate.bottom
    // Each move clears one plate; a move can only reach plates higher up, so n passes suffice.
    for (let pass = 0; pass <= placed.length; pass++) {
      const hit = placed.find((p) => overlaps(plate, bottom, p.plate, p.bottom))
      if (hit === undefined) break
      bottom = hit.bottom - hit.plate.h - LABEL_CLEAR_PX
    }
    placed.push({ plate, bottom })
    out.set(plate.id, bottom)
  }
  return out
}
