// Join, leave, slot selection and inventory moves (specs/farm/game.md rules 12.4, 12.5, 13). Owner: Group C, FE6.
// Depends on: constants, common (getPlayer, getAbsent, copyRecord, checkAwakeActor, setOwn), map (spawnCentre, spawnTile), movement (isClaimed),
// inventory (starterRecord, moveStack).
// check<X>/apply<X> contract: see the header of economy.ts (check reads only, runs the rule-15.2 row in order;
// apply assumes the check passed, mutates, stamps events with t = state.time).
import { checkAwakeActor, copyRecord, getAbsent, getPlayer, setOwn } from './common.ts'
import { grantTools } from './clearing.ts'
import { CLEARING_TOOLS_ON, MAX_PLAYERS } from './constants.ts'
import { moveStack, starterRecord } from './inventory.ts'
import { spawnCentre, spawnTile } from './map.ts'
import { isClaimed } from './movement.ts'
import { maxEnergy } from './skills.ts'
import type {
  FarmState,
  GameEvent,
  JoinIntent,
  LeaveIntent,
  MoveItemIntent,
  PlayerRecord,
  RejectReason,
  SelectSlotIntent,
} from './types.ts'

function presentCount(state: FarmState): number {
  let n = 0
  for (const id in state.players) if (state.players[id] !== undefined) n++
  return n
}

/** Rule 15.2 `join` row: `alreadyPresent` if the id is present, else `farmFull` if MAX_PLAYERS are present. */
export function checkJoin(state: FarmState, intent: JoinIntent): RejectReason | null {
  if (getPlayer(state, intent.playerId) !== null) return 'alreadyPresent'
  if (presentCount(state) >= MAX_PLAYERS) return 'farmFull'
  return null
}

/**
 * Rule 13.2 effect: record = copy of `intent.record` if not null, else the `absent` record if any, else
 * `starterRecord`; `name = intent.name`; energy cut to `maxEnergy` (almanac.md rule 14.6);
 * delete `absent[playerId]`; `spawnIndex = lowestFreeSpawn(state)`;
 * position = `spawnCentre(freeSpawnPoint(...))`, facing 'down', moveX = moveY = 0, asleep false. Appends
 * `playerJoined { t: state.time, playerId, name, restored }` (restored false only for a starter kit).
 */
export function applyJoin(state: FarmState, intent: JoinIntent, events: GameEvent[]): void {
  const id = intent.playerId
  const absent = getAbsent(state, id)
  let record: PlayerRecord
  let restored = true
  if (intent.record !== null) record = copyRecord(intent.record)
  else if (absent !== null) record = copyRecord(absent)
  else {
    record = starterRecord(id, intent.name, maxEnergy(state))
    restored = false
  }
  if (CLEARING_TOOLS_ON) grantTools(record) // a new record too: slots 3 and 4 are its first empty ones (clearing.md rule 4.2)
  if (absent !== null) Reflect.deleteProperty(state.absent, id)
  const spawnIndex = lowestFreeSpawn(state)
  const at = spawnCentre(freeSpawnPoint(state, spawnIndex, id))
  setOwn(state.players, id, {
    ...record,
    id,
    name: intent.name,
    energy: Math.min(record.energy, maxEnergy(state)),
    x: at.x,
    y: at.y,
    facing: 'down',
    moveX: 0,
    moveY: 0,
    run: false,
    asleep: false,
    spawnIndex,
    line: null,
  })
  state.mostPlayers = Math.max(state.mostPlayers, presentCount(state)) // pantry.md rule 6.4a
  events.push({ type: 'playerJoined', t: state.time, playerId: id, name: intent.name, restored })
}

/**
 * Rule 13.2: the spawn point to arrive on: `preferred`, or the lowest one no awake player claims if it is claimed.
 * One of the MAX_PLAYERS points is always free, since at most MAX_PLAYERS - 1 others are present.
 */
function freeSpawnPoint(state: FarmState, preferred: number, id: string): number {
  const free = (i: number): boolean => {
    const tile = spawnTile(i)
    return !isClaimed(state, tile.x, tile.y, id)
  }
  if (free(preferred)) return preferred
  for (let i = 0; i < MAX_PLAYERS; i++) if (free(i)) return i
  return preferred
}

/** Lowest spawn index 0..MAX_PLAYERS-1 not used by a present player. Assumes fewer than MAX_PLAYERS present. */
export function lowestFreeSpawn(state: FarmState): number {
  for (let i = 0; i < MAX_PLAYERS; i++) {
    let used = false
    for (const id in state.players) {
      if (state.players[id]?.spawnIndex === i) {
        used = true
        break
      }
    }
    if (!used) return i
  }
  return 0
}

/** Rule 15.2 `leave` row: `unknownPlayer`. (Leave works while asleep.) */
export function checkLeave(state: FarmState, intent: LeaveIntent): RejectReason | null {
  return getPlayer(state, intent.playerId) === null ? 'unknownPlayer' : null
}

/**
 * Rule 13.3 effect: `absent[id] = copyRecord(player)`; delete `players[id]`. Appends `playerLeft { t: state.time,
 * playerId }`. A resulting all-asleep day end is the tick loop's job (farm.runTick), not this function's.
 */
export function applyLeave(state: FarmState, intent: LeaveIntent, events: GameEvent[]): void {
  const id = intent.playerId
  const player = getPlayer(state, id)
  if (player === null) return
  setOwn(state.absent, id, copyRecord(player))
  Reflect.deleteProperty(state.players, id)
  events.push({ type: 'playerLeft', t: state.time, playerId: id })
}

/** Rule 15.2 `selectSlot` row: `unknownPlayer`, `asleep`. */
export function checkSelectSlot(state: FarmState, intent: SelectSlotIntent): RejectReason | null {
  return checkAwakeActor(state, intent.playerId)
}

/** Rule 12.5: `selectedSlot = slot`; a line comes in (pantry.md rule 1.5). Emits nothing (rule 15.4). */
export function applySelectSlot(state: FarmState, intent: SelectSlotIntent, events: GameEvent[]): void {
  void events
  const player = getPlayer(state, intent.playerId)
  if (player === null) return
  player.selectedSlot = intent.slot
  player.line = null
}

/** Rule 15.2 `moveItem` row: `unknownPlayer`, `asleep`, `sameSlot` (from == to), `emptySlot` (from is null). */
export function checkMoveItem(state: FarmState, intent: MoveItemIntent): RejectReason | null {
  const actor = checkAwakeActor(state, intent.playerId)
  if (actor !== null) return actor
  if (intent.from === intent.to) return 'sameSlot'
  const player = getPlayer(state, intent.playerId)
  if (player === null || (player.inventory[intent.from] ?? null) === null) return 'emptySlot'
  return null
}

/** Rule 12.4: `inventory.moveStack(player.inventory, from, to)`; a line comes in (pantry.md rule 1.5). Emits nothing (rule 15.4). */
export function applyMoveItem(state: FarmState, intent: MoveItemIntent, events: GameEvent[]): void {
  void events
  const player = getPlayer(state, intent.playerId)
  if (player === null) return
  moveStack(player.inventory, intent.from, intent.to)
  player.line = null
}
