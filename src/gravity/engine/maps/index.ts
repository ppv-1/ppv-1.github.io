// Every map, in menu order. To add one, write a file beside this one and list it here (specs/gravity/game.md rule 19).
import { CROSSWALL } from './crosswall.ts'
import { FIRST_LINE } from './first-line.ts'
import { HIGH_DIVE } from './high-dive.ts'
import { HIGHWIRE } from './highwire.ts'
import type { MapDef } from './kit.ts'
import { ROOFTOPS } from './rooftops.ts'
import { SLIPWAY } from './slipway.ts'
import { THE_WELL } from './the-well.ts'
import { UNDERCROFT } from './undercroft.ts'

export const MAPS: readonly [MapDef, ...MapDef[]] = [FIRST_LINE, HIGH_DIVE, ROOFTOPS, HIGHWIRE, UNDERCROFT, SLIPWAY, CROSSWALL, THE_WELL]
