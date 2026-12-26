// Navigation reducer (ui.md rule 1). No router, no URL change.

export type ScreenId = 'menu' | 'settings' | 'sprint' | 'versus-entry' | 'versus-room' | 'versus-play'

export interface NavState {
  screen: ScreenId
  /** Where `settings` returns to: `menu` or `versus-room`; null on every other screen. */
  returnTo: ScreenId | null
}

export type NavAction =
  | { type: 'startSprint' }
  | { type: 'openVersus' }
  | { type: 'openSettings' }
  | { type: 'back' }
  | { type: 'toMenu' }
  | { type: 'enterRoom' }
  | { type: 'startMatch' }
  | { type: 'matchEnded' }

export const INITIAL_NAV: NavState = { screen: 'menu', returnTo: null }

function at(screen: ScreenId): NavState {
  return { screen, returnTo: null }
}

/** Unknown transitions return the very same state object. */
export function navReduce(state: NavState, action: NavAction): NavState {
  switch (state.screen) {
    case 'menu':
      if (action.type === 'startSprint') return at('sprint')
      if (action.type === 'openVersus') return at('versus-entry')
      if (action.type === 'openSettings') return { screen: 'settings', returnTo: 'menu' }
      return state
    case 'settings':
      if (action.type === 'back' && state.returnTo !== null) return at(state.returnTo)
      return state
    case 'sprint':
      return action.type === 'toMenu' ? at('menu') : state
    case 'versus-entry':
      if (action.type === 'toMenu') return at('menu')
      if (action.type === 'enterRoom') return at('versus-room')
      return state
    case 'versus-room':
      if (action.type === 'toMenu') return at('menu')
      if (action.type === 'startMatch') return at('versus-play')
      if (action.type === 'openSettings') return { screen: 'settings', returnTo: 'versus-room' }
      return state
    case 'versus-play':
      if (action.type === 'matchEnded') return at('versus-room')
      if (action.type === 'toMenu') return at('menu')
      return state
  }
}
