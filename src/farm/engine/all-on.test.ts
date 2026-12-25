// The release build: every feature switch as it ships, no mocks. Two players work through a whole year with every feature of the four updates
// (clearing.md, stock.md, pantry.md, ledger.md), and the log they leave must replay equally however it is cut.
import { describe, expect, it } from 'vitest'
import { claimedTile, FACING_OFFSET, FISH_IDS, isProduceId, isStepping, isTreeId, playerInReach, SHOP_CROP_IDS } from './common.ts'
import { chestAt } from './chest.ts'
import { ENERGY_CAST, HOTBAR_SLOTS, MS_PER_DAY, OBJECTS, REEL_MIN_MS, SEASONS, TICK_MS, WILD_CROPS } from './constants.ts'
import { cachesOf } from './caches.ts'
import { isShopOpen } from './clock.ts'
import { growsIn, isRipe } from './crops.ts'
import { advance, createFarm } from './farm.ts'
import { blocks, fixtureAt } from './fixtures.ts'
import { hashState } from './hash.ts'
import { applyTime } from './intents.ts'
import { BIN_TILE, BOARD_TILE, COUNTER_TILE, DOOR_TILE, isWalkable, plotAt, tileAt, tileIndex, tileOfIndex } from './map.ts'
import { machineState } from './machines.ts'
import { shopMaterials, upgradeMaterials } from './materials.ts'
import { objectAt } from './objects.ts'
import { currentBoard, deliverStacks } from './orders.ts'
import { rarityOf } from './rarity.ts'
import { replay } from './replay.ts'
import { fromSave, toSave } from './save.ts'
import { cloneState, eventsOfType, eventTypes, playerOf } from './test-helpers.ts'
import type { FarmState, GameEvent, Intent, ItemId, MaterialId, OrderIndex, ProduceId, Season, SeedId, ShopItemId, TileXY, WorldSettings } from './types.ts'

const SEED = 1
/** Rich, so that a year is long enough to buy everything; easy orders and lucky finds, so that they finish. */
const GOLD = 20000
const SETTINGS: WorldSettings = { dayMinutes: 8, seasonDays: 7, weather: 'full', orders: 'easy', energy: 200, recap: 'full', moveSpeed: 'normal', rarity: 'lucky', overgrowth: 'light' }
const YEAR_DAYS = SEASONS.length * SETTINGS.seasonDays
const [ANA, BO] = ['ana', 'bo']

const at = (x: number, y: number): TileXY => ({ x, y })
const WATER = at(30, 4)
// All in the clear rows of the home field.
const FIELD = Array.from({ length: 18 }, (_, i) => at(4 + (i % 9), 7 + Math.floor(i / 9)))
const WILD_PLOT = at(14, 7)
const [CHEST, PEN_TARGET, TREE, GATE] = [at(21, 10), at(22, 8), at(27, 8), at(27, 9)]
const FENCES = [at(26, 7), at(27, 7), at(28, 7), at(26, 8), at(28, 8), at(26, 9), at(28, 9)]
const MACHINE_TILES = [at(30, 7), at(32, 7), at(34, 7), at(36, 7)]
const MACHINES_TO_BUY = ['pulpPress', 'emberBox', 'sunRack', 'pulpPress'] as const
const CROPS_OF: Record<Season, readonly SeedId[]> = {
  spring: ['dewbulbSeed', 'sunpodSeed'],
  summer: ['flarecurlSeed', 'brindlehuskSeed'],
  autumn: ['brindlehuskSeed', 'duskgourdSeed'],
  winter: ['snowknotSeed', 'duskgourdSeed'],
}
const LOOSE_SLOT = HOTBAR_SLOTS - 1

/** An intent without its time and player. */
type Act = Intent extends infer I ? (I extends Intent ? Omit<I, 't' | 'playerId'> : never) : never

/** Two players who only send intents, and only where the rules allow it: the log must hold no refusal. */
class Farm {
  readonly state: FarmState = createFarm(SEED, SETTINGS, GOLD)
  readonly log: Intent[] = []
  readonly events: GameEvent[] = []
  /** The kinds of the finished orders after the first five. */ readonly extraOrders = new Set<string | undefined>()

