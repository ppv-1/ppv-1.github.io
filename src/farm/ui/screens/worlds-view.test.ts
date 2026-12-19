import { describe, expect, it } from 'vitest'
import type { AccountsState, WorldRow } from '../../account/types.ts'
import {
  atWorldLimit,
  cloudReach,
  copyWorldName,
  signInErrorPlace,
  suggestedWorldName,
  whenText,
  WORLD_LIMIT_TEXT,
  worldMaking,
  worldRowView,
  worldsMenu,
} from './worlds-view.ts'

const UTC = () => 0
const NOW = Date.UTC(2026, 11, 19, 15, 30)
const row = (over: Partial<WorldRow> = {}): WorldRow => ({
  id: 'u-0',
  name: 'Rosehill',
  kind: 'solo',
  isOwner: true,
  memberCount: 1,
  date: { season: 'spring', day: 3, year: 1 },
  readable: 'ok',
  lastPlayed: Date.UTC(2026, 11, 19, 14, 2),
  source: 'cloud',
  ...over,
})

describe('whenText (FU-AC-44)', () => {
  it('uses the local calendar day', () => {
    expect(whenText(Date.UTC(2026, 11, 19, 14, 2), NOW, UTC)).toBe('today 14:02')
    expect(whenText(Date.UTC(2026, 11, 18, 23, 59), NOW, UTC)).toBe('yesterday 23:59')
    expect(whenText(Date.UTC(2026, 11, 12, 9, 0), NOW, UTC)).toBe('12 Dec')
    expect(whenText(Date.UTC(2025, 11, 12, 9, 0), NOW, UTC)).toBe('12 Dec 2025')
    // UTC+8: 23:59 UTC yesterday is this morning there.
    expect(whenText(Date.UTC(2026, 11, 18, 23, 59), NOW, () => -480)).toBe('today 07:59')
  })

  it('reads each moment in its own daylight-saving offset', () => {
    const tz = (at: number): number => (at < Date.UTC(2026, 9, 25) ? -120 : -60)
    expect(whenText(Date.UTC(2026, 9, 24, 22, 30), Date.UTC(2026, 9, 25, 10, 0), tz)).toBe('today 00:30')
  })
})

describe('worldRowView (FU-AC-44)', () => {
  it('offers Play and Open to friends for a solo world', () => {
    expect(worldRowView(row(), NOW, UTC)).toEqual({
      id: 'u-0',
      name: 'Rosehill',
      date: 'Spring 3, year 1',
      detail: 'Solo, played today 14:02',
      blocked: null,
      action: 'play',
      canShare: true,
      removal: 'delete',
    })
    expect(worldRowView(row({ source: 'device' }), NOW, UTC)).toMatchObject({ action: 'play', canShare: false, removal: null })
  })

  it('offers Open for a co-op world with its member count', () => {
    expect(worldRowView(row({ kind: 'coop', memberCount: 3, isOwner: false }), NOW, UTC)).toMatchObject({
      detail: 'Co-op, 3 members, played today 14:02',
      action: 'open',
      canShare: false,
      removal: 'leave',
    })
    expect(worldRowView(row({ kind: 'coop' }), NOW, UTC).detail).toMatch(/^Co-op, 1 member,/)
    expect(worldRowView(row({ kind: 'coop' }), NOW, UTC).removal).toBe('delete')
  })

  it('never offers an unreadable or newer save, and says it is untouched', () => {
    for (const readable of ['corrupt', 'newer'] as const) {
      const view = worldRowView(row({ readable, date: null }), NOW, UTC)
      expect(view).toMatchObject({ action: null, canShare: false, date: null, removal: 'delete' })
      expect(view.blocked).toMatch(/The save is untouched\.$/)
    }
  })
})

describe('limits and names (FU-AC-44)', () => {
  it('counts only owned worlds', () => {
    const ten = Array.from({ length: 10 }, (_, i) => row({ id: `u-${i}` }))
    expect(atWorldLimit(ten)).toBe(true)
    expect(atWorldLimit([...ten.slice(1), row({ isOwner: false })])).toBe(false)
  })

  it('suggests a valid world name for the longest player name', () => {
    expect(suggestedWorldName('Ada')).toBe("Ada's farm")
    expect(suggestedWorldName('X'.repeat(16))).toBe(`${'X'.repeat(16)}'s farm`)
  })
})

