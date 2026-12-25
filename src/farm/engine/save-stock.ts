// Save migration 3 to 4 (specs/farm/stock.md rule 11.3).
// Imports nothing at run time: constants.ts puts this step in SAVE_MIGRATIONS while it loads.

/** Version 3 to 4: every new field at its empty value, everything else kept. A wrong `players` shape throws, so the save is refused. */
export function addStockFields(save: Record<string, unknown>): Record<string, unknown> {
  const players = save.players as Record<string, unknown>[]
  const none = { tended: 0, collected: 0 }
  return {
    ...save,
    version: 4,
    players: players.map((p) => ({ ...p, today: { ...(p.today as object), ...none }, thisSeason: { ...(p.thisSeason as object), ...none } })),
    orders: { ...(save.orders as object), animals: 0 },
    pens: {},
    trees: {},
    decor: {},
  }
}
