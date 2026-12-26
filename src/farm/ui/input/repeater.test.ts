import { describe, expect, it } from 'vitest'
import { advance, createFarm, DEFAULT_SETTINGS, DOOR_TILE, MAP_H, MAP_W, tileAt } from '../../engine/index.ts'
import type { FarmState, Intent, TileXY } from '../../engine/index.ts'
import { addPlayer, makeState, setCrop, setPlot } from '../../engine/test-helpers.ts'
import type { LocalAction } from '../../protocol/session.ts'
import { ACTION_REPEAT_MIN_MS, createRepeater } from './repeater.ts'

function rig(state: FarmState, facing: 'up' | 'down' | 'left' | 'right', tile: TileXY, extra: { energy?: number; selectedSlot?: number; asleep?: boolean } = {}) {
  const player = addPlayer(state, 'p', { tile, facing, ...extra })
  const sent: { at: number; action: LocalAction }[] = []
  let now = 0
  const repeater = createRepeater((action) => sent.push({ at: now, action }))
  return {
    player,
    sent,
    repeater,
    frame(ms: number) {
      now = ms
      repeater.frame(ms, state, 'p', null)
    },
    start(action: 'use' | 'interact', ms = 0) {
      now = ms
      repeater.start(action, ms, state, 'p', null)
    },
  }
}

describe('repeater walking with the hoe (FU-AC-51)', () => {
  it('sends one useItem per newly faced tile, spaced apart, then nothing while standing', () => {
    // A row of five tillable tiles to the right of the start, read from the real map.
    let row = -1
    let x0 = -1
    for (let y = 0; y < MAP_H && row < 0; y++) {
      for (let x = 0; x + 7 < MAP_W; x++) {
        if (Array.from({ length: 8 }, (_, i) => tileAt(x + i, y)).every((t) => t === 'soil')) {
          row = y
          x0 = x
          break
        }
      }
    }
    expect(row).toBeGreaterThanOrEqual(0)
    const state = createFarm(1)
    advance(state, [{ type: 'join', t: 0, playerId: 'p', name: 'p', record: null }], 10)
    const p = state.players['p']
    if (p === undefined) throw new Error('join failed')
    p.x = x0 * 1000 + 500
    p.y = row * 1000 + 500
    p.facing = 'right'
    p.selectedSlot = 0
    const sent: { at: number; tx: number }[] = []
    const repeater = createRepeater((a) => {
      if (a.type !== 'useItem') throw new Error(`unexpected ${a.type}`)
      sent.push({ at: state.time, tx: a.tx })
      advance(state, [{ ...a, t: state.time, playerId: 'p' }], state.time + 10)
    })
    repeater.start('use', state.time, state, 'p', null)
    advance(state, [{ type: 'move', run: false, t: state.time, playerId: 'p', dx: 1, dy: 0 }], state.time + 10)
    const targetX = x0 + 5
    while (Math.floor(p.x / 1000) < targetX) {
      advance(state, [], state.time + 10)
      repeater.frame(state.time, state, 'p', null)
    }
    advance(state, [{ type: 'move', run: false, t: state.time, playerId: 'p', dx: 0, dy: 0 }], state.time + 10)
    for (let i = 0; i < 40; i++) {
      advance(state, [], state.time + 10)
      repeater.frame(state.time, state, 'p', null)
    }
    const walked = sent.length
    for (let i = 0; i < 200; i++) {
      advance(state, [], state.time + 10)
      repeater.frame(state.time, state, 'p', null)
    }
    expect(sent.length).toBe(walked)
    // Press faced x0+1; the walk then faces x0+2 .. x0+6.
    expect(sent.map((s) => s.tx)).toEqual([x0 + 2, x0 + 3, x0 + 4, x0 + 5, x0 + 6])
    for (let i = 1; i < sent.length; i++) expect((sent[i]?.at ?? 0) - (sent[i - 1]?.at ?? 0)).toBeGreaterThanOrEqual(ACTION_REPEAT_MIN_MS)
  })
})

