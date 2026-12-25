// DEV-only `?seed=N` override of the new-farm seed (specs/farm/ui.md rule 3.9). Pure: the caller passes
// `location.search`, and only calls this in DEV builds. Also the farms the playtests start from (rule 12).
import { advance, createFarm, DEFAULT_SETTINGS, fromSave, STARTING_GOLD, TICK_MS, toSave } from '../engine/index.ts'
import type { FarmSave, FarmState, ItemStack, Season, WorldSettings } from '../engine/index.ts'

const MAX_SEED = 0xffffffff

/** The u32 seed in `?seed=N` (decimal digits only, 0..4294967295), or null when absent or invalid. */
export function devSeed(search: string): number | null {
  const raw = new URLSearchParams(search).get('seed')
  if (raw === null || !/^\d{1,10}$/.test(raw)) return null
  const seed = Number(raw)
  return seed <= MAX_SEED ? seed : null
}

export interface DevFarm {
  seed?: number
  overgrowth?: WorldSettings['overgrowth']
  gold?: number
  season?: Season
  day?: number
  upgrades?: Partial<FarmState['upgrades']>
  /** Each goes, as one stack, into the first empty slot after the starter kit. */
  bag?: readonly ItemStack[]
}

/** A new farm that already knows the player, or null when the options make no farm that loads. */
export function devFarm(options: DevFarm, playerId: string, name: string): FarmSave | null {
  try {
    const { seed = 1, overgrowth = DEFAULT_SETTINGS.overgrowth, gold = STARTING_GOLD, season = 'spring', day = 1, upgrades, bag = [] } = options
    const state = createFarm(seed, { ...DEFAULT_SETTINGS, overgrowth }, gold)
    // Joining gives the starter kit of this build, with the clearing tools once they are on.
    advance(state, [{ type: 'join', t: 0, playerId, name, record: null }], TICK_MS)
    Object.assign(state, { season, day, upgrades: { ...state.upgrades, ...upgrades } })
    const slots = state.players[playerId]?.inventory ?? []
    for (const stack of bag) {
      const free = slots.indexOf(null)
      if (free < 0) return null
      slots[free] = { ...stack }
    }
    const loaded = fromSave(toSave(state))
    return loaded === null ? null : toSave(loaded)
  } catch {
    return null
  }
}
