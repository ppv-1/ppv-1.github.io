// The "How to play" sheet's text (specs/farm/ui.md rule 17.1). Pure. Every number comes from the engine constants or
// the farm's settings and every key name from DEFAULT_BINDINGS, so the sheet cannot drift from the rules.
import {
  BRIGHT_BONUS_PERCENT,
  CACHE_COUNT,
  CHANNEL_PRICE,
  CHEST_MATERIALS,
  CHEST_PRICE,
  CHEST_SLOTS,
  COMPOST_DAYS,
  COMPOST_FIBRE,
  COMPOST_LUCK,
  COMPOST_PRICE,
  DUSK_MINUTE,
  ENERGY_CAST,
  ENERGY_COMPOST,
  ENERGY_FEED,
  ENERGY_PLACE,
  ENERGY_TEND,
  FEED_PER_CROP,
  FENCE_PRICE,
  FENCE_WOOD,
  FISH,
  FISH_IDS,
  GOALS_PER_YEAR,
  GATE_PRICE,
  GATE_WOOD,
  HAPPY_HUNGRY,
  HAPPY_LEFT_ALONE,
  HAPPY_LUCK,
  HAPPY_MAX,
  HAPPY_PRODUCES,
  HAPPY_TENDED,
  HIT_LUCK,
  MACHINE_IDS,
  MACHINES,
  MAX_MACHINES,
  maxEnergy,
  MAX_PENS,
  MAX_TREES,
  ORDER_MAKE_MACHINES,
  PAVER_PRICE,
  PAVER_STONE,
  PEN_ANIMALS,
  PEN_PRICE,
  PEN_SIZE,
  PEN_STONE,
  PEN_WOOD,
  productOf,
  ROD_PRICE,
  ROD_SCARCE_FACTOR,
  SCARCE_WEIGHT,
  SPECIES,
  TREE_FRUIT_DAYS,
  TREE_GROWTH_DAYS,
  TREES,
  TROUGH_MAX,
  ENERGY_CHANNEL,
  ENERGY_CHEST,
  ENERGY_RUBBLEMAUL,
  ENERGY_TANGLEHOOK,
  CROPS,
  DAY_LENGTH_MINUTES,
  DAY_START_MINUTE,
  ENERGY_HARVEST,
  ENERGY_HOE,
  ENERGY_PLANT,
  ENERGY_WATER,
  HARVEST_BONUS_PERCENT,
  ITEM_NAMES,
  MAX_CHESTS,
  OBJECTS,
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
  UPGRADE_MATERIALS,
  UPGRADE_ENERGY,
  UPGRADE_ENERGY_CAP,
  UPGRADE_PRICES,
  WILD_CROPS,
  settingsLuck,
  SKILL_LEVELS,
  SKILL_LINES,
  SKILL_PERKS,
} from '../../engine/index.ts'
import type { CropId, FarmState, ItemId, MaterialCost, WorldSettings } from '../../engine/index.ts'
import { RIPPLES } from '../session/fishing.ts'
import { DEFAULT_BINDINGS, keyLabel } from '../input/bindings.ts'
import { happyWord, likesText } from '../hud/stock-card.ts'
import { costText } from './materials.ts'
import { fishWhen, gainText, hoursText, takesText } from './pantry-text.ts'
import { hhmm, seasonsText } from './rows.ts'
import { PACK_BAG_SIZE, PACK_SIZES } from './packs.ts'
import { rarityTable, skillRarityLines } from './rarity-text.ts'
import { capital, perkReason, perkText, SKILL_NAMES, workFacts } from './skills-model.ts'
import { effectText, TOOL_LINES, UPGRADE_NAMES } from './upgrades.ts'
import { COLOUR_STAMPS, colourText } from './year-model.ts'

