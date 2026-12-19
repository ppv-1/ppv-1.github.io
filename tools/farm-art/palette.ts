// Palette roles, keys and swap tables. Source: specs/farm/design-brief.md section 2; keys: specs/farm/art.md rule 2.

/** The 30 palette roles of the design brief, in table order. */
export const ROLES = [
  'ink',
  'bark-dark',
  'bark-mid',
  'bark-light',
  'soil-dark',
  'soil-mid',
  'soil-wet',
  'straw',
  'paper',
  'snow',
  'leaf-dark',
  'leaf-mid',
  'leaf-light',
  'sprout',
  'water-dark',
  'water-mid',
  'water-light',
  'foam',
  'berry',
  'berry-light',
  'pumpkin',
  'sun',
  'plum',
  'skin-light',
  'skin-mid',
  'skin-dark',
  'stone-dark',
  'stone-mid',
  'stone-light',
  'night',
] as const

export type Role = (typeof ROLES)[number]

export type Palette = Readonly<Record<Role, string>>

/** Base (spring) hex of every role. */
export const BASE_PALETTE: Palette = {
  ink: '#2b2118',
  'bark-dark': '#4a3423',
  'bark-mid': '#6e4c30',
  'bark-light': '#94693f',
  'soil-dark': '#5a3a26',
  'soil-mid': '#7d5636',
  'soil-wet': '#3f2a1c',
  straw: '#d9b26a',
  paper: '#f1e4c4',
  snow: '#f7f5ee',
  'leaf-dark': '#2f5233',
  'leaf-mid': '#4f7f3a',
  'leaf-light': '#86b04a',
  sprout: '#c3d873',
  'water-dark': '#2c4f6b',
  'water-mid': '#3f7fa0',
  'water-light': '#7fbfcf',
  foam: '#d4ecea',
  berry: '#a8344a',
  'berry-light': '#d8647a',
  pumpkin: '#d97a2e',
  sun: '#e8b83a',
  plum: '#6b3f5a',
  'skin-light': '#e8b591',
  'skin-mid': '#b97c58',
  'skin-dark': '#7a4b33',
  'stone-dark': '#5b5a54',
  'stone-mid': '#8d8a7e',
  'stone-light': '#bdb8a6',
  night: '#2e3a4f',
}

/** The key that writes each role in sprite rows. `.` is transparent. */
export const ROLE_KEYS: Readonly<Record<Role, string>> = {
  ink: 'k',
  'bark-dark': 'D',
  'bark-mid': 'd',
  'bark-light': 'b',
  'soil-dark': 'S',
  'soil-mid': 's',
  'soil-wet': 'w',
  straw: 'y',
  paper: 'p',
  snow: 'n',
  'leaf-dark': 'G',
  'leaf-mid': 'g',
  'leaf-light': 'l',
  sprout: 'v',
  'water-dark': 'Q',
  'water-mid': 'q',
  'water-light': 'a',
  foam: 'f',
  berry: 'R',
  'berry-light': 'r',
  pumpkin: 'o',
  sun: 'u',
  plum: 'm',
  'skin-light': 'E',
  'skin-mid': 'e',
  'skin-dark': 'c',
  'stone-dark': 'T',
  'stone-mid': 't',
  'stone-light': 'i',
  night: 'N',
}

export const TRANSPARENT_KEY = '.'

/** Key to role, built from ROLE_KEYS. */
export const KEY_ROLES: ReadonlyMap<string, Role> = new Map(ROLES.map((role) => [ROLE_KEYS[role], role]))

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const
export type Season = (typeof SEASONS)[number]

/** Brief section 2, season swap table. Spring is the base palette, so it swaps nothing. */
export const SEASON_SWAPS: Readonly<Record<Season, Readonly<Partial<Record<Role, string>>>>> = {
  spring: {},
  summer: { 'leaf-mid': '#3f7334', 'leaf-light': '#6fa63c', sprout: '#b5cf55', 'water-light': '#7fbfcf' },
  autumn: { 'leaf-mid': '#8a6a2c', 'leaf-light': '#c89a3e', sprout: '#d9a650', 'water-light': '#6aa6b8' },
  winter: { 'leaf-mid': '#5b5a54', 'leaf-light': '#bdb8a6', sprout: '#f7f5ee', 'water-light': '#d4ecea' },
}

export function seasonPalette(season: Season): Palette {
  return { ...BASE_PALETTE, ...SEASON_SWAPS[season] }
}

export const PLAYER_COUNT = 4

/** The roles a player drawing uses for shirt, shirt shade and hair (art.md rule 4.2). */
export const PLAYER_SWAP_ROLES = ['water-mid', 'water-dark', 'bark-mid'] as const satisfies readonly Role[]

/** Per player: the roles that replace PLAYER_SWAP_ROLES, in the same order. Player 0 is the drawing itself. */
export const PLAYER_ROLE_SETS: readonly (readonly [Role, Role, Role])[] = [
  ['water-mid', 'water-dark', 'bark-mid'],
  ['berry-light', 'berry', 'straw'],
  ['sun', 'pumpkin', 'ink'],
  ['leaf-light', 'leaf-mid', 'pumpkin'],
]

/** Role remap of one player, as a function of role. */
export function playerRoleMap(player: number): (role: Role) => Role {
  const set = PLAYER_ROLE_SETS[player]
  if (set === undefined) throw new Error(`no player ${player}`)
  return (role) => {
    const i = (PLAYER_SWAP_ROLES as readonly Role[]).indexOf(role)
    return i < 0 ? role : set[i]
  }
}

/** Parses '#rrggbb' to [r, g, b]. */
export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(hex)
  if (m === null) throw new Error(`bad hex ${hex}`)
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)]
}