  /** Sends intents of one tick, then runs `ms`. */
  send(who: string | readonly string[], act: Act, ms = TICK_MS): void {
    const intents = [who].flat().map((playerId) => ({ ...act, t: this.state.time, playerId }) as Intent)
    this.log.push(...intents)
    this.run(ms, intents)
  }

  run(ms: number, intents: Intent[] = []): void {
    const events = advance(this.state, intents, this.state.time + ms)
    expect(eventsOfType(events, 'rejected')).toEqual([])
    this.events.push(...events)
    for (const e of eventsOfType(events, 'orderDone')) if (e.order > 4) this.extraOrders.add(currentBoard(this.state)[e.order]?.kind)
  }

  bag(who: string) {
    return playerOf(this.state, who).inventory
  }
  count(who: string, item: ItemId): number {
    return this.bag(who).reduce((sum, slot) => sum + (slot?.item === item ? slot.count : 0), 0)
  }
  energy(who: string): number {
    return playerOf(this.state, who).energy
  }

  /** The cheapest way to a tile that `isGoal` takes; with `dig` also through objects that a level 1 tool removes. Empty when there already, null when there is none. */
  private route(who: string, isGoal: (tile: TileXY) => boolean, dig: boolean): TileXY[] | null {
    const from = tileIndex(...xy(claimedTile(playerOf(this.state, who))))
    const others = Object.values(this.state.players).filter((p) => p.id !== who && !p.asleep).map((p) => tileIndex(...xy(claimedTile(p))))
    const before = new Map<number, number>([[from, from]])
    const byCost: number[][] = [[from]]
    for (let cost = 0; cost < byCost.length; cost++) {
      for (const tile of byCost[cost] ?? []) {
        const here = tileOfIndex(tile)
        if (isGoal(here)) {
          const path: TileXY[] = []
          for (let t = tile; t !== from; t = before.get(t) ?? from) path.unshift(tileOfIndex(t))
          return path
        }
        for (const d of Object.values(FACING_OFFSET)) {
          const [x, y] = [here.x + d.x, here.y + d.y]
          const [next, terrain] = [tileIndex(x, y), tileAt(x, y)]
          if (before.has(next) || terrain === null || !isWalkable(terrain) || others.includes(next)) continue
          if (chestAt(this.state, next) !== null || blocks(fixtureAt(this.state, next))) continue
          const object = objectAt(this.state, next)
          if (object !== null && (!dig || OBJECTS[object.kind].level > 1)) continue
          before.set(next, tile) // what it costs to enter a tile is the same from every side, so the first way is the cheapest
          const total = cost + 1 + 4 * (object?.hp ?? 0)
          ;(byCost[total] ??= []).push(next)
        }
      }
    }
    return null
  }

  /** Walks there, clearing the way when it digs; false when there is no way or no energy left for it. */
  go(who: string, isGoal: (tile: TileXY) => boolean, dig = false): boolean {
    const path = this.route(who, isGoal, dig)
    if (path === null) return false
    for (const next of path) {
      while (objectAt(this.state, tileIndex(next.x, next.y)) !== null) if (!this.hit(who, next)) return false
      this.step(who, next)
    }
    return true
  }
  goTo(who: string, tile: TileXY): void {
    expect(this.go(who, (t) => same(t, tile))).toBe(true)
  }
  /** To a tile beside the target, never onto it. */
  beside(who: string, target: TileXY): void {
    expect(this.go(who, (t) => !same(t, target) && near(t, target))).toBe(true)
  }

  private step(who: string, to: TileXY): void {
    const player = playerOf(this.state, who)
    const here = claimedTile(player)
    const move = { type: 'move', dx: Math.sign(to.x - here.x), dy: Math.sign(to.y - here.y), run: true } as Act
    if (FACING_OFFSET[player.facing].x !== to.x - here.x || FACING_OFFSET[player.facing].y !== to.y - here.y) this.send(who, move)
    this.send(who, move)
    this.send(who, { type: 'move', dx: 0, dy: 0, run: false })
    while (isStepping(player)) this.run(TICK_MS)
    expect(claimedTile(player)).toEqual(to)
  }

