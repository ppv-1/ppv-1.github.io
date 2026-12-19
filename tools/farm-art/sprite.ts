// Parses sprite rows into role grids (specs/farm/art.md rule 3).
import { KEY_ROLES, TRANSPARENT_KEY, type Role } from './palette.ts'

/** A drawing: frames of rows of keys. */
export type Drawing = readonly (readonly string[])[]

/** One parsed frame: row-major cells, null is transparent. */
export type RoleGrid = readonly (Role | null)[]

/** Parses and validates a drawing against its declared size and frame count. Throws an error naming the id. */
export function parseDrawing(id: string, drawing: Drawing, w: number, h: number, frames: number): RoleGrid[] {
  if (drawing.length !== frames) throw new Error(`${id}: expected ${frames} frame(s), got ${drawing.length}`)
  return drawing.map((rows, f) => {
    if (rows.length !== h) throw new Error(`${id} frame ${f}: expected ${h} rows, got ${rows.length}`)
    const cells: (Role | null)[] = []
    rows.forEach((row, y) => {
      if (row.length !== w) throw new Error(`${id} frame ${f} row ${y}: expected width ${w}, got ${row.length}`)
      for (const key of row) {
        if (key === TRANSPARENT_KEY) {
          cells.push(null)
          continue
        }
        const role = KEY_ROLES.get(key)
        if (role === undefined) throw new Error(`${id} frame ${f} row ${y}: unknown key '${key}'`)
        cells.push(role)
      }
    })
    return cells
  })
}
