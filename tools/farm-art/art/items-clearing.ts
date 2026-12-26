// Clearing tools, materials and the storage chest (specs/farm/clearing.md rule 14). Ink outline for the HUD.
import { art, assemble, outline } from '../canvas.ts'
import type { Drawing } from '../sprite.ts'

const T = 16
const E = ''

/** Long shaft, inward curved iron blade. */
const TANGLEHOOK = art(T, T, [
  E,
  E,
  E,
  '.........iiiit',
  '........iTTTTtt',
  '.......iTT..TTt',
  '.............Tt',
  '........bd...Tt',
  '.......bd....Tt',
  '......bd.....tt',
  '.....bd....ttt',
  '....bd',
  '...bd',
  '..bd',
  '.bd',
  E,
])

/** Blunt iron block head. */
const RUBBLEMAUL = art(T, T, [
  E,
  '........ii',
  '.......ttii',
  '......Ttttii',
  '......TTtttii',
  '.......TTtttii',
  '........TTtttiT',
  '........bTTttTT',
  '.......bd.TTTT',
  '......bd...TT',
  '.....bd',
  '....bd',
  '...bd',
  '..bd',
  '.bd',
  E,
])

/** A binding across the shaft, 1 px proud on both sides, so the levels also differ in outline. */
const band = (key: string): string[] => ['##', '.##', '..##'].map((row) => row.replaceAll('#', key))

/** Level 1: no band. Level 2: one pumpkin band. Level 3: two sun bands. */
const tool = (id: string, bare: readonly string[]): Record<string, Drawing> => ({
  [id]: [outline(bare)],
  [`${id}.2`]: [outline(assemble(T, T, [0, 0, bare], [3, 10, band('o')]))],
  [`${id}.3`]: [outline(assemble(T, T, [0, 0, bare], [3, 10, band('u')], [1, 12, band('u')]))],
})

/** Two stacked logs. */
const WOOD = art(T, T, [
  E,
  E,
  E,
  '....bbbbbbbb',
  '...bbbddbbyyy',
  '...bbbbbbyybyy',
  '...ddbbddyyyyy',
  '....ddddddyyy',
  '..bbbbbbbb',
  '.bbbddbbbyyy',
  '..bbbbbbyybyy',
  '..ddbbddyyyyy',
  '...ddddddyyy',
  E,
  E,
  E,
])

const STONE = art(T, T, [
  E,
  E,
  E,
  E,
  '....iiiiiiTT',
  '...iiiiiiittT',
  '...iiniittttT',
  '..iiiiitttttTT',
  '..iiiitttttTTT',
  '..iiitttttTTTT',
  '...TtttttTTTT',
  '...TttttTTTTT',
  '....TTTTTTTT',
  E,
  E,
  E,
])

/** A tied sheaf. */
const FIBRE = art(T, T, [
  E,
  E,
  '..v..v...v.l',
  '..lv.vl.vl.l',
  '...lvlgvl.lg',
  '....lvlglgl',
  '.....vlglg',
  '.....bbbbb',
  '.....ddddd',
  '.....vlglg',
  '....vlgvlgg',
  '...vl.vl.lg',
  '...l..l...g',
  E,
  E,
  E,
])

/** A plank box tied with rope. */
const CHEST = art(T, T, [
  E,
  E,
  '..DDDDDDDDDDDD',
  '.DbbbbybbbbbbbD',
  '.DddddydddddddD',
  '.DbbbbybbbbbbbD',
  '.DbbbbybbbbbbbD',
  'DDDDDDyDDDDDDDDD',
  '.DdddpyypdddddD',
  'yyyyyypyyyyyyyyy',
  '.DdbdyybyddbddD',
  '.DdbyybddyybddD',
  '.DdbdddddddbddD',
  '.DDDDDDDDDDDDDD',
  '..kkkkkkkkkkkk',
  E,
])

export const CLEARING_ITEM_ART: Readonly<Record<string, Drawing>> = {
  chest: [CHEST],
  ...tool('item.tanglehook', TANGLEHOOK),
  ...tool('item.rubblemaul', RUBBLEMAUL),
  'item.wood': [outline(WOOD)],
  'item.stone': [outline(STONE)],
  'item.fibre': [outline(FIBRE)],
  // Without its bottom ink row, which the outline draws again.
  'item.chest': [outline(assemble(T, T, [0, 0, CHEST.slice(0, 14)]))],
}
