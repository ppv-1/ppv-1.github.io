// The final balance measure of the Ledger update (specs/farm/ledger.md rule 13; LG-AC-33). Scripted farms play three game years each
// through the engine in the page, seeds 1 to 5: careful solo, four players, solo on Relaxed. Every intent is checked with
// `validateIntent` first, so only legal ones are sent. Prints one table per farm, plays everything twice and fails unless both runs
// give the same numbers. A missed target is not a failure: the result for B1 to B15 goes into PLAN.md. Skips while a Ledger switch
// is off. Run: node playtest/farm-measure.mjs [--headed]. Exit 0 = pass.
// shortcut: the farmers jump to each job (positions are set, not walked) and work one fixed routine; tune `bot` if a number looks off.
// Not measured here: B14 (farm-perf.mjs) and B15 (by hand).
import { launchEdge } from './farm-helpers.mjs'
import { check, runStock, openMenu } from './farm-stock-helpers.mjs'

async function launch() {
  try {
    return await launchEdge()
  } catch (error) {
    console.log(`Edge not available, using Playwright's Chromium (${String(error.message).split('\n')[0]})`)
    const { chromium } = await import('playwright')
    return chromium.launch({ headless: !process.argv.includes('--headed'), executablePath: process.env.PW_CHROMIUM || undefined })
  }
}

