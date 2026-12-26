// Plays the bots of farm-econ-bot.mjs over 20 seeds and writes one JSON file per farm type, for specs/farm/balance-report.md.
// Run: node playtest/farm-econ-run.mjs                    every farm type at the shipped numbers (about 1 minute on 4 cores)
//      node playtest/farm-econ-run.mjs options            every option of the report (farm-econ-options.mjs)
//      node playtest/farm-econ-run.mjs try NAME=VALUE ... one set of overrides of your own
// Then: node playtest/farm-econ-report.mjs [options]      the tables. Everything is seeded, so a second run gives the same files.
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { fileURLToPath } from 'node:url'
import { playFarm } from './farm-econ-bot.mjs'
import { loadEngine } from './farm-econ-engine.mjs'
import { OPTIONS } from './farm-econ-options.mjs'

export const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1)
export const OUT = fileURLToPath(new URL('./out/farm-econ/', import.meta.url))
const STYLES = ['casual', 'careful', 'greedy']

/** One child process: one set of overrides, one farm type, all seeds. */
async function child({ file, sets, players, style, overgrowth }) {
  const e = await loadEngine(sets)
  writeFileSync(file, JSON.stringify(SEEDS.map((seed) => playFarm(e, { seed, players, style, overgrowth }))))
}

function runAll(jobs) {
  const queue = [...jobs]
  const worker = async () => {
    for (let job = queue.shift(); job !== undefined; job = queue.shift()) {
      const code = await new Promise((done) => {
        spawn(process.execPath, [fileURLToPath(import.meta.url), '--child', JSON.stringify(job)], { stdio: 'inherit' }).on('exit', done)
      })
      if (code !== 0) throw new Error(`failed: ${JSON.stringify(job)}`)
    }
  }
  return Promise.all(Array.from({ length: availableParallelism() }, worker))
}

const farm = (name, sets, players, style, overgrowth) => ({ file: `${OUT}${name}-${overgrowth}-${players}-${style}.json`, sets, players, style, overgrowth })

if (process.argv[2] === '--child') await child(JSON.parse(process.argv[3]))
else if (import.meta.filename === process.argv[1]) {
  mkdirSync(OUT, { recursive: true })
  const [mode, ...sets] = process.argv.slice(2)
  const optionFarms = (name, list) => [1, 4].flatMap((players) => ['careful', 'greedy'].map((style) => farm(name, list, players, style, 'light')))
  if (mode === 'options') await runAll(OPTIONS.filter((o) => sets.length === 0 || sets.includes(o.id)).flatMap((o) => optionFarms(o.id, o.sets).filter((f) => f.players >= (o.players ?? 1))))
  else if (mode === 'try') await runAll(optionFarms('try', sets))
  else await runAll(['light', 'wild'].flatMap((overgrowth) => [1, 4].flatMap((players) => STYLES.map((style) => farm('base', [], players, style, overgrowth)))))
}
