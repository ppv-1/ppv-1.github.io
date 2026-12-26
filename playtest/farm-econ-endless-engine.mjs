// Loads the farm engine and the bots of farm-econ-bot.mjs with an endless upgrade patched into them in memory, for specs/farm/endless.md.
// The source files are never changed. One process holds one engine (as farm-econ-engine.mjs). A patch whose anchor text is gone throws.
import { registerHooks } from 'node:module'
import { loadEngine } from './farm-econ-engine.mjs'
import { OPTIONS } from './farm-econ-options.mjs'

/** The numbers decided on 2026-12-26 that are not in constants.ts of this branch yet. Drop them once they are. */
export const DECIDED = OPTIONS.find((o) => o.id === 'ALL').sets

/** Price of the level after `level`. */
export const LADDERS = {
  line500: (level) => 2000 + 500 * level,
  line1000: (level) => 3000 + 1000 * level,
  line2000: (level) => 3000 + 2000 * level,
  square: (level) => 3000 + 100 * level * level,
  grow8: (level) => Math.floor(3000 * 1.08 ** level),
  grow15: (level) => Math.floor(3000 * 1.15 ** level),
}
/** Effect in 1/10,000 after `level` levels: rises for ever, never reaches `cap`. */
export const effectOf = (cap, half) => (level) => Math.floor((cap * level) / (level + half))

/**
 * What the benefit is. `null` buys levels that do nothing: the control, with the same gold spent on the same terms.
 * luck: added to the luck factor of every rarity roll. sale: added to what the bin pays for anything above common.
 * damp: the chance that a watered plot is still wet next morning. tracks: luck again, but bought for field, stock or water in turn.
 */
export const DESIGNS = {
  none: null,
  luck: { kind: 'luck', effect: effectOf(5000, 25) },
  luckSmall: { kind: 'luck', effect: effectOf(2500, 25) },
  sale: { kind: 'sale', effect: effectOf(3000, 25) },
  damp: { kind: 'damp', effect: effectOf(4000, 25) },
  tracks: { kind: 'tracks', effect: effectOf(5000, 8) },
}

function patch(text, pairs, file) {
  let out = text
  for (const [from, to] of pairs) {
    if (out.split(from).length !== 2) throw new Error(`${file}: the anchor is not there once: ${from}`)
    out = out.replace(from, () => to)
  }
  return out
}

const G = 'globalThis.endless'
const PATCHES = {
  // `extra` becomes [extra, glow] and `r` gets a fraction from a second draw of the same private stream, so old vectors stand.
  'src/farm/engine/rarity.ts': [
    ['luck: number, extra = 0): Rarity {\n  const factor = Math.min(luck, MAX_LUCK)', 'luck: number, both: any = 0): Rarity {\n  const [extra, glow] = Array.isArray(both) ? both : [both, 0]\n  const factor = luck === 0 ? 0 : Math.min(luck + glow / 10000, MAX_LUCK)'],
    ['tileIndex: number, luck: number, extra = 0)', 'tileIndex: number, luck: number, extra: any = 0)'],
    ['  return rarityAt(nextInt(stream(seed, dayIndex * MAP_W * MAP_H + tileIndex, RARITY_SALT), PER_MILLE), luck, extra)', '  const rng = stream(seed, dayIndex * MAP_W * MAP_H + tileIndex, RARITY_SALT)\n  return rarityAt(nextInt(rng, PER_MILLE) + nextInt(rng, 10000) / 10000, luck, extra)'],
  ],
  'src/farm/engine/fishing.ts': [['rarityAt(nextInt(rng, PER_MILLE), ', 'rarityAt(nextInt(rng, PER_MILLE) + nextInt(rng, 10000) / 10000, ']],
  'src/farm/engine/skills.ts': [
    ["line: SkillLine): number {\n  return SKILL_RARE_PER_MILLE * perkCount(state, 'rare', line)", `line: SkillLine): any {\n  return [SKILL_RARE_PER_MILLE * perkCount(state, 'rare', line), ${G}.glow(state, line)]`],
  ],
  'src/farm/engine/day-end.ts': [
    ['const gold = entry.count * (sellPrice(entry.item, rarityOf(entry)) ?? 0)', `const gold = Math.floor((entry.count * (sellPrice(entry.item, rarityOf(entry)) ?? 0) * (rarityOf(entry) === 'common' ? 10000 : 10000 + ${G}.sale(state))) / 10000)`],
    ['for (const { plot } of plots) plot.watered = false', `for (const { index, plot } of plots) plot.watered = plot.watered && ${G}.damp(state, index)`],
  ],
  'playtest/farm-econ-bot.mjs': [
    ['    if (wants.length === 0) out.ownedDay ??= day\n', "    if (wants.length === 0) out.ownedDay ??= day\n    globalThis.endless.buy({ s, out, day, style, reserve: S.reserveEach * players, listed: wants.reduce((n, w) => n + priceOf(w), 0), spend })\n"],
    ['    lacking = {}\n    for (const w of [...new Map(', '    lacking = {}\n    if (globalThis.endless.savesFor(s, day)) return globalThis.endless.buy({ s, out, day, style, reserve: S.reserveEach * players, listed: 0, spend })\n    for (const w of [...new Map('],
    ['  out.finalGold = s.gold\n', '  out.finalGold = s.gold\n  out.log = e.logProgress(s)\n  out.levels = s.endless ?? 0\n'],
    ['    if (s.day === 1 && s.season === \'spring\') {\n', "    if (s.day === 1 && s.season === 'spring') {\n      if (s.year > 1) (out.logs ??= []).push(e.logProgress(s).entries)\n"],
  ],
}

