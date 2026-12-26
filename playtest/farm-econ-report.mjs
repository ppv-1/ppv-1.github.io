// Prints the tables of specs/farm/balance-report.md that come from played farms, from the files farm-econ-run.mjs wrote.
// Run: node playtest/farm-econ-report.mjs [options]
import { existsSync, readFileSync } from 'node:fs'
import { OPTIONS } from './farm-econ-options.mjs'
import { OUT } from './farm-econ-run.mjs'

const STYLES = ['casual', 'careful', 'greedy']
const SEASONS = ['spring', 'summer', 'autumn', 'winter']
const DELIVER = [['spring', 'dewbulb'], ['spring', 'sunpod'], ['summer', 'sunpod'], ['summer', 'flarecurl'], ['summer', 'brindlehusk'], ['autumn', 'brindlehusk'], ['autumn', 'duskgourd'], ['winter', 'duskgourd'], ['winter', 'snowknot']]
const LINES = ['field', 'stock', 'water', 'workshop']
const load = (name, overgrowth, players, style) => {
  const file = `${OUT}${name}-${overgrowth}-${players}-${style}.json`
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null
}
const sorted = (list) => [...list].sort((a, b) => a - b)
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length
const median = (list) => sorted(list)[Math.floor((list.length - 1) / 2)]
const k = (n) => (Math.abs(n) >= 9950 ? `${Math.round(n / 1000)}k` : String(Math.round(n)))
/** Mean and the lowest and highest seed. */
const spread = (list, f = k) => `${f(mean(list))} (${f(Math.min(...list))} to ${f(Math.max(...list))})`
/** Median day over the seeds; a seed that never got there counts as later than all others. */
function when(days) {
  const got = days.filter((d) => d !== undefined && d !== null)
  if (got.length === 0) return 'never'
  const mid = median(days.map((d) => d ?? Infinity))
  return `${mid === Infinity ? 'never' : mid} (${Math.min(...got)} to ${got.length < days.length ? `never, ${days.length - got.length} seeds` : Math.max(...got)})`
}
const percent = (n) => `${Math.round(100 * n)} %`
const sum = (table) => Object.values(table ?? {}).reduce((a, b) => a + b, 0)
function table(title, head, rows) {
  console.log(`\n### ${title}\n\n| ${head.join(' | ')} |\n|${head.map(() => '---').join('|')}|`)
  for (const row of rows) console.log(`| ${row.join(' | ')} |`)
}
const FARMS = ['light', 'wild'].flatMap((o) => [1, 4].flatMap((n) => STYLES.map((s) => ({ o, n, s, name: `${n === 1 ? 'solo' : 'four'} ${s}, ${o}`, runs: load('base', o, n, s) }))))
const perDay = (r, key, year) => {
  const seasons = r.energyYear.slice(year * 4, year * 4 + 4)
  return seasons.reduce((n, x) => n + (x[key] ?? 0), 0) / 28
}
const spare = (x) => ((x.spareClear ?? 0) + (x.fish ?? 0)) / Math.max(1, sum(x))
const costIn = (r, year) => sum(r.costs[year])
const incomeIn = (r, year) => sum(r.income[year])
const RUNNING = ['seeds', 'feed']
const profitIn = (r, year) => incomeIn(r, year) - RUNNING.reduce((n, c) => n + (r.costs[year]?.[c] ?? 0), 0)

