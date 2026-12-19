// Water channels on the canvas (almanac.md rules 5 and 9.4, art.md rule 10): pure codes plus a lazy sprite pool.
import { Container } from 'pixi.js'
import type { Sprite } from 'pixi.js'
import { MAP_H, MAP_W, fedChannels, tileAt, weatherToday } from '../engine/index.ts'
import type { FarmState } from '../engine/index.ts'
import { makeSprite, setTexture, tileFootX, tileFootY } from './pool.ts'
import { CHANNEL_STATES } from './sprites.ts'
import type { Tables } from './textures.ts'

export const CHANNEL_NONE = 0
/** Offsets of the arms in art order n, e, s, w. */
const ARMS: readonly (readonly [number, number])[] = [[0, -1], [1, 0], [0, 1], [-1, 0]]

/** 1 + state index * 16 + arm bits (n=1, e=2, s=4, w=8). Never 0. */
export function channelCode(state: 0 | 1 | 2, arms: number): number {
  return 1 + state * 16 + arms
}

/**
 * Writes the code of every tile into `codes` (0 = no channel) and the indices that differ from before into
 * `changed`; returns how many. `frozen` turns fed channels into ice: they carry no water on a frost day.
 */
export function encodeChannels(laid: ReadonlySet<number>, fed: ReadonlySet<number>, frozen: boolean, codes: Uint8Array, changed: Uint16Array): number {
  let n = 0
  for (let i = 0; i < codes.length; i++) {
    let code = CHANNEL_NONE
    if (laid.has(i)) {
      const x = i % MAP_W
      const y = Math.floor(i / MAP_W)
      let arms = 0
      ARMS.forEach(([dx, dy], bit) => {
        if (laid.has((y + dy) * MAP_W + x + dx) && x + dx >= 0 && x + dx < MAP_W) arms |= 1 << bit
        else if (tileAt(x + dx, y + dy) === 'water') arms |= 1 << bit
      })
      code = channelCode(!fed.has(i) ? 0 : frozen ? 2 : 1, arms)
    }
    if (codes[i] !== code) {
      codes[i] = code
      changed[n++] = i
    }
  }
  return n
}

function sameTiles(a: readonly number[], b: readonly number[]): boolean {
  return a === b || (a.length === b.length && a.every((t, i) => t === b[i]))
}

export interface ChannelLayer {
  readonly container: Container
  update(state: Readonly<FarmState>): void
}

interface TileSprites {
  parts: Sprite[]
  grate: Sprite
}

export function createChannels(tables: Tables): ChannelLayer {
  const container = new Container()
  const pool = new Map<number, TileSprites>()
  const codes = new Uint8Array(MAP_W * MAP_H)
  const changed = new Uint16Array(MAP_W * MAP_H)
  // A co-op state is rebuilt from the room, so the array identity is not enough: compare the tiles.
  let seenChannels: readonly number[] | null = null
  let seenLevel = 0
  let seenFrost: boolean | null = null

  function sprites(i: number): TileSprites {
    let t = pool.get(i)
    if (t === undefined) {
      const x = i % MAP_W
      const y = Math.floor(i / MAP_W)
      const make = (tex: Sprite['texture']): Sprite => {
        const s = makeSprite(container, tex)
        s.position.set(tileFootX(x), tileFootY(y))
        return s
      }
      // Hub first, then the four arms, then the grate (art.md rule 10.2).
      const parts = tables.channel.dry.map((tex) => make(tex))
      t = { parts, grate: make(tables.channelGrate) }
      pool.set(i, t)
    }
    return t
  }

  return {
    container,
    update(state) {
      const frost = weatherToday(state) === 'frost'
      const level = state.upgrades.sluice
      if (seenChannels !== null && sameTiles(state.channels, seenChannels) && level === seenLevel && frost === seenFrost) return
      seenChannels = state.channels.slice()
      seenLevel = level
      seenFrost = frost
      const n = encodeChannels(new Set(state.channels), new Set(fedChannels(state)), frost, codes, changed)
      for (let k = 0; k < n; k++) {
        const i = changed[k]
        const code = codes[i]
        const t = sprites(i)
        const visible = code !== CHANNEL_NONE
        for (const s of t.parts) s.visible = visible
        t.grate.visible = visible && tileAt(i % MAP_W, Math.floor(i / MAP_W)) === 'path'
        if (!visible) continue
        const state3 = CHANNEL_STATES[Math.floor((code - 1) / 16)]
        const arms = (code - 1) % 16
        t.parts.forEach((s, part) => {
          if (part > 0) s.visible = (arms & (1 << (part - 1))) !== 0
          setTexture(s, tables.channel[state3][part])
        })
      }
    },
  }
}
