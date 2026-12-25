// Words and numbers for crop rarity (specs/farm/almanac.md rules 15.11 to 15.13). Pure. The word always comes with the
// marker's pips, so colour is never the only sign.
import {
  ITEM_NAMES,
  MAX_LUCK,
  RARITIES,
  RARITY_PER_MILLE,
  RARITY_PRICE_PERCENT,
  RARITY_YIELD,
  bestRipe,
  LOG_CATEGORIES,
  rarityAt,
  rareExtra,
  settingsLuck,
} from '../../engine/index.ts'
import type { CollectedEvent, FarmState, HarvestedEvent, ItemId, Rarity, ReeledEvent, WorldSettings } from '../../engine/index.ts'

const PER_MILLE = 1000
const PER_MILLE_PER_PERCENT = 10
/** Rule 15.12: a toast for everyone from this rarity up. */
const TOAST_FROM: Rarity = 'epic'

/** "Epic": the capitalised word of a rarity. */
export function rarityWord(rarity: Rarity): string {
  return rarity.charAt(0).toUpperCase() + rarity.slice(1)
}

/** "Epic Dewbulb"; a common stack keeps its plain name (rule 15.11). */
export function stackName(item: ItemId, rarity: Rarity): string {
  return rarity === 'common' ? ITEM_NAMES[item] : `${rarityWord(rarity)} ${ITEM_NAMES[item]}`
}

/** The atlas frame of the marker, or null for common. */
export function rarityFrame(rarity: Rarity): string | null {
  return rarity === 'common' ? null : `rarity.${rarity}`
}

/** "an epic Dewbulb", "a mythic Dewbulb", "a Dewbulb" for common. */
export function withArticle(item: ItemId, rarity: Rarity): string {
  const text = rarity === 'common' ? ITEM_NAMES[item] : `${rarity} ${ITEM_NAMES[item]}`
  return `${/^[aeiou]/i.test(text) ? 'an' : 'a'} ${text}`
}

/** Rule 15.12: "A legendary Dewbulb is ripe." Names what stands ripe now, not what ripened last night. Null when there is none. */
export function ripeNote(state: FarmState): string | null {
  const best = bestRipe(state)
  if (best === null) return null
  const text = `${withArticle(best.crop, best.rarity)} is ripe.`
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Rule 15.12: "Ada harvested a mythic Dewbulb." for epic or better; null otherwise. */
export function harvestToast(event: Pick<HarvestedEvent, 'crop' | 'rarity'>, name: string): string | null {
  return rareToast(event.rarity, `${name} harvested`, event.crop)
}

/** The same for an animal product or a fruit (stock.md rule 15.7). */
export function collectToast(event: Pick<CollectedEvent, 'item' | 'rarity'>, name: string): string | null {
  return rareToast(event.rarity, `${name} collected`, event.item)
}

/** The same for a fish, for the others on the farm; null too when it got away (pantry.md rule 7.4). */
export function catchToast(event: Pick<ReeledEvent, 'fish' | 'rarity'>, name: string): string | null {
  return event.fish === null ? null : rareToast(event.rarity, `${name} caught`, event.fish)
}

function rareToast(rarity: Rarity = 'common', who: string, item: ItemId): string | null {
  if (RARITIES.indexOf(rarity) < RARITIES.indexOf(TOAST_FROM)) return null
  return `${who} ${withArticle(item, rarity)}.`
}

/** "with 1 epic, 2 rare" for what one Deliver takes above common, rarest first; "" when all are common. */
export function aboveCommonText(stacks: readonly { count: number; rarity: Rarity }[]): string {
  const parts = RARITIES.slice(1)
    .reverse()
    .flatMap((rarity) => {
      const count = stacks.reduce((n, s) => (s.rarity === rarity ? n + s.count : n), 0)
      return count > 0 ? [`${count} ${rarity}`] : []
    })
  return parts.length === 0 ? '' : `with ${parts.join(', ')}`
}

export interface RarityRow {
  rarity: Rarity
  word: string
  /** "78 %", "4.5 %". */ chance: string
  /** Items from one harvest. */ items: number
  /** "150 %" of the common price. */ price: string
}

/** Rule 15.13: the table with this farm's own chances; null when the farm has no rarity (rule 15.9). */
export function rarityTable(settings: Pick<WorldSettings, 'rarity'>): RarityRow[] | null {
  const luck = Math.min(settingsLuck(settings), MAX_LUCK)
  if (luck === 0) return null
  const perMille = (rarity: Rarity): number => (rarity === 'common' ? 0 : RARITY_PER_MILLE[rarity] * luck)
  const common = PER_MILLE - RARITIES.reduce((sum, rarity) => sum + perMille(rarity), 0)
  return RARITIES.map((rarity) => ({
    rarity,
    word: rarityWord(rarity),
    chance: `${(rarity === 'common' ? common : perMille(rarity)) / PER_MILLE_PER_PERCENT} %`,
    items: RARITY_YIELD[rarity],
    price: `${RARITY_PRICE_PERCENT[rarity]} %`,
  }))
}

/** Ledger.md rule 8.8: one line for each kind of product that rolls with a skill's `rare` perks here; the table has the chances without them. */
export function skillRarityLines(farm: Pick<FarmState, 'settings' | 'skills'>): string[] {
  const luck = settingsLuck(farm.settings)
  if (luck === 0) return []
  return LOG_CATEGORIES.flatMap(({ title, line }) => {
    const extra = line === null ? 0 : rareExtra(farm, line)
    if (line === null || extra === 0) return []
    // Counted with the engine's own roll, so its limits hold here too.
    const draws = Array.from({ length: PER_MILLE }, (_, r) => rarityAt(r, luck, extra))
    const percent = (rarity: Rarity): string => `${draws.filter((drawn) => drawn === rarity).length / PER_MILLE_PER_PERCENT} %`
    return [`${title}: rare ${percent('rare')} and common ${percent('common')}, with the ${line} skill.`]
  })
}
