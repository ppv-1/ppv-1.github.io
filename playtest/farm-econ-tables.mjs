// The tables of specs/farm/balance-report.md that need no played farm: what each action, crop, animal, tree, fish, machine and piece of land is
// worth by the engine's own rules. Averages are exact sums over the rarity and weather tables; animals and trees are stepped through the engine.
// Run: node playtest/farm-econ-tables.mjs [NAME=VALUE ...]
// shortcut: a storm's second growth day is left out of the crop table, so crops are worth a little more than shown.
import { loadEngine } from './farm-econ-engine.mjs'

const e = await loadEngine(process.argv.slice(2))
const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1)
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length
const fix = (n, d = 1) => (Number.isFinite(n) ? n.toFixed(d) : '-')
const range = (list) => `${Math.round(mean(list))} (${Math.min(...list)} to ${Math.max(...list)})`
function table(title, head, rows) {
  console.log(`\n### ${title}\n\n| ${head.join(' | ')} |\n|${head.map(() => '---').join('|')}|`)
  for (const row of rows) console.log(`| ${row.join(' | ')} |`)
}
/** Mean gold of one ripening at this luck: rarer things sell for more and give more. */
const value = (item, luck = 1, yields = true) => mean(Array.from({ length: 1000 }, (_, r) => e.rarityAt(r, luck)).map((q) => (yields ? e.RARITY_YIELD[q] : 1) * e.sellPrice(item, q)))
const farmWith = (line, level) => ({ upgrades: { hoe: 1, wateringCan: 1, basket: 1, sluice: 1, tanglehook: 1, rubblemaul: 1, energy: 1, withyRod: 1, [line]: level } })
const each = (line, level) => {
  const n = e.SWATH_WIDTH[level - 1]
  return e.swathCost(farmWith(line, level), line, n) / n
}
const LEVELS = [1, 2, 3]

// 1. What 100 energy buys
{
  const per100 = (cost) => fix(100 / cost, 0)
  const hits = (kind) => LEVELS.map((l) => (l < e.OBJECTS[kind].level ? '-' : per100(e.OBJECTS[kind].hp * each(e.OBJECTS[kind].tool, l))))
  table('What 100 energy buys, at tool level 1 / 2 / 3 (whole width used)', ['Action', 'Level 1', 'Level 2', 'Level 3', 'Gives'], [
    ['Till, tiles', ...LEVELS.map((l) => per100(each('hoe', l))), ''],
    ['Water, tiles', ...LEVELS.map((l) => per100(each('wateringCan', l))), ''],
    ['Harvest, tiles', ...LEVELS.map((l) => per100(each('basket', l))), ''],
    ['Plant, tiles', per100(e.ENERGY_PLANT), per100(e.ENERGY_PLANT), per100(e.ENERGY_PLANT), ''],
    ...['weed', 'log', 'rock', 'stump', 'boulder'].map((kind) => [`Clear: ${e.OBJECTS[kind].name}s`, ...hits(kind), `${e.OBJECTS[kind].amount} ${e.OBJECTS[kind].drop} each`]),
    ['Tend animals', per100(e.ENERGY_TEND), '', '', ''],
    ['Cast', per100(e.ENERGY_CAST), '', '', `${fix(100 / e.ENERGY_CAST, 0)} fish`],
    ['Load or empty a machine', 'free', 'free', 'free', ''],
  ])
}

// 2. Crops
const chance = (season, kinds) => e.WEATHERS.reduce((n, w, i) => n + (kinds.includes(w) ? e.WEATHER_CHANCES[season][i] : 0), 0) / 100
const bonus = (season) => 1 + (chance(season, ['bright']) * e.BRIGHT_BONUS_PERCENT + (1 - chance(season, ['bright'])) * e.HARVEST_BONUS_PERCENT) / 100
const cropRow = {}
{
  const rows = []
  for (const [id, c] of Object.entries(e.CROPS)) {
    const season = c.seasons[0]
    const picks = c.regrowDays === null ? 1 : 1 + Math.floor((c.seasons.length * e.DAYS_PER_SEASON - 1 - c.growthDays) / c.regrowDays)
    const days = c.regrowDays === null ? c.growthDays : c.growthDays + (picks - 1) * c.regrowDays
    const seed = c.seedPrice ?? (e.WILD_CROPS.includes(id) ? 0 : 50)
    const gain = picks * value(id) * (mean(c.seasons.map(bonus))) - seed
    const dry = 1 - mean(c.seasons.map((s) => chance(s, ['rain', 'storm'])))
    const energy = (l) => e.ENERGY_PLANT + picks * each('basket', l) + days * dry * each('wateringCan', l)
    const channel = e.ENERGY_PLANT + picks * each('basket', 1)
    cropRow[id] = { gain, tileDay: gain / days, perEnergy: gain / energy(1), season }
    rows.push([c.name, c.seasons.join(', '), days, fix(gain, 0), fix(gain / days, 1), ...LEVELS.map((l) => fix(gain / energy(l), 1)), fix(gain / channel, 0), fix((100 / energy(1)) * gain, 0)])
  }
  table('Crops: profit of one planting (rarity, bonus items and seed price in it). Sunpod: planted on spring day 1', ['Crop', 'Seasons', 'Days on the tile', 'Profit', 'Profit per tile and day', 'Gold per energy, tools level 1', 'level 2', 'level 3', 'beside a channel', 'Profit from 100 energy, level 1'], rows)
}