const USE_KEY = keyLabel(DEFAULT_BINDINGS.use[0] ?? '')
const INTERACT_KEY = keyLabel(DEFAULT_BINDINGS.interact[0] ?? '')
const LOOK_KEY = keyLabel(DEFAULT_BINDINGS.ping[0] ?? '')
const CHEER_KEY = keyLabel(DEFAULT_BINDINGS.cheer[0] ?? '')
const BAG_KEY = keyLabel(DEFAULT_BINDINGS.inventory[0] ?? '')
const MAP_KEY = keyLabel(DEFAULT_BINDINGS.map[0] ?? '')
const LEDGER_KEY = keyLabel(DEFAULT_BINDINGS.ledger[0] ?? '')

type Skills = FarmState['skills']
/** A farm that does not exist yet, on the menu. */
const NO_SKILLS: Skills = { field: 0, stock: 0, water: 0, workshop: 0 }
const NO_UPGRADES: FarmState['upgrades'] = { hoe: 1, wateringCan: 1, basket: 1, sluice: 1, tanglehook: 1, rubblemaul: 1, energy: 1, withyRod: 1 }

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
function raritySection(settings: WorldSettings, skills: Skills): GuideSection[] {
  if (rarityTable(settings) === null) return []
  return [
    {
      title: 'Rare crops',
      text: [
        'When a crop ripens in the night, it rolls a rarity. The next morning a marker at the lower left of the crop shows it. The pips and the word give the rarity, and the colour only helps: rare has 1 pip, epic 2, legendary 3 and mythic 4.',
        'A rarer crop gives more items from one harvest, and each item sells for more. A crop that regrows rolls again each time it ripens.',
        'Stacks of different rarity stay apart. An order takes any rarity: the bin pays the difference to the common price at once, so no rare item is wasted.',
        `This table holds the chances of this farm.${settings.rarity === 'lucky' ? ' The farm is set to Lucky, so every rare chance is doubled.' : ''}`,
        ...skillRarityLines({ settings, skills }),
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

/** Clearing.md rule 5.4: gold alone on a farm with nothing to clear. */
function priceText({ overgrowth }: WorldSettings, gold: number, materials: MaterialCost): string {
  return costText(gold, overgrowth === 'off' ? {} : materials)
}

/** Clearing.md rule 10.10. The table of the objects stands under this text. */
function clearingSection({ overgrowth }: WorldSettings): GuideSection[] {
  const { tanglehook, rubblemaul } = ITEM_NAMES
  const energy = ENERGY_TANGLEHOOK === ENERGY_RUBBLEMAUL ? `${ENERGY_TANGLEHOOK}` : `${ENERGY_TANGLEHOOK} or ${ENERGY_RUBBLEMAUL}`
  return [
    {
      title: 'Clearing land',
      text: [
        ...(overgrowth === 'off'
          ? ['This farm has open land. Only seed mounds stand on it.']
          : [
              'Weeds, logs, rocks, stumps and boulders block the way, and you cannot till under them. The paths are always free.',
              'Some weeds come back in the night on open ground. They keep away from plots, channels and chests, and nothing else grows back.',
            ]),
        `Hit with the item in hand: ${USE_KEY}, or hold it to go on. The ${tanglehook} clears what grew, the ${rubblemaul} clears stone. Each hit costs ${energy} energy, and the damage stays until you come back.`,
        ...(overgrowth === 'off' ? [] : ['The last hit puts wood, stone or fibre in your bag. The shop takes them for better tools and chests, out of the bag of the player who buys. They cannot be shipped.']),
      ],
      steps: [],
    },
  ]
}

/** Clearing.md rule 16.9. The table of the four crops stands under this text. */
function wildSection(): GuideSection[] {
  return [
    {
      title: 'Wild seeds',
      text: [
        'Look for low mounds outside the home field. The best are far from the house, behind stumps and boulders.',
        `Every farm has ${CACHE_COUNT} seed mounds. Clear one with the ${ITEM_NAMES.tanglehook} to get its seeds.`,
        'The shop never sells these seeds. A harvest often gives one back.',
      ],
      steps: [],
    },
  ]
}

/** Stock.md rule 15.10. The tables of the animals and of happiness stand under this text. */
function animalSection(settings: WorldSettings): GuideSection[] {
  return [
    {
      title: 'Animals',
      text: [
        `Animals live in pens. The shop sells a pen for ${priceText(settings, PEN_PRICE, { wood: PEN_WOOD, stone: PEN_STONE })}. It covers ${PEN_SIZE} by ${PEN_SIZE} tiles of free soil, blocks the way and holds ${PEN_ANIMALS} animals of one kind. A farm can hold ${MAX_PENS} pens.`,
        `Every animal comes in a crate. Select it and press ${USE_KEY} at a pen to move it in. You work a pen from outside, at any of its tiles.`,
        `Fill the trough with ${USE_KEY}: feed mix gives 1 serving, a crop the animal likes gives ${FEED_PER_CROP}. The trough holds ${TROUGH_MAX}. A filling costs ${ENERGY_FEED} energy.${settingsLuck(settings) > 0 ? ' Rare crops are never taken as feed.' : ''}`,
        `Tend each animal once a day with ${INTERACT_KEY}, for ${ENERGY_TEND} energy. The same key collects what they made.`,
        `Each night an animal eats, and gives one product if its happiness is ${HAPPY_PRODUCES} or more. Collect it, or it makes no more.`,
        `Happiness goes from 0 to ${HAPPY_MAX}. Fed and tended adds ${HAPPY_TENDED}, fed but not tended takes ${-HAPPY_LEFT_ALONE}, and a night without food takes ${-HAPPY_HUNGRY}. No animal ever dies or runs away.`,
        `The ${ITEM_NAMES.hoe} takes out the last animal, or lifts an empty pen. An animal tended today stays until the next morning. One in its crate starts again when it moves in.`,
      ],
      steps: [],
    },
  ]
}

/** Stock.md rule 15.10. The table of the trees stands under this text. */
function orchardSection(): GuideSection[] {
  return [
    {
      title: 'Orchard',
      text: [
        `Plant a sapling on free soil with ${USE_KEY}, for ${ENERGY_PLACE} energy. It grows up in ${TREE_GROWTH_DAYS} nights, in any season, and needs no water. A farm can hold ${MAX_TREES} trees, and they block the way.`,
        `A grown tree bears fruit every ${TREE_FRUIT_DAYS} nights in its two seasons. Pick it with ${INTERACT_KEY}. Ripe fruit hangs until you pick it, and no season harms a tree.`,
        `The ${ITEM_NAMES.hoe} digs a tree up, and it starts again as a sapling.`,
      ],
      steps: [],
    },
  ]
}

/** Stock.md rules 7 and 15.10; rich compost does nothing without rarity, so the shop does not sell it there. */
function compostSection(settings: WorldSettings): GuideSection[] {
  const price = priceText(settings, COMPOST_PRICE, { fibre: COMPOST_FIBRE })
  const rich = settingsLuck(settings) > 0
  const days = `${COMPOST_DAYS} ${COMPOST_DAYS === 1 ? 'day' : 'days'}`
  return [
    {
      title: 'Compost',
      text: [
        `Compost goes on tilled soil with ${USE_KEY}, with or without a crop, for ${ENERGY_COMPOST} energy. ${rich ? 'Either kind costs' : 'It costs'} ${price}. A plot holds one at a time, and one crop uses it up.`,
        ...(rich ? [`Rich compost: the next crop that ripens there has ${COMPOST_LUCK} times the luck for a rare one.`] : []),
        `Quick compost: the next crop there is ripe ${days} sooner.`,
        'Compost stays in the soil through dry nights and withered crops.',
      ],
      steps: [],
    },
  ]
}

function decorSection(settings: WorldSettings): GuideSection[] {
  return [
    {
      title: 'Fences and gates',
      text: [
        `A rail fence costs ${priceText(settings, FENCE_PRICE, { wood: FENCE_WOOD })} and blocks the way for everyone. A field gate costs ${priceText(settings, GATE_PRICE, { wood: GATE_WOOD })} and opens for every farmer by itself. A paving slab costs ${priceText(settings, PAVER_PRICE, { stone: PAVER_STONE })} and is only for looks.`,
        `Place them on free soil with ${USE_KEY}, for ${ENERGY_PLACE} energy. The ${ITEM_NAMES.hoe} lifts them again.`,
        'Nothing you place may close off part of the farm. To fence a field all round, leave a gap or use a gate.',
      ],
      steps: [],
    },
  ]
}

/** Pantry.md rule 7.8. The tables of the fish and of the hits stand under this text. */
function fishingSection(settings: WorldSettings): GuideSection[] {
  return [
    {
      title: 'Fishing',
      text: [
        `The shop sells a ${ITEM_NAMES.withyRod.toLowerCase()} for ${ROD_PRICE} gold. Select it, face a pond and press ${USE_KEY} to cast, for ${ENERGY_CAST} energy. You need an empty slot in your bag.`,
        `Wait for a tug. Then ${RIPPLES} rings close in, one after the other: press ${USE_KEY} as each ring meets its float. With reduced motion a lamp says Now instead, and you have twice as long.`,
        `One good press lands a fish${settingsLuck(settings) > 0 ? ', and more give a better chance of a rare one' : ''}. Walk away to pull in the line.`,
        `Which fish bites depends on the season, the weather, the time and the pond. The far pond lies in the new land, and night starts at ${hhmm(DUSK_MINUTE)}. Of the fish that fit, one with 40 under Often bites twice as often as one with 20.`,
        `The rod upgrade in the shop helps every rod on the farm. Fish with ${SCARCE_WEIGHT} or less under Often then count ${ROD_SCARCE_FACTOR[1]} times at level 2, for ${UPGRADE_PRICES.withyRod[0]} gold, and ${ROD_SCARCE_FACTOR[2]} times at level 3, for ${UPGRADE_PRICES.withyRod[1]}.`,
      ],
      steps: [],
    },
  ]
}

/** Pantry.md rule 7.8. The table of the machines stands under this text. */
function machineSection(settings: WorldSettings): GuideSection[] {
  return [
    {
      title: 'Machines',
      text: [
        `A machine turns one item into one that sells for more${settingsLuck(settings) > 0 ? ', and keeps its rarity' : ''}. Place it on free soil with ${USE_KEY}, for ${ENERGY_PLACE} energy. It blocks the way.`,
        `Select an item and press ${USE_KEY} at the machine to load it. Take the product out with ${INTERACT_KEY}. Both cost no energy, and machines work through the night.`,
        `What is done waits in its machine for as long as you like. The ${ITEM_NAMES.hoe} lifts a machine; a busy one gives its item back too.`,
        `A farm can place ${MAX_MACHINES} of each kind, and 1 more of each for every extra player the farm has had at the same time.`,
      ],
      steps: [],
    },
  ]
}

function storageSection(settings: WorldSettings): GuideSection[] {
  return [
    {
      title: 'Storage',
      text: [
        `The shop sells a storage chest for ${priceText(settings, CHEST_PRICE, CHEST_MATERIALS)}. Select it and press ${USE_KEY} on free soil to place it, for ${ENERGY_CHEST} energy. A farm can hold ${MAX_CHESTS}.`,
        `A chest holds ${CHEST_SLOTS} stacks, and everyone on the farm shares it. Open it with ${INTERACT_KEY}. Tools stay with you.`,
        `A chest blocks the way, so it cannot stand where it would close off part of the farm. Lift an empty one with the ${ITEM_NAMES.hoe}.`,
        'Sort in the bag tidies every row but the hotbar. Ship all produce at the bin ships everything at once.',
      ],
      steps: [],
    },
  ]
}

/** Ledger.md rules 1, 2 and 8.8. The tables of the work and of the perks stand under this text. */
function skillSection(): GuideSection[] {
  const lines = SKILL_LINES.map((line) => SKILL_NAMES[line].toLowerCase()).join(', ').replace(/, (\w+)$/, ' and $1')
  return [
    {
      title: 'Skills',
      text: [
        `The farm has four skills: ${lines}. They belong to everyone on it, and grow from the work itself.`,
        `Each night the day's work turns into XP. A skill has ${SKILL_LEVELS.length} levels, and each level gives one small help that stays.`,
        'Rain, water channels and gold give no XP.',
      ],
      steps: [],
    },
  ]
}

/** Ledger.md rules 3, 4, 6 and 8.8. The table of the colours stands under this text. */
function ledgerSection(settings: WorldSettings): GuideSection[] {
  const { orders } = settings
  return [
    {
      title: 'The farm ledger',
      text: [
        `Open the farm ledger with ${LEDGER_KEY}. Page Down and Page Up turn its pages, and the arrow keys move in a list and between the chapters.`,
        `The log lists every product the farm has sold${settingsLuck(settings) > 0 ? ', by rarity' : ''}. What you ship is written down at night, and what you give to a season order at once. What is still missing stays blank.`,
        ...(orders === 'off'
            ? ['This farm plays without season orders, so it has no year goals and earns no stamps.']
            : [
                `Each year has ${GOALS_PER_YEAR} goals, from the first day of spring to the last night of winter. A finished goal gives a stamp. One that is not finished costs nothing.`,
                'Stamps open house colours and farmer coats, and are never spent. Everyone may paint the house, for free, and each farmer picks a coat.',
              ]),
      ],
      steps: [],
    },
  ]
}

const MAP_SECTION: GuideSection = {
  title: 'The map',
  text: [`Open the farm map with ${MAP_KEY}. It shows the whole farm, your crops and where everyone is. It marks only the seed mounds you have found.`],
  steps: [],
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

export function guideSections(settings: WorldSettings, coop = false, skills: Skills = NO_SKILLS, upgrades = NO_UPGRADES): GuideSection[] {
  const energy = maxEnergy({ settings, skills, upgrades })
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
    { title: 'Crops', text: ['Days count only the days a crop was watered. Prices are in gold.'], steps: [] },
    {
      title: 'Energy',
      text: [
        `You wake with ${energy} energy. Tilling costs ${ENERGY_HOE}, watering ${ENERGY_WATER}, planting ${ENERGY_PLANT} and harvesting ${ENERGY_HARVEST}. Each cost is for one tile. Walking, running, buying, shipping and sleeping cost nothing, so at 0 you can still finish the day.`,
      ],
      steps: [],
    },
    {
      title: 'Time and sleep',
      text: [
        `A day runs from ${hhmm(DAY_START_MINUTE)} to ${hhmm(DAY_START_MINUTE + DAY_LENGTH_MINUTES)} and lasts ${settings.dayMinutes} real minutes. Sleep at your front door with ${INTERACT_KEY} to end the day; in co-op the day ends when everyone is asleep. Still awake at ${hhmm(DAY_START_MINUTE + DAY_LENGTH_MINUTES)}, you pass out and start the next day with ${energy / 2} energy instead of ${energy}.`,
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
              'With animals in pens on the first morning of a season, the board holds one more order, about them. The ribbon needs it too.',
              `A farm that caught fish last season gets an order for fish, and one with ${ORDER_MAKE_MACHINES} placed machines an order for goods from them. The ribbon needs these too.`,
              'When the season ends, crops in unfinished orders are paid back at their normal price.',
            ],
            steps: [],
          },
        ]),
    ...weatherSection(settings),
    {
      title: 'Upgrades',
      text: [
        `The shop sells better tools and a higher energy limit. One purchase improves them for everyone on the farm. The marked tiles show what ${USE_KEY} works on or, on a ripe crop, what ${INTERACT_KEY} harvests.`,
        ...TOOL_LINES.filter((line) => line !== 'sluice' && line !== 'energy' && line !== 'withyRod').map((line) => `${UPGRADE_NAMES[line]}: level 2 is ${effectText(line, 2)}, for ${priceText(settings, UPGRADE_PRICES[line][0] ?? 0, UPGRADE_MATERIALS[line][0] ?? {})}. Level 3 is ${effectText(line, 3)}, for ${priceText(settings, UPGRADE_PRICES[line][1] ?? 0, UPGRADE_MATERIALS[line][1] ?? {})}.`),
        ...(settings.energy >= UPGRADE_ENERGY_CAP
          ? []
          : [`${UPGRADE_NAMES.energy}: each level adds ${UPGRADE_ENERGY} to the energy you wake with, up to ${UPGRADE_ENERGY_CAP} before skills. Level 2 costs ${UPGRADE_PRICES.energy[0]} gold and level 3 costs ${UPGRADE_PRICES.energy[1]}.`]),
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
    ...clearingSection(settings),
    ...wildSection(),
    ...storageSection(settings),
    ...animalSection(settings),
    ...orchardSection(),
    ...compostSection(settings),
    ...decorSection(settings),
    ...fishingSection(settings),
    ...machineSection(settings),
    MAP_SECTION,
    ...skillSection(),
    ...ledgerSection(settings),
    ...raritySection(settings, skills),
    mysterySection(settings),
    ...(coop ? [coopSection(settings)] : []),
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

export interface GuideClearingRow {
  name: string
  /** Hits it takes. */ hits: number
  tool: string
  /** The level the tool needs. */ level: number
  /** "2 wood". */ gives: string
}

/** The table under "Clearing land" (clearing.md rule 3.1); a farm with Overgrowth off has only the mounds. */
export function guideClearingRows(settings: WorldSettings): GuideClearingRow[] {
  return Object.entries(OBJECTS)
    .filter(([kind]) => kind === 'cache' || settings.overgrowth !== 'off')
    .map(([, { name, hp, tool, level, drop, amount }]) => ({
      name,
      hits: hp,
      tool: ITEM_NAMES[tool],
      level,
      gives: drop === null ? 'Wild seeds' : `${amount} ${ITEM_NAMES[drop].toLowerCase()}`,
    }))
}

export interface GuideWildRow {
  item: CropId
  name: string
  season: string
  ripeIn: string
  sellPrice: number
}

/** The table under "Wild seeds". */
export function guideWildRows(): GuideWildRow[] {
  return WILD_CROPS.map((id) => CROPS[id]).map((crop) => ({
    item: crop.id,
    name: crop.name,
    season: seasonsText(crop.seasons),
    ripeIn: `${crop.growthDays} days`,
    sellPrice: crop.sellPrice,
  }))
}

export interface GuideAnimalRow {
  /** The crate, for the icon. */ item: ItemId
  name: string
  /** One crate. */ price: number
  /** "2 servings". */ eats: string
  likes: string
  gives: string
  sellPrice: number
}

/** The first table under "Animals". */
export function guideAnimalRows(): GuideAnimalRow[] {
  return Object.values(SPECIES).map((species) => ({
    item: `${species.id}Crate`,
    name: species.name,
    price: species.price,
    eats: `${species.servings} ${species.servings === 1 ? 'serving' : 'servings'}`,
    likes: likesText(species),
    gives: ITEM_NAMES[species.product],
    sellPrice: species.sellPrice,
  }))
}

export interface GuideHappinessRow {
  /** "30 to 69". */ range: string
  word: string
  /** What it does to a product: "No product", "Normal", "2 times"; null on a farm without rarity. */ luck: string | null
}

/** The second table under "Animals" (stock.md rule 4.5). */
export function guideHappinessRows(settings: WorldSettings): GuideHappinessRow[] {
  const rare = settingsLuck(settings) > 0
  return [{ from: 0, luck: 0 }, ...HAPPY_LUCK].map(({ from, luck }, i) => {
    const last = (HAPPY_LUCK[i]?.from ?? HAPPY_MAX + 1) - 1
    return {
      range: last === from ? `${from}` : `${from} to ${last}`,
      word: happyWord(from),
      luck: !rare ? null : luck === 0 ? 'No product' : luck === 1 ? 'Normal' : `${luck} times`,
    }
  })
}

export interface GuideTreeRow {
  /** The fruit, for the icon. */ item: ItemId
  name: string
  seasons: string
  /** One sapling. */ price: number
  /** One fruit. */ sellPrice: number
}

/** The table under "Orchard". */
export function guideTreeRows(): GuideTreeRow[] {
  return Object.values(TREES).map(({ id, name, seasons, saplingPrice, sellPrice }) => ({ item: id, name, seasons: seasonsText(seasons), price: saplingPrice, sellPrice }))
}

export interface GuideFishRow {
  item: ItemId
  name: string
  /** "Spring and summer". */ seasons: string
  /** "Any weather", "Rain and storm". */ weather: string
  /** "Day and night". */ time: string
  /** "Both ponds". */ pond: string
  /** Its weight among the fish that fit. */ often: number
  sellPrice: number
}

/** The first table under "Fishing" (pantry.md rule 4.3). */
export function guideFishRows(): GuideFishRow[] {
  return FISH_IDS.map((id) => {
    const { name, weight, sellPrice } = FISH[id]
    const { seasons, weather, time, pond } = fishWhen(id)
    return { item: id, name, seasons: capital(seasons), weather: capital(weather), time: capital(time), pond: capital(pond), often: weight, sellPrice }
  })
}

export interface GuideHitRow {
  /** 0 to 3 good presses. */ hits: number
  result: string
}

/** The second table under "Fishing" (pantry.md rules 3.3 and 4.6). */
export function guideHitRows(settings: WorldSettings): GuideHitRow[] {
  const rare = settingsLuck(settings) > 0
  return HIT_LUCK.map((luck, hits) => ({
    hits,
    result: hits === 0 ? 'It gets away' : !rare ? 'A fish' : luck === 0 ? 'A common fish' : luck === 1 ? "A fish with the farm's normal rare chances" : `A fish with ${luck} times the rare chances`,
  }))
}

export interface GuideMachineRow {
  item: ItemId
  name: string
  takes: string
  gives: string
  /** "6 h". */ time: string
  /** "+50 %". */ value: string
  /** "1200 gold, 30 wood and 10 stone". */ price: string
}

/** The table under "Machines" (pantry.md rule 6.1). */
export function guideMachineRows(settings: WorldSettings, skills: Skills = NO_SKILLS): GuideMachineRow[] {
  const gives = { plant: ['dewbulb'], animal: Object.values(SPECIES).map((species) => species.product), fish: ['siltwink'] } as const
  return MACHINE_IDS.map((kind) => {
    const { name, takes, price, materials } = MACHINES[kind]
    const products = gives[takes].flatMap((raw) => productOf(kind, raw) ?? [])
    return {
      item: kind,
      name,
      takes: takesText(kind, 'long'),
      gives: products.map((product) => ITEM_NAMES[product]).join(', '),
      time: hoursText({ skills }, kind),
      value: gainText(kind),
      price: priceText(settings, price, materials),
    }
  })
}

export interface GuideWorkRow {
  /** "Till a tile". */ work: string
  /** "Field". */ line: string
  xp: number
}

/** The first table under "Skills" (ledger.md rule 1.2). */
export function guideWorkRows(): GuideWorkRow[] {
  return workFacts().map(({ work, line, xp }) => ({ work: capital(work), line: SKILL_NAMES[line], xp }))
}

export interface GuidePerkRow {
  level: number
  /** XP the level needs. */ xp: number
  /** In the order of SKILL_LINES. */ perks: string[]
}

/** The second table under "Skills" (ledger.md rules 1.1 and 2.1); a perk without effect on this farm says so. */
export function guidePerkRows(settings: WorldSettings): GuidePerkRow[] {
  return SKILL_LEVELS.map((xp, i) => ({
    level: i + 1,
    xp,
    perks: SKILL_LINES.map((line) => {
      const perk = SKILL_PERKS[line][i]
      if (perk === undefined) return ''
      return perkReason(settings, line, perk) === null ? perkText(line, perk) : `${perkText(line, perk)} (no effect here)`
    }),
  }))
}

export interface GuideColourRow {
  stamps: number
  /** "House colour Meadow". */ opens: string
}

/** The table under "The farm ledger" (ledger.md rule 6.1); [] on a farm that earns no stamps. */
export function guideColourRows(settings: WorldSettings): GuideColourRow[] {
  if (settings.orders === 'off') return []
  return COLOUR_STAMPS.map((prize) => ({ stamps: prize.stamps, opens: capital(colourText(prize)) }))
}
