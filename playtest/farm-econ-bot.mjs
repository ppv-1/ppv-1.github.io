// Three scripted ways to play Tillwick through the real engine, for specs/farm/balance-report.md: `casual`, `careful` and `greedy`. What each does and
// does not do is written in the report, under "The bots". Every intent passes `validateIntent` first, so only legal ones are sent.
// Farmers jump to a job, but the walk is paid for in time: each farmer has a clock of their own, and the farm's clock follows the slowest one.
// shortcut: a jump ignores fences and overgrowth in the way; the report's land table has the real cost of a way in.
const TILE_MS = 140 // running, 14 ticks a tile
const PRESS_MS = 200
const SHOP_VISIT_MS = 3000
const BEDTIME_SPARE_MS = 20000
/** The home rows without the yard, then the first new land. */
const FIELD_ROWS = [6, 7, 8, 9, 10, 11, 12, 14, 15, 16, 17, 29, 30, 31, 32, 33, 34]
/** At most this share of a day's energy goes to materials before planting. */
const MATERIAL_SHARE = 0.25
const MATERIAL_FULL = 90
const NOON = 725 // 12:05, when a pulp press loaded at 06:00 is done
const DUSK = 1092 // 18:12

const STYLES = {
  casual: { waterShare: 0.25, orderShare: 0.25, reserveEach: 150, hits: 1, orders: true, variety: true, channels: false, fishShare: 0.5 },
  careful: { waterShare: 0.5, orderShare: 0.9, reserveEach: 150, hits: 2, orders: true, variety: true, channels: false, fishShare: 0.5 },
  greedy: { waterShare: 0.75, orderShare: 0.75, reserveEach: 50, hits: 3, orders: false, variety: false, channels: true, fishShare: 1 },
}

/** What each style buys, in order. It saves up for the first thing it cannot pay, and passes over things it lacks the materials for. */
function shoppingList(e, style, players) {
  const up = (line, level) => ({ id: `${line}${level}`, kind: 'upgrade', line, level })
  const animals = (species, n = 3) => Array.from({ length: n }, () => ({ id: species, kind: 'animal', species }))
  const pen = { id: 'pen', kind: 'pen' }
  const rod = { id: 'withyRod', kind: 'rod' }
  const trees = (n) => Array.from({ length: n }, (_, i) => ({ id: `${e.TREE_IDS[i % 3]}Sapling`, kind: 'tree' }))
  const machine = (id) => ({ id, kind: 'machine' })
  const chest = { id: 'chest', kind: 'chest' }
  const rods = Array.from({ length: players - 1 }, () => rod)
  const limit = e.MAX_MACHINES + players - 1
  const restOfMachines = (order, owned) => Array.from({ length: limit }, (_, i) => order.filter((id) => i >= owned[id]).map(machine)).flat()
  if (style !== 'greedy') {
    return [
      up('tanglehook', 2), up('rubblemaul', 2), up('wateringCan', 2), pen, ...animals('quibbin'), rod, up('hoe', 2), up('basket', 2), chest, ...trees(3),
      machine('emberBox'), machine('pulpPress'), pen, ...animals('fennock'), ...rods, machine('sunRack'), ...trees(6), machine('paddleChurn'), up('wateringCan', 3),
      pen, ...animals('lumbrel'), up('basket', 3), up('hoe', 3), up('tanglehook', 3), up('rubblemaul', 3), pen, ...animals('lumbrel'),
      ...restOfMachines(['sunRack', 'pulpPress', 'paddleChurn', 'emberBox'], { sunRack: 1, pulpPress: 1, paddleChurn: 1, emberBox: 1 }), ...trees(15), up('sluice', 2), up('sluice', 3),
    ]
  }
  return [
    up('wateringCan', 2), pen, ...animals('quibbin'), up('basket', 2), pen, ...animals('lumbrel'), up('tanglehook', 2), pen, ...animals('lumbrel'), machine('sunRack'), up('wateringCan', 3),
    pen, ...animals('lumbrel'), ...restOfMachines(['sunRack', 'pulpPress', 'paddleChurn'], { sunRack: 1, pulpPress: 0, paddleChurn: 0 }), up('basket', 3), up('hoe', 2), rod, ...rods, up('rubblemaul', 2),
    ...trees(24), ...restOfMachines(['emberBox'], { emberBox: 0 }), up('hoe', 3), up('tanglehook', 3), up('rubblemaul', 3), chest, up('sluice', 2), up('sluice', 3),
  ]
}