// 3. Animals, stepped through the engine
const sleepAll = (s, id) => e.advance(s, [{ type: 'sleep', t: s.time, playerId: id }], s.time + e.TICK_MS)
function penFarm(seed, species, start) {
  const s = e.createFarm(seed)
  e.advance(s, [{ type: 'join', t: 0, playerId: 'p', name: 'p', record: null }], e.TICK_MS)
  s.pens[String(e.tileIndex(8, 7))] = { species, trough: 0, animals: Array.from({ length: e.PEN_ANIMALS }, () => ({ happiness: start, tended: false, product: null })) }
  return s
}
const CARE = {
  'careless: fed every other day, never tended': { fed: (d) => d % 2 === 0, tended: () => false },
  'feeding only': { fed: () => true, tended: () => false },
  'fed daily, tended every other day': { fed: () => true, tended: (d) => d % 2 === 0 },
  'fed daily, tended 2 days of 3': { fed: () => true, tended: (d) => d % 3 !== 2 },
  'full care': { fed: () => true, tended: () => true },
}
function keep(species, start, care, days = 84) {
  const { price, servings, product } = e.SPECIES[species]
  const s = penFarm(1, species, start)
  const pen = Object.values(s.pens)[0]
  let net = 0
  const log = { first: null, happy: null, thriving: null, back: null, net28: 0, energy: 0 }
  for (let d = 0; d < days; d += 1) {
    if (care.fed(d)) {
      pen.trough = e.PEN_ANIMALS * servings
      net -= servings * e.FEED_PRICE
    }
    if (care.tended(d)) for (const a of pen.animals) a.tended = true
    Object.assign(s.players.p, { x: 5500, y: 5500 })
    sleepAll(s, 'p')
    const [a] = pen.animals
    // The exact mean in place of this seed's roll.
    if (a.product !== null) {
      const mood = e.HAPPY_LUCK.filter(({ from }) => a.happiness >= from).at(-1).luck
      net += value(product, mood)
      log.first ??= d + 1
      for (const x of pen.animals) x.product = null
    }
    if (a.happiness >= 70) log.happy ??= d + 1
    if (a.happiness >= e.HAPPY_MAX) log.thriving ??= d + 1
    if (net >= price) log.back ??= d + 1
    if (d === 27) log.net28 = net
  }
  return { ...log, net }
}
table('Animals by happiness band, one animal a day (energy: tend 1, a third of a collect and of a filling)', ['Animal', 'Price', 'Feed a day', 'Product, content / happy / thriving', 'Net a day', 'Gold per energy', 'Net a day per pen tile'], Object.values(e.SPECIES).map((sp) => {
  const feed = sp.servings * e.FEED_PRICE
  const products = [1, 2, 3].map((l) => value(sp.product, l))
  const nights = Math.floor(e.TROUGH_MAX / (sp.servings * e.PEN_ANIMALS))
  const energy = e.ENERGY_TEND + e.ENERGY_HARVEST / 3 + e.ENERGY_FEED / 3 / nights
  return [sp.name, sp.price, feed, products.map((v) => fix(v, 0)).join(' / '), products.map((v) => fix(v - feed, 0)).join(' / '), products.map((v) => fix((v - feed) / energy, 0)).join(' / '), products.map((v) => fix((v - feed) / 3, 1)).join(' / ')]
}))
table('Animals by care, one animal, start at the shipped happiness and at 50 (the old start)', ['Animal', 'Care', 'First product after nights', 'Happy / Thriving after nights', 'Crate paid back on day', 'the same from 50', 'Net in 28 days', 'the same from 50', 'Net in 84 days'], Object.keys(e.SPECIES).flatMap((species) => Object.entries(CARE).map(([name, care]) => {
  const [now, then] = [e.HAPPY_START, 50].map((start) => keep(species, start, care))
  return [species, name, now.first ?? 'never', `${now.happy ?? 'never'} / ${now.thriving ?? 'never'}`, now.back ?? 'never', then.back ?? 'never', fix(now.net28, 0), fix(then.net28, 0), fix(now.net, 0)]
})))

