import { describe, expect, it } from 'vitest'
import { INITIAL_NAV, navReduce } from './nav.ts'
import type { NavAction, NavState } from './nav.ts'

const run = (start: NavState, ...actions: NavAction[]): NavState => actions.reduce(navReduce, start)

describe('navReduce allowed transitions (U-AC-1)', () => {
  it('menu goes to sprint, versus-entry and settings', () => {
    expect(navReduce(INITIAL_NAV, { type: 'startSprint' }).screen).toBe('sprint')
    expect(navReduce(INITIAL_NAV, { type: 'openVersus' }).screen).toBe('versus-entry')
    expect(navReduce(INITIAL_NAV, { type: 'openSettings' })).toEqual({ screen: 'settings', returnTo: 'menu' })
  })
  it('settings returns to menu or versus-room', () => {
    expect(run(INITIAL_NAV, { type: 'openSettings' }, { type: 'back' })).toEqual(INITIAL_NAV)
    const room: NavState = { screen: 'versus-room', returnTo: null }
    expect(run(room, { type: 'openSettings' }, { type: 'back' })).toEqual(room)
  })
  it('sprint and versus-entry return to menu', () => {
    expect(run(INITIAL_NAV, { type: 'startSprint' }, { type: 'toMenu' })).toEqual(INITIAL_NAV)
    expect(run(INITIAL_NAV, { type: 'openVersus' }, { type: 'toMenu' })).toEqual(INITIAL_NAV)
  })
  it('versus-entry to room to play and back to room', () => {
    const s = run(INITIAL_NAV, { type: 'openVersus' }, { type: 'enterRoom' })
    expect(s.screen).toBe('versus-room')
    const p = navReduce(s, { type: 'startMatch' })
    expect(p.screen).toBe('versus-play')
    expect(navReduce(p, { type: 'matchEnded' }).screen).toBe('versus-room')
  })
  it('room and play can leave to menu', () => {
    expect(navReduce({ screen: 'versus-room', returnTo: null }, { type: 'toMenu' }).screen).toBe('menu')
    expect(navReduce({ screen: 'versus-play', returnTo: null }, { type: 'toMenu' }).screen).toBe('menu')
  })
})

describe('navReduce refused transitions (U-AC-2)', () => {
  it('returns the same state object', () => {
    const sprint: NavState = { screen: 'sprint', returnTo: null }
    const play: NavState = { screen: 'versus-play', returnTo: null }
    expect(navReduce(sprint, { type: 'startMatch' })).toBe(sprint)
    expect(navReduce(sprint, { type: 'openSettings' })).toBe(sprint)
    expect(navReduce(play, { type: 'openSettings' })).toBe(play)
    expect(navReduce(INITIAL_NAV, { type: 'back' })).toBe(INITIAL_NAV)
    expect(navReduce(INITIAL_NAV, { type: 'startMatch' })).toBe(INITIAL_NAV)
    const entry: NavState = { screen: 'versus-entry', returnTo: null }
    expect(navReduce(entry, { type: 'openSettings' })).toBe(entry)
  })
})
