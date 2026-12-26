// clearing.md rules 6 and 7.1 with the storage switch on: CL-AC-30, 31, 32, 33, 42 and 58, the last also with every fixture (SK-AC-40).
import { describe, expect, it, vi } from 'vitest'
import { chestAt, cutsOff } from './chest.ts'
import { isStepping } from './common.ts'
import { CHEST_SLOTS, ENERGY_CHEST, HOTBAR_SLOTS, MAP_H, MAP_W, MAX_CHESTS, MAX_STACK, TICK_MS } from './constants.ts'
import { advance, createFarm, validateIntent } from './farm.ts'
import { penCover } from './fixtures.ts'
import { hashState } from './hash.ts'
import { applyTime } from './intents.ts'
import { starterRecord } from './inventory.ts'
import { isWalkable, plotAt, tileAt, tileIndex, tileOfIndex } from './map.ts'
import { rarityOf } from './rarity.ts'
import { replay } from './replay.ts'
import { nextInt } from './rng.ts'
import { fromSave, toSave } from './save.ts'
import {
  addPlayer,
  emptySlots,
  eventsOfType,
  fillInventory,
  joinIntent,
  makeState,
  playerOf,
  setCrop,
  setEnergy,
  setPlot,
  setSlot,
  slotsWith,
} from './test-helpers.ts'
import type { FarmState, GameEvent, Intent, InventorySlot, ItemStack, StoreIntent, TileXY } from './types.ts'
import { weatherToday } from './weather.ts'

vi.mock('./constants.ts', async (original) => ({ ...(await original<object>()), STORAGE_ON: true, OVERGROWTH_ON: true, PENS_ON: true, ORCHARD_ON: true, DECOR_ON: true }))

const HOME: TileXY = { x: 10, y: 10 } // soil, surrounded by soil
const TX = 10
const TY = 11
const CHEST_SLOT = 0
const HOE_SLOT = 1
const WOOD_SLOT = 2
const at = (x: number, y: number): number => tileIndex(x, y)

/** One player beside open soil. Overgrowth is off, so only a mark puts an object on a tile. */
function farm(slot = CHEST_SLOT): FarmState {
  const state = makeState({ settings: { overgrowth: 'off', weather: 'off' } })
  addPlayer(state, 'p1', {
    tile: HOME,
    selectedSlot: slot,
    inventory: slotsWith({ [CHEST_SLOT]: { item: 'chest', count: 2 }, [HOE_SLOT]: { item: 'hoe', count: 1 }, [WOOD_SLOT]: { item: 'wood', count: 20 } }),
  })
  return state
}

function putChest(state: FarmState, x: number, y: number, stacks: Record<number, ItemStack> = {}): InventorySlot[] {
  return (state.chests[String(at(x, y))] = slotsWith(stacks))
}

function run(state: FarmState, ...intents: Intent[]): GameEvent[] {
  return advance(state, intents, state.time + TICK_MS)
}
const use = (t = 0, tx = TX, ty = TY, playerId = 'p1'): Intent => ({ type: 'useItem', t, playerId, tx, ty })
function store(edit: Partial<StoreIntent> = {}): StoreIntent {
  return { type: 'store', t: 0, playerId: 'p1', to: 'chest', tx: TX, ty: TY, slot: WOOD_SLOT, item: 'wood', count: 5, ...edit }
}

/** The intent is refused with this reason, once, and nothing but the clock changes. */
function refused(state: FarmState, intent: Intent, reason: string): void {
  const before = JSON.stringify({ ...state, time: 0, clockMs: 0 })
  expect(validateIntent(state, intent)).toBe(reason)
  expect(run(state, intent)).toEqual([{ type: 'rejected', t: intent.t, playerId: intent.playerId, intent: intent.type, reason }])
  expect(JSON.stringify({ ...state, time: 0, clockMs: 0 })).toBe(before)
}

