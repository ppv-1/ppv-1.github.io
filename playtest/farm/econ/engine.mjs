// Loads the farm engine into Node with some constants overridden in memory (specs/farm/balance-report.md). The source files are never changed.
// Override forms: 'ENERGY_WATER=1' (a whole constant, one line in constants.ts) and 'SPECIES.quibbin.price=100' (one entry of a table).
// One process holds one engine, so every option runs in a process of its own (farm/econ/run.mjs).
import { registerHooks } from 'node:module'

const ENGINE = new URL('../../../src/farm/engine/', import.meta.url)

/** The text of constants.ts with the overrides in it. Throws when a name is not there, so a typing error cannot pass as "no effect". */
export function override(source, sets) {
  let text = source
  for (const set of sets) {
    const [, path, value] = /^([\w.[\]]+)=(.+)$/.exec(set) ?? []
    if (path === undefined) throw new Error(`not an override: ${set}`)
    const name = path.split(/[.[]/)[0]
    const line = new RegExp(`^(export const ${name}\\b[^=\\n]*= ).*[^[{(]$`, 'm')
    if (!new RegExp(`^export const ${name}\\b`, 'm').test(text)) throw new Error(`no constant ${name}`)
    if (path === name && !line.test(text)) throw new Error(`${name} is a table: override its entries`)
    if (path === name) text = text.replace(line, (_, start) => start + value)
    // Runs before any other module reads the table, because they all import this one.
    else text += `\nif (${path} === undefined) throw new Error('no entry ${path}')\n;(${path} as unknown) = ${value}\n`
  }
  return text
}

export async function loadEngine(sets = []) {
  registerHooks({
    load(url, context, nextLoad) {
      const loaded = nextLoad(url, context)
      return url === new URL('constants.ts', ENGINE).href ? { ...loaded, source: override(String(loaded.source), sets) } : loaded
    },
  })
  const load = (file) => import(new URL(file, ENGINE).href)
  const [index, common, map, objects, caches, rarity, skills, upgrades] = await Promise.all(['index.ts', 'common.ts', 'map.ts', 'objects.ts', 'caches.ts', 'rarity.ts', 'skills.ts', 'upgrades.ts'].map(load))
  return { ...common, ...map, ...objects, ...caches, ...rarity, ...skills, ...upgrades, ...index }
}
