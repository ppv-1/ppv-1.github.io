// House, shop stall and shipping bin, assembled from small parts (art.md rule 3.2). Footprints: game.md rule 5.
import { art, blank, fill, put, rows, stamp } from '../canvas.ts'
import type { Canvas } from '../canvas.ts'
import type { Drawing } from '../sprite.ts'

const T = 16

/** Small square casement: dark timber frame, four panes, lit top-left. */
const WINDOW = [
  'DDDDDDDDDD',
  'DaaaDDaaqD',
  'DafqDDaqqD',
  'DaqqDDqqQD',
  'DDDDDDDDDD',
  'DDDDDDDDDD',
  'DaaqDDaqqD',
  'DaqqDDqqQD',
  'DqqQDDqQQD',
  'DDDDDDDDDD',
  'tiiiiiiiit',
]

const ROOF_BOTTOM = 31
/** Straw strands repeat down a column every STRAW_RUN rows, each column shifted by strawHash. */
const STRAW_RUN = 7

/** Fixed per-column shift in 0..STRAW_RUN-1, so neighbouring strands never line up into rows. */
function strawHash(x: number): number {
  return (x * 5 + ((x * x) % 11)) % STRAW_RUN
}

/** Left and right roof edge on row y: a hipped thatch, narrow at the ridge, rounded at the eaves. */
function roofSpan(y: number, w: number): [number, number] {
  const inset = y < 22 ? Math.max(0, 14 - Math.floor((y * 14) / 22)) : 0
  const round = y === ROOF_BOTTOM ? 3 : y === ROOF_BOTTOM - 1 ? 1 : 0
  return [inset + round, w - 1 - inset - round]
}

/** Every opaque pixel that touches a transparent one or the canvas edge becomes ink (brief 4: tall props). */
function inkOutline(c: Canvas): void {
  const edge: [number, number][] = []
  const at = (x: number, y: number): string => (x < 0 || y < 0 || x >= c.w || y >= c.h ? '.' : c.cells[y * c.w + x])
  for (let y = 0; y < c.h; y++) {
    for (let x = 0; x < c.w; x++) {
      if (at(x, y) === '.') continue
      if (at(x - 1, y) === '.' || at(x + 1, y) === '.' || at(x, y - 1) === '.' || at(x, y + 1) === '.') edge.push([x, y])
    }
  }
  for (const [x, y] of edge) put(c, x, y, 'k')
}