describe('placing a chest (rule 6.2, CL-AC-30)', () => {
  it('works on bare soil: 24 empty slots, one chest and the energy gone, one event', () => {
    const state = farm()
    const { energy } = playerOf(state, 'p1')
    expect(run(state, use())).toEqual([{ type: 'chestPlaced', t: 0, playerId: 'p1', tx: TX, ty: TY }])
    expect(chestAt(state, at(TX, TY))).toEqual(Array.from({ length: CHEST_SLOTS }, () => null))
    expect(playerOf(state, 'p1').inventory[CHEST_SLOT]).toEqual({ item: 'chest', count: 1 })
    expect(playerOf(state, 'p1').energy).toBe(energy - ENERGY_CHEST)
  })

  it('takes an empty plot away, and works on a cleared tile', () => {
    const state = farm()
    setPlot(state, TX, TY)
    state.objects[String(at(TX, TY))] = null
    run(state, use())
    expect(plotAt(state, TX, TY)).toBeNull()
    expect(chestAt(state, at(TX, TY))).not.toBeNull()
  })

  it('is refused for each reason, in the order of the rule', () => {
    const state = farm()
    const player = playerOf(state, 'p1')
    // Every fault at once; each step repairs the first one. The pocket (1,1) lies behind (1,2), so a chest there cuts it off.
    const [x, y] = [1, 2]
    const p2 = addPlayer(state, 'p2', { tile: { x, y }, asleep: true })
    Object.assign(player, { x: 1500, y: 3500, energy: ENERGY_CHEST - 1 })
    for (let i = 0; i < MAX_CHESTS; i++) putChest(state, 22 + i, 15)
    state.objects[String(at(x, y))] = { kind: 'rock', hp: 2 }
    refused(state, use(state.time, x, y), 'overgrown')
    state.objects = {}
    setCrop(state, x, y, { kind: 'dewbulb', withered: true })
    refused(state, use(state.time, x, y), 'cannotPlace')
    p2.x = 6500
    p2.y = 5500
    refused(state, use(state.time, x, y), 'occupied')
    setPlot(state, x, y)
    refused(state, use(state.time, x, y), 'chestLimit')
    delete state.chests[String(at(22, 15))]
    refused(state, use(state.time, x, y), 'cutsOff')
    refused(state, use(state.time, 2, 4), 'cannotPlace') // a wall
    player.y = 2500
    refused(state, use(state.time, 1, 1), 'noEnergy')
    player.energy = ENERGY_CHEST
    expect(eventsOfType(run(state, use(state.time, 1, 1)), 'chestPlaced')).toHaveLength(1)
    expect(Object.keys(state.chests)).toHaveLength(MAX_CHESTS)
    expect(player.energy).toBe(0)
  })

  it('cannotPlace: path, a channel, a chest, the own tile, and the tile another player steps onto', () => {
    const channel = farm()
    channel.channels = [at(TX, TY)]
    refused(channel, use(), 'cannotPlace')
    const chest = farm()
    putChest(chest, TX, TY)
    refused(chest, use(), 'cannotPlace')
    refused(farm(), use(0, HOME.x, HOME.y), 'cannotPlace')
    const path = farm()
    Object.assign(playerOf(path, 'p1'), { x: 10500, y: 6500 })
    refused(path, use(0, 10, 5), 'cannotPlace')

    const stepping = farm()
    const p2 = addPlayer(stepping, 'p2', { tile: { x: TX, y: TY + 1 }, facing: 'up' })
    p2.y -= 100
    expect(isStepping(p2)).toBe(true)
    expect(validateIntent(stepping, use())).toBe('cannotPlace')
  })

  it('blocks a step onto the tile', () => {
    const state = farm()
    run(state, use())
    advance(state, [{ type: 'move', t: state.time, playerId: 'p1', dx: 0, dy: 1, run: false }], 1000)
    expect(playerOf(state, 'p1').y).toBe(10500)
  })
})

