// The options of specs/farm/balance-report.md: each one a set of overrides that farm-econ-engine.mjs puts over the shipped constants in memory.
const wide = (line, costs) => `SWATH_MAX_ENERGY.${line}=[${costs}]`
const LINES = ['hoe', 'wateringCan', 'basket', 'sluice', 'tanglehook', 'rubblemaul']
const topPrices = LINES.map((line) => `UPGRADE_PRICES.${line}[1]=UPGRADE_PRICES.${line}[1] * 3`)
const machines = (change) => ['pulpPress', 'sunRack', 'paddleChurn', 'emberBox'].flatMap(change)

const HALF_MATERIALS = machines((m) => [`MACHINES.${m}.materials={ wood: (MACHINES.${m}.materials.wood ?? 0) / 2, stone: Math.floor((MACHINES.${m}.materials.stone ?? 0) / 2) }`])
/** Shown for four players only: the shipped prices times (players + 1) / 2, the season orders' own scale. That is a rule, not a constant. */
const PRICES_FOR_FOUR = [
  ...LINES.flatMap((line) => [0, 1].map((i) => `UPGRADE_PRICES.${line}[${i}]=UPGRADE_PRICES.${line}[${i}] * 2.5`)),
  ...machines((m) => [`MACHINES.${m}.price=MACHINES.${m}.price * 2.5`]),
  ...['quibbin', 'fennock', 'lumbrel'].map((id) => `SPECIES.${id}.price=SPECIES.${id}.price * 2.5`),
  ...['veilpear', 'rustquince', 'frostmedlar'].map((id) => `TREES.${id}.saplingPrice=TREES.${id}.saplingPrice * 2.5`),
  'PEN_PRICE=1000',
]
const HARDER_GOALS = ['YEAR_EARN=25000', 'YEAR_FINE=70', 'YEAR_FINE_SPREAD=30', 'YEAR_SHIP_VALUE=1000', 'YEAR_SECOND_VALUE=600']
const PICKS = [...HALF_MATERIALS, 'MACHINES.pulpPress.percent=150', 'SKILL_LEVELS=[100, 350, 1000, 2200, 4500]', 'TREE_GROWTH_DAYS=4', 'HAPPY_LEFT_ALONE=-2', ...HARDER_GOALS]

export const OPTIONS = [
  // 1. Energy: every cost halved on its own, to see which one binds; then a larger bar.
  { id: 'E1', sets: ['ENERGY_WATER=1', wide('wateringCan', '1, 2, 3')] },
  { id: 'E2', sets: ['ENERGY_HOE=2', wide('hoe', '2, 4, 5')] },
  { id: 'E3', sets: ['ENERGY_TANGLEHOOK=1', 'ENERGY_RUBBLEMAUL=1', wide('tanglehook', '1, 2, 3'), wide('rubblemaul', '1, 2, 3')] },
  { id: 'E4', sets: ['ENERGY_CAST=3'] },
  { id: 'E5', sets: ['DEFAULT_SETTINGS.energy=150'] },
  // 2. Money
  { id: 'M1', sets: ['REWARD_SMALL_PERCENT=125', 'REWARD_LARGE_PERCENT=140'] },
  { id: 'M2', sets: ['CROPS.duskgourd.sellPrice=140'] },
  { id: 'M3', sets: topPrices },
  { id: 'M4', sets: [...topPrices, ...machines((m) => [`MACHINES.${m}.price=MACHINES.${m}.price * 3`])] },
  { id: 'M5', players: 4, sets: PRICES_FOR_FOUR },
  // 3. Skills
  { id: 'K1', sets: ['SKILL_LEVELS=[100, 400, 1200, 3000, 6000]'] },
  { id: 'K4', sets: ['SKILL_LEVELS=[100, 350, 1000, 2200, 4500]'] },
  { id: 'K2', sets: ['SKILL_LEVELS=[100, 500, 1800, 5000, 10000]'] },
  { id: 'K3', sets: ['WORK.fished.xp=3', 'WORK.cleared.xp=1'] },
  // 4. Machines
  { id: 'P1', sets: ['MACHINES.pulpPress.percent=150'] },
  { id: 'P2', sets: machines((m) => [`MACHINES.${m}.price=MACHINES.${m}.price / 2`]) },
  { id: 'P3', sets: HALF_MATERIALS },
  { id: 'P4', sets: ['MACHINES.sunRack.percent=150', 'MACHINES.pulpPress.percent=135'] },
  // 5. Orchard
  { id: 'T1', sets: ['TREE_GROWTH_DAYS=4'] },
  { id: 'T2', sets: ['TREES.veilpear.saplingPrice=150', 'TREES.rustquince.saplingPrice=200', 'TREES.frostmedlar.saplingPrice=250'] },
  { id: 'T3', sets: ['TREE_FRUIT_DAYS=2'] },
  // 6. Animals
  { id: 'A1', sets: ['HAPPY_LEFT_ALONE=0', 'HAPPY_START=30'] },
  { id: 'A2', sets: ['HAPPY_LEFT_ALONE=-2'] },
  { id: 'A3', sets: ['FEED_PRICE=8'] },
  // 7. Orders and goals
  { id: 'O1', sets: ['ORDER_SMALL.duskgourd=3', 'ORDER_LARGE.duskgourd=5'] },
  { id: 'O2', sets: ['STOCK_ORDER_PERCENT.normal=100', 'ORDER_MAKE=18', 'REWARD_PER_MADE=20'] },
  { id: 'G1', sets: ['YEAR_EARN=25000', 'YEAR_FINE=70', 'YEAR_FINE_SPREAD=30'] },
  { id: 'G2', sets: HARDER_GOALS },
  // 8. Materials
  { id: 'W1', sets: ['OBJECTS.log.amount=3', 'OBJECTS.stump.amount=6'] },
  // Every option the report picks, together; then the same with prices that grow with the players, as season orders do.
  { id: 'ALL', sets: PICKS },
  { id: 'ALL4', players: 4, sets: [...PICKS, ...PRICES_FOR_FOUR] },
]