function baseTables() {
  table('Gold in hand at the end of each season, mean', ['Farm', ...[1, 2, 3].flatMap((y) => SEASONS.map((s) => `Y${y} ${s}`))], FARMS.map((f) => [f.name, ...f.runs[0].seasons.map((_, i) => k(mean(f.runs.map((r) => r.seasons[i].gold))))]))
  table('Net income a year (all income less seeds and feed, before purchases), mean and spread', ['Farm', 'Year 1', 'Year 2', 'Year 3', 'Y3 / Y1', 'Gold in hand, end Y1', 'end Y3'], FARMS.map((f) => [f.name, ...[0, 1, 2].map((y) => spread(f.runs.map((r) => profitIn(r, y)))), (mean(f.runs.map((r) => profitIn(r, 2))) / mean(f.runs.map((r) => profitIn(r, 0)))).toFixed(1), spread(f.runs.map((r) => r.seasons[3].gold)), spread(f.runs.map((r) => r.finalGold))]))
  const cats = ['crops', 'orders', 'pantry', 'animals', 'orchard', 'fish', 'wild', 'paidBack']
  table('Share of income by source, year 1 / 2 / 3', ['Farm', ...cats], FARMS.map((f) => [f.name, ...cats.map((c) => [0, 1, 2].map((y) => Math.round((100 * mean(f.runs.map((r) => r.income[y][c] ?? 0))) / mean(f.runs.map((r) => incomeIn(r, y))))).join('/'))]))
  // A processed item counts for the job that made the raw one; the machine gets only what it added.
  const made = (r, y, c) => (r.income[y][c] ?? 0) + (r.viaMachine[y]?.[c] ?? 0)
  const JOBS = {
    'crops and orders': { gold: (r, y) => made(r, y, 'crops') + made(r, y, 'wild') + (r.income[y].orders ?? 0) + (r.income[y].paidBack ?? 0) - (r.costs[y].seeds ?? 0), jobs: ['water', 'plant', 'harvest', 'channels'] },
    animals: { gold: (r, y) => made(r, y, 'animals') - (r.costs[y].feed ?? 0), jobs: ['animals'] },
    orchard: { gold: (r, y) => made(r, y, 'orchard'), jobs: ['orchard'] },
    fishing: { gold: (r, y) => made(r, y, 'fish'), jobs: ['fish'] },
    machines: { gold: (r, y) => r.added[y] ?? 0, jobs: ['machines'] },
  }
  const over = (f, y, job, table_, unit) => {
    const spent = mean(f.runs.map((r) => (table_ === 'ms' ? job.jobs.reduce((n, j) => n + (r.msYear[y]?.[j] ?? 0), 0) / unit : job.jobs.reduce((n, j) => n + perDay(r, j, y), 0) * 28)))
    return spent < 0.05 ? '-' : k(mean(f.runs.map((r) => job.gold(r, y))) / spent)
  }
  table('Share of net income by the job that made it, year 1 / 2 / 3', ['Farm', ...Object.keys(JOBS)], FARMS.map((f) => [f.name, ...Object.values(JOBS).map((job) => [0, 1, 2].map((y) => Math.round((100 * mean(f.runs.map((r) => job.gold(r, y)))) / mean(f.runs.map((r) => profitIn(r, y))))).join('/'))]))
  table('Gold per energy as played, year 1 / 2 / 3', ['Farm', ...Object.keys(JOBS)], FARMS.map((f) => [f.name, ...Object.values(JOBS).map((job) => [0, 1, 2].map((y) => over(f, y, job, 'energy')).join(' / '))]))
  table('Gold per real minute of work as played, year 1 / 2 / 3', ['Farm', ...Object.keys(JOBS)], FARMS.map((f) => [f.name, ...Object.values(JOBS).map((job) => [0, 1, 2].map((y) => over(f, y, job, 'ms', 60000)).join(' / '))]))
  const MACHINES = ['pulpPress', 'sunRack', 'paddleChurn', 'emberBox']
  table('Machines: value added for each machine and day it stood on the farm', ['Farm', 'Machines at the end', 'Gold a machine and day', 'Mean price (1,125) paid back after days'], FARMS.map((f) => {
    const placed = f.runs.map((r) => MACHINES.flatMap((m) => r.bought[m] ?? []))
    const rate = mean(f.runs.map((r) => sum(r.added))) / mean(placed.map((days) => days.reduce((n, d) => n + 85 - d, 0)))
    return [f.name, mean(placed.map((p) => p.length)).toFixed(1), rate.toFixed(0), (1125 / rate).toFixed(0)]
  }))
  table('Value the machines add (their income less what the raw item sells for), gold a year', ['Farm', 'Y1', 'Y2', 'Y3', 'share of net income Y3'], FARMS.map((f) => [f.name, ...[0, 1, 2].map((y) => k(mean(f.runs.map((r) => r.added[y] ?? 0)))), percent(mean(f.runs.map((r) => (r.added[2] ?? 0) / profitIn(r, 2))))]))
  table('Energy: share of all energy spent on filler (fishing, and clearing nobody needed), by season', ['Farm', ...[1, 2, 3].flatMap((y) => SEASONS.map((s) => `Y${y} ${s}`))], FARMS.map((f) => [f.name, ...Array.from({ length: 12 }, (_, i) => percent(mean(f.runs.map((r) => spare(r.energyYear[i])))))]))
  const jobs = ['water', 'plant', 'harvest', 'channels', 'materials', 'build', 'animals', 'orchard', 'machines', 'fish', 'spareClear']
  table('Energy by job, points a day for the whole farm, year 1 / 2 / 3', ['Farm', ...jobs], FARMS.map((f) => [f.name, ...jobs.map((j) => [0, 1, 2].map((y) => Math.round(mean(f.runs.map((r) => perDay(r, j, y))))).join('/'))]))
  table('The day: energy left at bedtime, real minutes of work per farmer, day length used', ['Farm', 'days ending under 20 % energy', 'work minutes a day (of 8)', 'bedtime, minutes'], FARMS.map((f) => [f.name, percent(mean(f.runs.flatMap((r) => r.days.map((d) => (d.left < 0.2 ? 1 : 0))))), (mean(f.runs.map((r) => sum(r.msBy) / 60000 / r.days.length)) / f.n).toFixed(1), mean(f.runs.flatMap((r) => r.days.map((d) => d.minutes))).toFixed(1)]))
  const ids = [...new Set(FARMS.flatMap((f) => f.runs.flatMap((r) => Object.keys(r.bought))))]
  for (const n of [1, 4]) {
    const farms = FARMS.filter((f) => f.o === 'light' && f.n === n)
    table(`First bought, day (28 days a year), ${n} player(s), light: median (earliest to latest)`, ['Purchase', ...farms.flatMap((f) => [`${f.s}: gold in hand covers it`, `${f.s}: bought`])], ids.map((id) => [id, ...farms.flatMap((f) => [id === 'channel' || !f.runs[0].list.includes(id) ? '-' : when(f.runs.map((r) => r.affordable[id])), id !== 'channel' && !f.runs[0].list.includes(id) ? 'not on its list' : when(f.runs.map((r) => r.bought[id]?.[0]))])]))
  }
  table('Everything on the list is owned, day', ['Farm', 'Day'], FARMS.map((f) => [f.name, when(f.runs.map((r) => r.ownedDay))]))
  table('XP a day by line before the cap, year 1 / 2 / 3', ['Farm', ...LINES, 'slowest / fastest line in year 1', 'over 3 years'], FARMS.map((f) => {
    const xp = LINES.map((l) => [0, 1, 2].map((y) => mean(f.runs.map((r) => (r.rawXp[y][l] ?? 0) / 28))))
    const ratio = (list) => percent(Math.min(...list) / Math.max(...list))
    return [f.name, ...xp.map((x) => x.map(Math.round).join('/')), ratio(xp.map((x) => x[0])), ratio(xp.map((x) => mean(x)))]
  }))
  table('Deliver orders done, by crop and board season', ['Farm', ...DELIVER.map((d) => d.join(' '))], FARMS.filter((f) => f.o === 'light').map((f) => [f.name, ...DELIVER.map(([s, c]) => {
    const all = f.runs.flatMap((r) => r.orders.filter((o) => o.season === s).flatMap((o) => o.crops.flatMap((crop, i) => (crop === c ? [o.done.includes(`deliver${i}`) ? 1 : 0] : []))))
    return percent(mean(all))
  })]))
  table('Day of each skill level, median', ['Farm', ...LINES.map((l) => `${l} 1 / 2 / 3 / 4 / 5`), 'all 20 levels'], FARMS.map((f) => [f.name, ...LINES.map((l) => [1, 2, 3, 4, 5].map((v) => when(f.runs.map((r) => r.skillDay[`${l}${v}`])).split(' ')[0]).join(' / ')), when(f.runs.map((r) => (Object.keys(r.skillDay).length === 20 ? Math.max(...Object.values(r.skillDay)) : null)))]))
  const kinds = ['deliver0', 'deliver1', 'deliver2', 'harvest', 'bigDay', 'tend', 'collect', 'catch', 'make']
  const share = (f, pick, kind) => {
    const boards = f.runs.flatMap((r) => r.orders.filter(pick).filter((o) => o.board.includes(kind)))
    return boards.length === 0 ? '-' : percent(boards.filter((o) => o.done.includes(kind)).length / boards.length)
  }
  table('Season orders done, by kind, all years', ['Farm', ...kinds], FARMS.map((f) => [f.name, ...kinds.map((kind) => share(f, () => true, kind))]))
  table('Season orders done of those on the board, by season', ['Farm', ...[1, 2, 3].flatMap((y) => SEASONS.map((s) => `Y${y} ${s}`))], FARMS.map((f) => [f.name, ...Array.from({ length: 12 }, (_, i) => `${mean(f.runs.map((r) => r.orders[i].done.length)).toFixed(1)}/${mean(f.runs.map((r) => r.orders[i].board.length)).toFixed(1)}`)]))
  const goals = [...new Set(FARMS.flatMap((f) => f.runs.flatMap((r) => r.goalsSet.map((g) => g.kind))))].sort()
  table('Year goals done, by kind (done / times on the board)', ['Goal', ...FARMS.filter((f) => f.o === 'light').map((f) => f.name)], goals.map((g) => [g, ...FARMS.filter((f) => f.o === 'light').map((f) => {
    const set = f.runs.flatMap((r) => r.goalsSet.filter((x) => x.kind === g)).length
    return set === 0 ? '-' : `${percent(f.runs.flatMap((r) => r.goals.filter((x) => x.kind === g)).length / set)} of ${set}`
  })]))
  table('What a year really gives: `earned` (goal 4) and rare or better items shipped (goal 2, without deliveries)', ['Farm', 'earned Y1', 'Y2', 'Y3', 'rare items Y1', 'Y2', 'Y3'], FARMS.map((f) => [f.name, ...[0, 1, 2].map((y) => spread(f.runs.map((r) => r.earned[y]))), ...[0, 1, 2].map((y) => spread(f.runs.map((r) => r.fine[y] ?? 0)))]))
  table('Stamps earned, year 1 / 2 / 3', ['Farm', 'Y1', 'Y2', 'Y3', 'total'], FARMS.map((f) => [f.name, ...[1, 2, 3].map((y) => spread(f.runs.map((r) => r.goals.filter((g) => g.year === y).length), (x) => x.toFixed(1))), spread(f.runs.map((r) => r.stamps), (x) => x.toFixed(1))]))
  table('Materials gathered in 3 years, and days on which the gold for a purchase was there but the material was not', ['Farm', 'wood', 'stone', 'fibre', 'days short: wood / stone / fibre', 'home field clear, day', 'seed mounds found'], FARMS.map((f) => [f.name, ...['wood', 'stone', 'fibre'].map((m) => spread(f.runs.map((r) => r.gathered[m]))), ['wood', 'stone', 'fibre'].map((m) => Math.round(mean(f.runs.map((r) => r.shortOf[m] ?? 0)))).join(' / '), when(f.runs.map((r) => r.homeClearDay)), spread(f.runs.map((r) => r.caches))]))
  table('Best and worst seed', ['Farm', 'Net income Y1: best', 'worst', 'Gold end Y3: best', 'worst', 'wet days and Y1 net income, correlation', 'orders gold and Y1 net income, correlation'], FARMS.map((f) => {
    const best = (value) => f.runs.reduce((a, b) => (value(b) > value(a) ? b : a))
    const show = (r, v) => `seed ${r.seed}: ${k(v)}`
    const [y1, end] = [(r) => profitIn(r, 0), (r) => r.finalGold]
    return [f.name, show(best(y1), y1(best(y1))), show(best((r) => -y1(r)), y1(best((r) => -y1(r)))), show(best(end), end(best(end))), show(best((r) => -end(r)), end(best((r) => -end(r)))), correlation(f.runs.map((r) => r.wetY1), f.runs.map(y1)), correlation(f.runs.map((r) => r.income[0].orders ?? 0), f.runs.map(y1))]
  }))
  const measured = {
    'net income, year 1': (r) => profitIn(r, 0),
    'gold at the end of year 3': (r) => r.finalGold,
    'filler energy, year 1, %': (r) => 100 * mean(r.energyYear.slice(0, 4).map(spare)),
    'XP of all lines, 3 years': (r) => sum(r.rawXp.reduce((all, y) => ({ ...all, ...Object.fromEntries(LINES.map((l) => [l, (all[l] ?? 0) + (y[l] ?? 0)])) }), {})),
    'machines add, 3 years': (r) => sum(r.added),
    'orchard gold, 3 years': (r) => [0, 1, 2].reduce((n, y) => n + made(r, y, 'orchard'), 0),
    'animals net, 3 years': (r) => [0, 1, 2].reduce((n, y) => n + JOBS.animals.gold(r, y), 0),
    'season orders done, 3 years': (r) => r.orders.reduce((n, o) => n + o.done.length, 0),
    stamps: (r) => r.stamps,
    'wood gathered': (r) => r.gathered.wood,
  }
  for (const f of FARMS.filter((x) => x.s === 'careful' && x.o === 'light')) {
    table(`Seed by seed: ${f.name}`, ['Measure', 'Lowest', 'Highest', 'Mean', 'Highest / lowest'], Object.entries(measured).map(([name, value]) => {
      const by = [...f.runs].sort((a, b) => value(a) - value(b))
      const [low, high] = [by[0], by.at(-1)]
      return [name, `seed ${low.seed}: ${k(value(low))}`, `seed ${high.seed}: ${k(value(high))}`, k(mean(f.runs.map(value))), (value(high) / value(low)).toFixed(1)]
    }))
  }
}
function correlation(a, b) {
  const [ma, mb] = [mean(a), mean(b)]
  const top = a.reduce((n, x, i) => n + (x - ma) * (b[i] - mb), 0)
  return (top / Math.sqrt(a.reduce((n, x) => n + (x - ma) ** 2, 0) * b.reduce((n, x) => n + (x - mb) ** 2, 0))).toFixed(2)
}