describe('lifting a chest (rule 6.4, CL-AC-31)', () => {
  it('returns the item and leaves a dry plot; a wet day waters it', () => {
    for (const weather of ['off', 'full'] as const) {
      const state = farm(HOE_SLOT)
      state.settings.weather = weather
      if (weather === 'full') while (weatherToday(state) !== 'rain') state.day++
      putChest(state, TX, TY)
      const { energy } = playerOf(state, 'p1')
      expect(run(state, use())).toEqual([{ type: 'chestLifted', t: 0, playerId: 'p1', tx: TX, ty: TY }])
      expect(state.chests).toEqual({})
      expect(plotAt(state, TX, TY)).toEqual({ watered: weather === 'full', crop: null })
      expect(playerOf(state, 'p1').inventory[CHEST_SLOT]).toEqual({ item: 'chest', count: 3 })
      expect(playerOf(state, 'p1').energy).toBe(energy - ENERGY_CHEST)
    }
  })

  it('is refused with chestNotEmpty, noEnergy, inventoryFull, in that order', () => {
    const state = farm(HOE_SLOT)
    const slots = putChest(state, TX, TY, { [CHEST_SLOTS - 1]: { item: 'wood', count: 1 } })
    setSlot(state, 'p1', CHEST_SLOT, null)
    fillInventory(state, 'p1', { item: 'stone', count: MAX_STACK })
    setEnergy(state, 'p1', ENERGY_CHEST - 1)
    refused(state, use(state.time), 'chestNotEmpty')
    slots[CHEST_SLOTS - 1] = null
    refused(state, use(state.time), 'noEnergy')
    setEnergy(state, 'p1', ENERGY_CHEST)
    refused(state, use(state.time), 'inventoryFull')
    setSlot(state, 'p1', CHEST_SLOT, null)
    expect(eventsOfType(run(state, use(state.time)), 'chestLifted')).toHaveLength(1)
  })
})

describe('store (rule 6.6, CL-AC-32)', () => {
  it('moves part of a stack in, tops up equal stacks first, and takes it out again', () => {
    const state = farm()
    const chest = putChest(state, TX, TY, { 3: { item: 'wood', count: MAX_STACK - 2 } })
    const { energy } = playerOf(state, 'p1')
    expect(run(state, store())).toEqual([{ type: 'stored', t: 0, playerId: 'p1', tx: TX, ty: TY, to: 'chest', item: 'wood', count: 5 }])
    expect([chest[0], chest[3]]).toEqual([{ item: 'wood', count: 3 }, { item: 'wood', count: MAX_STACK }])
    expect(playerOf(state, 'p1').inventory[WOOD_SLOT]).toEqual({ item: 'wood', count: 15 })
    expect(run(state, store({ t: state.time, to: 'bag', slot: 0, count: 3 }))[0]).toMatchObject({ type: 'stored', to: 'bag', count: 3 })
    expect(chest[0]).toBeNull()
    expect(playerOf(state, 'p1').inventory[WOOD_SLOT]).toEqual({ item: 'wood', count: 18 })
    expect(playerOf(state, 'p1').energy).toBe(energy)
  })

  it('keeps rarity, and never mixes two rarities', () => {
    const state = farm()
    const chest = putChest(state, TX, TY, { 0: { item: 'dewbulb', count: 4 } })
    setSlot(state, 'p1', WOOD_SLOT, { item: 'dewbulb', count: 6, rarity: 'epic' })
    run(state, store({ item: 'dewbulb', count: 6 }))
    expect(chest.slice(0, 2)).toEqual([{ item: 'dewbulb', count: 4 }, { item: 'dewbulb', count: 6, rarity: 'epic' }])
    run(state, store({ t: state.time, to: 'bag', slot: 1, item: 'dewbulb', count: 2 }))
    expect(playerOf(state, 'p1').inventory[WOOD_SLOT]).toEqual({ item: 'dewbulb', count: 2, rarity: 'epic' })
  })

  it('is refused for each reason, in the order of the rule', () => {
    const state = farm()
    const player = playerOf(state, 'p1')
    refused(state, store({ playerId: 'nobody' }), 'unknownPlayer')
    const wrong = { slot: 5, item: 'stone', count: 30 } as const
    player.asleep = true
    addPlayer(state, 'p2') // or the night would end
    refused(state, store({ ...wrong, t: state.time, tx: 20 }), 'asleep')
    player.asleep = false
    refused(state, store({ ...wrong, t: state.time, tx: 20 }), 'outOfReach')
    refused(state, store({ ...wrong, t: state.time }), 'notAtChest')
    putChest(state, TX, TY, Object.fromEntries(Array.from({ length: CHEST_SLOTS }, (_, i) => [i, { item: 'stone', count: MAX_STACK }])))
    refused(state, store({ ...wrong, t: state.time }), 'emptySlot')
    refused(state, store({ ...wrong, t: state.time, slot: WOOD_SLOT }), 'wrongItem')
    refused(state, store({ t: state.time, count: 21 }), 'notEnoughItems')
    refused(state, store({ t: state.time, slot: HOE_SLOT, item: 'hoe', count: 1 }), 'cannotStore')
    refused(state, store({ t: state.time }), 'chestFull')
    fillInventory(state, 'p1', { item: 'fibre', count: MAX_STACK })
    refused(state, store({ t: state.time, to: 'bag', slot: 0, item: 'stone', count: 1 }), 'inventoryFull')
  })

  it('two players take the same stack in one tick: the second is refused, nothing is lost or doubled', () => {
    for (const [first, reason] of [[20, 'emptySlot'], [15, 'notEnoughItems']] as const) {
      const state = farm()
      addPlayer(state, 'p2', { tile: { x: TX, y: TY + 1 } })
      const chest = putChest(state, TX, TY, { 0: { item: 'fibre', count: 20 } })
      const take = (playerId: string, count: number): StoreIntent => store({ playerId, to: 'bag', slot: 0, item: 'fibre', count })
      const events = run(state, take('p1', first), take('p2', 20))
      expect(events.map((e) => e.type)).toEqual(['stored', 'rejected'])
      expect(eventsOfType(events, 'rejected')[0]).toMatchObject({ playerId: 'p2', reason })
      expect(tally(chest, playerOf(state, 'p1').inventory, playerOf(state, 'p2').inventory).get('fibre common')).toBe(20)
    }
    // The first player swaps the stack for another one: the second sees `wrongItem`.
    const state = farm()
    addPlayer(state, 'p2', { tile: { x: TX, y: TY + 1 } })
    putChest(state, TX, TY, { 0: { item: 'fibre', count: 20 } })
    const events = run(state, store({ to: 'bag', slot: 0, item: 'fibre', count: 20 }), store(), store({ playerId: 'p2', to: 'bag', slot: 0, item: 'fibre', count: 20 }))
    expect(eventsOfType(events, 'rejected').map((e) => e.reason)).toEqual(['wrongItem'])
  })
})

