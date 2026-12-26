import { describe, expect, it } from 'vitest'
import { NAV_START, navReduce, OWN_KEY, pausesSolo } from './nav.ts'
import type { NavAction, NavState, OverlayId } from './nav.ts'

function run(state: NavState, ...actions: NavAction[]): NavState {
  return actions.reduce(navReduce, state)
}
const play: NavState = { screen: 'play', overlay: null, returnTo: null }
const withOverlay = (overlay: OverlayId): NavState => ({ screen: 'play', overlay, returnTo: null })

describe('navReduce (FU-AC-1)', () => {
  it('starts on the menu', () => {
    expect(NAV_START).toEqual({ screen: 'menu', overlay: null, returnTo: null })
  })

  it('goes menu to coop and back to menu', () => {
    const coop = navReduce(NAV_START, { type: 'openCoop' })
    expect(coop).toEqual({ screen: 'coop', overlay: null, returnTo: null })
    expect(navReduce(coop, { type: 'back' })).toEqual(NAV_START)
    expect(navReduce(coop, { type: 'toMenu' })).toEqual(NAV_START)
  })

  it('goes to play from menu and from coop', () => {
    expect(navReduce(NAV_START, { type: 'play' })).toEqual(play)
    expect(run(NAV_START, { type: 'openCoop' }, { type: 'play' })).toEqual(play)
  })

  it('opens pause on back during play, and toMenu leaves play', () => {
    expect(navReduce(play, { type: 'back' })).toEqual(withOverlay('pause'))
    expect(navReduce(withOverlay('pause'), { type: 'toMenu' })).toEqual(NAV_START)
  })

  it('returns from controls to pause', () => {
    const controls = navReduce(withOverlay('pause'), { type: 'open', overlay: 'controls' })
    expect(controls).toEqual({ screen: 'play', overlay: 'controls', returnTo: 'pause' })
    expect(navReduce(controls, { type: 'back' })).toEqual(withOverlay('pause'))
  })

  it('opens controls on the menu and back closes it', () => {
    const controls = navReduce(NAV_START, { type: 'open', overlay: 'controls' })
    expect(controls).toEqual({ screen: 'menu', overlay: 'controls', returnTo: null })
    expect(navReduce(controls, { type: 'back' })).toEqual(NAV_START)
  })

  it('opens the settings of a new farm over the menu or after the question, and back goes to the menu', () => {
    const sheet = navReduce(NAV_START, { type: 'open', overlay: 'newFarm' })
    expect(sheet).toEqual({ screen: 'menu', overlay: 'newFarm', returnTo: null })
    const asked = navReduce(NAV_START, { type: 'open', overlay: 'confirmNew' })
    expect(navReduce(asked, { type: 'open', overlay: 'newFarm' })).toEqual(sheet)
    expect(navReduce(sheet, { type: 'back' })).toEqual(NAV_START)
    expect(navReduce(play, { type: 'open', overlay: 'newFarm' })).toBe(play)
  })

  it('lets summary and ended replace an open overlay', () => {
    expect(navReduce(withOverlay('shop'), { type: 'open', overlay: 'summary' })).toEqual(withOverlay('summary'))
    const ended = navReduce({ screen: 'play', overlay: 'controls', returnTo: 'pause' }, { type: 'open', overlay: 'ended' })
    expect(ended).toEqual(withOverlay('ended'))
  })

  it('a close for one overlay leaves another one open', () => {
    expect(navReduce(withOverlay('liftMachine'), { type: 'close', only: 'liftMachine' })).toEqual(play)
    const shop = withOverlay('shop')
    expect(navReduce(shop, { type: 'close', only: 'liftMachine' })).toBe(shop)
    expect(navReduce(play, { type: 'close', only: 'liftMachine' })).toBe(play)
  })

  it('a stale second close leaves the summary that opened in between', () => {
    for (const only of ['liftMachine', 'lift', 'chest'] as const) {
      const close: NavAction = { type: 'close', only }
      expect(run(withOverlay(only), close, { type: 'open', overlay: 'summary' }, close)).toEqual(withOverlay('summary'))
      expect(run(withOverlay(only), { type: 'open', overlay: 'summary' }, close)).toEqual(withOverlay('summary'))
    }
  })

  it('does not close summary or ended on back, but close does', () => {
    for (const overlay of ['summary', 'ended'] as const) {
      const s = withOverlay(overlay)
      expect(navReduce(s, { type: 'back' })).toBe(s)
      expect(navReduce(s, { type: 'close' })).toEqual(play)
    }
  })

  it('closes plain overlays on back and on close', () => {
    for (const overlay of ['inventory', 'shop', 'shipping', 'pause', 'sleep'] as const) {
      expect(navReduce(withOverlay(overlay), { type: 'back' })).toEqual(play)
      expect(navReduce(withOverlay(overlay), { type: 'close' })).toEqual(play)
    }
  })

  it('returns the same object for transitions the rules do not allow', () => {
    expect(navReduce(NAV_START, { type: 'back' })).toBe(NAV_START)
    expect(navReduce(NAV_START, { type: 'close' })).toBe(NAV_START)
    expect(navReduce(NAV_START, { type: 'toMenu' })).toBe(NAV_START)
    expect(navReduce(play, { type: 'openCoop' })).toBe(play)
    expect(navReduce(play, { type: 'play' })).toBe(play)
    const unknown = { type: 'fly' } as unknown as NavAction
    expect(navReduce(play, unknown)).toBe(play)
  })
})

