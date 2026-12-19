import { describe, expect, it } from 'vitest'
import type { GameEvent } from '../../engine/index.ts'
import { makeState, setPlot } from '../../engine/test-helpers.ts'
import type { TipsMemory } from '../storage.ts'
import { TIP_STEPS, currentTip, tipText, tipsAfter, tipsToggleLabel, toggleTips, wetToday } from './tips.ts'

const KEYS = { use: 'Space', interact: 'E' }
const fresh: TipsMemory = { done: [], hidden: false }
const at = { t: 0, x: 1, y: 1 }

describe('tips (FU-AC-59)', () => {
  it('marks the local player steps in any order and walks TIP_STEPS in order', () => {
    const events = [
      { type: 'watered', playerId: 'me', ...at },
      { type: 'tilled', playerId: 'me', ...at },
    ] as unknown as GameEvent[]
    const memory = tipsAfter(fresh, events, 'me')
    expect(memory.done).toEqual(['water', 'till'])
    expect(currentTip(memory)).toBe('plant')
    expect(currentTip(fresh)).toBe('till')
  })

  it('ignores other players and repeats, returning the same object', () => {
    const other = [{ type: 'tilled', playerId: 'you', ...at }] as unknown as GameEvent[]
    expect(tipsAfter(fresh, other, 'me')).toBe(fresh)
    const mine = tipsAfter(fresh, [{ type: 'tilled', playerId: 'me', ...at }] as unknown as GameEvent[], 'me')
    expect(tipsAfter(mine, [{ type: 'tilled', playerId: 'me', ...at }] as unknown as GameEvent[], 'me')).toBe(mine)
  })

  it('maps all six events and keeps hidden through them', () => {
    const types = ['tilled', 'planted', 'watered', 'slept', 'harvested', 'shipped']
    const events = types.map((type) => ({ type, playerId: 'me', ...at })) as unknown as GameEvent[]
    const memory = tipsAfter({ done: [], hidden: true }, events, 'me')
    expect(memory.hidden).toBe(true)
    expect([...memory.done].sort()).toEqual([...TIP_STEPS].sort())
    expect(currentTip(memory)).toBeNull()
  })

  it('ignores unknown strings in done', () => {
    expect(currentTip({ done: ['nonsense', 'till'], hidden: false })).toBe('plant')
  })

  it('toggles and labels', () => {
    expect(tipsToggleLabel(fresh)).toBe('Hide tips')
    const hidden = toggleTips(fresh)
    expect(hidden).toEqual({ done: [], hidden: true })
    expect(tipsToggleLabel(hidden)).toBe('Show tips')
    expect(toggleTips(hidden)).toEqual({ done: [], hidden: false })
    const partial = toggleTips({ done: ['till'], hidden: true })
    expect(partial).toEqual({ done: ['till'], hidden: false })
    const all: TipsMemory = { done: [...TIP_STEPS], hidden: false }
    expect(tipsToggleLabel(all)).toBe('Show tips')
    expect(toggleTips(all)).toEqual({ done: [], hidden: false })
  })

  it('on a wet day with no dry plot the water step sends the player to bed', () => {
    const state = makeState({ seed: 1, day: 3 }) // rain (almanac.md rule 2.4)
    setPlot(state, 4, 6, { watered: true, crop: null })
    expect(tipText('water', KEYS, wetToday(state))).toBe('Rain today, so every plot is watered already. When you are done, go to your front door and press E to sleep.')
    expect(tipText('till', KEYS, wetToday(state))).toBe(tipText('till', KEYS))
    setPlot(state, 5, 6, { watered: false, crop: null }) // a version 1 save opened on a rainy day
    expect(wetToday(state)).toBeNull()
    expect(wetToday(makeState({ seed: 1, day: 1 }))).toBeNull()
    expect(tipText('water', KEYS, null)).toBe(tipText('water', KEYS))
  })

  it('writes the passed keys into the texts', () => {
    expect(tipText('till', KEYS)).toBe('Select the Hoe, face bare ground and press Space to till it.')
    expect(tipText('sleep', { use: 'X', interact: 'Q' })).toBe('Go to your front door and press Q to sleep and end the day.')
    for (const step of TIP_STEPS) expect(tipText(step, KEYS)).not.toMatch(/[!\u2014]/)
  })
})