/** Every option beside the shipped numbers, on `light`, for the careful and the greedy player. */
function optionTables() {
  const measures = (runs) => [
    k(mean(runs.map((r) => profitIn(r, 0)))), k(mean(runs.map((r) => profitIn(r, 1)))), k(mean(runs.map((r) => profitIn(r, 2)))),
    when(runs.map((r) => r.ownedDay)).split(' (')[0],
    percent(mean(runs.map((r) => mean(r.energyYear.slice(0, 4).map(spare))))), percent(mean(runs.map((r) => mean(r.energyYear.slice(8, 12).map(spare))))),
    when(runs.map((r) => (Object.keys(r.skillDay).length === 20 ? Math.max(...Object.values(r.skillDay)) : null))).split(' (')[0],
    when(runs.map((r) => (LINES.some((l) => r.skillDay[`${l}5`]) ? Math.min(...LINES.map((l) => r.skillDay[`${l}5`] ?? Infinity)) : null))).split(' (')[0],
    ...[0, 2].map((y) => `${mean(runs.map((r) => mean(r.orders.slice(y * 4, y * 4 + 4).map((o) => o.done.length / o.board.length)))).toFixed(2)}`),
    [1, 2, 3].map((y) => mean(runs.map((r) => r.goals.filter((g) => g.year === y).length)).toFixed(1)).join('/'),
    k(mean(runs.map((r) => r.added[2] ?? 0))),
    Math.round(mean(runs.map((r) => r.shortOf.wood ?? 0))),
  ]
  const head = ['Option', 'Net Y1', 'Net Y2', 'Net Y3', 'all owned', 'filler energy Y1', 'filler Y3', 'all skills', 'first level 5', 'orders done Y1', 'orders done Y3', 'stamps Y1/2/3', 'machines add Y3', 'days short of wood']
  for (const n of [1, 4]) for (const s of ['careful', 'greedy']) {
    const rows = [{ id: 'base', sets: [] }, ...OPTIONS].map((o) => ({ o, runs: load(o.id, 'light', n, s) })).filter(({ runs }) => runs !== null)
    table(`${n === 1 ? 'Solo' : 'Four players'}, ${s}, light`, head, rows.map(({ o, runs }) => [o.id === 'base' ? '**as shipped**' : o.id, ...measures(runs)]))
  }
}

if (process.argv[2] === 'options') optionTables()
else baseTables()