  hold(who: string, item: ItemId): void {
    let slot = this.bag(who).findIndex((s) => s?.item === item)
    expect(slot).toBeGreaterThanOrEqual(0)
    if (slot >= HOTBAR_SLOTS) {
      this.send(who, { type: 'moveItem', from: slot, to: LOOSE_SLOT })
      slot = LOOSE_SLOT
    }
    if (playerOf(this.state, who).selectedSlot !== slot) this.send(who, { type: 'selectSlot', slot })
  }
  use(who: string, item: ItemId, tile: TileXY): void {
    if (!playerInReach(playerOf(this.state, who), tile.x, tile.y) || same(claimedTile(playerOf(this.state, who)), tile)) this.beside(who, tile)
    this.hold(who, item)
    this.send(who, { type: 'useItem', tx: tile.x, ty: tile.y })
  }
  /** One hit with the right tool; false without the energy for it. */
  private hit(who: string, tile: TileXY): boolean {
    const object = objectAt(this.state, tileIndex(tile.x, tile.y))
    if (object === null || this.energy(who) < 10) return false
    this.hold(who, OBJECTS[object.kind].tool)
    this.send(who, { type: 'useItem', tx: tile.x, ty: tile.y })
    return true
  }

  /** Clears the nearest objects that drop this material until the bag holds `amount`; false when the day's energy is gone. */
  gather(who: string, material: MaterialId, amount: number): boolean {
    const objectNear = (t: TileXY): TileXY | undefined =>
      around(t).find((n) => {
        const object = objectAt(this.state, tileIndex(n.x, n.y))
        return object !== null && OBJECTS[object.kind].drop === material && OBJECTS[object.kind].level === 1
      })
    while (this.count(who, material) < amount) {
      if (this.energy(who) < 20 || !this.go(who, (t) => objectNear(t) !== undefined, true)) return false
      const target = objectNear(claimedTile(playerOf(this.state, who)))
      while (target !== undefined && objectAt(this.state, tileIndex(target.x, target.y)) !== null) if (!this.hit(who, target)) return false
    }
    return true
  }

  toCounter(who: string): void {
    this.beside(who, COUNTER_TILE)
    while (!isShopOpen(this.state)) this.run(1000)
  }
  /** Gets the materials, then buys; false when the materials take another day. */
  buy(who: string, item: ShopItemId, count = 1): boolean {
    for (const [material, amount] of Object.entries(shopMaterials(this.state, item, count))) if (!this.gather(who, material as MaterialId, amount)) return false
    this.toCounter(who)
    this.send(who, { type: 'buy', item, count })
    return true
  }

  harvest(who: string, tile: TileXY): void {
    this.beside(who, tile)
    this.send(who, { type: 'harvest', tx: tile.x, ty: tile.y })
  }
}

const xy = ({ x, y }: TileXY): [number, number] => [x, y]
const same = (a: TileXY, b: TileXY): boolean => a.x === b.x && a.y === b.y
const near = (a: TileXY, b: TileXY): boolean => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= 1
const around = ({ x, y }: TileXY): TileXY[] => [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => at(x + dx, y + dy))).filter((t) => !(t.x === x && t.y === y))

