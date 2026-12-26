// Every map, in menu order. To add one, write a file beside this one and list it here (specs/gravity/game.md rule 19).
import { FIRST_LINE } from './first-line.ts'
import { HIGH_DIVE } from './high-dive.ts'
import { UNDERCROFT } from './undercroft.ts'
import type { MapDef } from './kit.ts'

export const MAPS: readonly [MapDef, ...MapDef[]] = [FIRST_LINE, HIGH_DIVE, UNDERCROFT]
