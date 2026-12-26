// Overgrowth objects and the seed mound (specs/farm/clearing.md rule 14): two variants each, picked by (x + y) % 2.
// Quiet edges in the darker tone of the object, but ink at the right and foot of a stone: stone-dark is the hex of the
// winter ground. Only the weed follows the season, so only it may use g, l and v.
import { art } from '../canvas.ts'
import type { Drawing } from '../sprite.ts'

const T = 16
const E = ''

/** An uneven tuft with one dry stem, bent over at the top. */
const WEED_A = art(T, T, [
  E,
  '..........GGG',
  '.........GbyyG',
  '....G...GbbGyyG',
  '...GvG..GbGGGbG',
  '...GvvG.GbGllG',
  '....GlGGbbGlG',
  '....GlGGbGlgG',
  '.GG.GlggbllgGG',
  'GvvGGGlgblgGGvG',
  '.GllgGlgblgGlgG',
  '..GlgglvblgllgG',
  '...GlggvbglgGG',
  '....GlgvllgG',
  '.....GGGGGG',
  E,
])

const WEED_B = art(T, T, [
  E,
  E,
  '......GGG',
  '.....GbyyG',
  '.....GbGyyG',
  '....GbbGGbGG',
  '....GbvvGGGlG',
  '....GblvGGllGG',
  '....GblvlGlgGvG',
  '..GGGblvlllglvG',
  '.GvlGbbvllgllgG',
  '..GlggbvllllgG',
  '...GlgbvlglgG',
  '....GlgvllgG',
  '.....GGGGGG',
  E,
])

/** A lying trunk with one pale cut end. */
const LOG_A = art(T, T, [
  E,
  E,
  E,
  E,
  E,
  '..DDDDDDDDDDD',
  '.DbbbbbbbbbDDDD',
  'DbbbbddbbbDyyyyD',
  'DbbbbbbbbbDybbyD',
  'DddbbbbbddDbyybD',
  'DbbbdddbbbDybbyD',
  'DdddddddddDyyyyD',
  '.DddDDdddDDDDDD',
  '..kDDDDDDDDkkkk',
  '...kkkkkkkk',
  E,
])

const LOG_B = art(T, T, [
  E,
  E,
  E,
  '...........Db',
  '..........Dbd',
  '...DDDDDDDbdDD',
  '.DDDDbbbbbbbbbD',
  'DyyyyDbbbbbbbbbD',
  'DybbyDbbbddbbbbD',
  'DbyybDddbbbbbddD',
  'DybbyDbbbbdddbbD',
  'DyyyyDdddddddddD',
  '.DDDDDDdddDDddD',
  '.kkkkDDDDDDDDk',
  '.....kkkkkkkk',
  E,
])

/** Two small stones. */
const ROCK_A = art(T, T, [
  E,
  E,
  E,
  E,
  '...iiiik',
  '.iiiiiittk',
  '.iiiiitttk',
  '.iiiittttk',
  'iiiittttTTiiik',
  'kiittttTTiiittk',
  '.kttttTTiiitttk',
  '.ktttTTTiitttTk',
  '.kkTTTTTktttTTk',
  '...kkkkk.kTTTTk',
  '..........kkkk',
  E,
])

const ROCK_B = art(T, T, [
  E,
  E,
  E,
  E,
  '.........ii',
  '......iiiiiitk',
  '.....iiiiiitttk',
  '.....iiiiittttk',
  '.iiiitTitttttTk',
  '.iiittttttttTTk',
  'iiitttTTtttTTTk',
  'iitttTTTtTTTTTk',
  'ktttTTTkTTTTkk',
  '.kTTTTk.kkkk',
  '..kkkk',
  E,
])