export function playFarm(e, { seed, players = 1, overgrowth = 'light', style = 'careful', years = 3 }) {
  const S = STYLES[style]
  const s = e.createFarm(seed, { ...e.DEFAULT_SETTINGS, overgrowth }, e.STARTING_GOLD)
  const ids = Array.from({ length: players }, (_, i) => `p${i}`)
  const soil = (x, y) => e.tileAt(x, y) === 'soil'
  const T = (x, y) => e.tileIndex(x, y)
  const seasonDays = s.settings.seasonDays
  const minuteMs = e.msPerGameMinute(s.settings)
  const dayMs = e.msPerDay(s.settings)
  const generated = Array.from({ length: e.MAP_W * e.MAP_H }, (_, t) => (e.tileAt(t % e.MAP_W, Math.floor(t / e.MAP_W)) === 'soil' ? e.generatedObject(s, t) : null))
  const HUB = { x: 20, y: 12 }
  const byDistance = [...generated.keys()].filter((t) => soil(t % e.MAP_W, Math.floor(t / e.MAP_W))).sort((a, b) => far(a) - far(b) || a - b)
  function far(t) {
    return Math.abs((t % e.MAP_W) - HUB.x) + Math.abs(Math.floor(t / e.MAP_W) - HUB.y)
  }

  // ---- books
  const out = {
    seed, players, overgrowth, style, seasons: [], days: [], bought: {}, affordable: {}, skillDay: {}, rawXp: [], orders: [], goals: [], goalsSet: [], wetY1: 0, gathered: { wood: 0, stone: 0, fibre: 0 },
    spentMaterials: { wood: 0, stone: 0, fibre: 0 }, energyBy: {}, msBy: {}, energyYear: [], msYear: [], fine: {}, earned: {}, added: {}, viaMachine: [], income: {}, incomeByItem: {}, costs: {}, xpDays: [], ownedDay: null, fullPresses: 0, homeClearDay: null, caches: 0, shortOf: {},
  }
  let day = 1
  let ended = false
  let season = null
  const add = (table, key, n) => (table[key] = (table[key] ?? 0) + n)
  const seasonIndex = () => Math.floor((day - 1) / seasonDays)
  const perYear = () => Math.floor((day - 1) / (4 * seasonDays))
  const earn = (cat, n) => {
    add((out.income[perYear()] ??= {}), cat, n)
  }
  const spend = (cat, n) => add((out.costs[perYear()] ??= {}), cat, n)
  function categoryOf(item) {
    if (item in e.CROPS) return e.WILD_CROPS.includes(item) ? 'wild' : 'crops'
    if (item in e.FISH) return 'fish'
    if (item in e.TREES) return 'orchard'
    if (item in e.PRODUCTS) return 'pantry'
    return 'animals'
  }
  let boardThen = null
  function note(events) {
    for (const ev of events) {
      if (ev.type === 'orderDone') {
        earn('orders', ev.reward)
        season.done.push(boardThen[ev.order].kind + (ev.order < 3 ? ev.order : ''))
      } else if (ev.type === 'bought') spend(costCategory(ev.item), ev.cost)
      else if (ev.type === 'upgraded') spend('upgrades', ev.cost)
      else if (ev.type === 'delivered') earn(categoryOf(ev.item), ev.value - ev.count * e.sellPrice(ev.item))
      else if (ev.type === 'objectHit' && ev.left === 0) {
        const { drop, amount } = e.OBJECTS[ev.kind]
        if (drop === null) out.caches += 1
        else out.gathered[drop] += amount
      } else if (ev.type === 'goalDone') out.goals.push({ year: perYear() + 1, kind: goalName(ev.goal) })
      else if (ev.type === 'dayEnded') {
        ended = true
        for (const line of ev.breakdown) {
          earn(categoryOf(line.item), line.gold)
          add(out.incomeByItem, line.item, line.gold)
          if (line.rarity !== undefined) add(out.fine, perYear(), line.count)
          if (line.item in e.PRODUCTS) {
            const { raw } = e.PRODUCTS[line.item]
            const rawGold = line.count * e.sellPrice(raw, line.rarity ?? 'common')
            add(out.added, perYear(), line.gold - rawGold)
            add((out.viaMachine[perYear()] ??= {}), categoryOf(raw), rawGold)
          }
        }
        earn('paidBack', ev.paidBack)
        for (const up of ev.skillUps) out.skillDay[`${up.line}${up.level}`] = day
        for (const row of ev.tallies) add(out.earned, perYear(), row.earned)
        // Uncapped, unlike state.skills: what the work was worth, also after level 5.
        for (const row of ev.tallies) for (const [field, { line, xp }] of Object.entries(e.WORK)) if (line !== null) add((out.rawXp[perYear()] ??= {}), line, xp * row[field])
      }
    }
  }
  const costCategory = (item) => (item.endsWith('Seed') ? 'seeds' : item === 'feedMix' ? 'feed' : item.endsWith('Sapling') ? 'trees' : item.endsWith('Crate') || item === 'pen' ? 'stock' : item in e.MACHINES ? 'machines' : 'other')
  let goalsNow = []
  const goalName = (i) => `${goalsNow[i].kind}${goalsNow[i].category ? `:${goalsNow[i].category}` : goalsNow[i].field ? `:${goalsNow[i].field}` : ''}`

  // ---- intents
  const busy = {}
  const pos = {}
  let phaseStart = 0
  function send(intent) {
    const full = { t: s.time, ...intent }
    const reason = e.validateIntent(s, full)
    if (reason !== null) {
      if (reason === 'inventoryFull') out.fullPresses += 1
      return reason
    }
    boardThen = intent.type === 'sleep' ? e.currentBoard(s) : (boardCache ??= e.currentBoard(s))
    note(e.advance(s, [full], s.time + e.TICK_MS))
    return null
  }
  let boardCache = null
  const P = (id) => s.players[id]
  const energy = (id) => P(id).energy
  const late = (id) => phaseStart + busy[id] > dayMs - BEDTIME_SPARE_MS
  /** Stands `id` beside the tile, facing it. */
  function at(id, x, y, facing = 'up') {
    const [dx, dy] = { up: [0, 1], down: [0, -1], left: [1, 0], right: [-1, 0] }[facing]
    const to = { x: x + dx, y: y + dy }
    busy[id] += (Math.abs(to.x - pos[id].x) + Math.abs(to.y - pos[id].y)) * TILE_MS + PRESS_MS
    pos[id] = to
    const half = e.UNITS_PER_TILE / 2
    Object.assign(P(id), { x: to.x * e.UNITS_PER_TILE + half, y: to.y * e.UNITS_PER_TILE + half, facing })
  }
  const slotOf = (id, item) => P(id).inventory.findIndex((x) => x?.item === item)
  const has = (id, item) => P(id).inventory.reduce((n, x) => n + (x?.item === item ? x.count : 0), 0)
  function holdSlot(id, slot) {
    if (slot < 0) return false
    if (slot >= e.HOTBAR_SLOTS) {
      const to = e.HOTBAR_SLOTS - 1
      if (send({ type: 'moveItem', playerId: id, from: slot, to }) !== null) return false
      slot = to
    }
    if (P(id).selectedSlot !== slot) send({ type: 'selectSlot', playerId: id, slot })
    return true
  }
  const press = (id, x, y, facing) => {
    at(id, x, y, facing)
    return send({ type: 'useItem', playerId: id, tx: x, ty: y })
  }
  const use = (id, item, x, y, facing) => (holdSlot(id, slotOf(id, item)) ? press(id, x, y, facing) : 'noItem')
  function pick(id, x, y) {
    at(id, x, y)
    let reason = send({ type: 'harvest', playerId: id, tx: x, ty: y })
    if (reason === 'inventoryFull') {
      ship(id, 0)
      at(id, x, y)
      reason = send({ type: 'harvest', playerId: id, tx: x, ty: y })
    }
    return reason === null
  }
  const total = (table) => ids.reduce((n, id) => n + table(id), 0)
  function job(name, id, fn) {
    const [e0, b0] = [energy(id), busy[id]]
    fn()
    add(out.energyBy, name, e0 - energy(id))
    add((out.energyYear[seasonIndex()] ??= {}), name, e0 - energy(id))
    addMs(name, busy[id] - b0)
  }
  function addMs(name, ms) {
    add(out.msBy, name, ms)
    add((out.msYear[perYear()] ??= {}), name, ms)
  }
  const strongest = () => ids.reduce((a, b) => (energy(b) > energy(a) ? b : a))
  function nextPhase(minute = 0) {
    const end = phaseStart + Math.max(...ids.map((id) => busy[id]))
    const target = Math.min(dayMs - BEDTIME_SPARE_MS / 2, Math.max(end, s.clockMs, (minute - e.DAY_START_MINUTE) * minuteMs))
    if (target > s.clockMs) note(e.advance(s, [], s.time + target - s.clockMs))
    phaseStart = s.clockMs
    for (const id of ids) busy[id] = 0
  }

  // ---- the field: strips of 5 tiles, nearest first; `fed` strips lie beside the channels the greedy style lays
  const channelPlan = []
  if (S.channels) {
    for (let y = 5; y <= 10; y += 1) channelPlan.push(T(32, y))
    for (let d = 1; d <= 9; d += 1) for (const y of [7, 10]) for (const x of [32 - d, 32 + d]) if (x <= 38) channelPlan.push(T(x, y))
    const reach = (t) => Math.floor(t / e.MAP_W) - 4 + Math.abs((t % e.MAP_W) - 32)
    channelPlan.sort((a, b) => reach(a) - reach(b))
    while (reach(channelPlan.at(-1)) > e.SLUICE_REACH[0]) channelPlan.pop()
  }
  const planned = new Set(channelPlan)
  const strips = []
  for (const x0 of [2, 7, 12, 22, 27, 33]) {
    for (const y of FIELD_ROWS) {
      const tiles = [0, 1, 2, 3, 4].map((i) => ({ x: x0 + i, y }))
      if (tiles.every((p) => soil(p.x, p.y) && !planned.has(T(p.x, p.y)))) strips.push({ tiles, x0, y, beside: channelPlan.length > 0 && x0 >= 22 && [6, 8, 9, 11].includes(y) })
    }
  }
  strips.sort((a, b) => Number(b.beside) - Number(a.beside) || Math.abs(a.x0 + 2 - e.BIN_TILE.x) + a.y - (Math.abs(b.x0 + 2 - e.BIN_TILE.x) + b.y))
  const inField = new Set(strips.flatMap((st) => st.tiles.map((p) => T(p.x, p.y))))
  const plot = (p) => s.plots[String(T(p.x, p.y))]
  let fed = new Set()
  const isFed = (p) => fed.has(T(p.x, p.y))
  const order = (line) => ({ 1: [0, 1, 2, 3, 4], 2: [1, 4, 0, 2, 3], 3: [2, 0, 1, 3, 4] })[s.upgrades[line]]
  const alive = (p) => plot(p)?.crop && !plot(p).crop.withered
  const nearestStrips = (id, list) => list.sort((a, b) => Math.abs(a.y - pos[id].y) + Math.abs(a.x0 - pos[id].x) - (Math.abs(b.y - pos[id].y) + Math.abs(b.x0 - pos[id].x)))
  /** Hands the strips that need work to the farmers with the most energy, each strip whole. */
  function eachStrip(name, needs, work) {
    let left = strips.filter((st) => st.tiles.some(needs))
    while (left.length > 0) {
      const id = strongest()
      if (energy(id) <= 0 || late(id)) return
      const [st] = nearestStrips(id, left)
      job(name, id, () => work(id, st))
      left = left.filter((x) => x !== st)
    }
  }
  const ripe = (p) => alive(p) && plot(p).crop.days === e.CROPS[plot(p).crop.kind].growthDays
  const thirsty = (p) => alive(p) && !ripe(p) && !plot(p).watered
  const harvestAll = () => eachStrip('harvest', ripe, (id, st) => order('basket').forEach((i) => ripe(st.tiles[i]) && pick(id, st.tiles[i].x, st.tiles[i].y)))
  const waterAll = () => eachStrip('water', thirsty, (id, st) => order('wateringCan').forEach((i) => thirsty(st.tiles[i]) && use(id, 'wateringCan', st.tiles[i].x, st.tiles[i].y)))

  const wetWeather = () => ['rain', 'storm'].includes(e.weatherToday(s))
  const waterCost = () => e.swathCost(s, 'wateringCan', 5) / 5
  const nextSeason = () => e.SEASONS[(e.SEASONS.indexOf(s.season) + 1) % 4]
  const canRipen = (crop) => e.CROPS[crop].seasons.includes(s.season) && (e.CROPS[crop].growthDays <= seasonDays - s.day || e.CROPS[crop].seasons.includes(nextSeason()))
  /** Profit per energy of one planting, by hand or beside a channel. */
  function worth(crop, byChannel) {
    const c = e.CROPS[crop]
    const left = seasonDays - s.day + (c.seasons.includes(nextSeason()) ? seasonDays : 0)
    const picks = c.regrowDays === null ? 1 : 1 + Math.floor((left - c.growthDays) / c.regrowDays)
    const days = c.regrowDays === null ? c.growthDays : left
    return (picks * c.sellPrice * 1.3 - (c.seedPrice ?? 0)) / (1 + picks + (byChannel ? 0 : days * 0.7 * waterCost()))
  }
  const openAmount = (crop) => e.currentBoard(s).reduce((n, o, i) => n + (o.kind === 'deliver' && o.crop === crop ? o.amount - s.orders.progress[i] : 0), 0)
  const standing = (c) => strips.reduce((n, st) => n + st.tiles.filter((p) => alive(p) && plot(p).crop.kind === c).length, 0)
  /** The crop an open order still needs and that can be ripe before the season ends: the slowest first. */
  function orderCrop() {
    if (!S.orders) return null
    const wanted = e.SHOP_CROP_IDS.filter((c) => e.CROPS[c].seasons.includes(s.season) && e.CROPS[c].growthDays <= seasonDays - s.day && openAmount(c) > standing(c) + total((id) => has(id, c)))
    return wanted.sort((a, b) => e.CROPS[b].growthDays - e.CROPS[a].growthDays)[0] ?? null
  }
  function chooseCrop(byChannel) {
    const list = e.SHOP_CROP_IDS.filter((c) => canRipen(c) && e.CROPS[c].seedPrice <= s.gold)
    if (list.length === 0) return null
    const wanted = orderCrop()
    if (wanted !== null && list.includes(wanted)) return wanted
    if (S.variety) return list.sort((a, b) => standing(a) - standing(b))[0]
    return list.sort((a, b) => worth(b, byChannel) - worth(a, byChannel))[0]
  }
  const shopAt = {}
  function buy(id, item, count = 1) {
    const back = { ...pos[id] }
    const was = busy[id]
    at(id, e.COUNTER_TILE.x, e.COUNTER_TILE.y)
    // The first visit of a day is walked. After it the bot buys as if it had planned its list, for one press each.
    busy[id] = shopAt[id] === day ? was + PRESS_MS : busy[id] + SHOP_VISIT_MS
    if (shopAt[id] === day) pos[id] = back
    shopAt[id] = day
    return send({ type: 'buy', playerId: id, item, count }) === null
  }
  function plantAll(mayBuy) {
    // For the board's crops a careful player waters more than usual.
    const budget = () => total(() => e.maxEnergy(s)) * (orderCrop() === null ? S.waterShare : S.orderShare)
    const standingDry = () => strips.reduce((n, st) => n + st.tiles.filter((p) => alive(p) && !isFed(p)).length, 0) * waterCost()
    let dry = standingDry()
    for (const st of strips) {
      const free = st.tiles.filter((p) => !alive(p))
      if (free.length === 0) continue
      const byChannel = st.tiles.every(isFed)
      if (!byChannel && dry + free.length * waterCost() > budget()) continue
      const id = strongest()
      if (late(id)) return
      const blocked = free.map((p) => objectOn(T(p.x, p.y))).filter((o) => o !== null)
      if (blocked.some((o) => s.upgrades[e.OBJECTS[o.kind].tool] < e.OBJECTS[o.kind].level)) continue
      const need = free.length * (e.ENERGY_PLANT + waterCost() + (plot(free[0]) ? 0 : e.swathCost(s, 'hoe', 5) / 5)) + blocked.reduce((n, o) => n + 2 * o.hp, 0)
      if (energy(id) < need) return
      let planted = 0
      job('plant', id, () => {
        for (const p of free) clearTile(id, T(p.x, p.y))
        for (const i of order('hoe')) {
          const p = st.tiles[i]
          if (plot(p) === undefined || plot(p).crop?.withered) use(id, 'hoe', p.x, p.y)
        }
        for (const p of free) {
          if (!plot(p) || plot(p).crop) continue
          const wild = e.WILD_CROPS.find((c) => has(id, e.seedOf(c)) > 0 && e.CROPS[c].seasons.includes(s.season) && e.CROPS[c].growthDays <= seasonDays - s.day)
          let crop = wild ?? (has(id, 'dewbulbSeed') > 0 && canRipen('dewbulb') ? 'dewbulb' : null)
          crop ??= e.SHOP_CROP_IDS.find((c) => has(id, e.seedOf(c)) > 0 && canRipen(c)) ?? null
          if (crop === null && mayBuy) {
            crop = chooseCrop(byChannel)
            const count = crop === null ? 0 : Math.min(free.length - planted, Math.floor(s.gold / e.CROPS[crop].seedPrice))
            if (crop === null || !buy(id, e.seedOf(crop), count)) continue
          }
          if (crop !== null && use(id, e.seedOf(crop), p.x, p.y) === null) planted += 1
        }
      })
      if (!byChannel) dry += planted * waterCost()
      if (planted === 0 && mayBuy) return
    }
  }
  function layChannels() {
    for (const t of channelPlan) {
      if (e.hasChannel(s, t)) continue
      const id = strongest()
      if (s.gold < e.CHANNEL_PRICE + S.reserveEach || energy(id) < 10) break
      if (day < seasonDays || !buy(id, 'channel')) break
      spendNote('channel')
      job('channels', id, () => use(id, 'channel', t % e.MAP_W, Math.floor(t / e.MAP_W)))
    }
    fed = new Set(e.fedChannels(s).flatMap(e.tilesAround))
  }

  // ---- clearing
  const mark = (t) => (Object.hasOwn(s.objects, String(t)) ? s.objects[String(t)] : generated[t])
  const objectOn = (t) => (mark(t) === null ? null : e.objectAt(s, t))
  function clearTile(id, t) {
    const o = objectOn(t)
    if (o === null) return true
    const { tool, level } = e.OBJECTS[o.kind]
    if (s.upgrades[tool] < level) return false
    let reason = null
    for (let i = 0; i < 6 && objectOn(t) !== null && reason === null; i += 1) reason = use(id, tool, t % e.MAP_W, Math.floor(t / e.MAP_W))
    return objectOn(t) === null
  }
  /** Clears the nearest objects of the wanted kinds until `until()`. */
  function clearNearest(id, wanted, until) {
    const near = []
    for (const t of byDistance) {
      if (near.length === 60) break
      const o = mark(t) // cheap, for 5,000 tiles; `objectOn` also looks for what stands on the tile
      if (o !== null && wanted(o.kind) && s.upgrades[e.OBJECTS[o.kind].tool] >= e.OBJECTS[o.kind].level && objectOn(t) !== null) near.push(t)
    }
    while (near.length > 0 && !until() && !late(id) && energy(id) >= 2) {
      near.sort((a, b) => walk(id, a) + far(a) - walk(id, b) - far(b))
      if (!clearTile(id, near.shift()) && energy(id) < 2) return
    }
  }
  const walk = (id, t) => Math.abs((t % e.MAP_W) - pos[id].x) + Math.abs(Math.floor(t / e.MAP_W) - pos[id].y)
  const dropOf = (kind) => e.OBJECTS[kind].drop

  // ---- things that stand on the farm
  const spots = []
  for (let y = 19; y <= 26; y += 1) for (let x = 2; x <= 38; x += 1) if (soil(x, y)) spots.push({ x, y })
  function place(id, item) {
    const isPen = item === 'pen'
    for (const { x, y } of spots) {
      if (isPen ? !(y === 26 || y === 22) || x % 4 !== 3 : x % 2 !== 0 || y % 2 !== 0) continue
      const tiles = isPen ? [-1, 0, 1].flatMap((dx) => [0, -1, -2].map((dy) => ({ x: x + dx, y: y + dy }))) : [{ x, y }]
      if (!tiles.every((p) => soil(p.x, p.y) && e.fixtureAt(s, T(p.x, p.y)) === null && e.chestAt(s, T(p.x, p.y)) === null)) continue
      // The left half of the yard is for pens, so that four of them always fit.
      if (!isPen && x < 20 && Object.keys(s.pens).length < e.MAX_PENS) continue
      if (!tiles.every((p) => clearTile(id, T(p.x, p.y)))) continue
      if (use(id, item, x, y) === null) return true
    }
    return false
  }

  // ---- shopping
  const wants = shoppingList(e, style, players)
  out.list = [...new Set(wants.map((w) => w.id))]
  const spendNote = (id) => ((out.bought[id] ??= []).push(day))
  const materialsOf = (w) => (w.kind === 'upgrade' ? e.UPGRADE_MATERIALS[w.line][w.level - 2] : w.kind === 'machine' ? e.MACHINES[w.id].materials : w.kind === 'pen' ? { wood: e.PEN_WOOD, stone: e.PEN_STONE } : w.kind === 'chest' ? e.CHEST_MATERIALS : {})
  const priceOf = (w) => (w.kind === 'upgrade' ? e.UPGRADE_PRICES[w.line][w.level - 2] : e.shopStock(s).find((o) => o.item === (w.kind === 'animal' ? `${w.species}Crate` : w.id)).price)
  function acquire(id, w) {
    if (w.kind === 'upgrade') {
      at(id, e.COUNTER_TILE.x, e.COUNTER_TILE.y)
      return send({ type: 'upgrade', playerId: id, line: w.line, level: w.level }) === null
    }
    if (w.kind === 'animal') {
      const home = Object.entries(s.pens).find(([, p]) => (p.species === null || p.species === w.species) && p.animals.length < e.PEN_ANIMALS)
      if (home === undefined || energy(id) < 1 || !buy(id, `${w.species}Crate`)) return false
      const t = Number(home[0])
      return use(id, `${w.species}Crate`, t % e.MAP_W, Math.floor(t / e.MAP_W)) === null
    }
    if (energy(id) < 25 || !buy(id, w.id)) return false
    return w.kind === 'rod' || w.kind === 'chest' ? (w.kind === 'rod' ? true : place(id, 'chest')) : place(id, w.id)
  }
  let lacking = {}
  function invest() {
    // Something bought but not yet placed (no energy, or no spot) goes first.
    for (const id of ids) for (const x of P(id).inventory) if (x && (x.item === 'pen' || x.item in e.MACHINES || x.item === 'chest' || x.item.endsWith('Sapling'))) place(id, x.item)
    lacking = {}
    for (const w of [...new Map(wants.map((x) => [x.id, x])).values()]) if (s.gold >= priceOf(w)) out.affordable[w.id] ??= day
    for (let i = 0; i < wants.length; ) {
      const w = wants[i]
      const price = priceOf(w)
      const materials = Object.entries(materialsOf(w))
      if (s.gold - price < S.reserveEach * players) break
      const buyer = (w.kind === 'rod' ? ids.filter((id) => has(id, 'withyRod') === 0) : ids).filter((id) => materials.every(([m, n]) => has(id, m) >= n)).sort((a, b) => energy(b) - energy(a))[0]
      if (buyer === undefined) {
        for (const [m, n] of materials) if (!ids.some((id) => has(id, m) >= n)) lacking[m] = Math.max(lacking[m] ?? 0, n)
        i += 1
        continue
      }
      let ok = false
      job('build', buyer, () => (ok = acquire(buyer, w)))
      if (!ok) {
        i += 1
        continue
      }
      for (const [m, n] of materials) out.spentMaterials[m] += n
      spendNote(w.id)
      wants.splice(i, 1)
    }
    if (wants.length === 0) out.ownedDay ??= day
    // Days on which the gold for something was there and only the material was not.
    for (const m of Object.keys(lacking)) add(out.shortOf, m, 1)
    // What the next few things will need, so that the materials are there when the gold is.
    for (const w of wants.slice(0, 6)) for (const [m, n] of Object.entries(materialsOf(w))) if (!ids.some((id) => has(id, m) >= n)) lacking[m] = Math.max(lacking[m] ?? 0, n)
  }

  // ---- animals, trees, machines
  const tileOf = (key) => [Number(key) % e.MAP_W, Math.floor(Number(key) / e.MAP_W)]
  const needOf = (p) => (p.species === null ? 0 : p.animals.length * e.SPECIES[p.species].servings)
  function tendAll() {
    for (const [key, p] of Object.entries(s.pens)) {
      if (p.animals.length === 0) continue
      const id = strongest()
      if (late(id)) return
      const [x, y] = tileOf(key)
      job('animals', id, () => {
        if (p.animals.some((a) => a.product !== null)) pick(id, x, y)
        for (let i = 0; i < e.PEN_ANIMALS; i += 1) {
          at(id, x, y)
          if (send({ type: 'tend', playerId: id, tx: x, ty: y }) !== null) break
        }
      })
    }
  }
  function feedAll() {
    for (const [key, p] of Object.entries(s.pens)) {
      if (p.trough >= needOf(p)) continue
      const id = strongest()
      const [x, y] = tileOf(key)
      job('animals', id, () => {
        for (const crop of e.SPECIES[p.species].eats) {
          // A cheap crop is better feed than the mix as long as its servings cost less.
          const slot = P(id).inventory.findIndex((i) => i?.item === crop && i.rarity === undefined)
          if (slot >= 0 && e.sellPrice(crop) / e.FEED_PER_CROP < e.FEED_PRICE && openAmount(crop) === 0 && e.TROUGH_MAX - p.trough >= e.FEED_PER_CROP && holdSlot(id, slot)) {
            press(id, x, y)
          }
        }
        if (p.trough < needOf(p) && buy(id, 'feedMix', Math.min(e.TROUGH_MAX - p.trough, Math.floor(s.gold / e.FEED_PRICE)) || 1)) use(id, 'feedMix', x, y)
      })
    }
  }
  function pickTrees() {
    for (const [key, tree] of Object.entries(s.trees)) {
      if (e.treeStage(tree) !== 3) continue
      const id = strongest()
      job('orchard', id, () => pick(id, ...tileOf(key)))
    }
  }
  const rawValue = (x) => e.sellPrice(x.item, x.rarity ?? 'common') ?? 0
  function runMachines() {
    const jobs = Object.entries(s.machines).sort((a, b) => e.MACHINES[b[1].kind].percent - e.MACHINES[a[1].kind].percent)
    for (const [key, m] of jobs) {
      const [x, y] = tileOf(key)
      if (m.load !== null && e.machineState(s, m) !== 'done') continue
      const load = ids
        .flatMap((id) => P(id).inventory.map((stack, slot) => ({ id, stack, slot })))
        .filter(({ stack }) => stack !== null && e.productOf(m.kind, stack.item) !== null && openAmount(stack.item) === 0)
        .sort((a, b) => rawValue(b.stack) - rawValue(a.stack))[0]
      const id = load?.id ?? ids[0]
      if (late(id)) return
      job('machines', id, () => {
        if (m.load !== null) pick(id, x, y)
        // pick may have shipped the bag, so look for the stack again.
        const slot = load === undefined ? -1 : P(id).inventory.findIndex((q) => q?.item === load.stack.item && q.rarity === load.stack.rarity)
        if (slot >= 0 && s.machines[key].load === null && holdSlot(id, slot)) press(id, x, y)
      })
    }
  }

  // ---- fishing: all farmers cast together, then reel in the order of the bites
  const pond = { x: 32, y: 4 }
  function fishAll(until) {
    for (;;) {
      const anglers = ids.filter((id) => has(id, 'withyRod') > 0 && energy(id) >= e.ENERGY_CAST && !until(id) && s.clockMs < dayMs - BEDTIME_SPARE_MS)
      const cast = anglers.filter((id) => {
        if (P(id).inventory.every((x) => x !== null)) ship(id, 0)
        let ok = false
        job('fish', id, () => {
          at(id, pond.x, pond.y)
          ok = holdSlot(id, slotOf(id, 'withyRod')) && send({ type: 'cast', playerId: id, tx: pond.x, ty: pond.y }) === null
        })
        return ok
      })
      if (cast.length === 0) return
      const start = s.clockMs
      for (const id of cast.sort((a, b) => P(a).line.biteAt - P(b).line.biteAt)) {
        const wait = P(id).line.biteAt + e.REEL_MIN_MS - s.clockMs
        if (wait > 0) note(e.advance(s, [], s.time + wait))
        if (ended) return
        send({ type: 'reel', playerId: id, hits: S.hits })
      }
      addMs('fish', (s.clockMs - start) * cast.length)
      phaseStart = s.clockMs
    }
  }

  // ---- selling
  function deliverAll() {
    const board = e.currentBoard(s)
    board.forEach((o, i) => {
      if (o.kind !== 'deliver') return
      for (const id of ids) {
        for (let n = 0; n < 5; n += 1) {
          const [first] = e.deliverStacks(s, id, i)
          if (first === undefined) break
          at(id, e.BOARD_TILE.x, e.BOARD_TILE.y)
          if (send({ type: 'deliver', playerId: id, order: i, slot: first.slot, count: first.count }) !== null) break
        }
      }
    })
  }
  /** Ships everything, but keeps the `keep` best things that a machine takes, for its loads before the next harvest. */
  function ship(id, keep) {
    const left = {}
    if (keep) for (const m of Object.values(s.machines)) add(left, e.MACHINES[m.kind].takes, 3 / players)
    const kindOf = (item) => (item in e.CROPS || item in e.TREES ? 'plant' : item in e.FISH ? 'fish' : item in e.PRODUCTS ? 'none' : 'animal')
    const stacks = P(id).inventory.map((x, slot) => ({ x, slot })).filter(({ x }) => x !== null && e.sellPrice(x.item) !== null)
    stacks.sort((a, b) => rawValue(b.x) - rawValue(a.x))
    for (const { x, slot } of stacks) {
      const kept = Math.min(x.count, Math.ceil(left[kindOf(x.item)] ?? 0) + (S.orders ? Math.min(x.count, x.item in e.CROPS ? openAmount(x.item) : 0) : 0))
      if (left[kindOf(x.item)]) left[kindOf(x.item)] = Math.max(0, left[kindOf(x.item)] - kept)
      if (x.count === kept) continue
      at(id, e.BIN_TILE.x, e.BIN_TILE.y)
      send({ type: 'ship', playerId: id, slot, count: x.count - kept })
    }
  }

  const homeObjects = byDistance.filter((t) => t % e.MAP_W < e.HOME_W && t < e.HOME_H * e.MAP_W)
  ids.forEach((id) => send({ type: 'join', playerId: id, name: id, record: null }))
  // ---- the days
  while (s.year <= years) {
    ended = false
    boardCache = null
    if (s.day === 1) {
      season = { year: s.year, season: s.season, board: e.currentBoard(s).map((o, i) => o.kind + (i < 3 ? i : '')), crops: e.currentBoard(s).slice(0, 3).map((o) => o.crop), done: [] }
      out.orders.push(season)
    }
    if (s.day === 1 && s.season === 'spring') {
      goalsNow = e.currentGoals(s)
      goalsNow.forEach((goal, i) => out.goalsSet.push({ year: s.year, kind: goalName(i), amount: goal.amount }))
    }
    const goldThen = s.gold
    const year = s.year
    const seasonThen = s.season
    phaseStart = 0
    for (const id of ids) {
      busy[id] = 0
      pos[id] = { x: Math.floor(P(id).x / e.UNITS_PER_TILE), y: Math.floor(P(id).y / e.UNITS_PER_TILE) }
    }
    if (wetWeather() && s.year === 1) out.wetY1 += 1
    const full = total(energy)
    // 06:00 to 09:00: the chores.
    fed = new Set(e.fedChannels(s).flatMap(e.tilesAround))
    harvestAll()
    tendAll()
    pickTrees()
    waterAll()
    runMachines()
    nextPhase(e.SHOP_OPEN_MINUTE)
    // At the board and the counter.
    deliverAll()
    boardCache = null
    const clearFor = (id, floor) => clearNearest(id, (k) => k === 'cache' || (lacking[dropOf(k)] > 0 && has(id, dropOf(k)) < lacking[dropOf(k)]), () => energy(id) < floor || Object.entries(lacking).every(([m, n]) => has(id, m) >= n))
    const needed = () => Object.keys(lacking).length > 0
    // One farmer gathers: materials count only in the bag of the player who buys.
    if (needed()) job('materials', ids[0], () => clearFor(ids[0], energy(ids[0]) - e.maxEnergy(s) * MATERIAL_SHARE))
    plantAll(true)
    feedAll()
    waterAll()
    if (S.channels) layChannels()
    invest()
    // What is left of the day: materials for the next purchases, then fishing and more land.
    const hasRod = ids.some((id) => has(id, 'withyRod') > 0)
    for (const id of ids) if (needed()) job('materials', id, () => clearFor(id, 0))
    nextPhase(Object.keys(s.machines).length > 0 ? NOON : 0)
    runMachines()
    const start = Object.fromEntries(ids.map((id) => [id, energy(id)]))
    if (hasRod) fishAll((id) => energy(id) < start[id] * (1 - S.fishShare))
    for (const id of ids) job('spareClear', id, () => clearNearest(id, (k) => dropOf(k) === null || has(id, dropOf(k)) < MATERIAL_FULL, () => false))
    if (hasRod) fishAll(() => false)
    nextPhase(Object.keys(s.machines).length > 0 ? DUSK : 0)
    runMachines()
    for (const id of ids) ship(id, 1)
    nextPhase()
    if (out.homeClearDay === null && homeObjects.every((t) => objectOn(t) === null)) out.homeClearDay = day
    const left = total(energy)
    const clock = s.clockMs
    if (!ended) for (const id of ids) {
      at(id, e.DOOR_TILE.x, e.DOOR_TILE.y)
      send({ type: 'sleep', playerId: id })
    }
    if (!ended) throw new Error('the day did not end')
    out.days.push({ morning: full, gold: s.gold, left: left / full, minutes: clock / 60000, gain: s.gold - goldThen, xp: { ...s.skills } })
    if (s.season !== seasonThen) out.seasons.push({ year, season: seasonThen, gold: s.gold })
    day += 1
  }
  // The books must add up: no gold came or went that no category has.
  const sum = (tables) => Object.values(tables).reduce((n, t) => n + Object.values(t).reduce((a, b) => a + b, 0), 0)
  const off = e.STARTING_GOLD + sum(out.income) - sum(out.costs) - s.gold
  if (off !== 0) throw new Error(`seed ${seed} ${style}: the books are off by ${off}`)
  out.stamps = s.stamps
  out.finalGold = s.gold
  out.field = Object.keys(s.plots).length
  out.unbought = wants.map((w) => w.id)
  return out
}
