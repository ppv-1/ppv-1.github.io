// Plays the bots for five years with an endless upgrade (farm-econ-endless-engine.mjs) and prints the tables of specs/farm/endless.md.
// Run: node playtest/farm-econ-endless-run.mjs play NAME ...   one or more of RUNS; about 25 s each on 4 cores
//      node playtest/farm-econ-endless-run.mjs report NAME ... the tables, from the files that `play` wrote
// Everything is seeded: a second run writes the same files.
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { fileURLToPath } from 'node:url'
import { loadEndless } from './farm-econ-endless-engine.mjs'

const OUT = fileURLToPath(new URL('./out/farm-econ/', import.meta.url))
const YEARS = 5
const YEAR_DAYS = 28
const FARMS = [1, 4].flatMap((players) => ['casual', 'careful', 'greedy'].map((style) => ({ players, style })))
/** name: design, ladder. `x-` is the control of a ladder (levels are bought and do nothing); `off` has no endless upgrade at all. */
const RUNS = {
  off: { design: 'none', ladder: null },
  ...Object.fromEntries(['line500', 'line1000', 'line2000', 'square', 'grow8', 'grow15'].map((ladder) => [`x-${ladder}`, { design: 'none', ladder }])),
  ...Object.fromEntries(['luck', 'luckSmall', 'sale', 'damp', 'tracks'].map((design) => [design, { design, ladder: 'line1000' }])),
  early: { design: 'luck', ladder: 'line1000', early: true },
}
const fileOf = (name, { players, style }) => `${OUT}endless-${name}-${players}-${style}.json`

async function child({ name, farm }) {
  const { e, playFarm } = await loadEndless(RUNS[name])
  writeFileSync(fileOf(name, farm), JSON.stringify(Array.from({ length: 20 }, (_, i) => playFarm(e, { seed: i + 1, ...farm, years: YEARS }))))
}

async function play(names) {
  mkdirSync(OUT, { recursive: true })
  const queue = names.flatMap((name) => FARMS.map((farm) => ({ name, farm })))
  const worker = async () => {
    for (let job = queue.shift(); job !== undefined; job = queue.shift()) {
      const code = await new Promise((done) => spawn(process.execPath, [import.meta.filename, '--child', JSON.stringify(job)], { stdio: 'inherit' }).on('exit', done))
      if (code !== 0) throw new Error(`failed: ${JSON.stringify(job)}`)
    }
  }
  await Promise.all(Array.from({ length: availableParallelism() }, worker))
}

const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]
const years = Array.from({ length: YEARS }, (_, y) => y)
const k = (n) => (Math.abs(n) >= 9950 ? `${Math.round(n / 1000)}k` : `${Math.round(n)}`)
const net = (farm, y) => Object.values(farm.income[y] ?? {}).reduce((a, b) => a + b, 0) - (farm.costs[y]?.seeds ?? 0) - (farm.costs[y]?.feed ?? 0)
const levelsBy = (farm, y) => farm.endless.filter((b) => b.day <= (y + 1) * YEAR_DAYS).length
const read = (name, farm) => JSON.parse(readFileSync(fileOf(name, farm), 'utf8'))

/** Longest wait, in days, between two purchases (or a purchase and the end) from `from` on. */
function longestWait(farm, from) {
  const days = [from, ...farm.endless.map((b) => b.day).filter((d) => d > from), YEARS * YEAR_DAYS]
  return Math.max(...days.slice(1).map((d, i) => d - days[i]))
}

function report(names) {
  for (const name of names) {
    const { design, ladder } = RUNS[name]
    const control = design === 'none' ? null : `x-${ladder}`
    console.log(`\n### ${name}\n| Farm | All owned | First level | Gold in hand, end of year 1 to 5 | Level, year 1 to 5 | Net income, year 1 to 5 | Benefit alone, year 2 to 5 | Spent, of that earned back by the benefit | Longest wait from year 3 | Log entries, end of year 5 |\n|---|---|---|---|---|---|---|---|---|---|`)
    for (const farm of FARMS) {
      const runs = read(name, farm)
      const gold = years.map((y) => k(mean(runs.map((r) => r.days[(y + 1) * YEAR_DAYS - 1].gold))))
      const levels = years.map((y) => Math.round(mean(runs.map((r) => levelsBy(r, y)))))
      const income = years.map((y) => mean(runs.map((r) => net(r, y))))
      const base = control === null ? null : read(control, farm)
      const gain = base === null ? '' : years.slice(1).map((y) => `${((income[y] / mean(base.map((r) => net(r, y))) - 1) * 100).toFixed(1)}`).join(' / ') + ' %'
      const spent = mean(runs.map((r) => r.endless.reduce((n, b) => n + b.price, 0)))
      const back = base === null || spent === 0 ? '' : `, ${((years.reduce((n, y) => n + income[y] - mean(base.map((r) => net(r, y))), 0) / spent) * 100).toFixed(1)} %`
      const reached = runs.map((r) => r.levels)
      const first = runs.map((r) => r.endless[0]?.day ?? 999)
      console.log(`| ${farm.players === 1 ? 'Solo' : 'Four'} ${farm.style} | ${median(runs.map((r) => r.ownedDay ?? 999))} | ${median(first)} (${Math.min(...first)}) | ${gold.join(' / ')} | ${levels.join(' / ')} (${Math.min(...reached)} to ${Math.max(...reached)}) | ${income.map(k).join(' / ')} | ${gain} | ${k(spent)}${back} | ${median(runs.map((r) => longestWait(r, 2 * YEAR_DAYS)))} | ${Math.round(mean(runs.map((r) => r.log.entries)))} |`)
    }
  }
}

if (process.argv[2] === '--child') await child(JSON.parse(process.argv[3]))
else {
  const [mode, ...names] = process.argv.slice(2)
  const list = names.length > 0 ? names : ['off', 'x-line1000', 'luck']
  if (mode === 'play') await play(list)
  report(list)
}
