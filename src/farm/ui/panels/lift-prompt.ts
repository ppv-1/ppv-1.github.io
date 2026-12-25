// The question before the hoe lifts a pen or tree that would lose something (specs/farm/stock.md rule 15.5). Pure; the engine does not ask.
import { canUseItem, fixtureAt, ITEM_NAMES, selectedItem, SPECIES, tileIndex } from '../../engine/index.ts'
import type { FarmState, Fixture, TileXY } from '../../engine/index.ts'

export interface LiftPrompt {
  title: string
  text: string
  /** The primary button. */ button: string
}

/** What the hoe does to a fixture, in words; `loses` is what is gone for good, or null: then there is nothing to ask. */
export function liftWords(fixture: Fixture): { act: string; loses: string | null } {
  if (fixture.kind === 'decor') return { act: `Lift ${ITEM_NAMES[fixture.decor].toLowerCase()}`, loses: null }
  if (fixture.kind === 'tree') return { act: `Dig up ${ITEM_NAMES[fixture.tree.kind]}`, loses: fixture.tree.days > 0 ? 'starts again as a sapling' : null }
  // A busy machine loses only time, and its own card asks (pantry.md rule 7.2e).
  if (fixture.kind === 'machine') return { act: `Lift ${ITEM_NAMES[fixture.machine.kind].toLowerCase()}`, loses: null }
  const { species, trough } = fixture.pen
  if (species !== null) return { act: `Crate the ${SPECIES[species].name}`, loses: 'happiness is lost' }
  return { act: 'Lift pen', loses: trough > 0 ? 'feed in the trough is lost' : null }
}

/** Null when there is nothing to ask, also when the engine would refuse: then the refusal must show. */
export function liftPrompt(state: FarmState, me: string, tile: TileXY | null): LiftPrompt | null {
  if (tile === null || selectedItem(state, me)?.item !== 'hoe') return null
  const fixture = fixtureAt(state, tileIndex(tile.x, tile.y))
  if (fixture === null) return null
  const { act, loses } = liftWords(fixture)
  if (loses === null || canUseItem(state, me, tile.x, tile.y) !== null) return null
  return { title: `${act}?`, text: fixture.kind === 'tree' ? `It ${loses}.` : `${loses.charAt(0).toUpperCase()}${loses.slice(1)}.`, button: act }
}