describe('signInErrorPlace (FU-AC-44)', () => {
  it('puts each error at the control it is about', () => {
    expect(signInErrorPlace('cancelled', 'google')).toBeNull()
    expect(signInErrorPlace('popupBlocked', 'google')).toBe('google')
    expect(signInErrorPlace('emailInUse', 'email')).toBe('email')
    expect(signInErrorPlace('badEmail', 'reset')).toBe('email')
    expect(signInErrorPlace('badCredentials', 'email')).toBe('password')
    expect(signInErrorPlace('weakPassword', 'email')).toBe('password')
    expect(signInErrorPlace('offline', 'email')).toBe('form')
  })
})

const ADA = { uid: 'u', label: 'ada@example.com', playerId: 'a'.repeat(32) }
const account = (over: Partial<AccountsState>): AccountsState => ({ phase: 'signedIn', user: ADA, worlds: [], worldsPhase: 'ready', ...over })

describe('menu by account state (FU-AC-48)', () => {
  it('uses the wide menu for a known account only, also while it loads', () => {
    expect(worldsMenu(account({}))).toBe(true)
    expect(worldsMenu(account({ phase: 'loading', worldsPhase: 'idle' }))).toBe(true)
    expect(worldsMenu(account({ phase: 'unavailable', worldsPhase: 'offline' }))).toBe(true)
    for (const phase of ['off', 'signedOut', 'loading', 'unavailable'] as const) {
      expect(worldsMenu(account({ phase, user: null, worldsPhase: 'idle' }))).toBe(false)
    }
  })

  it('knows when the cloud is out of reach, also while another try runs', () => {
    expect(cloudReach(account({}))).toBe('ok')
    expect(cloudReach(account({ worldsPhase: 'loading' }))).toBe('ok')
    expect(cloudReach(account({ worldsPhase: 'offline' }))).toBe('cloud')
    expect(cloudReach(account({ worldsPhase: 'loading', worlds: [row({ source: 'device' })] }))).toBe('cloud')
    expect(cloudReach(account({ phase: 'unavailable', worldsPhase: 'offline' }))).toBe('account')
    expect(cloudReach(account({ phase: 'loading', worldsPhase: 'offline' }))).toBe('account')
    expect(cloudReach(account({ phase: 'loading', worldsPhase: 'idle' }))).toBe('ok')
  })

  it('lets a world be made only with the cloud and a free place, and says why not', () => {
    const ten = Array.from({ length: 10 }, (_, i) => row({ id: `u-${i}` }))
    expect(worldMaking(account({}))).toEqual({ can: true, reason: null })
    expect(worldMaking(account({ worlds: ten }))).toEqual({ can: false, reason: WORLD_LIMIT_TEXT })
    expect(worldMaking(account({ worldsPhase: 'offline' }))).toEqual({ can: false, reason: expect.stringMatching(/cloud/) })
    expect(worldMaking(account({ phase: 'unavailable', worldsPhase: 'offline' }))).toEqual({ can: false, reason: expect.stringMatching(/account/) })
    expect(worldMaking(account({ phase: 'loading', worldsPhase: 'idle' }))).toEqual({ can: false, reason: null })
    // The limit is not known before the first list, and its rows would push the button away.
    expect(worldMaking(account({ worldsPhase: 'loading' }))).toEqual({ can: false, reason: null })
    expect(worldMaking(account({ worldsPhase: 'loading', worlds: [row()] })).can).toBe(true)
  })
})

describe('copyWorldName (FU-AC-48)', () => {
  it('numbers a name that is taken, within the length limit', () => {
    expect(copyWorldName('Ada', [])).toBe("Ada's farm")
    expect(copyWorldName('Ada', [row({ name: "Ada's farm" })])).toBe("Ada's farm 2")
    expect(copyWorldName('Ada', [row({ name: "Ada's farm" }), row({ name: "Ada's farm 2" })])).toBe("Ada's farm 3")
    const long = suggestedWorldName('X'.repeat(16))
    const numbered = copyWorldName('X'.repeat(16), [row({ name: long })])
    expect(numbered).toMatch(/ 2$/)
    expect(numbered.length).toBeLessThanOrEqual(24)
  })
})