function house(): string[] {
  const W = 7 * T
  const H = 4 * T
  const WALL_TOP = ROOF_BOTTOM + 1
  const FOOT_TOP = 59
  const c = blank(W, H)
  // Walls first, set in 3 px under the eaves: whitewash, shaded where the thatch overhangs.
  for (let y = WALL_TOP; y < FOOT_TOP; y++) {
    for (let x = 3; x < W - 3; x++) put(c, x, y, y < WALL_TOP + 2 ? 'i' : 'p')
  }
  // Timber frame: corner and door posts, a head beam and a sill beam, a brace in each outer bay.
  for (const x of [3, 44, 66, W - 5]) fill(c, x, WALL_TOP, 2, FOOT_TOP - WALL_TOP, 'D')
  fill(c, 3, WALL_TOP + 2, W - 6, 2, 'D')
  fill(c, 3, 55, W - 6, 2, 'D')
  for (let i = 0; i < 12; i++) {
    fill(c, 5 + i, 54 - i, 2, 1, 'D')
    fill(c, W - 7 - i, 54 - i, 2, 1, 'D')
  }
  // Small square windows, one in each outer bay.
  stamp(c, 22, 40, WINDOW)
  stamp(c, 80, 40, WINDOW)
  // Thatch: a soft mass of vertical straw. Short strand lines on every third column at hashed heights (never in
  // rows, so nothing reads as tile or brick), sun-caught ends on the lit left, deeper strands on the right hip.
  for (let y = 0; y <= ROOF_BOTTOM; y++) {
    const [l, r] = roofSpan(y, W)
    for (let x = l; x <= r; x++) {
      const phase = (y + strawHash(x)) % STRAW_RUN
      const lit = x < W / 2 - 8
      const hip = x > r - 6 && y < 26
      let key = hip ? 'b' : 'y'
      if (x % 3 === 0 && phase < 3) key = hip ? 'd' : 'b'
      else if (x % 3 === 1 && phase === 5 && !lit) key = 'b'
      else if (x % 3 === 2 && phase === 4 && lit && !hip) key = 'u'
      else if (x < l + 5 && y < 26 && x % 3 === 2 && phase < 2) key = 'u'
      put(c, x, y, key)
    }
  }
  // The eave: a thick rounded lip of trimmed straw, darker as it turns under.
  for (let y = ROOF_BOTTOM - 3; y <= ROOF_BOTTOM; y++) {
    const [l, r] = roofSpan(y, W)
    for (let x = l; x <= r; x++) {
      const d = ROOF_BOTTOM - y
      let key = d === 0 ? 'd' : d === 1 ? 'b' : (x + y) % 3 === 0 ? 'b' : 'y'
      if (d === 3) key = x % 2 === 0 && x < W / 2 ? 'u' : 'y'
      put(c, x, y, key)
    }
  }
  // Ridge: a dark bound ridge roll along the top with a cut scallop edge below it.
  fill(c, 15, 0, W - 30, 3, 'D')
  fill(c, 16, 1, W - 32, 1, 'd')
  for (let x = 13; x < W - 13; x++) {
    const s = (x - 13) % 6
    if (s >= 1 && s <= 4) put(c, x, 3, 'D')
    if (s >= 2 && s <= 3) put(c, x, 4, 'D')
  }
  // Plank door on tile column 3 (map tile (5,4)), in its frame, on a stone step.
  fill(c, 49, 38, 14, 21, 'D')
  for (let y = 39; y < FOOT_TOP; y++) stamp(c, 50, y, ['bbdDbbdDbbdD'])
  fill(c, 50, 43, 12, 1, 'k')
  fill(c, 50, 53, 12, 1, 'k')
  put(c, 59, 48, 'u')
  // Stone footing of laid blocks.
  for (let y = FOOT_TOP; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const joint = (x + (y % 2) * 4) % 8 === 0
      put(c, x, y, y === FOOT_TOP ? 'i' : joint ? 'T' : 't')
    }
  }
  fill(c, 47, FOOT_TOP, 18, 1, 'i')
  fill(c, 47, FOOT_TOP + 1, 18, 2, 'i')
  inkOutline(c)
  return rows(c)
}

const PACKETS = ['upu', 'rpr', 'apa', 'ypy', 'mpm', 'ipi']

function shop(): string[] {
  const W = 5 * T
  const H = 3 * T
  const c = blank(W, H)
  // Awning: pumpkin and paper stripes, 8 px wide, scalloped edge.
  for (let y = 0; y < 17; y++) {
    for (let x = 0; x < W; x++) {
      const stripe = Math.floor(x / 8) % 2 === 0
      const sx = x % 8
      if (y === 15 && (sx === 0 || sx === 7)) continue
      if (y === 16 && (sx < 2 || sx > 5)) continue
      const shade = y >= 12
      put(c, x, y, stripe ? (shade ? 'R' : 'o') : shade ? 'y' : 'p')
    }
  }
  fill(c, 0, 0, W, 1, 'k')
  fill(c, 0, 1, W, 1, 'D')
  // Dark interior with two shelves of seed packets.
  fill(c, 2, 17, W - 4, 15, 'D')
  fill(c, 2, 17, W - 4, 1, 'k')
  for (const shelfY of [23, 30]) {
    fill(c, 6, shelfY, W - 12, 1, 'b')
    for (let i = 0; i < 9; i++) {
      const packet = PACKETS[(i + shelfY) % PACKETS.length]
      stamp(c, 8 + i * 7, shelfY - 4, [packet, packet, 'ppp', 'iii'])
    }
  }
  // Posts.
  for (const x of [2, W - 6]) for (let y = 15; y < 33; y++) stamp(c, x, y, ['kbdk'])
  // Counter across the front.
  fill(c, 0, 32, W, 1, 'y')
  fill(c, 0, 33, W, 1, 'b')
  fill(c, 0, 34, W, 1, 'D')
  for (let y = 35; y < H - 1; y++) for (let x = 0; x < W; x++) put(c, x, y, x % 10 === 9 ? 'D' : y === 35 ? 'b' : 'd')
  fill(c, 0, H - 1, W, 1, 'k')
  fill(c, 0, 32, 1, H - 32, 'k')
  fill(c, W - 1, 32, 1, H - 32, 'k')
  // Sign on the counter tile (map tile (14,3) = tile column 2).
  stamp(c, 34, 36, [
    'DDDDDDDDDDDD',
    'DppppppppppD',
    'DpppplGppppD',
    'DppplgGgpppD',
    'DpppplgppppD',
    'DppppydppppD',
    'DpppSSSSpppD',
    'DppppppppppD',
    'DDDDDDDDDDDD',
  ])
  return rows(c)
}