describe('the order board (AL-AC-26)', () => {
  it('opens only on play with no overlay, closes with Escape and close, and does not pause solo', () => {
    const board = navReduce(play, { type: 'open', overlay: 'board' })
    expect(board).toEqual(withOverlay('board'))
    expect(navReduce(NAV_START, { type: 'open', overlay: 'board' })).toBe(NAV_START)
    expect(navReduce(withOverlay('shop'), { type: 'open', overlay: 'board' })).toEqual(withOverlay('shop'))
    expect(navReduce(board, { type: 'back' })).toEqual(play)
    expect(navReduce(board, { type: 'close' })).toEqual(play)
    expect(pausesSolo(board)).toBeNull()
  })

  it('E closes the sheets that E opens, and I closes the bag', () => {
    for (const overlay of ['shop', 'shipping', 'board'] as const) expect(OWN_KEY[overlay]).toBe('KeyE')
    expect(OWN_KEY.inventory).toBe('KeyI')
    expect(OWN_KEY.sleep).toBeUndefined()
  })
})

describe('the chest and the map (CL-AC-21)', () => {
  it.each([['chest', 'KeyE'], ['map', 'KeyM']] as const)('%s opens only on play with no overlay, closes with %s and Escape, and does not pause solo', (overlay, key) => {
    const open = navReduce(play, { type: 'open', overlay })
    expect(open).toEqual(withOverlay(overlay))
    expect(navReduce(NAV_START, { type: 'open', overlay })).toBe(NAV_START)
    const shop = withOverlay('shop')
    expect(navReduce(shop, { type: 'open', overlay })).toBe(shop)
    expect(navReduce(open, { type: 'back' })).toEqual(play)
    expect(navReduce(open, { type: 'close' })).toEqual(play)
    expect(OWN_KEY[overlay]).toBe(key)
    expect(pausesSolo(open)).toBeNull()
  })
})

describe('the farm ledger and the year recap (LG-AC-27)', () => {
  it('ledger opens on play with no overlay and from pause, and goes back to where it came from', () => {
    const open = navReduce(play, { type: 'open', overlay: 'ledger' })
    expect(open).toEqual(withOverlay('ledger'))
    expect(navReduce(open, { type: 'back' })).toEqual(play)
    expect(OWN_KEY.ledger).toBe('KeyL')
    const fromPause = navReduce(withOverlay('pause'), { type: 'open', overlay: 'ledger' })
    expect(fromPause).toEqual({ screen: 'play', overlay: 'ledger', returnTo: 'pause' })
    expect(navReduce(fromPause, { type: 'back' })).toEqual(withOverlay('pause'))
    const shop = withOverlay('shop')
    expect(navReduce(shop, { type: 'open', overlay: 'ledger' })).toBe(shop)
    expect(navReduce(NAV_START, { type: 'open', overlay: 'ledger' })).toBe(NAV_START)
    expect([pausesSolo(open), pausesSolo(fromPause)]).toEqual([null, 'menu'])
  })

  it('yearEnd follows summary only, needs its button, and keeps a conflict waiting', () => {
    const recap = navReduce(withOverlay('summary'), { type: 'open', overlay: 'yearEnd' })
    expect(recap).toEqual(withOverlay('yearEnd'))
    expect(navReduce(play, { type: 'open', overlay: 'yearEnd' })).toBe(play)
    expect(navReduce(recap, { type: 'back' })).toBe(recap)
    expect(navReduce(recap, { type: 'open', overlay: 'conflict' })).toBe(recap)
    expect(navReduce(recap, { type: 'close' })).toEqual(play)
    // The session itself holds the pause of the summary until both are closed.
    expect(pausesSolo(recap)).toBeNull()
  })
})