// 4. Trees: one of each kind planted on every day of year 1
{
  const runs = Array.from({ length: 28 }, (_, plantDay) => {
    const s = e.createFarm(1)
    e.advance(s, [{ type: 'join', t: 0, playerId: 'p', name: 'p', record: null }], e.TICK_MS)
    const got = Object.fromEntries(e.TREE_IDS.map((id) => [id, { years: [0, 0, 0], back: null, gold: 0 }]))
    for (let d = 0; d < 28 * 6; d += 1) {
      if (d === plantDay) e.TREE_IDS.forEach((kind, i) => (s.trees[String(e.tileIndex(3 + 2 * i, 8))] = { kind, days: 0 }))
      for (const tree of Object.values(s.trees)) {
        if (e.treeStage(tree) !== 3) continue
        const g = got[tree.kind]
        if (d < 84) g.years[Math.floor(d / 28)] += 1
        g.gold += value(tree.kind)
        if (g.gold >= e.TREES[tree.kind].saplingPrice) g.back ??= d - plantDay
        tree.days = e.TREE_GROWTH_DAYS
        delete tree.rarity
      }
      Object.assign(s.players.p, { x: 5500, y: 5500 })
      sleepAll(s, 'p')
    }
    return got
  })
  const seasonOf = (id, i) => runs.slice(i * 7, i * 7 + 7).map((r) => r[id])
  table('Fruit trees by planting season in year 1, mean over the 7 planting days', ['Tree', 'Price', 'Planted in', 'Fruit in year 1', 'year 2', 'Gold in years 1 to 3', 'Paid back after days', 'Gold per energy', 'Best shop crop on the same tile, 3 years'], e.TREE_IDS.flatMap((id) => e.SEASONS.map((season, i) => {
    const list = seasonOf(id, i)
    const fruit = (y) => mean(list.map((g) => g.years[y]))
    const { saplingPrice } = e.TREES[id]
    // The tile under the best crop of each season, less the days before the tree is there.
    const tile = e.SEASONS.map((s) => Math.max(...e.SHOP_CROP_IDS.filter((c) => e.CROPS[c].seasons.includes(s)).map((c) => cropRow[c].gain * Math.floor((e.DAYS_PER_SEASON - 1) / e.CROPS[c].growthDays))))
    return [id, saplingPrice, season, fix(fruit(0)), fix(fruit(1)), fix((fruit(0) + fruit(1) + fruit(2)) * value(id), 0), `${Math.min(...list.map((g) => g.back ?? 999))} to ${Math.max(...list.map((g) => g.back ?? 999))}`, fix(value(id) / e.ENERGY_HARVEST, 0), fix(tile.reduce((a, b) => a + b, 0) * 3 - tile.slice(0, i).reduce((a, b) => a + b, 0), 0)]
  })))
}

// 5. Fishing
const catchValue = (season, time, pond, hits) => mean(e.WEATHERS.flatMap((w, i) => {
  const biters = Object.entries(e.FISH).filter(([, f]) => f.seasons.includes(season) && (f.weather === 'any' || f.weather.includes(w)) && (f.time === 'any' || f.time === time) && (f.pond === 'both' || f.pond === pond))
  const weight = biters.reduce((n, [, f]) => n + f.weight, 0)
  const luck = e.HIT_LUCK[hits]
  const gold = biters.reduce((n, [id, f]) => n + (f.weight / weight) * value(id, luck, false), 0)
  return Array.from({ length: e.WEATHER_CHANCES[season][i] }, () => gold)
}))
{
  const rows = e.SEASONS.map((season) => [season, ...['home', 'far'].flatMap((pond) => ['day', 'night'].map((time) => [1, 2, 3].map((h) => fix(catchValue(season, time, pond, h))).join(' / ')))])
  table('One cast: mean gold with 1 / 2 / 3 hits', ['Season', 'Home pond, day', 'Home pond, night', 'Far pond, day', 'Far pond, night'], rows)
  const all = [1, 2, 3].map((h) => mean(e.SEASONS.flatMap((s) => ['home', 'far'].flatMap((p) => ['day', 'night'].map((t) => catchValue(s, t, p, h))))))
  console.log(`\nAll seasons, times and ponds: ${all.map((v) => fix(v)).join(' / ')} gold a cast, ${all.map((v) => fix(v / e.ENERGY_CAST)).join(' / ')} per energy; the rod (${e.ROD_PRICE}) is paid after ${all.map((v) => fix(e.ROD_PRICE / v, 0)).join(' / ')} casts.`)
}

