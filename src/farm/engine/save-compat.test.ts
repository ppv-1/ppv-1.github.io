// Worlds saved before grid movement must open unchanged (specs/farm/game.md rule 17). SAVED is the exact output of
// `toSave` in the version that was live on 2026-12-19: two players early on day 2.
import { describe, expect, it } from 'vitest'
import { advance } from './farm.ts'
import { fromSave, toSave } from './save.ts'
import { joinIntent, playerOf } from './test-helpers.ts'

const SAVED =
  '{"version":1,"seed":77,"time":487330,"clockMs":7330,"year":1,"season":"spring","day":2,"gold":150,"rng":77,"plots":{"244":{"watered":false,"crop":{"kind":"dewbulb","days":1,"withered":false}},"245":{"watered":false,"crop":{"kind":"dewbulb","days":0,"withered":false}},"247":{"watered":false,"crop":null}},"bin":[],"players":[{"id":"ana","name":"Ana","inventory":[{"item":"hoe","count":1},{"item":"wateringCan","count":1},{"item":"dewbulbSeed","count":7},null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null],"selectedSlot":1,"energy":50},{"id":"bo","name":"Bo","inventory":[{"item":"hoe","count":1},{"item":"wateringCan","count":1},{"item":"dewbulbSeed","count":9},null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null],"selectedSlot":0,"energy":50}]}'

describe('a save from before grid movement', () => {
  it('loads and saves back with all its data, plus the version 2 fields', () => {
    const state = fromSave(JSON.parse(SAVED))
    if (state === null) throw new Error('the old save was refused')
    expect(toSave(state)).toMatchObject({ ...(JSON.parse(SAVED) as object), version: 2 })
  })

  it('both players come back on their own tile centres with their things, and can walk', () => {
    const state = fromSave(JSON.parse(SAVED))
    if (state === null) throw new Error('the old save was refused')
    const t = state.time
    advance(state, [joinIntent(t, 'ana', 'Ana'), joinIntent(t, 'bo', 'Bo')], t + 10)
    expect([playerOf(state, 'ana').x, playerOf(state, 'bo').x]).toEqual([4500, 6500])
    expect(playerOf(state, 'ana').inventory[2]).toEqual({ item: 'dewbulbSeed', count: 7 })
    const go = { type: 'move', run: false, t: t + 10, playerId: 'ana', dx: 0 } as const
    advance(state, [{ ...go, dy: 1 }, { ...go, dy: 0 }], t + 1000)
    expect(playerOf(state, 'ana').y).toBe(6500)
  })
})