/** Count of every item and rarity over some slots. */
function tally(...sides: (readonly InventorySlot[])[]): Map<string, number> {
  const out = new Map<string, number>()
  for (const s of sides.flat()) {
    if (s === null) continue
    const key = `${s.item} ${rarityOf(s)}`
    out.set(key, (out.get(key) ?? 0) + s.count)
  }
  return new Map([...out].sort())
}

describe('sortBag (rule 7.1, CL-AC-33)', () => {
  const sort = (t: number, playerId = 'p1'): Intent => ({ type: 'sortBag', t, playerId })

  it('keeps the hotbar, sorts the rest, says nothing, and a second sort changes nothing', () => {
    const state = farm()
    const { inventory } = playerOf(state, 'p1')
    inventory[HOTBAR_SLOTS] = { item: 'wood', count: 60 }
    inventory[HOTBAR_SLOTS + 4] = { item: 'dewbulb', count: 3 }
    inventory[HOTBAR_SLOTS + 9] = { item: 'wood', count: 60 }
    const hotbar = JSON.stringify(inventory.slice(0, HOTBAR_SLOTS))
    expect(run(state, sort(0))).toEqual([])
    expect(JSON.stringify(inventory.slice(0, HOTBAR_SLOTS))).toBe(hotbar)
    expect(inventory.slice(HOTBAR_SLOTS, HOTBAR_SLOTS + 4)).toEqual([{ item: 'dewbulb', count: 3 }, { item: 'wood', count: MAX_STACK }, { item: 'wood', count: 21 }, null])
    const once = JSON.stringify(inventory)
    run(state, sort(state.time))
    expect(JSON.stringify(inventory)).toBe(once)
  })

  it('is refused for an unknown or sleeping player', () => {
    const state = farm()
    addPlayer(state, 'p2', { asleep: true })
    refused(state, sort(0, 'nobody'), 'unknownPlayer')
    refused(state, sort(state.time, 'p2'), 'asleep')
  })
})