// 6. Machines
{
  // With visits at 06:00, 12:05 and 18:12, and what is loaded last is done by the morning.
  const visits = (minutes) => {
    let [loads, free] = [0, 360]
    for (const at of [360, 725, 1092]) if (at >= free) [loads, free] = [loads + 1, at + minutes]
    return loads
  }
  const rows = Object.entries(e.PRODUCTS).map(([id, { machine, raw }]) => {
    const m = e.MACHINES[machine]
    const gain = e.sellPrice(id) - e.sellPrice(raw)
    const day = gain * visits(m.minutes)
    return { id, machine, raw, gain, day, back: m.price / day, price: m.price }
  }).sort((a, b) => b.day - a.day)
  table('All 51 recipes, best first (common items; three visits a day)', ['Recipe', 'Machine', 'Gain a load', 'Loads a day', 'Gain a day', 'Machine paid back after days', 'Gain per press'], rows.map((r) => [e.ITEM_NAMES[r.id], e.MACHINES[r.machine].name, r.gain, visits(e.MACHINES[r.machine].minutes), r.day, fix(r.back, 0), fix(r.gain / 2, 0)]))
  const beaten = rows.filter((r) => rows.some((q) => q.raw === r.raw && q.gain > r.gain && q.day > r.day))
  console.log(`\nBeaten by the other machine for the same item, a load and a day: ${beaten.length} of 51 (${[...new Set(beaten.map((r) => e.MACHINES[r.machine].name))].join(', ')}).`)
  console.log(`Paid back later than a year (28 days) with common goods: ${rows.filter((r) => r.back > 28).length} of 51; within 10 days: ${rows.filter((r) => r.back <= 10).length}.`)
}