/** Runs in the page: no names from this file. */
async function measure() {
  const e = await import('/src/farm/engine/index.ts')
  const { BOARD_TILE, BIN_TILE, COUNTER_TILE, DOOR_TILE } = await import('/src/farm/engine/map.ts')
  const { PRESETS } = await import('/src/farm/ui/panels/farm-settings.ts')
  const { rarityAt } = await import('/src/farm/engine/rarity.ts')
  const YEARS = 3
  const SEEDS = [1, 2, 3, 4, 5]
  const PLOTS_EACH = 24
  const SPARE_GOLD = 300
  const CASTS_A_DAY = 5
  const PEN_KINDS = ['quibbin', 'fennock', 'lumbrel', 'lumbrel']
  const JOBS = ['crops', 'animals', 'orchard', 'fish', 'pantry']
  const categoryOf = (item) => JOBS.find((id) => e.logItems(id).includes(item))
  const lines = Object.keys(e.UPGRADE_PRICES)

  function bot(settings, startingGold, players, seed) {
    const s = e.createFarm(seed, settings, startingGold)
    const ids = Array.from({ length: players }, (_, i) => `p${i}`)
    let day = 0
    let full = 0
    let fullWorst = 0
    let earnedBy = {}
    const spentBy = {}
    const incomeAll = {}
    const skillDay = {}
    let tiredDays = 0
    let ownedDay = null
    let ordersDone = 0
    let goalsDone = 0
    const rows = []
    const seasons = []

    function note(events) {
      for (const ev of events) {
        if (ev.type === 'shipped' || ev.type === 'delivered') {
          const c = categoryOf(ev.item)
          earnedBy[c] = (earnedBy[c] ?? 0) + ev.value
          incomeAll[c] = (incomeAll[c] ?? 0) + ev.value
        } else if (ev.type === 'orderDone') ordersDone += 1
        else if (ev.type === 'dayEnded') {
          for (const up of ev.skillUps) skillDay[`${up.line}${up.level}`] = day
          if (ev.yearEnd !== null) {
            const goals = e.yearGoalsOf(s.seed, ev.yearEnd.year, ev.yearEnd.size, s.settings)
            goalsDone = goals.filter((g, i) => ev.yearEnd.progress[i] >= g.amount).length
          }
        }
      }
    }
    function closeYear(year) {
      const total = Math.max(1, Object.values(earnedBy).reduce((a, b) => a + b, 0))
      rows.push({
        seed,
        year,
        gold: s.gold,
        goalsDone,
        logFound: e.logProgress(s).found,
        ...Object.fromEntries(Object.entries(s.skills).map(([line, xp]) => [`${line}Xp`, xp])),
        shares: JOBS.map((j) => Math.round((100 * (earnedBy[j] ?? 0)) / total)).join('/'),
      })
      earnedBy = {}
      goalsDone = 0
    }
    const run = (intents, until) => note(e.advance(s, intents, until))
    /** Sends the intent only when the engine accepts it. */
    function send(intent) {
      const full_ = { t: s.time, ...intent }
      const reason = e.validateIntent(s, full_)
      if (reason !== null) {
        if (reason === 'inventoryFull') full += 1
        return false
      }
      run([full_], s.time + e.TICK_MS)
      return true
    }
    const bag = (id) => s.players[id].inventory
    const has = (id, item) => bag(id).reduce((n, x) => n + (x?.item === item ? x.count : 0), 0)
    /** Stands `id` one tile below (tx, ty). */
    const at = (id, { x, y }) => Object.assign(s.players[id], { x: x * e.UNITS_PER_TILE + e.UNITS_PER_TILE / 2, y: (y + 1) * e.UNITS_PER_TILE + e.UNITS_PER_TILE / 2, facing: 'up' })
    function holdSlot(id, slot) {
      if (slot < 0) return false
      if (slot >= e.HOTBAR_SLOTS) {
        if (!send({ type: 'moveItem', playerId: id, from: slot, to: e.HOTBAR_SLOTS - 1 })) return false
        slot = e.HOTBAR_SLOTS - 1
      }
      send({ type: 'selectSlot', playerId: id, slot })
      return true
    }
    const hold = (id, item) => holdSlot(id, bag(id).findIndex((x) => x?.item === item))
    const use = (id, item, tile) => {
      if (!hold(id, item)) return false
      at(id, tile)
      return send({ type: 'useItem', playerId: id, tx: tile.x, ty: tile.y })
    }
    const pick = (id, tile) => {
      at(id, tile)
      return send({ type: 'harvest', playerId: id, tx: tile.x, ty: tile.y })
    }
    const buy = (id, item, count = 1) => {
      at(id, COUNTER_TILE)
      return send({ type: 'buy', playerId: id, item, count })
    }
    const tileOf = (key) => ({ x: Number(key) % e.MAP_W, y: Math.floor(Number(key) / e.MAP_W) })
    const job = (name, fn) => {
      const energy = () => ids.reduce((n, id) => n + s.players[id].energy, 0)
      const before = energy()
      fn()
      spentBy[name] = (spentBy[name] ?? 0) + before - energy()
    }
    /** Buys `item` and puts it on the first home tile that takes it. */
    function build(id, item) {
      if (has(id, item) === 0 && !buy(id, item)) return false
      for (let y = 12; y < e.HOME_H - 1; y += 1) {
        for (let x = 1; x < e.HOME_W - 1; x += 1) if (use(id, item, { x, y })) return true
      }
      return false
    }
    function clear(id, tile) {
      if (e.objectAt(s, e.tileIndex(tile.x, tile.y)) === null) return
      for (const tool of ['tanglehook', 'rubblemaul']) while (use(id, tool, tile));
    }

    function crops(id, n) {
      const season = e.SHOP_CROP_IDS.filter((c) => e.CROPS[c].seasons.includes(s.season) && e.CROPS[c].growthDays <= s.settings.seasonDays - s.day)
      for (let i = 0; i < PLOTS_EACH; i += 1) {
        const tile = { x: 8 + (i % 8) + n * 8, y: 7 + Math.floor(i / 8) }
        pick(id, tile)
        clear(id, tile)
        use(id, 'hoe', tile)
        const plot = s.plots[String(tile.y * e.MAP_W + tile.x)]
        if (plot?.crop === null && season.length > 0) {
          const seed_ = `${season[i % season.length]}Seed`
          if (has(id, seed_) === 0) buy(id, seed_, Math.min(8, Math.floor(s.gold / e.CROPS[season[i % season.length]].seedPrice)) || 1)
          use(id, seed_, tile)
        }
        use(id, 'wateringCan', tile)
      }
    }
    function animals(id) {
      for (const [key, pen] of Object.entries(s.pens)) {
        const tile = tileOf(key)
        const species = pen.species ?? PEN_KINDS[Object.keys(s.pens).indexOf(key)]
        while (s.pens[key].animals.length < e.PEN_ANIMALS && (has(id, `${species}Crate`) > 0 || (s.gold > SPARE_GOLD + e.SPECIES[species].price && buy(id, `${species}Crate`)))) {
          if (!use(id, `${species}Crate`, tile)) break
        }
        const need = s.pens[key].animals.length * e.SPECIES[species].servings
        while (s.pens[key].trough < need && (has(id, 'feedMix') > 0 || buy(id, 'feedMix', need))) if (!use(id, 'feedMix', tile)) break
        for (let i = 0; i < e.PEN_ANIMALS; i += 1) {
          at(id, tile)
          send({ type: 'tend', playerId: id, tx: tile.x, ty: tile.y })
        }
        while (pick(id, tile));
      }
    }
    function machines(id) {
      for (const key of Object.keys(s.machines)) {
        const tile = tileOf(key)
        pick(id, tile)
        if (s.machines[key].load !== null) continue
        for (let slot = 0; slot < bag(id).length; slot += 1) {
          const stack = bag(id)[slot]
          if (stack === null || e.sellPrice(stack.item) === null) continue
          if (use(id, stack.item, tile)) break
        }
      }
    }
    function fishing(id) {
      if (!e.FISHING_ON || (has(id, 'withyRod') === 0 && !(s.gold > SPARE_GOLD + e.ROD_PRICE && buy(id, 'withyRod')))) return
      const pond = Array.from({ length: e.MAP_W * e.MAP_H }, (_, i) => tileOf(i)).find(({ x, y }) => e.tileAt(x, y) === 'water')
      for (let i = 0; i < CASTS_A_DAY && pond !== undefined; i += 1) {
        if (!hold(id, 'withyRod')) return
        at(id, pond)
        if (!send({ type: 'cast', playerId: id, tx: pond.x, ty: pond.y })) return
        // `biteAt` is on the clock of the day, `advance` takes the time that never restarts, and a reel with hits is refused before
        // REEL_MIN_MS after the bite (pantry.md, fishing).
        run([], s.time + s.players[id].line.biteAt - s.clockMs + e.REEL_MIN_MS)
        send({ type: 'reel', playerId: id, hits: 3 })
      }
    }
    function sell(id) {
      at(id, BOARD_TILE)
      for (let order = 0; order < e.currentBoard(s).length; order += 1) {
        bag(id).forEach((x, slot) => x !== null && send({ type: 'deliver', playerId: id, order, slot, count: x.count }))
      }
      at(id, BIN_TILE)
      bag(id).forEach((x, slot) => x !== null && e.sellPrice(x.item) !== null && send({ type: 'ship', playerId: id, slot, count: x.count }))
    }
    function invest(id) {
      at(id, COUNTER_TILE)
      for (const line of lines) if (s.upgrades[line] < e.MAX_UPGRADE_LEVEL) send({ type: 'upgrade', playerId: id, line, level: s.upgrades[line] + 1 })
      if (s.gold <= SPARE_GOLD) return
      if (e.PENS_ON && Object.keys(s.pens).length < e.MAX_PENS) build(id, 'pen')
      if (e.ORCHARD_ON && Object.keys(s.trees).length < e.MAX_TREES) build(id, `${e.TREE_IDS[Object.keys(s.trees).length % e.TREE_IDS.length]}Sapling`)
      if (e.MACHINES_ON) {
        const count = (kind) => Object.values(s.machines).filter((m) => m.kind === kind).length
        const kind = [...e.MACHINE_IDS].sort((a, b) => count(a) - count(b))[0]
        if (count(kind) < e.MAX_MACHINES) build(id, kind)
      }
    }
    const ownsAll = () =>
      lines.every((l) => s.upgrades[l] === e.MAX_UPGRADE_LEVEL) &&
      (!e.FISHING_ON || ids.some((id) => has(id, 'withyRod') > 0)) &&
      (!e.PENS_ON || (Object.keys(s.pens).length === e.MAX_PENS && Object.values(s.pens).every((p) => p.animals.length === e.PEN_ANIMALS))) &&
      (!e.ORCHARD_ON || Object.keys(s.trees).length === e.MAX_TREES) &&
      (!e.MACHINES_ON || e.MACHINE_IDS.every((k) => Object.values(s.machines).filter((m) => m.kind === k).length >= e.MAX_MACHINES))

    ids.forEach((id) => send({ type: 'join', playerId: id, name: id, record: null }))
    while (s.year <= YEARS) {
      day += 1
      const season = s.season
      const year = s.year
      const morning = ids.reduce((n, id) => n + s.players[id].energy, 0)
      const shop = (e.SHOP_OPEN_MINUTE - e.DAY_START_MINUTE) * e.msPerGameMinute(s.settings)
      if (s.clockMs < shop) run([], s.time + shop - s.clockMs)
      full = 0
      ids.forEach((id, n) => {
        job('crops', () => crops(id, n))
        job('animals', () => animals(id))
        job('orchard', () => Object.keys(s.trees).forEach((key) => pick(id, tileOf(key))))
        job('pantry', () => machines(id))
        job('fish', () => fishing(id))
        sell(id)
        invest(id)
        job('clearing', () => {
          for (let tile = 0; tile < e.MAP_W * e.MAP_H && s.players[id].energy > 0; tile += 1) {
            const object = e.objectAt(s, tile)
            if (object === null) continue
            const { drop, amount } = e.OBJECTS[object.kind]
            // One stack of each material: nothing can sell them, and a bag full of them refuses every harvest and catch.
            if (drop === null || has(id, drop) <= e.MAX_STACK - amount) clear(id, tileOf(tile))
          }
        })
      })
      fullWorst = Math.max(fullWorst, full)
      if (ids.reduce((n, id) => n + s.players[id].energy, 0) < morning / 5) tiredDays += 1
      if (ownedDay === null && ownsAll()) ownedDay = day
      ids.forEach((id) => {
        at(id, DOOR_TILE)
        send({ type: 'sleep', playerId: id })
      })
      if (s.season !== season) {
        seasons.push({ year, season, gold: s.gold, ordersDone })
        ordersDone = 0
      }
      if (s.year !== year) closeYear(year)
    }
    const perEnergy = Object.fromEntries(JOBS.map((j) => [j, spentBy[j] > 0 ? Math.round(((incomeAll[j] ?? 0) / spentBy[j]) * 10) / 10 : null]))
    return {
      years: rows,
      seasons: { seed, gold: seasons.map((x) => x.gold).join(' '), orders: seasons.map((x) => x.ordersDone).join(' ') },
      facts: { seed, ownedDay: ownedDay ?? 'never', tiredShare: Math.round((100 * tiredDays) / day), mostFullPresses: fullWorst, ...perEnergy, ...skillDay },
    }
  }

  const relaxed = PRESETS.find((p) => p.id === 'relaxed')
  const farms = [
    { name: 'careful solo', settings: e.DEFAULT_SETTINGS, gold: e.STARTING_GOLD, players: 1 },
    { name: 'four players', settings: e.DEFAULT_SETTINGS, gold: e.STARTING_GOLD, players: e.MAX_PLAYERS },
    { name: 'solo on Relaxed', settings: { ...relaxed.settings, recap: e.DEFAULT_SETTINGS.recap }, gold: relaxed.startingGold, players: 1 },
  ]
  const tables = farms.map((farm) => ({ name: farm.name, runs: SEEDS.map((seed) => bot(farm.settings, farm.gold, farm.players, seed)) }))

  // B11 and B12 need no farm.
  const skills = Object.fromEntries(e.SKILL_LINES.map((l) => [l, e.SKILL_LEVELS.at(-1)]))
  const draws = Array.from({ length: 1000 }, (_, r) => rarityAt(r, e.MAX_LUCK, 2 * e.SKILL_RARE_PER_MILLE))
  const fastest = Math.min(
    ...e.SETTING_VALUES.moveSpeed.flatMap((moveSpeed) => [false, true].map((running) => Math.ceil(e.UNITS_PER_TILE / e.moveSpeedUnits({ ...e.DEFAULT_SETTINGS, moveSpeed }, running, skills)) * e.TICK_MS)),
  )
  return { tables, b11: draws.filter((x) => x === 'common').length / draws.length, b12: fastest }
}

