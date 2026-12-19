// Deterministic shelf packer (specs/farm/art.md rule 7.3).

export const PAD = 1
export const SHEET_WIDTHS = [512, 1024] as const
export const MAX_SHEET = 1024

export interface PackInput {
  readonly name: string
  readonly w: number
  readonly h: number
}

export interface Placement {
  readonly name: string
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export interface Packed {
  readonly width: number
  readonly height: number
  /** In input order. */
  readonly placements: Placement[]
}

function shelves(items: readonly PackInput[], width: number): Packed {
  const order = items
    .map((item, i) => ({ item, i }))
    .sort((a, b) => b.item.h - a.item.h || b.item.w - a.item.w || a.i - b.i)
  const byIndex: Placement[] = new Array<Placement>(items.length)
  let x = PAD
  let y = PAD
  let shelfH = 0
  for (const { item, i } of order) {
    if (item.w + 2 * PAD > width) throw new Error(`${item.name}: wider than the sheet`)
    if (x + item.w + PAD > width) {
      x = PAD
      y += shelfH + PAD
      shelfH = 0
    }
    byIndex[i] = { name: item.name, x, y, w: item.w, h: item.h }
    x += item.w + PAD
    shelfH = Math.max(shelfH, item.h)
  }
  return { width, height: y + shelfH + PAD, placements: byIndex }
}

/** Packs on a 512-wide sheet, or 1024 wide if 512 would pass the maximum height. Throws past 1024 x 1024. */
export function pack(items: readonly PackInput[]): Packed {
  for (const width of SHEET_WIDTHS) {
    const result = shelves(items, width)
    if (result.height <= MAX_SHEET) return result
  }
  throw new Error(`sprites do not fit in ${MAX_SHEET}x${MAX_SHEET}`)
}
