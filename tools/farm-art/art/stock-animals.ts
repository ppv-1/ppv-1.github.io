// Pen animals (specs/farm/stock.md rule 14.2, 14.3): side view, facing left; the renderer may mirror them.
import { art } from '../canvas.ts'
import type { Drawing } from '../sprite.ts'

const T = 16
const E = ''

/** Two idle frames. In the second, row `cut` is dropped and all above it sinks 1 px, so the feet never move. */
const breathe = (rows: readonly string[], cut: number): Drawing => [rows, art(T, T, [E, ...rows.filter((_, y) => y !== cut)])]

/** A round speckled ball under one plume that curls forward. */
const QUIBBIN = art(T, T, [
  '..kkkk',
  '.kmmmmk',
  'kmmkkmmk',
  'kmk..kmk',
  '.k..kkmkkk',
  '..kkpymyyykk',
  '.kppyyyybyyyk',
  '.kpppyyyyyybyk',
  'kppkpyybyyyyybk',
  'uupppyyyyybyybk',
  'kpppyyybyyyyybk',
  'kpppyyyyyybybbk',
  '.kppybyyyyyybk',
  '..kkyyybybbkk',
  '....kkkkkkk',
  '...koo.koo',
])

/** A long low bar. The mane's rings bend round the neck, and it ends in tufts above the back and below the chest. */
const FENNOCK = art(T, T, [
  E,
  E,
  '...kkk',
  '.kkpook',
  'kikkpoopk',
  'kiiipoopok',
  'kikiipoopkkkkkk',
  'iiiiipoopokiiitk',
  'kttiipoopkiiiiik',
  '.ktipoopokiiiitk',
  '..kkpoopkittittk',
  '..kpoopokttttttk',
  '..kpoopkkkkkkktk',
  '...kpokttk..kktk',
  '....kkkTTk..kTTk',
  '......kkkk..kkkk',
])

/** A broad block with a flat horn slab at the brow and a saddle of moss. */
const LUMBREL = art(T, T, [
  E,
  E,
  '......kkkkkkkk',
  '....kkglvglglvkk',
  'kkkkkglglggvgglk',
  'kpppppkgglggGggk',
  'kyyyyykbgbggbGdk',
  '.kkbbkbbbbbbbbdk',
  'kbkbbbbbbbbbbddk',
  'kbbbbdbbbbbbbddk',
  'keebbdbbbbbbbddk',
  '.kkkkdbbbbbbdddk',
  '....kddddddddddk',
  '....kddkkkkkkddk',
  '....kDDk...kDDk',
  '....kkkk...kkkk',
])

export const STOCK_ANIMAL_ART: Readonly<Record<string, Drawing>> = {
  'animal.quibbin': breathe(QUIBBIN, 11),
  'animal.fennock': breathe(FENNOCK, 8),
  'animal.lumbrel': breathe(LUMBREL, 9),
}
