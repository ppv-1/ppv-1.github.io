// Every drawing, keyed by manifest template id.
import { art } from '../canvas.ts'
import type { Drawing } from '../sprite.ts'
import { CROP_ART } from './crops.ts'
import { WILD_ART } from './crops-wild.ts'
import { CLEARING_ITEM_ART } from './items-clearing.ts'
import { OBJECT_ART } from './objects.ts'
import { ICON_ART } from './icons.ts'
import { ITEM_ART } from './items.ts'
import { coatArt } from './ledger-coats.ts'
import { houseColourArt } from './ledger-house.ts'
import { LEDGER_ICON_ART } from './ledger-icons.ts'
import { PANTRY_FISHING_ART } from './pantry-fishing.ts'
import { PANTRY_MACHINE_ART } from './pantry-machines.ts'
import { PANTRY_PRODUCT_ART } from './pantry-products.ts'
import { STOCK_ANIMAL_ART } from './stock-animals.ts'
import { STOCK_ITEM_ART } from './stock-items.ts'
import { ORCHARD_ART } from './stock-orchard.ts'
import { STOCK_PEN_ART } from './stock-pens.ts'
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
  // Stock update (specs/farm/stock.md rule 14).
  ...STOCK_ANIMAL_ART,
  ...STOCK_PEN_ART,
  ...ORCHARD_ART,
  ...STOCK_ITEM_ART,
  // The ink tick of the stock card: no art lane owned it.
  'icon.tick': [
    art(16, 16, [
      '',
      '',
      '',
      '',
      '',
      '............k',
      '...........kk',
      '..........kk',
      '...k.....kk',
      '...kk...kk',
      '....kk.kk',
      '.....kkk',
      '......k',
      '',
      '',
      '',
    ]),
  ],
  // Pond and pantry update (specs/farm/pantry.md rule 12).
  ...PANTRY_FISHING_ART,
  ...PANTRY_MACHINE_ART,
  ...PANTRY_PRODUCT_ART,
  // Ledger update (specs/farm/ledger.md rule 12).
  ...houseColourArt(STRUCTURES.house),
  ...LEDGER_ICON_ART,
  ...coatArt(PLAYER_ART),
}
