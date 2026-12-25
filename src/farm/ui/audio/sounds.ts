// Which sounds the farm makes (specs/farm/clearing.md rule 8.2). Pure.
import { RARITIES, rarityOf } from '../../engine/index.ts'
import type { FarmState, GameEvent } from '../../engine/index.ts'
import { weatherOf } from '../hud/weather-text.ts'
import { pausesSolo, type NavState } from '../nav.ts'

/** Every sound but the rain loop. */
export type EffectId =
  | 'soil' | 'pour' | 'seed' | 'pick' | 'shine' | 'cut' | 'chop' | 'knock' | 'break' | 'coin' | 'thud' | 'done' | 'refuse' | 'night'
  /** A fish bites: no event, so the play screen asks for it (pantry.md rule 7.9). */ | 'tug'
export type SoundId = EffectId | 'rain'

const NONE: readonly EffectId[] = []

function soundsOf(event: GameEvent): readonly EffectId[] {
  switch (event.type) {
    case 'objectHit': {
      if (event.kind === 'weed') return ['cut']
      if (event.kind === 'cache') return event.left === 0 ? ['soil', 'shine'] : ['soil']
      const hit = event.kind === 'log' || event.kind === 'stump' ? 'chop' : 'knock'
      return event.left === 0 ? [hit, 'break'] : [hit]
    }
    case 'tilled':
    case 'cleared':
    case 'channelLaid':
    case 'channelLifted':
    case 'chestPlaced':
    case 'chestLifted':
    case 'placed': // from here: the Stock update, stock.md rule 15.11
    case 'lifted':
    case 'composted':
      return ['soil']
    case 'watered':
    case 'lineCast':
      return ['pour']
    case 'planted':
    case 'tended':
      return ['seed']
    case 'reeled':
      if (event.fish === null) return NONE
      return RARITIES.indexOf(rarityOf(event)) >= RARITIES.indexOf('epic') ? ['shine'] : ['pick']
    case 'harvested':
    case 'collected':
      return RARITIES.indexOf(rarityOf(event)) >= RARITIES.indexOf('epic') ? ['shine'] : ['pick']
    case 'bought':
    case 'packOpened':
    case 'shipped':
    case 'delivered':
    case 'upgraded':
      return ['coin']
    case 'stored':
    case 'fed':
    case 'machineLoaded':
      return ['thud']
    case 'orderDone':
    case 'goalDone': // from here: the Ledger update, which names no sounds
      return ['done']
    case 'rejected':
      return ['refuse']
    case 'housePainted':
      return ['pour']
    case 'dayEnded':
      return event.skillUps.length > 0 ? ['night', 'shine'] : ['night']
    default:
      return NONE
  }
}

/** The sounds of one frame's events, each once. Other players' events are silent, except those of the whole farm. */
export function soundsFor(events: readonly GameEvent[], me: string): EffectId[] {
  const heard = events.filter((e) => e.type === 'upgraded' || !('playerId' in e) || e.playerId === me)
  return [...new Set(heard.flatMap(soundsOf))]
}

/** True while the rain loop should run: rain or storm today, not in winter, on the play screen with no pause. */
export function rainFalls(state: FarmState, nav: NavState): boolean {
  if (nav.screen !== 'play' || pausesSolo(nav) !== null || nav.overlay === 'summary' || nav.overlay === 'yearEnd' || nav.overlay === 'ended') return false
  const today = weatherOf(state)?.today.kind
  return state.season !== 'winter' && (today === 'rain' || today === 'storm')
}
