import { describe, expect, it } from 'vitest'
import type { GameEvent } from '../engine/index.ts'
import {
  EFFECT_MS,
  MAX_EFFECTS,
  activeEffectCount,
  createEffects,
  effectProgress,
  ingestEvents,
  resetEffects,
  useFrame,
  useFrameAt,
  walkFrame,
} from './effects.ts'

const ctx = (nowMs: number, target: { x: number; y: number } | null = { x: 2, y: 3 }) => ({
  localPlayerId: 'me',
  target,
  nowMs,
})
const harvested = (playerId = 'me', tx = 1): GameEvent => ({
  type: 'harvested', t: 0, playerId, tx, ty: 1, crop: 'dewbulb', count: 1, bonus: false, regrows: false,
})

describe('effect pool', () => {
  it('keeps 16 records after 17 harvests and recycles the oldest', () => {
    const fx = createEffects()
    for (let i = 0; i < 17; i++) ingestEvents(fx, [harvested('me', i)], ctx(1000 + i))
    expect(fx.records.length).toBe(MAX_EFFECTS)
    expect(activeEffectCount(fx, 1017)).toBe(16)
    // The first (tx 0) was recycled by the 17th (tx 16).
    expect(fx.records.map((r) => r.tx).sort((a, b) => a - b)).toEqual(Array.from({ length: 16 }, (_, i) => i + 1))
  })
  it('a record ends at EFFECT_MS', () => {
    const fx = createEffects()
    ingestEvents(fx, [harvested()], ctx(1000))
    const r = fx.records[0]
    expect(effectProgress(r, 1000)).toBe(0)
    expect(effectProgress(r, 1000 + EFFECT_MS - 1)).toBeCloseTo(0.9975, 3)
    expect(effectProgress(r, 1000 + EFFECT_MS)).toBeNull()
    expect(activeEffectCount(fx, 1000 + EFFECT_MS)).toBe(0)
    expect(r.item).toBe('item.dewbulb')
  })
  it('reuses a finished slot before recycling a running one', () => {
    const fx = createEffects()
    ingestEvents(fx, [harvested('me', 0)], ctx(0))
    ingestEvents(fx, [harvested('me', 1)], ctx(100))
    ingestEvents(fx, [harvested('me', 2)], ctx(EFFECT_MS + 10)) // the first one finished: its slot is reused
    expect(fx.records.filter((r) => r.active).length).toBe(2)
    expect(fx.records.map((r) => r.tx).sort()).toEqual([1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0].sort())
    expect(activeEffectCount(fx, EFFECT_MS + 10)).toBe(2)
  })
  it('only harvested and local rejected tile intents create records', () => {
    const fx = createEffects()
    const rej = (playerId: string, intent: 'useItem' | 'harvest' | 'buy'): GameEvent => ({
      type: 'rejected', t: 0, playerId, intent, reason: 'notTilled',
    })
    const others: GameEvent[] = [
      { type: 'tilled', t: 0, playerId: 'me', tx: 1, ty: 1 },
      { type: 'watered', t: 0, playerId: 'me', tx: 1, ty: 1 },
      { type: 'planted', t: 0, playerId: 'me', tx: 1, ty: 1, crop: 'dewbulb' },
      { type: 'cleared', t: 0, playerId: 'me', tx: 1, ty: 1, crop: 'dewbulb' },
      { type: 'slept', t: 0, playerId: 'me' },
      { type: 'woke', t: 0, playerId: 'me' },
      { type: 'bought', t: 0, playerId: 'me', item: 'dewbulbSeed', count: 1, cost: 20 },
      { type: 'seasonChanged', t: 0, season: 'summer', year: 1 },
      { type: 'withered', t: 0, tiles: [1] },
      rej('me', 'buy'),
      rej('other', 'useItem'),
    ]
    ingestEvents(fx, others, ctx(0))
    expect(activeEffectCount(fx, 0)).toBe(0)
    ingestEvents(fx, [rej('me', 'useItem')], ctx(0))
    expect(activeEffectCount(fx, 0)).toBe(1)
    expect(fx.records.find((r) => r.active)?.kind).toBe('reject')
    ingestEvents(fx, [rej('me', 'harvest')], ctx(0, null))
    expect(activeEffectCount(fx, 0)).toBe(1)
  })
  it('reset forgets records and use frames', () => {
    const fx = createEffects()
    ingestEvents(fx, [harvested()], ctx(0))
    resetEffects(fx)
    expect(activeEffectCount(fx, 0)).toBe(0)
    expect(useFrame(fx, 'me', 0)).toBe(-1)
  })
})

describe('use and walk frames', () => {
  it('the five tool events start the use frames of their player only', () => {
    const fx = createEffects()
    ingestEvents(fx, [{ type: 'tilled', t: 0, playerId: 'a', tx: 1, ty: 1 }, harvested('b')], ctx(500))
    expect(useFrame(fx, 'a', 500)).toBe(0)
    expect(useFrame(fx, 'b', 500)).toBe(0)
    expect(useFrame(fx, 'c', 500)).toBe(-1)
    ingestEvents(fx, [{ type: 'slept', t: 0, playerId: 'c' }], ctx(500))
    expect(useFrame(fx, 'c', 500)).toBe(-1)
  })
  it('lasts 90, 120, 150 ms then ends', () => {
    expect(useFrameAt(100, 100)).toBe(0)
    expect(useFrameAt(100, 189)).toBe(0)
    expect(useFrameAt(100, 190)).toBe(1)
    expect(useFrameAt(100, 309)).toBe(1)
    expect(useFrameAt(100, 310)).toBe(2)
    expect(useFrameAt(100, 459)).toBe(2)
    expect(useFrameAt(100, 460)).toBe(-1)
    expect(useFrameAt(undefined, 460)).toBe(-1)
  })
  it('walk frame steps every 120 ms through 4 frames', () => {
    expect([0, 119, 120, 240, 360, 480].map(walkFrame)).toEqual([0, 0, 1, 2, 3, 0])
  })
})