async function run(browser, base) {
  const page = await openMenu(browser, base, 'measure')
  page.setDefaultTimeout(0)
  const first = await page.evaluate(measure)
  const second = await page.evaluate(measure)
  for (const { name, runs } of first.tables) {
    console.log(`\n== ${name}: each year (shares = income % of ${'crops/animals/orchard/fish/pantry'})`)
    console.table(runs.flatMap((r) => r.years))
    console.log(`== ${name}: gold and orders done at the end of each season`)
    console.table(runs.map((r) => r.seasons))
    console.log(`== ${name}: day all is owned, % of days under 20 % energy, gold per energy, day of each skill level`)
    console.table(runs.map((r) => r.facts))
    check(`${name}: three years were played on every seed`, runs.every((r) => r.years.length === 3), JSON.stringify(runs.map((r) => r.years.length)))
  }
  console.log(`B11 share of common with the best luck and skills: ${first.b11} (target 0.12 or more)`)
  console.log(`B12 fastest tile with all perks: ${first.b12} ms (target 130 or more)`)
  check('a second run gives the same numbers', JSON.stringify(second) === JSON.stringify(first))
  await page.context().close()
}

await runStock({ name: 'farm-measure', feature: { name: 'yearGoals', constant: 'YEAR_GOALS_ON' }, launch, run })