/** Ana farms, feeds and sells; one round of a day. */
function anasDay(farm: Farm): void {
  const { state } = farm
  const cropAt = (t: TileXY) => plotAt(state, t.x, t.y)?.crop ?? null
  const plots = [...FIELD, WILD_PLOT]
  for (const tile of plots) if (cropAt(tile) !== null && isRipe(cropAt(tile)!)) farm.harvest(ANA, tile)
  if (state.trees[String(tileIndex(...xy(TREE)))]?.days === 10) {
    farm.goTo(ANA, GATE) // the only side the fence leaves open
    farm.send(ANA, { type: 'harvest', tx: TREE.x, ty: TREE.y })
  }
  const pen = Object.values(state.pens)[0]
  if (pen !== undefined && pen.animals.length > 0) {
    farm.beside(ANA, PEN_TARGET)
    if (pen.animals.some((a) => a.product !== null)) farm.send(ANA, { type: 'harvest', tx: PEN_TARGET.x, ty: PEN_TARGET.y })
    while (pen.animals.some((a) => !a.tended)) farm.send(ANA, { type: 'tend', tx: PEN_TARGET.x, ty: PEN_TARGET.y })
  }
  runMachines(farm, ANA, [...SHOP_CROP_IDS, 'veilpear'])

  for (const order of [0, 1, 2] as OrderIndex[]) {
    for (const { slot, count } of deliverStacks(state, ANA, order)) {
      farm.beside(ANA, BOARD_TILE)
      farm.send(ANA, { type: 'deliver', order, slot, count })
    }
  }
  ship(farm, ANA)

  if (pen !== undefined && pen.species !== null && pen.trough < 6) {
    farm.buy(ANA, 'feedMix', 9)
    farm.use(ANA, 'feedMix', PEN_TARGET)
  }
  // Late in a season only what still ripens in it would pay, but a crop that withers is part of the year too.
  const free = FIELD.filter((t) => cropAt(t) === null || cropAt(t)!.withered)
  const seeds = CROPS_OF[state.season]
  for (const [i, seed] of seeds.entries()) {
    const wanted = Math.ceil((free.length - i) / seeds.length)
    if (farm.count(ANA, seed) < wanted) farm.buy(ANA, seed, wanted - farm.count(ANA, seed))
  }
  for (const [i, tile] of free.entries()) {
    if (plotAt(state, tile.x, tile.y) === null || cropAt(tile) !== null) farm.use(ANA, 'hoe', tile)
    farm.use(ANA, seeds[i % seeds.length]!, tile)
  }
  for (const tile of plots) if (plotAt(state, tile.x, tile.y)?.watered === false) farm.use(ANA, 'wateringCan', tile)
}

function ship(farm: Farm, who: string): void {
  if (!farm.bag(who).some((s) => s !== null && isProduceId(s.item))) return
  farm.beside(who, BIN_TILE)
  farm.bag(who).forEach((stack, slot) => {
    if (stack !== null && isProduceId(stack.item)) farm.send(who, { type: 'ship', slot, count: stack.count })
  })
}

/** Empties every machine that is done and loads each empty one that takes something of `raws`. */
function runMachines(farm: Farm, who: string, raws: readonly ProduceId[]): void {
  for (const [key, machine] of Object.entries(farm.state.machines)) {
    const tile = tileOfIndex(Number(key))
    if (machineState(farm.state, machine) === 'done') farm.harvest(who, tile)
    const raw = raws.find((item) => farm.count(who, item) > 0)
    if (machine.load === null && raw !== undefined && (machine.kind === 'emberBox') === (who === BO)) farm.use(who, raw, tile)
  }
}

