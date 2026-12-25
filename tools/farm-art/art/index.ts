// Every drawing, keyed by manifest template id.
import type { Drawing } from '../sprite.ts'
import { CROP_ART } from './crops.ts'
import { WILD_ART } from './crops-wild.ts'
import { CLEARING_ITEM_ART } from './items-clearing.ts'
import { OBJECT_ART } from './objects.ts'
import { ICON_ART } from './icons.ts'
import { ITEM_ART } from './items.ts'
import { PLAYER_ART } from './player.ts'
import { STRUCTURES } from './structures.ts'
import { TERRAIN } from './terrain.ts'
import { UI } from './ui.ts'

export const DRAWINGS: Readonly<Record<string, Drawing>> = {
  ...TERRAIN,
  ...STRUCTURES,
  ...CROP_ART,
  ...ITEM_ART,
  ...PLAYER_ART,
  ...UI,
  ...ICON_ART,
  ...WILD_ART,
  ...OBJECT_ART,
  ...CLEARING_ITEM_ART,
}
