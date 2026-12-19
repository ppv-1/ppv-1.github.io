// Compose helpers for art data (specs/farm/art.md rule 3.2): build plain rows from small hand-drawn parts.

/** A mutable grid of keys. */
export interface Canvas {
  readonly w: number
  readonly h: number
  readonly cells: string[]
}

export function blank(w: number, h: number, key = '.'): Canvas {
  return { w, h, cells: new Array<string>(w * h).fill(key) }
}

export function put(c: Canvas, x: number, y: number, key: string): void {
  if (x >= 0 && y >= 0 && x < c.w && y < c.h) c.cells[y * c.w + x] = key
}

export function fill(c: Canvas, x: number, y: number, w: number, h: number, key: string): void {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) put(c, i, j, key)
}

/** Copies rows onto the canvas at (x, y); '.' in the rows leaves the canvas as it is. */
export function stamp(c: Canvas, x: number, y: number, rows: readonly string[]): void {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) if (row[i] !== '.') put(c, x + i, y + j, row[i])
  })
}

export function rows(c: Canvas): string[] {
  const out: string[] = []
  for (let y = 0; y < c.h; y++) out.push(c.cells.slice(y * c.w, (y + 1) * c.w).join(''))
  return out
}

export function flipX(input: readonly string[]): string[] {
  return input.map((row) => [...row].reverse().join(''))
}

/**
 * Hand-drawn rows written left-aligned: each line is right-padded with '.' to `w`. The line count must be `h`,
 * so a drawing keeps its exact vertical placement; a line wider than `w` is an error.
 */
export function art(w: number, h: number, lines: readonly string[]): string[] {
  if (lines.length !== h) throw new Error(`art: expected ${h} lines, got ${lines.length}: ${lines.join('|')}`)
  return lines.map((line, y) => {
    if (line.length > w) throw new Error(`art: line ${y} is ${line.length} wide, max ${w}: '${line}'`)
    return line.padEnd(w, '.')
  })
}

/** Stamps parts on one transparent w x h drawing, in order. */
export function assemble(w: number, h: number, ...parts: readonly (readonly [number, number, readonly string[]])[]): string[] {
  const c = blank(w, h)
  for (const [x, y, part] of parts) stamp(c, x, y, part)
  return rows(c)
}

/** The drawing with ink on every transparent pixel that touches it on a side. */
export function outline(input: readonly string[]): string[] {
  const solid = (x: number, y: number): boolean => (input[y]?.[x] ?? '.') !== '.'
  return input.map((row, y) =>
    [...row].map((k, x) => (k === '.' && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) ? 'k' : k)).join(''),
  )
}

/** Stacks row blocks vertically. */
export function vstack(...blocks: (readonly string[])[]): string[] {
  return blocks.flat()
}
