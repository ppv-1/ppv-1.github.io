// Save migration 5 to 6 (specs/farm/ledger.md rule 9.2). Owner: LG4.
// Imports nothing at run time: constants.ts puts this step in SAVE_MIGRATIONS while it loads.

/**
 * Version 5 to 6: every new field at its new-farm value, everything else kept. `thisYear` is a copy of `thisSeason`, the part of the year that is
 * known. A wrong `players` shape throws or fails validation, so the save is refused.
 */
export function addLedgerFields(save: Record<string, unknown>): Record<string, unknown> {
  const players = save.players as Record<string, unknown>[]
  return {
    ...save,
    version: 6,
    players: players.map((p) => ({ ...p, thisYear: { ...(p.thisSeason as object) }, coat: 'own' })),
    skills: { field: 0, stock: 0, water: 0, workshop: 0 },
    log: [],
    goals: { size: 1, progress: [0, 0, 0, 0, 0] },
    stamps: 0,
    house: 'plain',
  }
}
