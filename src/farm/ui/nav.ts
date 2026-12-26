// Screen and overlay navigation of Tillwick (specs/farm/ui.md rule 8). Pure: one reducer, no React or DOM.
import type { PauseReason } from './session/solo.ts'

export type ScreenId = 'menu' | 'coop' | 'play'
export type OverlayId =
  | 'inventory'
  | 'shop'
  | 'shipping'
  | 'board'
  | 'chest'
  | 'map'
  /** The book (ledger.md rule 8.1); `yearEnd` is the one after winter's last summary (rule 8.7). */
  | 'ledger'
  /** The question before a pen or tree is lifted (stock.md rule 15.5). */
  | 'lift'
  /** The question on the card of a busy machine (pantry.md rule 7.2e). */
  | 'liftMachine'
  | 'summary'
  | 'yearEnd'
  | 'pause'
  | 'controls'
  | 'guide'
  | 'sleep'
  | 'confirmNew'
  | 'newFarm'
  | 'ended'
  | 'signIn'
  | 'account'
  | 'deleteAccount'
  | 'newWorld'
  | 'openFriends'
  | 'deleteWorld'
  | 'upload'
  | 'conflict'
export interface NavState {
  screen: ScreenId
  overlay: OverlayId | null
  returnTo: OverlayId | null
}
export type NavAction =
  | { type: 'openCoop' }
  | { type: 'play' }
  | { type: 'open'; overlay: OverlayId }
  | { type: 'back' }
  /** `only` closes nothing but that overlay: for effects and frame loops, whose view of what is open can be old. */
  | { type: 'close'; only?: OverlayId }
  | { type: 'toMenu' }

/** Rule 8.1: the app starts on the menu with nothing open. */
export const NAV_START: NavState = Object.freeze({ screen: 'menu', overlay: null, returnTo: null })

/** Overlays the play screen opens only over an empty screen (rule 8.2). */
const PLAY_PLAIN_OVERLAYS: readonly OverlayId[] = ['inventory', 'shop', 'shipping', 'board', 'chest', 'map', 'ledger', 'lift', 'liftMachine', 'pause', 'sleep']
const MENU_OVERLAYS: readonly OverlayId[] = ['controls', 'guide', 'confirmNew', 'newFarm', 'signIn', 'account', 'newWorld', 'openFriends', 'deleteWorld', 'upload', 'conflict']
/** These need their own button; Escape does not close them (rule 8.3). */
const BUTTON_ONLY_OVERLAYS: readonly OverlayId[] = ['summary', 'yearEnd', 'ended']

/** The key that opened an overlay also closes it (rule 8.3). */
export const OWN_KEY: Readonly<Partial<Record<OverlayId, string>>> = { inventory: 'KeyI', shop: 'KeyE', shipping: 'KeyE', board: 'KeyE', chest: 'KeyE', map: 'KeyM', ledger: 'KeyL' }

function to(screen: ScreenId, overlay: OverlayId | null = null, returnTo: OverlayId | null = null): NavState {
  return { screen, overlay, returnTo }
}

function open(state: NavState, overlay: OverlayId): NavState {
  if (state.screen === 'menu') {
    if (overlay === 'deleteAccount') return state.overlay === 'account' ? to('menu', 'deleteAccount', 'account') : state
    // The question before replacing a farm leads to the settings of the new one (almanac.md rule 14.8e).
    if (overlay === 'newFarm' && state.overlay === 'confirmNew') return to('menu', overlay)
    return state.overlay === null && MENU_OVERLAYS.includes(overlay) ? to('menu', overlay) : state
  }
  if (state.screen !== 'play') return state
  if (overlay === 'summary' || overlay === 'ended') return to('play', overlay)
  if (overlay === 'yearEnd') return state.overlay === 'summary' ? to('play', overlay) : state
  // A conflict opens by itself, but never over the day summary or the year recap: the shell asks again until it is open (rule 16.2).
  if (overlay === 'conflict') return state.overlay === 'summary' || state.overlay === 'yearEnd' || state.overlay === 'conflict' ? state : to('play', 'conflict')
  if (overlay === 'controls' || overlay === 'guide') return state.overlay === 'pause' ? to('play', overlay, 'pause') : state
  if (overlay === 'ledger' && state.overlay === 'pause') return to('play', overlay, 'pause')
  return state.overlay === null && PLAY_PLAIN_OVERLAYS.includes(overlay) ? to('play', overlay) : state
}

function back(state: NavState): NavState {
  const { overlay } = state
  if (overlay === 'controls' || overlay === 'guide' || overlay === 'ledger' || overlay === 'deleteAccount') return to(state.screen, state.returnTo)
  // Before play a conflict can be left for later; over play the farm cannot go on without an answer.
  if (overlay === 'conflict' && state.screen === 'play') return state
  if (overlay !== null) return BUTTON_ONLY_OVERLAYS.includes(overlay) ? state : to(state.screen)
  if (state.screen === 'play') return to('play', 'pause')
  if (state.screen === 'coop') return to('menu')
  return state
}

/** Rule 8.1 to 8.3. A transition the rules do not allow returns the same object, so callers can skip a render. */
export function navReduce(state: NavState, action: NavAction): NavState {
  switch (action.type) {
    case 'openCoop':
      return state.screen === 'menu' ? to('coop') : state
    case 'play':
      return state.screen === 'menu' || state.screen === 'coop' ? to('play') : state
    case 'toMenu':
      return state.screen === 'play' || state.screen === 'coop' ? to('menu') : state
    case 'open':
      return open(state, action.overlay)
    case 'back':
      return back(state)
    case 'close':
      return state.overlay === null || (action.only !== undefined && action.only !== state.overlay) ? state : to(state.screen)
    default:
      return state
  }
}

/** Rule 8.4: the shell's `menu` pause reason. `summary` is set by the session itself, `hidden` by visibility. */
export function pausesSolo(state: NavState): PauseReason | null {
  if (state.screen !== 'play') return null
  // Opened with its key the book does not pause (ledger.md rule 8.1b).
  if (state.overlay === 'ledger') return state.returnTo === 'pause' ? 'menu' : null
  return state.overlay === 'pause' || state.overlay === 'controls' || state.overlay === 'guide' || state.overlay === 'conflict' ? 'menu' : null
}