/** A pale ring cut on a bark base with roots. */
const STUMP_A = art(T, T, [
  E,
  '....DDDDDDDD',
  '..DDyyyyyyyyDD',
  '.DyyybbbbbbyyyD',
  '.DyybyyyyyybyyD',
  '.DyybyybbyybyyD',
  '.DyyybbbbbbyyyD',
  '.DDyyyyyyyyyyDD',
  '.DbDDDDDDDDDDdD',
  '.DbbdbbbdbddddD',
  '.DbbdbbbdbddddD',
  '.DbbdbbddbddDdDD',
  'DbbddbbdDbdddDdD',
  'DbDDDbdDkDbdDkDD',
  'kDkkDDDk.kDDkkkk',
  E,
])

const STUMP_B = art(T, T, [
  E,
  E,
  '...DDDDDDDDD',
  '.DDyyyyyyyyyDD',
  'DyyybbbbbbyyyyD',
  'DyybyyybyybyyyD',
  'DyybybbyyybDDyD',
  'DyyybbbbbbyyDDD',
  'DDyyyyyyyyyyyDD',
  'DbDDDDDDDDDDDdD',
  'DbbdbbbbdbddddD',
  'DbbddbbddbddDdD',
  'DbdDdbbdDbddDddD',
  'DDDkDbdDkDbdDDdD',
  'kkkkkDDkkkDDkkDk',
  E,
])

/** One round stone that fills the tile. */
const BOULDER_A = art(T, T, [
  '.....TTTTk',
  '...TTiiiiiTk',
  '..TiiiiiiittTk',
  '..TiinniitttTTk',
  '.TiiniiitttttTTk',
  '.TiiiiiittttttTk',
  '.TiiiiitttttttTk',
  'TiiiiitttttttTTk',
  'TiiiittttTttttTk',
  'TiiittttTTttttTk',
  'TiittttTTtttttTk',
  'TiittttttttttTTk',
  'kttttttttttTTTTk',
  '.TttTTtttTTTTTk',
  '.kkTTTTTTTTTkkk',
  '...kkkkkkkkk',
])

const BOULDER_B = art(T, T, [
  E,
  '......TTTTk',
  '...TTTiiiitTk',
  '..TiiiiiiitttTk',
  '.TiinniiitttttTk',
  '.TiniiiittttttTk',
  'TiiiiiiTttttttTk',
  'TiiiiitTTttttTTk',
  'TiiiittttTtttTTk',
  'TiiitttttTTttTTk',
  'TiitttttttTttTTk',
  'TiitttttttttTTTk',
  'kttttttttttTTTTk',
  '.TtTTttttTTTTTk',
  '.kkkTTTTTTTkkkk',
  '....kkkkkkk',
])

/** Seed mound: a low heap of dark soil, grass at its foot, three pale husks and one dry stalk on top. */
const CACHE_A = art(T, T, [
  E,
  E,
  '.........yyy',
  '........yb.yy',
  '........y...b',
  '........y',
  '.....wwwywww',
  '...wwssSySSSww',
  '..wsppsSbSSSSSw',
  '..wspyySSSSppSw',
  '.wsssddSSSSpyySw',
  '.wssSSSppSSSddSw',
  'wssSSSSpyySSSSSw',
  'GwSSwSSSddSSSwGw',
  'GGwGwwGwwwGwwGGG',
  '.G..G..G..G..G',
])

const CACHE_B = art(T, T, [
  E,
  E,
  '...yyy',
  '..yy.by',
  '..b...y',
  '......y',
  '....wwywwww',
  '..wwssySSSSww',
  '.wsssSbSSppSSw',
  '.wsppSSSSpyySSw',
  'wsspyySSSSddSSSw',
  'wsssddSSppSSSSSw',
  'wssSSSSSpyySSSSw',
  'wGwSSSwSSddSwSwG',
  'GGGwwGwwwGwwGwGG',
  '.G..G..G..G..G',
])

export const OBJECT_ART: Readonly<Record<string, Drawing>> = {
  'object.weed.{season}': [WEED_A, WEED_B],
  'object.log': [LOG_A, LOG_B],
  'object.rock': [ROCK_A, ROCK_B],
  'object.stump': [STUMP_A, STUMP_B],
  'object.boulder': [BOULDER_A, BOULDER_B],
  'object.cache': [CACHE_A, CACHE_B],
}