/** `early`: no such gate, and a newcomer who saves up for level 1 from day 8 on and buys nothing else until it is there. */
export async function loadEndless({ design, ladder, early = false }) {
  const d = DESIGNS[design]
  const price = ladder === null ? null : LADDERS[ladder]
  const LINES = ['field', 'stock', 'water']
  const at = (state, kind) => (d?.kind === kind ? d.effect(state.endless ?? 0) : 0)
  const e = {}
  globalThis.endless = {
    glow: (state, line) => (d?.kind === 'tracks' ? d.effect(Math.floor(((state.endless ?? 0) + 2 - LINES.indexOf(line)) / 3)) : at(state, 'luck')),
    sale: (state) => at(state, 'sale'),
    damp: (state, tile) => at(state, 'damp') > 0 && e.draw(state, tile) < at(state, 'damp'),
    savesFor: (state, day) => early && day >= 8 && (state.endless ?? 0) === 0,
    buy({ s, out, day, style, reserve, listed, spend }) {
      out.endless ??= []
      // endless.md rule 2: it is not sold before every tool is at its last level.
      if (price === null || (!early && e.UPGRADE_LINES.some((line) => s.upgrades[line] < e.MAX_UPGRADE_LEVEL))) return
      // Never ahead of the shopping list: the gold for all of it stays in hand. The casual player buys one level a day.
      for (let n = 0; n < (style === 'casual' ? 1 : 999); n += 1) {
        const level = s.endless ?? 0
        if (s.gold - price(level) < reserve + listed) return
        s.gold -= price(level)
        s.endless = level + 1
        spend('endless', price(level))
        out.endless.push({ day, price: price(level) })
      }
    },
  }
  registerHooks({
    load(url, context, nextLoad) {
      const loaded = nextLoad(url, context)
      const file = Object.keys(PATCHES).find((name) => url.endsWith(`/${name}`))
      return file === undefined ? loaded : { ...loaded, source: patch(String(loaded.source), PATCHES[file], file) }
    },
  })
  Object.assign(e, await loadEngine(DECIDED))
  const [{ stream }, { nextInt }] = await Promise.all(['stream.ts', 'rng.ts'].map((f) => import(new URL(`../src/farm/engine/${f}`, import.meta.url).href)))
  e.draw = (state, tile) => nextInt(stream(state.seed, e.dayIndexOf(state, state.settings) * e.MAP_W * e.MAP_H + tile, 0x44414d50), 10000)
  const { playFarm } = await import('./farm-econ-bot.mjs')
  return { e, playFarm }
}
