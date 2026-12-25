// The React-facing HUD snapshot and its rate gate (specs/farm/ui.md rule 9). Pure: times are passed in.
import { HOTBAR_SLOTS, maxEnergy as energyLimit, rarityOf } from '../../engine/index.ts'
import type { FarmState, ItemId, ItemStack, Rarity, RejectReason, TileXY } from '../../engine/index.ts'
import { stackName } from '../panels/rarity-text.ts'
import { itemFrame } from '../panels/upgrades.ts'
import { hintLines } from './hint.ts'
import { machineCard, machineQuestion } from './machine-card.ts'
import type { MachineCard } from './machine-card.ts'
import { stockCard } from './stock-card.ts'
import type { StockCard } from './stock-card.ts'
import type { ContextAction } from '../target.ts'
import { weatherOf, type FarmWeather } from './weather-text.ts'

/** Minimum real ms between two HUD snapshots published to React. */
export const HUD_SNAPSHOT_MS = 100
/** Life of a toast message line, real ms. */
export const TOAST_MS = 2500
/** Energy at or under this share of the farm's maximum is the low ("Tired") state, percent. */
export const LOW_ENERGY_PERCENT = 20

/** One hotbar slot, ready to draw. Empty slots have `item` null, `name` "" and `count` 0. */
export interface HotbarSlotView {
  /** 0..7. */ slot: number
  /** The key label shown on the slot, "1".."8". */ key: string
  item: ItemId | null
  /** Rarity of the stack; common for tools, seeds and an empty slot. */
  rarity: Rarity
  /** `itemFrame`: the atlas frame at the farm's tool level, or "" when empty. */
  frame: string
  /** "Epic Dewbulb" or the plain item name, or "" when empty (the accessible label). */
  name: string
  count: number
  /** The count as text when above 1, else "" (rule 9: tools and single items show no number). */
  countText: string
  /** True on the selected slot (`aria-pressed`). */
  selected: boolean
}

/** Everything the HUD shows except the clock (frame loop) and the toast (its own path). */
export interface HudSnapshot {
  /** False when the local player is not present; the other fields are then zero or empty. */
  present: boolean
  gold: number
  energy: number
  maxEnergy: number
  /** "n/max". */ energyText: string
  /** At or under LOW_ENERGY_PERCENT: show "Tired" plus a non-colour marker. */ lowEnergy: boolean
  /** Always HOTBAR_SLOTS entries. */ hotbar: readonly HotbarSlotView[]
  selectedSlot: number
  /** `hintLines().hint`, "" for none. */ hint: string
  /** The second key on a pen or tree, "" for none. */ hintSecond: string
  /** A line without a key under them, "" for none. */ hintNote: string
  /** The pen the player faces, or null (stock.md rule 15.4). */ stock: StockCard | null
  /** The machine the player faces, or the question about one; null for none (pantry.md rule 7.2). */ machine: MachineCard | null
  /** Today's weather and the forecast; null with weather off. */ weather: FarmWeather | null
  /** Show "Not saved: storage is full or blocked". */ saveFailed: boolean
}

function slotView(slot: number, stack: ItemStack | null, selected: boolean, upgrades: FarmState['upgrades']): HotbarSlotView {
  const item = stack?.item ?? null
  const rarity = stack === null ? 'common' : rarityOf(stack)
  const count = stack?.count ?? 0
  return {
    slot,
    key: String(slot + 1),
    item,
    rarity,
    frame: item === null ? '' : itemFrame(item, upgrades),
    name: item === null ? '' : stackName(item, rarity),
    count,
    countText: count > 1 ? String(count) : '',
    selected,
  }
}

export function hudSnapshot(
  state: FarmState,
  playerId: string,
  target: TileXY | null,
  context: ContextAction,
  messages: Readonly<Record<RejectReason, string>>,
  saveFailed: boolean,
  overlayOpen = false,
  /** The machine that overlay `liftMachine` asks about. */ asked: TileXY | null = null,
): HudSnapshot {
  const player = state.players[playerId]
  const hotbar: HotbarSlotView[] = []
  for (let i = 0; i < HOTBAR_SLOTS; i++) {
    const stack = player?.inventory[i] ?? null
    hotbar.push(slotView(i, stack, player !== undefined && player.selectedSlot === i, state.upgrades))
  }
  const energy = player?.energy ?? 0
  const lines = hintLines(state, playerId, target, context, messages)
  const maxEnergy = energyLimit(state)
  return {
    present: player !== undefined,
    gold: state.gold,
    energy,
    maxEnergy,
    energyText: `${energy}/${maxEnergy}`,
    lowEnergy: player !== undefined && energy * 100 <= maxEnergy * LOW_ENERGY_PERCENT,
    hotbar,
    selectedSlot: player?.selectedSlot ?? 0,
    hint: lines.hint,
    hintSecond: lines.second,
    hintNote: lines.note,
    stock: stockCard(state, playerId, target, overlayOpen),
    machine: asked === null ? machineCard(state, playerId, target, overlayOpen, messages) : machineQuestion(state, playerId, asked),
    weather: weatherOf(state),
    saveFailed,
  }
}

function sameSlot(a: HotbarSlotView, b: HotbarSlotView): boolean {
  return a.slot === b.slot && a.item === b.item && a.rarity === b.rarity && a.frame === b.frame && a.count === b.count && a.selected === b.selected
}

/** True when the two snapshots would render the same HUD. */
export function sameSnapshot(a: HudSnapshot, b: HudSnapshot): boolean {
  if (
    a.present !== b.present ||
    a.gold !== b.gold ||
    a.energy !== b.energy ||
    a.maxEnergy !== b.maxEnergy ||
    a.lowEnergy !== b.lowEnergy ||
    a.selectedSlot !== b.selectedSlot ||
    a.hint !== b.hint ||
    a.hintSecond !== b.hintSecond ||
    a.hintNote !== b.hintNote ||
    JSON.stringify(a.stock) !== JSON.stringify(b.stock) ||
    JSON.stringify(a.machine) !== JSON.stringify(b.machine) ||
    a.weather?.today.word !== b.weather?.today.word ||
    a.weather?.tomorrow.word !== b.weather?.tomorrow.word ||
    a.saveFailed !== b.saveFailed ||
    a.hotbar.length !== b.hotbar.length
  ) {
    return false
  }
  return a.hotbar.every((slot, i) => {
    const other = b.hotbar[i]
    return other !== undefined && sameSlot(slot, other)
  })
}

export interface SnapshotGate {
  /**
   * Offer the frame's snapshot at real time `nowMs`. Returns it when it should be published to React (the first
   * offer, or it differs from the last published one and at least `minIntervalMs` passed since that publish);
   * otherwise null. A change held back by the interval is published by a later offer.
   */
  offer(snapshot: HudSnapshot, nowMs: number): HudSnapshot | null
}

export function createSnapshotGate(minIntervalMs: number): SnapshotGate {
  let published: HudSnapshot | null = null
  let publishedAt = 0
  return {
    offer(snapshot, nowMs) {
      if (published !== null && (nowMs - publishedAt < minIntervalMs || sameSnapshot(published, snapshot))) return null
      published = snapshot
      publishedAt = nowMs
      return snapshot
    },
  }
}
