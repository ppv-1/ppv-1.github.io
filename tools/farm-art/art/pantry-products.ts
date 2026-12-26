// The 51 products of the pantry update (specs/farm/pantry.md rule 12.1), put together from a wrapper and the raw item.
// Cordials, dried and churned goods show a 6 x 6 mark of the raw item; a smoked fish is the fish itself in a leaf band.
import { assemble, outline } from '../canvas.ts'
import { PACK_CROPS, SHOP_CROPS, WILD_CROPS } from '../manifest.ts'
import type { Drawing } from '../sprite.ts'
import { WILD_ART } from './crops-wild.ts'
import { ITEM_ART } from './items.ts'
import { FISH_ART } from './pantry-fishing.ts'

const T = 16

type Rows = readonly string[]

/** The mark a seed packet prints, cut out of its paper. `top` is its first row on the packet. */
const packetMark = (packets: Readonly<Record<string, Drawing>>, crop: string, top: number): [string, Rows] => [
  crop,
  packets[`item.${crop}Seed`][0].slice(top, top + 6).map((row) => row.slice(5, 11).replaceAll('p', '.')),
]

/** Marks of what the press and the rack take: the 16 crops, then the three orchard fruits. */
const PRODUCE_MARKS: Readonly<Record<string, Rows>> = {
  ...Object.fromEntries([...SHOP_CROPS, ...PACK_CROPS].map((c) => packetMark(ITEM_ART, c, 6))),
  ...Object.fromEntries(WILD_CROPS.map((c) => packetMark(WILD_ART, c, 7))),
  veilpear: ['...dg.', '..af..', '..afy.', '.affyb', '.afyyb', '..bbb.'],
  rustquince: ['...dg.', '.uuoo.', 'uuoooe', 'uooooe', 'ooooec', '.oeec.'],
  frostmedlar: ['a.aa.a', '.aTTa.', 'rrmmmm', 'rmmmmN', 'mmmmNN', '.mNNN.'],
}

/** Marks of what the churn takes, in the colours of stock-items.ts; the pale ones have a stone edge to show on paper. */
const ANIMAL_MARKS: Readonly<Record<string, Rows>> = {
  quibbinEgg: ['..tt..', '.tnmt.', 'tnnnnt', 'tmnnpt', 'tnnmyt', '.tttt.'],
  fennockFloss: ['oo..oo', 'ouooRo', 'oRuuoo', 'ooRuoo', 'ouooRo', 'oo..oo'],
  lumbrelCream: ['.tttt.', 'tnnnnt', 'tiiitt', 'iiiitt', 'iiittT', '.ttTT.'],
}

/** A stoppered bottle with a wide paper label. */
const BOTTLE = [
  '...kkkk',
  '...kbdk',
  '..kkkkkk',
  '...kfak',
  '..kffaak',
  '.kffaaaqk',
  'kkkkkkkkkk',
  'kppppppppk',
  'kppppppppk',
  'kppppppppk',
  'kppppppppk',
  'kppppppppk',
  'kppppppppk',
  'kppppppppk',
  'kaaaaaaqqk',
  'kkkkkkkkkk',
]
const cordial = (mark: Rows): string[] => assemble(T, T, [3, 0, BOTTLE], [5, 8, mark])

/** A string with one short and one long end; the marks hang over the ends. */
const STRING = [
  'bb............bb',
  '..bbb......bbb',
  '...b.bbbbbb.b',
  '...b........b',
  '............b',
  '............b',
  '............b',
]
const dried = (mark: Rows): string[] =>
  assemble(T, T, [0, 0, STRING], [0, 0, outline(assemble(T, T, [1, 4, mark], [9, 7, mark]))])

/** A lidded wooden box with a paper band. */
const LIDDED_BOX = [
  '......kk',
  '..kkkkkkkkkk',
  '.kyybbbbbbddk',
  'kyybbbbbbbbddk',
  'kkkkkkkkkkkkkk',
  '.kppppppppppk',
  '.kppppppppppk',
  '.kppppppppppk',
  '.kppppppppppk',
  '.kppppppppppk',
  '.kppppppppppk',
  '.kiiiiiiiiiik',
  '.kbbbbbbbbddk',
  '..kkkkkkkkkk',
]
const churned = (mark: Rows): string[] => assemble(T, T, [1, 1, LIDDED_BOX], [5, 6, mark])

const SMOKE = ['.t', '..t', '..t', '.t', 't', '.t']
/** Columns of the leaf band: the tail half, so eye and head stay free (rule 12.3a). */
const BAND_LEFT = 4
const BAND_RIGHT = 8
/** The wickfin's band starts below its flame. */
const BAND_TOP: Readonly<Record<string, number>> = { wickfin: 7 }

/** The band colours the fish's own pixels and keeps its ink, so a bent body stays bent. */
function smoked(fish: string, rows: Rows): string[] {
  const leaf = (x: number, y: number): string => {
    if (x === BAND_LEFT || x === BAND_RIGHT) return 'G'
    return x === BAND_LEFT + 2 ? 'v' : (x + y) % 3 === 0 ? 'l' : 'g'
  }
  const wrapped = rows.map((row, y) =>
    [...row].map((k, x) => (k === '.' || k === 'k' || x < BAND_LEFT || x > BAND_RIGHT || y < (BAND_TOP[fish] ?? 0) ? k : leaf(x, y))).join(''),
  )
  return assemble(T, T, [0, 0, wrapped], [0, 0, SMOKE])
}

const each = (raws: Readonly<Record<string, Rows>>, suffix: string, make: (rows: Rows, raw: string) => string[]): Record<string, Drawing> =>
  Object.fromEntries(Object.entries(raws).map(([raw, rows]) => [`item.${raw}${suffix}`, [make(rows, raw)]]))

/** Keyed by manifest template id, in the order of the item codes: 19 cordials, 19 dried, 3 churned, 10 smoked. */
export const PANTRY_PRODUCT_ART: Readonly<Record<string, Drawing>> = {
  ...each(PRODUCE_MARKS, 'Cordial', cordial),
  ...each(PRODUCE_MARKS, 'Dried', dried),
  ...each(ANIMAL_MARKS, 'Churned', churned),
  ...each(FISH_ART, 'Smoked', (rows, fish) => smoked(fish, rows)),
}