/** What Bo still has to build, in order; an entry that needs more material than one day gives goes on the next day. */
function bosProjects(farm: Farm): (() => boolean)[] {
  const { state } = farm
  const buyAndPlace = (item: ShopItemId, tile: TileXY) => () => farm.buy(BO, item) && (farm.use(BO, item, tile), true)
  return [
    () => farm.buy(BO, 'withyRod'),
    buyAndPlace('veilpearSapling', TREE),
    () => {
      if (!farm.buy(BO, 'chest')) return false
      farm.use(BO, 'chest', CHEST)
      farm.gather(BO, 'fibre', 1)
      farm.beside(BO, CHEST)
      const slot = farm.bag(BO).findIndex((s) => s?.item === 'fibre')
      farm.send(BO, { type: 'store', to: 'chest', tx: CHEST.x, ty: CHEST.y, slot, item: 'fibre', count: 1 })
      farm.beside(ANA, CHEST)
      farm.send(ANA, { type: 'store', to: 'bag', tx: CHEST.x, ty: CHEST.y, slot: 0, item: 'fibre', count: 1 })
      return true
    },
    ...(['quickCompost', 'richCompost'] as const).map((item) => () => {
      const bare = FIELD.find((t) => plotAt(state, t.x, t.y)?.compost === undefined && plotAt(state, t.x, t.y)?.crop?.withered === false)
      if (bare === undefined || !farm.buy(BO, item)) return false
      farm.use(BO, item, bare)
      return true
    }),
    () => {
      for (const [material, amount] of Object.entries(upgradeMaterials(state, 'tanglehook'))) if (!farm.gather(BO, material as MaterialId, amount)) return false
      farm.toCounter(BO)
      farm.send(BO, { type: 'upgrade', line: 'tanglehook', level: 2 })
      return true
    },
    () => {
      if (!farm.buy(BO, 'pen')) return false
      farm.goTo(BO, at(PEN_TARGET.x - 2, PEN_TARGET.y))
      farm.goTo(BO, at(PEN_TARGET.x - 1, PEN_TARGET.y)) // now facing right, so the pen lies beyond the target
      farm.use(BO, 'pen', PEN_TARGET)
      farm.buy(BO, 'quibbinCrate', 3)
      for (let i = 0; i < 3; i++) farm.use(BO, 'quibbinCrate', PEN_TARGET)
      farm.buy(BO, 'feedMix', 9)
      farm.use(BO, 'feedMix', PEN_TARGET)
      return true
    },
    () => {
      // A first mound lies near; its seeds grow in summer.
      const { x, y } = tileOfIndex(cachesOf(SEED)[0]!.tile)
      if (!farm.go(BO, (t) => near(t, at(x, y)) && !same(t, at(x, y)), true)) return false
      while (objectAt(state, tileIndex(x, y)) !== null) farm.use(BO, 'tanglehook', at(x, y))
      return true
    },
    () => {
      if (!farm.buy(BO, 'railFence', FENCES.length)) return false
      for (const tile of FENCES) farm.use(BO, 'railFence', tile)
      return true
    },
    buyAndPlace('fieldGate', GATE),
    ...MACHINES_TO_BUY.map((kind, i) => buyAndPlace(kind, MACHINE_TILES[i]!)),
  ]
}

/** Bo clears, builds and fishes. */
function bosDay(farm: Farm, projects: (() => boolean)[]): void {
  const { state } = farm
  const wild = WILD_CROPS.find((crop) => growsIn(crop, state.season) && farm.count(BO, `${crop}Seed`) > 0)
  if (wild !== undefined && plotAt(state, ...xy(WILD_PLOT)) === null) {
    farm.use(BO, 'hoe', WILD_PLOT)
    farm.use(BO, `${wild}Seed`, WILD_PLOT)
  }
  for (let i = 0; i < 2 && farm.count(BO, 'withyRod') > 0 && farm.energy(BO) > ENERGY_CAST; i++) {
    farm.beside(BO, WATER)
    farm.hold(BO, 'withyRod')
    farm.send(BO, { type: 'cast', tx: WATER.x, ty: WATER.y })
    farm.run(playerOf(state, BO).line!.biteAt + REEL_MIN_MS - state.clockMs)
    farm.send(BO, { type: 'reel', hits: 3 })
  }
  runMachines(farm, BO, FISH_IDS)
  ship(farm, BO)
  while (projects[0]?.() === true) projects.shift()
  farm.send(BO, { type: 'sortBag' })
}

const ODD_DAYS = { away: 9, back: 10, forced: 12 }

/** The whole year and the first morning of the next one. `check` runs in the middle of every day. */
function playYear(check: (state: FarmState) => void): Farm {
  const farm = new Farm()
  const { state } = farm
  farm.send(ANA, { type: 'join', name: 'Ana', record: null })
  farm.send(BO, { type: 'join', name: 'Bo', record: null })
  const projects = bosProjects(farm)
  for (let day = 1; day <= YEAR_DAYS; day++) {
    if (day === ODD_DAYS.back) farm.send(BO, { type: 'join', name: 'Bo', record: null })
    anasDay(farm)
    if (state.players[BO] !== undefined) bosDay(farm, projects)
    check(state)
    if (day === YEAR_DAYS) {
      farm.send(ANA, { type: 'paintHouse', colour: 'meadow' })
      farm.send(BO, { type: 'wearCoat', colour: 'rust' })
    }
    farm.beside(ANA, DOOR_TILE)
    if (day === ODD_DAYS.forced) farm.run(MS_PER_DAY - state.clockMs) // Bo and Ana stay up, and the day ends by force
    else if (day === ODD_DAYS.away) {
      farm.send(BO, { type: 'leave' })
      farm.send(ANA, { type: 'sleep' })
    } else {
      if (state.players[BO] !== undefined) farm.beside(BO, DOOR_TILE)
      farm.send(Object.keys(state.players), { type: 'sleep' })
    }
  }
  expect(projects).toEqual([])
  return farm
}

