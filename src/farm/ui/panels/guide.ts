// The "How to play" sheet's text (specs/farm/ui.md rule 17.1). Pure. Every number comes from the engine constants or
// the farm's settings and every key name from DEFAULT_BINDINGS, so the sheet cannot drift from the rules.
import {
  BRIGHT_BONUS_PERCENT,
  CHANNEL_PRICE,
  ENERGY_CHANNEL,
  CROPS,
  DAY_LENGTH_MINUTES,
  DAY_START_MINUTE,
  ENERGY_HARVEST,
  ENERGY_HOE,
  ENERGY_PLANT,
  ENERGY_WATER,
  HARVEST_BONUS_PERCENT,
  ITEM_NAMES,
  ORDERS_PER_SEASON,
  PACK_PRICES,
  REWARD_LARGE_PERCENT,
  REWARD_SMALL_PERCENT,
  SHOP_CROP_IDS,
  SEASONS,
  SHOP_CLOSE_MINUTE,
  SHOP_OPEN_MINUTE,
  SLUICE_REACH,
  STORM_GROWTH_DAYS,
  UPGRADE_PRICES,
  settingsLuck,
} from '../../engine/index.ts'
import type { CropId, WorldSettings } from '../../engine/index.ts'
import { DEFAULT_BINDINGS, keyLabel } from '../input/bindings.ts'
import { hhmm, seasonsText } from './rows.ts'
import { PACK_BAG_SIZE, PACK_SIZES } from './packs.ts'
import { rarityTable } from './rarity-text.ts'
import { effectText, TOOL_LINES, UPGRADE_NAMES } from './upgrades.ts'

const USE_KEY = keyLabel(DEFAULT_BINDINGS.use[0] ?? '')
const INTERACT_KEY = keyLabel(DEFAULT_BINDINGS.interact[0] ?? '')
const LOOK_KEY = keyLabel(DEFAULT_BINDINGS.ping[0] ?? '')
const CHEER_KEY = keyLabel(DEFAULT_BINDINGS.cheer[0] ?? '')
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

/** Almanac.md rule 9.7: what each kind of weather does on this farm. */
function weatherSection({ weather }: WorldSettings): GuideSection[] {
  if (weather === 'off') return []
  const can = ITEM_NAMES.wateringCan
  return [
    {
      title: 'Weather',
      text: [
        "The strip at the top shows today's weather and tomorrow's. The forecast is always right, and no weather harms a crop.",
        'Rain, or snow in winter: every plot is watered in the morning, and ground you till that day starts watered.',
        `Storm: the same as rain, and watered crops grow ${STORM_GROWTH_DAYS} days that night instead of 1.`,
        `Bright: each harvest has a ${BRIGHT_BONUS_PERCENT} % chance of one extra item instead of ${HARVEST_BONUS_PERCENT} %.`,
        ...(weather === 'full' ? [`Frost: channels are frozen that day and water nothing. The ${can} works as usual.`] : []),
      ],
      steps: [],
    },
  ]
}

/** Almanac.md rules 15.11 to 15.13. Odds are never hidden; the whole section goes with the setting `off`. */
function raritySection(settings: WorldSettings): GuideSection[] {
  if (rarityTable(settings) === null) return []
  return [
    {
      title: 'Rare crops',
      text: [
        'When a crop ripens in the night, it rolls a rarity. The next morning a marker at the lower left of the crop shows it. The pips and the word give the rarity, and the colour only helps: rare has 1 pip, epic 2, legendary 3 and mythic 4.',
        'A rarer crop gives more items from one harvest, and each item sells for more. A crop that regrows rolls again each time it ripens.',
        'Stacks of different rarity stay apart. An order takes any rarity: the bin pays the difference to the common price at once, so no rare item is wasted.',
        `This table holds the chances of this farm.${settings.rarity === 'lucky' ? ' The farm is set to Lucky, so every rare chance is doubled.' : ''}`,
      ],
      steps: [],
    },
  ]
}

/** "3, 5 or 10". */
const orList = (values: readonly number[]): string => values.join(', ').replace(/, (\d+)$/, ' or $1')

/** Almanac.md rule 17. The table of the six crops stands under this text. */
function mysterySection(settings: WorldSettings): GuideSection {
  const charm = settingsLuck(settings) > 0 ? ` or a growing, watered ${CROPS.charmwort.name}` : ''
  return {
    title: 'Mystery seeds',
    text: [
      `The shop sells a closed pack of ${orList(PACK_SIZES)} seeds for ${orList(PACK_SIZES.map((size) => PACK_PRICES[size]))} gold, one pack a day for the whole farm. You see the seeds only after you buy it, and a pack can sell for less than it costs.`,
      `The seeds come from a bag of ${PACK_BAG_SIZE}. Nothing goes back in until the bag is empty, then a new one starts. The shop lists what is left.`,
      `These six crops come only from packs and grow in every season. Face a growing ${CROPS.mistcup.name}${charm} to see a ring on the tiles it helps.`,
    ],
    steps: [],
  }
}

