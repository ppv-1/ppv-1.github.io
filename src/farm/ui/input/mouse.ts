// Pure mouse mapping of specs/farm/ui.md rule 7.8: clicks on canvas tiles, the hover tile and the wheel gate.
// The DOM listeners live in the shell's FarmView; it passes canvas backing-px points and real-time ms here.
import { HOTBAR_SLOTS, inReach } from '../../engine/index.ts'
import type { FarmState, TileXY } from '../../engine/index.ts'
import { screenToTile, type CameraView } from '../camera.ts'
import { interactResult, type InteractResult } from '../target.ts'

/** Minimum real ms between two wheel hotbar steps. */
export const WHEEL_STEP_MS = 80

/** `outOfReach`: send nothing and show the `outOfReach` message (REJECT_MESSAGES.outOfReach). */
export type ClickOutcome = InteractResult | { kind: 'outOfReach' }

/** `MouseEvent.button` values the canvas acts on. */
const LEFT_BUTTON = 0
const RIGHT_BUTTON = 2

/**
 * A click on the canvas at map tile `tile` (from `screenToTile`; null off the map). `button` is
 * `MouseEvent.button`: 0 (left) sends `useItem` at the tile; 2 (right) runs the context action on that tile
 * (`interactResult`, so an asleep player sends `wake`). A tile out of reach gives `outOfReach`. Anything else
 * gives `none`. A left click while asleep gives `none` (only interact passes while asleep).
 */
export function mouseClick(state: FarmState, playerId: string, tile: TileXY | null, button: number): ClickOutcome {
  if (button !== LEFT_BUTTON && button !== RIGHT_BUTTON) return { kind: 'none' }
  const player = Object.prototype.hasOwnProperty.call(state.players, playerId) ? state.players[playerId] : undefined
  if (player === undefined) return { kind: 'none' }
  if (player.asleep) return button === RIGHT_BUTTON ? interactResult(state, playerId, tile) : { kind: 'none' }
  if (tile === null) return { kind: 'none' }
  if (!inReach(state, playerId, tile.x, tile.y)) return { kind: 'outOfReach' }
  if (button === LEFT_BUTTON) return { kind: 'send', action: { type: 'useItem', tx: tile.x, ty: tile.y } }
  return interactResult(state, playerId, tile)
}

/** `(selected + dir + HOTBAR_SLOTS) % HOTBAR_SLOTS`: 7 + 1 gives 0, 0 - 1 gives 7. */
export function cycleSlot(selected: number, dir: -1 | 1): number {
  return (selected + dir + HOTBAR_SLOTS) % HOTBAR_SLOTS
}

export interface WheelGate {
  /** One wheel event at real time `nowMs`: the cycle direction (down = 1), or null when ignored. */
  wheel(deltaY: number, nowMs: number): -1 | 1 | null
}

/** One step per event with `deltaY != 0`, then every event is ignored for `stepMs`. */
export function createWheelGate(stepMs: number = WHEEL_STEP_MS): WheelGate {
  let lastStep: number | null = null
  return {
    wheel(deltaY: number, nowMs: number): -1 | 1 | null {
      if (deltaY === 0 || Number.isNaN(deltaY)) return null
      if (lastStep !== null && nowMs - lastStep < stepMs) return null
      lastStep = nowMs
      return deltaY > 0 ? 1 : -1
    },
  }
}

export interface HoverTracker {
  /** The hovered tile, or null. */
  get(): TileXY | null
  /** `mousemove` on the canvas at backing-px point (px, py); returns the new hovered tile. */
  move(camera: CameraView, px: number, py: number): TileXY | null
  /** `mouseleave`, or a movement key down (`KeyResult.movementDown`): hover is cleared. */
  clear(): void
}

export function createHoverTracker(): HoverTracker {
  let hovered: TileXY | null = null
  return {
    get: () => hovered,
    move(camera: CameraView, px: number, py: number): TileXY | null {
      hovered = screenToTile(camera, px, py)
      return hovered
    },
    clear(): void {
      hovered = null
    },
  }
}