describe('a year with every feature on', () => {
  it('uses them all without one refusal, saves at any time, and replays to the same farm in one call and in days through JSON', () => {
    const saved = { days: 0, busy: 0 }
    const { state, log, events, extraOrders } = playYear((now) => {
      const save = toSave(now)
      const loaded = fromSave(JSON.parse(JSON.stringify(save)))
      expect(loaded && toSave(loaded)).toEqual(save)
      saved.days++
      if (Object.values(now.machines).some((m) => machineState(now, m) === 'busy')) saved.busy++
    })
    expect([state.year, state.season, state.day, saved.days]).toEqual([2, 'spring', 1, YEAR_DAYS])
    expect(saved.busy).toBeGreaterThan(0)

    const types = new Set(eventTypes(events))
    for (const type of ['objectHit', 'chestPlaced', 'stored', 'placed', 'fed', 'tended', 'collected', 'composted', 'lineCast', 'reeled', 'machineLoaded', 'delivered', 'orderDone', 'goalDone', 'housePainted', 'upgraded', 'withered'] as const) expect(types).toContain(type)
    const cleared = new Set(eventsOfType(events, 'objectHit').filter((e) => e.left === 0).map((e) => e.kind))
    for (const kind of ['weed', 'log', 'rock', 'cache'] as const) expect(cleared).toContain(kind)
    expect([...extraOrders].some((kind) => kind === 'tend' || kind === 'collect')).toBe(true)
    expect([...extraOrders]).toEqual(expect.arrayContaining(['catch', 'make']))
    expect(eventsOfType(events, 'harvested').map((e) => e.crop)).toContain('emberquill')
    expect(new Set(eventsOfType(events, 'composted').map((e) => e.kind)).size).toBe(2)
    expect(eventsOfType(events, 'reeled').some((e) => e.fish !== null)).toBe(true)
    const collected = eventsOfType(events, 'collected').map((e) => e.item)
    expect(collected).toContain('quibbinEgg')
    expect(collected.some((item) => isTreeId(item))).toBe(true)
    expect(collected.some((item) => /Cordial|Dried/.test(item))).toBe(true)
    expect(collected.some((item) => /Smoked/.test(item))).toBe(true)
    const nights = eventsOfType(events, 'dayEnded')
    expect(nights.flatMap((e) => e.skillUps).length).toBeGreaterThan(0)
    expect(nights.filter((e) => e.forced).map((e) => e.passedOut)).toEqual([[ANA, BO]])
    expect(nights.at(-1)?.yearEnd).not.toBeNull()
    expect(state.log.some((entry) => rarityOf(entry) !== 'common')).toBe(true)
    expect([state.house, state.players[BO]?.coat, Object.keys(state.machines).length]).toEqual(['meadow', 'rust', MACHINES_TO_BUY.length])

    const until = state.time
    const hash = hashState(state)
    const whole = replay(SEED, log, until, SETTINGS, GOLD)
    expect(hashState(whole.state)).toBe(hash)
    expect(whole.events).toEqual(events)

    const once = createFarm(SEED, SETTINGS, GOLD)
    advance(once, log, until)
    expect(hashState(once)).toBe(hash)

    let chunked = createFarm(SEED, SETTINGS, GOLD)
    const chunkedEvents: GameEvent[] = []
    while (chunked.time < until) {
      const [from, to] = [chunked.time, Math.min(chunked.time + MS_PER_DAY, until)]
      chunkedEvents.push(...advance(chunked, log.filter(({ t }) => applyTime(t) >= from && applyTime(t) < to), to))
      chunked = cloneState(chunked)
    }
    expect(hashState(chunked)).toBe(hash)
    expect(chunkedEvents).toEqual(events)
  }, 60_000)
})
