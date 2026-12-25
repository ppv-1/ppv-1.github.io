// Hold to clear, and chests under a held Space (clearing.md rule 10.2, CL-AC-27), with the feature switches on.
import { describe, expect, it, vi } from 'vitest'
import { MAP_W } from '../../engine/index.ts'
import type { FarmState, FieldObject, ItemId, TileXY } from '../../engine/index.ts'
import { addPlayer, emptySlots, makeState, setSlot } from '../../engine/test-helpers.ts'
import { ACTION_REPEAT_MIN_MS, createRepeater, HIT_REPEAT_MS } from './repeater.ts'

vi.mock('../../engine/constants.ts', async (original) => ({
  ...(await original<object>()),
  OVERGROWTH_ON: true,
  CLEARING_TOOLS_ON: true,
  STORAGE_ON: true,
}))

const key = (t: TileXY): string => String(t.y * MAP_W + t.x)

/** A farmer on (10,9) who looks down at (10,10). */
function rig(item: ItemId, objects: Readonly<Record<string, FieldObject>> = {}) {
  const state: FarmState = makeState()
  Object.assign(state.objects, objects)
  const player = addPlayer(state, 'p', { tile: { x: 10, y: 9 }, facing: 'down' })
  setSlot(state, 'p', 0, { item, count: 1 })
  const sent: { at: number; tx: number }[] = []
  let now = 0
  const repeater = createRepeater((a) => {
    if (a.type !== 'useItem') throw new Error(`unexpected ${a.type}`)
    sent.push({ at: now, tx: a.tx })
  })
  repeater.start('use', 0, state, 'p', null)
  return {
    state,
    player,
    sent,
    frame(ms: number) {
      now = ms
      repeater.frame(ms, state, 'p', null)
    },
  }
}

const BELOW = { x: 10, y: 10 }
const RIGHT = { x: 11, y: 10 }

describe('hold to clear (CL-AC-27)', () => {
  it('hits a boulder once for each change of its hit points, never twice within HIT_REPEAT_MS', () => {
    const r = rig('rubblemaul', { [key(BELOW)]: { kind: 'boulder', hp: 6 } })
    r.state.upgrades.rubblemaul = 2
    // The press took one; the answer to each hit takes 400 ms, then 20 ms, to arrive.
    const answer = (hp: number) => (r.state.objects[key(BELOW)] = hp === 0 ? null : { kind: 'boulder', hp })
    for (let ms = 10; ms < 400; ms += 10) r.frame(ms)
    expect(r.sent).toEqual([])
    answer(5)
    r.frame(400)
    expect(r.sent.map((s) => s.at)).toEqual([400])
    answer(4)
    for (let ms = 420; ms < 400 + HIT_REPEAT_MS; ms += 10) r.frame(ms)
    expect(r.sent).toHaveLength(1)
    r.frame(400 + HIT_REPEAT_MS)
    expect(r.sent.map((s) => s.at)).toEqual([400, 400 + HIT_REPEAT_MS])
    answer(0)
    for (let ms = 700; ms < 2000; ms += 10) r.frame(ms)
    expect(r.sent).toHaveLength(2)
  })

  it('clears one weed after another along a row', () => {
    const r = rig('tanglehook', { [key(BELOW)]: { kind: 'weed', hp: 1 }, [key(RIGHT)]: { kind: 'weed', hp: 1 } })
    r.state.objects[key(BELOW)] = null
    r.player.x += 1000
    r.frame(ACTION_REPEAT_MIN_MS)
    r.frame(ACTION_REPEAT_MIN_MS + HIT_REPEAT_MS)
    expect(r.sent).toEqual([{ at: ACTION_REPEAT_MIN_MS, tx: RIGHT.x }])
  })

  it('does nothing at an object the tool cannot hit', () => {
    const r = rig('tanglehook', { [key(BELOW)]: { kind: 'rock', hp: 2 } })
    r.frame(1000)
    expect(r.sent).toEqual([])
  })
})

describe('chests under a held Space', () => {
  it('a held hoe does not lift a chest it walks onto', () => {
    const r = rig('hoe')
    r.state.chests[key(RIGHT)] = emptySlots()
    r.player.x += 1000
    r.frame(1000)
    expect(r.sent).toEqual([])
  })

  it('a held chest is not placed on the next tile', () => {
    const r = rig('chest')
    r.player.x += 1000
    r.frame(1000)
    expect(r.sent).toEqual([])
  })
})
