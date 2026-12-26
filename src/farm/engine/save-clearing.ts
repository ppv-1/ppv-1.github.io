// Save migration 2 to 3 (specs/farm/clearing.md rule 11.3).
// Imports nothing at run time: constants.ts puts this step in SAVE_MIGRATIONS while it loads.

/** The map of version 2. Fixed for ever, whatever the map becomes later, so not taken from constants.ts. */
const V2_MAP_W = 40
const V2_MAP_H = 28
/** The map of version 3, fixed in the same way. */
const V3_MAP_W = 96

/** Rule 11.3a: the index of the same x and y on the wide map. Throws for anything but a tile of the version 2 map. */
function movedTile(tile: unknown): number {
  if (typeof tile !== 'number' || !Number.isInteger(tile) || tile < 0 || tile >= V2_MAP_W * V2_MAP_H) throw new Error('not a tile of the version 2 map')
  return Math.floor(tile / V2_MAP_W) * V3_MAP_W + (tile % V2_MAP_W)
}

/** As `movedTile`, for a plot key. A key like "007" throws: it could take the place of another plot. */
function movedKey(key: string): string {
  const tile = Number(key)
  if (String(tile) !== key) throw new Error('not a plot key')
  return String(movedTile(tile))
}

/** Version 2 to 3: every tile index moved to the wide map, and every new field at its value for an existing farm. A wrong shape throws, so the save is refused. */
export function addClearingFields(save: Record<string, unknown>): Record<string, unknown> {
  const { plots } = save
  const players = save.players as Record<string, unknown>[]
  // Object.entries would turn an array or a text into plots without complaint.
  if (typeof plots !== 'object' || plots === null || Array.isArray(plots)) throw new Error('plots is not a record')
  return {
    ...save,
    version: 3,
    plots: Object.fromEntries(Object.entries(plots).map(([key, plot]) => [movedKey(key), plot as unknown])),
    channels: (save.channels as unknown[]).map(movedTile),
    players: players.map((p) => ({ ...p, today: { ...(p.today as object), cleared: 0 }, thisSeason: { ...(p.thisSeason as object), cleared: 0 } })),
    settings: { ...(save.settings as object), overgrowth: 'light' },
    upgrades: { ...(save.upgrades as object), tanglehook: 1, rubblemaul: 1 },
    objects: {},
    chests: {},
    clearHome: true,
  }
}