it('no sequence of store and sortBag by two players changes the total of any item and rarity', () => {
  const rng = { rng: 7 }
  const items = ['wood', 'dewbulb', 'dewbulbSeed', 'fibre'] as const
  const rarities = ['common', 'rare', 'mythic'] as const
  let stored = 0
  for (let round = 0; round < 20; round++) {
    const state = farm()
    addPlayer(state, 'p2', { tile: { x: TX, y: TY + 1 } })
    const chest = putChest(state, TX, TY)
    const bags = ['p1', 'p2'].map((id) => playerOf(state, id).inventory)
    for (const slots of [chest, ...bags]) {
      for (let i = 0; i < slots.length; i++) {
        if (nextInt(rng, 5) === 0) continue
        const item = items[nextInt(rng, items.length)] ?? 'wood'
        const count = 1 + nextInt(rng, MAX_STACK)
        const rarity = item === 'dewbulb' ? (rarities[nextInt(rng, rarities.length)] ?? 'common') : 'common'
        slots[i] = rarity === 'common' ? { item, count } : { item, count, rarity }
      }
    }
    const before = tally(chest, ...bags)
    for (let step = 0; step < 100; step++) {
      const playerId = nextInt(rng, 2) === 0 ? 'p1' : 'p2'
      const to = nextInt(rng, 2) === 0 ? 'chest' : 'bag'
      const slot = nextInt(rng, CHEST_SLOTS)
      const seen = (to === 'bag' ? chest : playerOf(state, playerId).inventory)[slot] ?? { item: 'wood', count: 1 }
      const intent: Intent = nextInt(rng, 6) === 0 ? { type: 'sortBag', t: state.time, playerId } : store({ t: state.time, playerId, to, slot, item: seen.item, count: 1 + nextInt(rng, seen.count) })
      stored += eventsOfType(run(state, intent), 'stored').length
      expect(tally(chest, ...bags)).toEqual(before)
    }
    for (const slot of [chest, ...bags].flat()) if (slot !== null) expect(slot.count > 0 && slot.count <= MAX_STACK).toBe(true)
  }
  expect(stored).toBeGreaterThan(500)
})

/** A plain full walk, written apart from chest.ts: 1 for each open tile joined to (4,5). */
function reached(blocked: ReadonlySet<number>): Uint8Array {
  const seen = new Uint8Array(MAP_W * MAP_H)
  const stack = [at(4, 5)]
  while (stack.length > 0) {
    const tile = stack.pop() ?? 0
    if (seen[tile] === 1 || blocked.has(tile) || terrainOpen[tile] !== true) continue
    seen[tile] = 1
    stack.push(tile + 1, tile - 1, tile + MAP_W, tile - MAP_W)
  }
  return seen
}
const terrainOpen = Array.from({ length: MAP_W * MAP_H }, (_, i) => {
  const { x, y } = tileOfIndex(i)
  const terrain = tileAt(x, y)
  return terrain !== null && isWalkable(terrain)
})

/** Rule 6.8a word for word: `before` and `after` are full walks without and with `tiles` blocked. */
const parts = (before: Uint8Array, after: Uint8Array, tiles: readonly number[]): boolean => {
  for (let tile = 0; tile < before.length; tile++) if (before[tile] === 1 && after[tile] === 0 && !tiles.includes(tile)) return true
  return false
}