// 7. Land
for (const overgrowth of ['light', 'wild']) {
  const bandName = (t) => {
    const [x, y] = [t % e.MAP_W, Math.floor(t / e.MAP_W)]
    const depth = Math.abs(x - e.DOOR_TILE.x) + Math.abs(y - e.DOOR_TILE.y)
    return x < e.HOME_W && y < e.HOME_H ? 'home field' : depth < e.CACHE_DEPTHS[0] ? 'near' : depth < e.CACHE_DEPTHS[1] ? 'middle' : 'far'
  }
  const farms = SEEDS.map((seed) => {
    const s = { seed, settings: { ...e.DEFAULT_SETTINGS, overgrowth }, clearHome: false }
    const land = {}
    for (let t = 0; t < e.MAP_W * e.MAP_H; t += 1) {
      if (e.tileAt(t % e.MAP_W, Math.floor(t / e.MAP_W)) !== 'soil') continue
      const row = (land[bandName(t)] ??= { tiles: 0, objects: 0, hits: 0, locked: 0, wood: 0, stone: 0, fibre: 0 })
      row.tiles += 1
      const o = e.generatedObject(s, t)
      if (o === null) continue
      const { hp, drop, amount, level } = e.OBJECTS[o.kind]
      row.objects += 1
      row.hits += hp
      if (level > 1) row.locked += 1
      if (drop !== null) row[drop] += amount
    }
    return { land, ways: waysIn(s) }
  })
  const col = (band, key) => farms.map((f) => f.land[band][key])
  table(`Land on ${overgrowth}, 20 seeds: mean (lowest to highest)`, ['Ring', 'Soil tiles', 'Objects', 'Need a level 2 tool', 'Energy to clear all, single hits', 'full days of 100 energy', 'Wood', 'Stone', 'Fibre'], ['home field', 'near', 'middle', 'far'].map((b) => [b, col(b, 'tiles')[0], range(col(b, 'objects')), range(col(b, 'locked')), range(col(b, 'hits').map((h) => h * 2)), fix(mean(col(b, 'hits')) / 50), ...['wood', 'stone', 'fibre'].map((m) => range(col(b, m)))]))
  const whole = (m) => farms.map((f) => Object.values(f.land).reduce((n, b) => n + b[m], 0))
  const least = (m) => `${m} ${range(whole(m))}, least on seed ${SEEDS[whole(m).indexOf(Math.min(...whole(m)))]}`
  console.log(`\nWhole farm: ${['wood', 'stone', 'fibre'].map(least).join('; ')}.`)
  console.log(`Cheapest way from the house to a seed mound, energy (level 2 tools): near ${range(farms.flatMap((f) => f.ways.slice(0, 2)))}, middle ${range(farms.flatMap((f) => f.ways.slice(2, 7)))}, far ${range(farms.flatMap((f) => f.ways.slice(7)))}.`)
}
{
  // Many more seeds than the bots play: is any farm short of wood for everything four players can buy?
  const wood = Array.from({ length: 200 }, (_, i) => {
    const s = { seed: i + 1, settings: e.DEFAULT_SETTINGS, clearHome: false }
    let n = 0
    for (let t = 0; t < e.MAP_W * e.MAP_H; t += 1) {
      const o = e.generatedObject(s, t)
      if (o !== null && e.OBJECTS[o.kind].drop === 'wood') n += e.OBJECTS[o.kind].amount
    }
    return n
  })
  console.log(`\nWood on 200 seeds, light: ${range(wood)}. Under 780 (all a solo player can buy): ${wood.filter((n) => n < 780).length} seeds; under 1,110 (four players): ${wood.filter((n) => n < 1110).length} seeds.`)
}
/** Least energy from the door to beside each seed mound, by hitting through what stands in the way. */
function waysIn(s) {
  const cost = new Map([[e.tileIndex(4, 5), 0]])
  const buckets = [[e.tileIndex(4, 5)]]
  for (let c = 0; c < buckets.length; c += 1) {
    for (const t of buckets[c] ?? []) {
      if (cost.get(t) !== c) continue
      const [x, y] = [t % e.MAP_W, Math.floor(t / e.MAP_W)]
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const terrain = e.tileAt(x + dx, y + dy)
        if (terrain !== 'soil' && terrain !== 'path') continue
        const n = e.tileIndex(x + dx, y + dy)
        const o = terrain === 'soil' ? e.generatedObject(s, n) : null
        const next = c + (o === null || o.kind === 'cache' ? 0 : 2 * e.OBJECTS[o.kind].hp)
        if (next >= (cost.get(n) ?? Infinity)) continue
        cost.set(n, next)
        ;(buckets[next] ??= []).push(n)
      }
    }
  }
  return e.cachesOf(s.seed).map(({ tile }) => cost.get(tile))
}
{
  const count = (n, cost) => Object.fromEntries(['wood', 'stone', 'fibre'].map((m) => [m, n * (cost[m] ?? 0)]))
  const machines = (n) => Object.values(e.MACHINES).map((m) => count(n, m.materials))
  const rows = [
    ['All tool levels', Object.values(e.UPGRADE_MATERIALS).flat().map((c) => count(1, c))],
    [`${e.MAX_CHESTS} chests`, [count(e.MAX_CHESTS, e.CHEST_MATERIALS)]],
    [`${e.MAX_PENS} pens`, [count(e.MAX_PENS, { wood: e.PEN_WOOD, stone: e.PEN_STONE })]],
    [`${4 * e.MAX_MACHINES} machines (solo)`, machines(e.MAX_MACHINES)],
    [`${4 * (e.MAX_MACHINES + 3)} machines (four players)`, machines(e.MAX_MACHINES + 3)],
  ].map(([name, costs]) => [name, ...['wood', 'stone', 'fibre'].map((m) => costs.reduce((n, c) => n + c[m], 0))])
  const total = (skip) => ['wood', 'stone', 'fibre'].map((_, i) => rows.filter((_, r) => r !== skip).reduce((n, r) => n + r[i + 1], 0))
  table('Materials every purchase needs', ['Purchase', 'Wood', 'Stone', 'Fibre'], [...rows, ['**All, solo**', ...total(4)], ['**All, four players**', ...total(3)]])
}

// 8. Wild seeds
{
  const seeds = SEEDS.map((seed) => e.cachesOf(seed).reduce((n, c) => n + c.count, 0))
  const again = 1 / (1 - e.SEED_BACK_PERCENT / 100)
  const worth = SEEDS.map((seed) => e.cachesOf(seed).reduce((n, c) => n + c.count * cropRow[c.crop].gain * again, 0))
  console.log(`\nWild seeds: ${range(seeds)} on a farm; every one planted, and replanted until it gives no seed back (${again} harvests), they bring ${range(worth.map(Math.round))} gold.`)
}