describe('repeater on a fast farm (AL-AC-45)', () => {
  // The longest soil run of the map; frame times with jitter, since a browser never ticks evenly.
  const soil = { x: 0, y: 0, n: 0 }
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0, n = 0; x < MAP_W; x++) {
      n = tileAt(x, y) === 'soil' ? n + 1 : 0
      if (n > soil.n) Object.assign(soil, { x: x - n + 1, y, n })
    }
  }

  it.each([16.7, 20, 22.2, 33.4])('acts on every tile of the longest row at %f ms per frame', (frameMs) => {
    const state = createFarm(1, { ...DEFAULT_SETTINGS, moveSpeed: 'fast', energy: 200 })
    const p = addPlayer(state, 'p', { tile: { x: soil.x, y: soil.y }, facing: 'right', selectedSlot: 0 })
    p.energy = 200
    // A row of the new land is longer than one day's energy, and later has objects: neither is what this measures.
    for (let i = 0; i < soil.n; i++) state.objects[String(soil.y * MAP_W + soil.x + i)] = null
    const pending: LocalAction[] = [{ type: 'move', dx: 1, dy: 0, run: false }]
    const repeater = createRepeater((a) => pending.push(a))
    repeater.start('use', 0, state, 'p', null)
    pending.push({ type: 'useItem', tx: soil.x + 1, ty: soil.y })
    for (let i = 1; i * frameMs < soil.n * 130 + 500; i++) {
      const now = i * frameMs + (i % 3)
      p.energy = 200
      const intents = pending.splice(0).map((a) => ({ ...a, t: state.time, playerId: 'p' }) as Intent)
      advance(state, intents, Math.floor(now / 10) * 10)
      repeater.frame(now, state, 'p', null)
    }
    const row = Array.from({ length: soil.n - 1 }, (_, i) => soil.x + 1 + i)
    expect(soil.n).toBeGreaterThan(12)
    expect(row.filter((x) => state.plots[String(soil.y * MAP_W + x)] === undefined)).toEqual([])
  })
})

describe('repeater refusals and pairs (FU-AC-52)', () => {
  it('sends nothing on a path tile, at 0 energy, or on an already watered plot', () => {
    const path = rig(makeState(), 'down', { x: 4, y: 4 }) // faces (4,5), a path tile
    path.start('use')
    path.frame(1000)
    expect(path.sent).toEqual([])

    const tired = rig(makeState(), 'down', { x: 20, y: 10 }, { energy: 0 })
    tired.start('use')
    tired.frame(1000)
    expect(tired.sent).toEqual([])

    const state = makeState()
    const wet = rig(state, 'down', { x: 20, y: 10 }, { selectedSlot: 1 })
    setCrop(state, 20, 11, { kind: 'dewbulb' }, true)
    wet.start('use')
    wet.frame(1000)
    expect(wet.sent).toEqual([])
  })

  it('does not send before ACTION_REPEAT_MIN_MS, and sends once after', () => {
    const r = rig(makeState(), 'down', { x: 20, y: 10 })
    r.start('use', 0)
    r.player.facing = 'right'
    r.frame(ACTION_REPEAT_MIN_MS - 1)
    expect(r.sent).toEqual([])
    r.frame(ACTION_REPEAT_MIN_MS)
    expect(r.sent.map((s) => s.action)).toEqual([{ type: 'useItem', tx: 21, ty: 10 }])
  })

  it('a slot change during the hold acts once on the same tile, and no pair is sent twice on a stale state', () => {
    const state = makeState()
    const r = rig(state, 'down', { x: 20, y: 10 }) // hoe, faces (20,11)
    setPlot(state, 20, 11)
    r.start('use', 0)
    r.frame(200)
    expect(r.sent).toEqual([]) // the press pair is already fired
    r.player.selectedSlot = 1 // watering can on the tilled, dry plot
    r.frame(400)
    r.frame(600)
    r.frame(800)
    expect(r.sent.map((s) => s.action)).toEqual([{ type: 'useItem', tx: 20, ty: 11 }])
  })

  it('a wide tool fires its side tiles too, at the press and later, also over ripe crops on a stale state', () => {
    const state = makeState()
    state.upgrades.wateringCan = 2
    const r = rig(state, 'down', { x: 10, y: 10 }, { selectedSlot: 1 })
    for (const x of [9, 10, 11]) setCrop(state, x, 11, { kind: 'dewbulb', days: 3 })
    for (const y of [9, 10, 11]) setPlot(state, 11, y)
    r.repeater.start('use', 0, state, 'p', { x: 10, y: 11 })
    r.repeater.frame(200, state, 'p', { x: 11, y: 11 })
    r.repeater.frame(400, state, 'p', { x: 9, y: 11 })
    expect(r.sent).toEqual([])
    r.player.facing = 'right'
    r.repeater.frame(600, state, 'p', { x: 11, y: 10 })
    r.repeater.frame(800, state, 'p', { x: 11, y: 9 })
    expect(r.sent.map((s) => s.action)).toEqual([{ type: 'useItem', tx: 11, ty: 10 }])
  })

  it('a pair that failed the check can still fire later in the hold, and a new hold forgets fired pairs', () => {
    const state = makeState()
    const r = rig(state, 'down', { x: 20, y: 10 })
    r.start('use', 0)
    r.player.facing = 'right'
    r.player.energy = 0
    r.frame(200)
    expect(r.sent).toEqual([])
    r.player.energy = 100
    r.frame(400)
    expect(r.sent).toHaveLength(1)
    r.repeater.end()
    r.frame(1000)
    expect(r.sent).toHaveLength(1)
    r.start('use', 1000)
    r.frame(1200)
    expect(r.sent).toHaveLength(1)
  })
})