describe('cutsOff (rule 6.8, CL-AC-58)', () => {
  it('gives the vectors of rule 6.8e', () => {
    const state = farm()
    expect([at(1, 1), at(1, 2), at(1, 3)].map((tile) => cutsOff(state, [tile]))).toEqual([false, true, true])
    for (const [x, y] of [[25, 19], [24, 20], [26, 20]] as const) putChest(state, x, y)
    expect(cutsOff(state, [at(25, 21)])).toBe(true)
    expect(cutsOff(state, [at(25, 20)])).toBe(false) // covers the pocket itself
  })

  it('the two fence gaps of the home field: either may close, not both', () => {
    const [east, south] = [at(39, 5), at(20, 27)]
    const state = farm()
    expect([cutsOff(state, [east]), cutsOff(state, [south]), cutsOff(state, [east, south])]).toEqual([false, false, true])
    putChest(state, 39, 5)
    expect(cutsOff(state, [south])).toBe(true)
    expect(cutsOff(state, [at(20, 26), at(19, 26), at(21, 26)])).toBe(true)
    expect(cutsOff(state, [at(20, 26)])).toBe(true) // the only way to (20,27) from the home field
  })

  it('the first spawn tile itself may not be covered; no tiles and tiles that block already cut nothing', () => {
    expect(cutsOff(farm(), [at(4, 5)])).toBe(true)
    expect([cutsOff(farm(), []), cutsOff(farm(), [at(0, 0), at(3, 2)])]).toEqual([false, false])
  })

  it('an object in the gap counts as open, and a refused chest changes nothing', () => {
    const state = farm()
    for (const [x, y] of [[9, 12], [11, 12]] as const) putChest(state, x, y)
    state.objects[String(at(TX, 13))] = { kind: 'boulder', hp: 6 }
    expect(validateIntent(state, use())).toBeNull() // (10,12) is still joined through the boulder
    putChest(state, TX, 13)
    refused(state, use(), 'cutsOff')
  })

  it('a farm with a closed corner loads, and can still be built on elsewhere and in the corner', () => {
    const closed = farm()
    putChest(closed, 1, 3)
    const state = fromSave(toSave(closed)) as FarmState
    addPlayer(state, 'p1', { tile: HOME, inventory: slotsWith({ [CHEST_SLOT]: { item: 'chest', count: 1 } }) })
    expect([at(TX, TY), at(1, 1), at(1, 2)].map((tile) => cutsOff(state, [tile]))).toEqual([false, false, false])
    expect(validateIntent(state, use())).toBeNull()
  })

  it('SK-AC-40 over 200 random sequences of placing and lifting chests and every fixture it equals the full walk, and nobody is ever shut in', { timeout: 30_000 }, () => {
    // About 2,800 full walks of the map: near a second alone, over the default 5 s when many test runs share the machine.
    const rng = { rng: 11 }
    const refusals = { chest: 0, tree: 0, fence: 0, pen: 0 }
    const kinds = ['chest', 'tree', 'fence', 'pen', 'open'] as const
    for (let round = 0; round < 200; round++) {
      const state = farm()
      let joined = reached(new Set())
      const laid: { tiles: readonly number[]; blocks: boolean; lift: () => void }[] = []
      const blocked = (): number[] => laid.flatMap((thing) => (thing.blocks ? thing.tiles : []))
      const centre = round % 4 === 0 ? { x: 1, y: 2 } : { x: 5 + nextInt(rng, 85), y: 8 + nextInt(rng, 50) }
      const near = (): number => at(Math.max(1, centre.x + nextInt(rng, 5) - 2), centre.y + nextInt(rng, 5) - 2)
      for (let step = 0; step < 14; step++) {
        if (laid.length > 0 && nextInt(rng, 5) === 0) {
          // Lifting the middle one of five chests over the corner can leave an open tile behind the other four. A player only ever
          // stands on tiles joined to (4,5), so it is enough that no lift and no accepted placement parts one of those.
          laid.splice(nextInt(rng, laid.length), 1)[0]?.lift()
          const now = reached(new Set(blocked()))
          expect(parts(joined, now, [])).toBe(false)
          joined = now
          continue
        }
        const kind = kinds[nextInt(rng, kinds.length)] ?? 'chest'
        const tiles = kind === 'pen' ? penCover(near()) : step % 3 === 0 && kind !== 'open' ? [...new Set([near(), near()])] : [near()]
        const free = tiles.every((tile) => terrainOpen[tile] === true && laid.every((thing) => !thing.tiles.includes(tile)))
        const now = reached(new Set([...blocked(), ...tiles]))
        const cuts = parts(joined, now, tiles)
        expect(cutsOff(state, tiles)).toBe(cuts)
        if (kind !== 'open' && cuts) refusals[kind]++
        else if (free) {
          const maps = { chest: state.chests, tree: state.trees, fence: state.decor, open: state.decor, pen: state.pens }
          const keys = (kind === 'pen' ? tiles.slice(0, 1) : tiles).map(String)
          for (const key of keys) {
            if (kind === 'chest') state.chests[key] = emptySlots()
            else if (kind === 'tree') state.trees[key] = { kind: 'rustquince', days: 0 }
            else if (kind === 'pen') state.pens[key] = { species: null, trough: 0, animals: [] }
            else state.decor[key] = kind === 'fence' ? 'railFence' : step % 2 === 0 ? 'fieldGate' : 'paver'
          }
          laid.push({ tiles, blocks: kind !== 'open', lift: () => keys.forEach((key) => delete maps[kind][key]) })
          // Gates and slabs are open tiles: they part nothing.
          if (kind !== 'open') joined = now
        }
      }
    }
    for (const count of Object.values(refusals)) expect(count).toBeGreaterThan(20)
  })
})