/** Almanac.md rules 7 and 9.5: pings, and the recap as far as this farm shows it. */
function coopSection({ recap }: WorldSettings): GuideSection {
  return {
    title: 'Playing together',
    text: [
      `Point out a tile to the others with ${LOOK_KEY}: the tile under the pointer, or the one you face. Cheer with ${CHEER_KEY}. For a tile out of view the mark stands at the edge, with an arrow.`,
      ...(recap === 'off'
        ? []
        : [
            `Each morning the summary shows what everyone earned and did best. Earned is the value of what you shipped or delivered yourself. The top earner wears a pennant for the day${recap === 'full' ? ', and the lightest purse gets a mention too' : ''}.`,
            'The last day of a season adds a recap of the whole season.',
          ]),
    ],
    steps: [],
  }
}

export function guideSections(settings: WorldSettings, coop = false): GuideSection[] {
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
        `You wake with ${settings.energy} energy. Tilling costs ${ENERGY_HOE}, watering ${ENERGY_WATER}, planting ${ENERGY_PLANT} and harvesting ${ENERGY_HARVEST}. Each cost is for one tile. Walking, running, buying, shipping and sleeping cost nothing, so at 0 you can still finish the day.`,
      ],
      steps: [],
    },
    {
      title: 'Time and sleep',
      text: [
        `A day runs from ${hhmm(DAY_START_MINUTE)} to ${hhmm(DAY_START_MINUTE + DAY_LENGTH_MINUTES)} and lasts ${settings.dayMinutes} real minutes. Sleep at your front door with ${INTERACT_KEY} to end the day; in co-op the day ends when everyone is asleep. Still awake at ${hhmm(DAY_START_MINUTE + DAY_LENGTH_MINUTES)}, you pass out and start the next day with ${settings.energy / 2} energy instead of ${settings.energy}.`,
      ],
      steps: [],
    },
    {
      title: 'Seasons',
      text: [
        `Each season lasts ${settings.seasonDays} days: ${seasons}. When a season ends, every crop that does not grow in the new season withers. A withered crop never grows again; clear it with the ${ITEM_NAMES.hoe}. A crop that is not watered only waits; it never dies.`,
      ],
      steps: [],
    },
    ...(settings.orders === 'off'
      ? []
      : [
          {
            title: 'Season orders',
            text: [
              `The board beside the shop holds ${ORDERS_PER_SEASON} orders each season. Read it with ${INTERACT_KEY}. Deliver crops there, all at once or in parts; harvests and your best shipping day count by themselves.`,
              `A finished order pays at once. Deliveries pay ${REWARD_SMALL_PERCENT} to ${REWARD_LARGE_PERCENT} percent of what the crops sell for. Finish all ${ORDERS_PER_SEASON} to earn the season's ribbon.`,
              'When the season ends, crops in unfinished orders are paid back at their normal price.',
            ],
            steps: [],
          },
        ]),
    ...weatherSection(settings),
    {
      title: 'Upgrades',
      text: [
        `The shop sells better tools. One purchase improves them for everyone on the farm. The marked tiles show what ${USE_KEY} works on or, on a ripe crop, what ${INTERACT_KEY} harvests.`,
        ...TOOL_LINES.filter((line) => line !== 'sluice').map((line) => `${UPGRADE_NAMES[line]}: level 2 is ${effectText(line, 2)}, for ${UPGRADE_PRICES[line][0]} gold. Level 3 is ${effectText(line, 3)}, for ${UPGRADE_PRICES[line][1]} gold.`),
      ],
      steps: [],
    },
    {
      title: 'Water channels',
      text: [
        `The shop sells clay channels for ${CHANNEL_PRICE} gold. Select one and press ${USE_KEY} on bare ground, tilled soil or the path to lay it, for ${ENERGY_CHANNEL} energy. Lift it with the ${ITEM_NAMES.hoe}: it goes back to your bag.`,
        `A channel beside the pond is fed, and so is each channel joined to a fed one, up to ${SLUICE_REACH[0]} tiles from the pond. A fed channel shows blue water, a dry one shows cracked clay. Every morning, each plot in the 8 tiles around a fed channel is watered.`,
        `A new channel waters nothing the day you lay it, but you can see at once whether it is fed. The sluice upgrade lengthens the run: ${SLUICE_REACH[1]} tiles for ${UPGRADE_PRICES.sluice[0]} gold, then ${SLUICE_REACH[2]} for ${UPGRADE_PRICES.sluice[1]}.`,
        'Channels never block your way and stay through every season. Holding the key while you walk never lifts a channel: press it again.',
      ],
      steps: [],
    },
    ...raritySection(settings),
    mysterySection(settings),
    ...(coop ? [coopSection(settings)] : []),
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
