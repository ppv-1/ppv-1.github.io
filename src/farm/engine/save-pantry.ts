// Save migration 4 to 5 (specs/farm/pantry.md rule 9.2). Owner: PP4.
// Imports nothing at run time: constants.ts puts this step in SAVE_MIGRATIONS while it loads.

/**
 * Version 4 to 5: every new field at its empty value, everything else kept. `mostPlayers` is the size of the season's first morning, a number
 * the farm surely had. A wrong `players` or `orders` shape throws or fails validation, so the save is refused.
 */
export function addPantryFields(save: Record<string, unknown>): Record<string, unknown> {
  const players = save.players as Record<string, unknown>[]
  const orders = save.orders as Record<string, unknown>
  const none = { fished: 0, made: 0 }
  return {
    ...save,
    version: 5,
    players: players.map((p) => ({ ...p, today: { ...(p.today as object), ...none }, thisSeason: { ...(p.thisSeason as object), ...none }, casts: 0 })),
    orders: { ...orders, extras: { catch: false, make: false } },
    machines: {},
    mostPlayers: orders.size,
  }
}