describe('replay with chests (CL-AC-42, engine part of this lane)', () => {
  const DAY = 1000 + TICK_MS // everyone sleeps 1 s into each day
  /** ana stands at spawn 0, (4,5); her record brings the chest. (4,6) is soil. */
  function log(): Intent[] {
    const record = starterRecord('ana', 'Ana', 100)
    record.inventory[3] = { item: 'chest', count: 1 }
    record.inventory[4] = { item: 'dewbulb', count: 9, rarity: 'rare' }
    record.inventory[12] = { item: 'wood', count: 7 }
    const put = (t: number, to: 'chest' | 'bag', slot: number, item: 'dewbulb' | 'dewbulbSeed', count: number): Intent => store({ t, playerId: 'ana', to, tx: 4, ty: 6, slot, item, count })
    const days = [0, 1, 2, 3].map((d) => ({ type: 'sleep', t: d * DAY + 1000, playerId: 'ana' }) as const)
    return [
      joinIntent(0, 'ana', 'Ana', record),
      { type: 'selectSlot', t: 10, playerId: 'ana', slot: 3 },
      use(20, 4, 6, 'ana'),
      put(30, 'chest', 4, 'dewbulb', 5),
      put(30, 'chest', 2, 'dewbulbSeed', 9),
      put(30, 'chest', 2, 'dewbulbSeed', 9), // emptySlot
      { type: 'sortBag', t: 40, playerId: 'ana' },
      days[0],
      put(DAY + 20, 'bag', 0, 'dewbulb', 5),
      put(DAY + 30, 'bag', 1, 'dewbulbSeed', 9),
      { type: 'selectSlot', t: DAY + 40, playerId: 'ana', slot: 0 },
      days[1],
      use(2 * DAY + 20, 4, 6, 'ana'), // lifts it
      days[2],
      days[3],
    ].filter((i): i is Intent => i !== undefined)
  }
  const UNTIL = 4 * DAY + 1000
  const settings = makeState({ settings: { overgrowth: 'off' } }).settings

  it('gives an equal state, events and hash, in one call or in chunks', () => {
    const whole = replay(1, log(), UNTIL, settings)
    expect(whole.events.filter((e) => ['chestPlaced', 'stored', 'chestLifted', 'rejected', 'dayEnded'].includes(e.type)).map((e) => e.type)).toEqual([
      'chestPlaced', 'stored', 'stored', 'rejected', 'dayEnded', 'stored', 'stored', 'dayEnded', 'chestLifted', 'dayEnded', 'dayEnded',
    ])
    expect(whole.state.chests).toEqual({})
    for (const chunk of [TICK_MS, 170, UNTIL]) {
      const state = createFarm(1, settings)
      const events: GameEvent[] = []
      while (state.time < UNTIL) {
        const end = Math.min(state.time + chunk, UNTIL)
        events.push(...advance(state, log().filter((i) => applyTime(i.t) >= state.time && applyTime(i.t) < end), end))
      }
      expect(JSON.stringify(state)).toBe(JSON.stringify(whole.state))
      expect(events).toEqual(whole.events)
      expect(hashState(state)).toBe(hashState(whole.state))
    }
  })
})