describe('overlay rules and pausesSolo (FU-AC-2)', () => {
  it('refuses inventory over shop and confirmNew on play', () => {
    const shop = withOverlay('shop')
    expect(navReduce(shop, { type: 'open', overlay: 'inventory' })).toBe(shop)
    expect(navReduce(play, { type: 'open', overlay: 'confirmNew' })).toBe(play)
  })

  it('opens the five plain overlays only over an empty play screen', () => {
    for (const overlay of ['inventory', 'shop', 'shipping', 'pause', 'sleep'] as const) {
      expect(navReduce(play, { type: 'open', overlay })).toEqual(withOverlay(overlay))
    }
  })

  it('refuses controls on play without pause, and play overlays on the menu and coop', () => {
    expect(navReduce(play, { type: 'open', overlay: 'controls' })).toBe(play)
    expect(navReduce(NAV_START, { type: 'open', overlay: 'inventory' })).toBe(NAV_START)
    expect(navReduce(NAV_START, { type: 'open', overlay: 'summary' })).toBe(NAV_START)
    const coop = navReduce(NAV_START, { type: 'openCoop' })
    expect(navReduce(coop, { type: 'open', overlay: 'controls' })).toBe(coop)
    const menuControls = navReduce(NAV_START, { type: 'open', overlay: 'controls' })
    expect(navReduce(menuControls, { type: 'open', overlay: 'confirmNew' })).toBe(menuControls)
  })

  it('pauses solo for pause and controls on play only', () => {
    expect(pausesSolo(withOverlay('pause'))).toBe('menu')
    expect(pausesSolo({ screen: 'play', overlay: 'controls', returnTo: 'pause' })).toBe('menu')
    expect(pausesSolo(play)).toBeNull()
    for (const overlay of ['inventory', 'shop', 'shipping', 'summary', 'sleep', 'ended'] as const) {
      expect(pausesSolo(withOverlay(overlay))).toBeNull()
    }
    expect(pausesSolo({ screen: 'menu', overlay: 'controls', returnTo: null })).toBeNull()
    expect(pausesSolo(NAV_START)).toBeNull()
  })
})

describe('account overlays (FU-AC-43)', () => {
  const onMenu = (overlay: OverlayId): NavState => ({ screen: 'menu', overlay, returnTo: null })

  it('opens each over the empty menu only, and back closes it', () => {
    for (const overlay of ['signIn', 'account', 'newWorld', 'openFriends', 'deleteWorld', 'upload', 'conflict'] as const) {
      const opened = navReduce(NAV_START, { type: 'open', overlay })
      expect(opened).toEqual(onMenu(overlay))
      expect(navReduce(opened, { type: 'back' })).toEqual(NAV_START)
      expect(navReduce(onMenu('controls'), { type: 'open', overlay })).toEqual(onMenu('controls'))
      if (overlay !== 'conflict') expect(navReduce(play, { type: 'open', overlay })).toBe(play)
    }
  })

  it('reaches deleteAccount only from account, and back returns there', () => {
    expect(navReduce(NAV_START, { type: 'open', overlay: 'deleteAccount' })).toBe(NAV_START)
    const confirm = navReduce(onMenu('account'), { type: 'open', overlay: 'deleteAccount' })
    expect(confirm).toEqual({ screen: 'menu', overlay: 'deleteAccount', returnTo: 'account' })
    expect(navReduce(confirm, { type: 'back' })).toEqual(onMenu('account'))
    expect(navReduce(confirm, { type: 'close' })).toEqual(NAV_START)
  })

  it('opens a conflict over play but not over the summary, pauses, and ignores Escape', () => {
    const conflict = navReduce(withOverlay('shop'), { type: 'open', overlay: 'conflict' })
    expect(conflict).toEqual(withOverlay('conflict'))
    expect(pausesSolo(conflict)).toBe('menu')
    expect(navReduce(conflict, { type: 'open', overlay: 'conflict' })).toBe(conflict)
    expect(navReduce(conflict, { type: 'back' })).toBe(conflict)
    expect(navReduce(conflict, { type: 'close' })).toEqual(play)
    const summary = withOverlay('summary')
    expect(navReduce(summary, { type: 'open', overlay: 'conflict' })).toBe(summary)
  })
})

describe('guide overlay (FU-AC-55)', () => {
  it('opens on the menu over nothing and backs out to nothing', () => {
    const open = navReduce(NAV_START, { type: 'open', overlay: 'guide' })
    expect(open).toEqual({ screen: 'menu', overlay: 'guide', returnTo: null })
    expect(navReduce(open, { type: 'back' })).toEqual(NAV_START)
  })
  it('opens on play only from pause and backs to pause', () => {
    expect(navReduce(play, { type: 'open', overlay: 'guide' })).toBe(play)
    const inv = withOverlay('inventory')
    expect(navReduce(inv, { type: 'open', overlay: 'guide' })).toBe(inv)
    const open = navReduce(withOverlay('pause'), { type: 'open', overlay: 'guide' })
    expect(open).toEqual({ screen: 'play', overlay: 'guide', returnTo: 'pause' })
    expect(navReduce(open, { type: 'back' })).toEqual(withOverlay('pause'))
    expect(pausesSolo(open)).toBe('menu')
  })
})