describe('held interact (FU-AC-53)', () => {
  it('sends harvest for a ripe crop once, and never anything else', () => {
    const state = makeState()
    const r = rig(state, 'down', { x: 20, y: 10 })
    r.start('interact', 0)
    r.player.facing = 'right'
    setCrop(state, 21, 10, { kind: 'dewbulb', days: 3 })
    r.frame(200)
    r.frame(400)
    expect(r.sent.map((s) => s.action)).toEqual([{ type: 'harvest', tx: 21, ty: 10 }])
  })

  it('a wide harvest fires its side tiles; an interact that harvests nothing fires the target only', () => {
    const state = makeState()
    state.upgrades.basket = 2
    state.upgrades.hoe = 2
    const r = rig(state, 'down', { x: 10, y: 10 })
    r.repeater.start('interact', 0, state, 'p', { x: 10, y: 11 }) // bare soil: the hoe's tiles do not count
    for (const x of [9, 10, 11]) setCrop(state, x, 11, { kind: 'dewbulb', days: 3 })
    r.repeater.frame(200, state, 'p', { x: 11, y: 11 })
    r.repeater.frame(400, state, 'p', { x: 10, y: 11 })
    expect(r.sent.map((s) => s.action)).toEqual([{ type: 'harvest', tx: 11, ty: 11 }])
    r.repeater.start('interact', 1000, state, 'p', { x: 10, y: 11 })
    r.repeater.frame(1200, state, 'p', { x: 9, y: 11 })
    expect(r.sent).toHaveLength(1)
  })

  it('sends nothing at the door, and nothing while asleep', () => {
    const state = makeState()
    const r = rig(state, 'up', { x: DOOR_TILE.x, y: DOOR_TILE.y + 1 })
    r.start('interact', 0)
    r.frame(1000)
    expect(r.sent).toEqual([])
    r.player.asleep = true
    r.frame(2000)
    expect(r.sent).toEqual([])
  })
})

describe('repeater and channels (almanac.md rule 5.3)', () => {
  it('a held hoe does not lift a channel it walks onto, a fresh press is the caller\'s', () => {
    // The press faces (20,11); the walk then faces (21,11).
    const walk = (channels: number[]) => {
      const state = makeState()
      state.channels = channels
      const r = rig(state, 'down', { x: 20, y: 10 })
      r.start('use')
      r.player.x += 1000
      r.frame(1000)
      return r.sent
    }
    expect(walk([]).length).toBe(1)
    expect(walk([11 * MAP_W + 21])).toEqual([])
  })
})