/**
 * Shipping crate, 16 x 32: the bottom tile is the crate, the top tile its lid propped open on a stick, so the lid
 * still shows above a player who stands in front of it (art.md rule 5). Straw packing shows over the rim; iron
 * corner straps and a paper tag on the front.
 */
const BIN = art(T, 2 * T, [
  '',
  '',
  '...DDDDDDDDDD',
  '...DdddDddddDb',
  '...DdddDddddDb',
  '..DddddDdddddDb',
  '..DddddDdddddDb',
  '..DDDDDDDDDDDDb',
  '..DddddDdddddDb',
  '..DddddDdddddD.b',
  '..DddddDdddddD.b',
  '..DddddDdddddD.b',
  '..DDDDDDDDDDDD.b',
  '..DddddDdddddD.b',
  '..DddddDdddddD.b',
  '..DTTddDddTTdD.b',
  '.DDDyDDDDyDDDDDb',
  '.DyyuyyyyuyyybD',
  '.DyyyyyuyyyyyyD',
  '.TDDDDDDDDDDDDT',
  '.TbbbdbbbdbbddT',
  '.DbbbdbbbdbbddD',
  '.DbbbdbppppbddD',
  '.DbbbdbpDDpbddD',
  '.DbbbdbppppbddD',
  '.DbbbdbbbdbbddD',
  '.DbbbdbbbdbbddD',
  '.TbbbdbbbdbbddT',
  '.TddddddddddddT',
  '.TddddddddddddT',
  '.DDDDDDDDDDDDDD',
  '',
])

/**
 * Season order board, 16 x 32: a timber notice board on two posts, with a cap rail and five pinned cards
 * (one per order). The panel sits high, so the cards show above a player who stands in front of it.
 */
const BOARD = art(T, 2 * T, [
  '',
  '..DDDDDDDDDDDD',
  '.DbbbbbbbbbbbbD',
  'DbddddddddddddbD',
  'DDDDDDDDDDDDDDDD',
  '.DddddddddddddD',
  '.DdpRpddpppRpdD',
  '.DdpppddpppppdD',
  '.DdpTpddpTTTpdD',
  '.DdpppddpppppdD',
  '.DdpTpddpTTppdD',
  '.DdiiiddiiiiidD',
  '.DddddddddddddD',
  '.DdpRpdyRydpRpD',
  '.DdpppdyyydpppD',
  '.DdpTpdydydpTpD',
  '.DdpppdyyydpppD',
  '.DdiiidbbbdiiiD',
  '.DddddddddddddD',
  '.DDDDDDDDDDDDDD',
  '..DbD......DbD',
  '..DbD......DbD',
  '..DbD......DbD',
  '..DbDDDDDDDDbD',
  '..DbddddddddbD',
  '..DbDDDDDDDDbD',
  '..DbD......DbD',
  '..DbD......DbD',
  '..DbD......DbD',
  '.DDbDD....DDbDD',
  '.DDDDD....DDDDD',
  '',
])

export const STRUCTURES: Readonly<Record<string, Drawing>> = {
  house: [house()],
  shop: [shop()],
  bin: [BIN],
  board: [BOARD],
}
