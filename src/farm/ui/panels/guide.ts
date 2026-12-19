// The "How to play" sheet's text (specs/farm/ui.md rule 17.1). Pure. Every number comes from the engine constants and
// every key name from DEFAULT_BINDINGS, so the sheet cannot drift from the rules.
import {
  CROPS,
  DAYS_PER_SEASON,
  DAY_LENGTH_MINUTES,
  DAY_START_MINUTE,
  ENERGY_HARVEST,
  ENERGY_HOE,
  ENERGY_PLANT,
  ENERGY_WATER,
  ITEM_NAMES,
  MAX_ENERGY,
  MS_PER_DAY,
  ORDERS_PER_SEASON,
  PASS_OUT_ENERGY,
  REWARD_LARGE_PERCENT,
  REWARD_SMALL_PERCENT,
  SHOP_CROP_IDS,
  SEASONS,
  SHOP_CLOSE_MINUTE,
  SHOP_OPEN_MINUTE,
} from '../../engine/index.ts'
import type { CropId } from '../../engine/index.ts'
import { DEFAULT_BINDINGS, keyLabel } from '../input/bindings.ts'
import { hhmm, seasonsText } from './rows.ts'

const MS_PER_REAL_MINUTE = 60000
const USE_KEY = keyLabel(DEFAULT_BINDINGS.use[0] ?? '')
const INTERACT_KEY = keyLabel(DEFAULT_BINDINGS.interact[0] ?? '')
const BAG_KEY = keyLabel(DEFAULT_BINDINGS.inventory[0] ?? '')

export interface GuideSection {
  title: string
  text: string[]
  /** An ordered list, or []. */ steps: string[]
}

export interface GuideCropRow {
  item: CropId
  name: string
  seasons: string
  seedPrice: number
  ripeIn: string
  regrows: string
  sellPrice: number
}

export function guideSections(): GuideSection[] {
  const seasons = SEASONS.join(', ').replace(/, (\w+)$/, ', then $1')
  return [
    {
      title: 'Goal',
      text: ['Grow crops and ship them for gold. There is no end and no score: the farm goes on season after season, at your own pace.'],
      steps: [],
    },
    {
      title: 'The daily loop',
      text: [`Use the item in hand: ${USE_KEY} or left click. Harvest, open the shop or the bin, or sleep: ${INTERACT_KEY} or right click. Bag: ${BAG_KEY}.`, `Hold ${USE_KEY} or ${INTERACT_KEY} while you walk to keep working along a row.`],
      steps: [
        `Till bare ground with the ${ITEM_NAMES.hoe}.`,
        `Plant seeds on the tilled soil. The shop sells this season's seeds from ${hhmm(SHOP_OPEN_MINUTE)} to ${hhmm(SHOP_CLOSE_MINUTE)}.`,
        `Water each crop with the ${ITEM_NAMES.wateringCan}. A crop grows one day each night, but only if it was watered that day.`,
        'Harvest a ripe crop.',
        'Ship produce at the bin. The bin pays at the end of the day.',
      ],
    },
    {
      title: 'Energy',
      text: [
        `You wake with ${MAX_ENERGY} energy. Tilling costs ${ENERGY_HOE}, watering ${ENERGY_WATER}, planting ${ENERGY_PLANT} and harvesting ${ENERGY_HARVEST}. Walking, running, buying, shipping and sleeping cost nothing, so at 0 you can still finish the day.`,
      ],
      steps: [],
    },
    {
      title: 'Time and sleep',
      text: [
        `A day runs from ${hhmm(DAY_START_MINUTE)} to ${hhmm(DAY_START_MINUTE + DAY_LENGTH_MINUTES)} and lasts ${MS_PER_DAY / MS_PER_REAL_MINUTE} real minutes. Sleep at your front door with ${INTERACT_KEY} to end the day; in co-op the day ends when everyone is asleep. Still awake at ${hhmm(DAY_START_MINUTE + DAY_LENGTH_MINUTES)}, you pass out and start the next day with ${PASS_OUT_ENERGY} energy instead of ${MAX_ENERGY}.`,
      ],
      steps: [],
    },
    {
      title: 'Seasons',
      text: [
        `Each season lasts ${DAYS_PER_SEASON} days: ${seasons}. When a season ends, every crop that does not grow in the new season withers. A withered crop never grows again; clear it with the ${ITEM_NAMES.hoe}. A crop that is not watered only waits; it never dies.`,
      ],
      steps: [],
    },
    {
      title: 'Season orders',
      text: [
        `The board beside the shop holds ${ORDERS_PER_SEASON} orders each season. Read it with ${INTERACT_KEY}. Deliver crops there, all at once or in parts; harvests and your best shipping day count by themselves.`,
        `A finished order pays at once. Deliveries pay ${REWARD_SMALL_PERCENT} to ${REWARD_LARGE_PERCENT} percent of what the crops sell for. Finish all ${ORDERS_PER_SEASON} to earn the season's ribbon.`,
        'When the season ends, crops in unfinished orders are paid back at their normal price.',
      ],
      steps: [],
    },
    { title: 'Crops', text: ['Days count only the days a crop was watered. Prices are in gold.'], steps: [] },
  ]
}

export function guideCropRows(): GuideCropRow[] {
  return SHOP_CROP_IDS.map((id) => CROPS[id]).map((crop) => ({
    item: crop.id,
    name: crop.name,
    seasons: seasonsText(crop.seasons),
    seedPrice: crop.seedPrice ?? 0,
    ripeIn: `${crop.growthDays} days`,
    regrows: crop.regrowDays === null ? 'No' : `In ${crop.regrowDays} days`,
    sellPrice: crop.sellPrice,
  }))
}
