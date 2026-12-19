import { describe, expect, it } from 'vitest'
import { createOpenGuard, SUMMARY_GUARD_MS } from './open-guard.ts'

describe('open guard of summary and ended (rule 8.5)', () => {
  it('ignores activation for SUMMARY_GUARD_MS after opening', () => {
    expect(SUMMARY_GUARD_MS).toBe(600)
    const guard = createOpenGuard(1000)
    expect(guard.accepts(1000)).toBe(false)
    expect(guard.accepts(1300)).toBe(false)
    expect(guard.accepts(1599)).toBe(false)
    expect(guard.accepts(1600)).toBe(true)
    expect(guard.accepts(1700)).toBe(true)
  })

  it('takes another window length', () => {
    expect(createOpenGuard(0, 0).accepts(0)).toBe(true)
  })
})

describe('keyboard press of the sheet button (rule 8.5)', () => {
  it('a fresh Enter or E after the guard presses the button', () => {
    const guard = createOpenGuard(0)
    expect(guard.keyActivates({ code: 'Enter', repeat: false }, 700)).toBe(true)
    expect(guard.keyActivates({ code: 'NumpadEnter', repeat: false }, 700)).toBe(true)
    expect(guard.keyActivates({ code: 'KeyE', repeat: false }, 700)).toBe(true)
  })

  it('never inside the guard, never on a held key, never on Space', () => {
    const guard = createOpenGuard(0)
    expect(guard.keyActivates({ code: 'KeyE', repeat: false }, 300)).toBe(false)
    expect(guard.keyActivates({ code: 'Enter', repeat: true }, 700)).toBe(false)
    expect(guard.keyActivates({ code: 'Space', repeat: false }, 700)).toBe(false)
    expect(guard.keyActivates({ code: 'KeyW', repeat: false }, 700)).toBe(false)
  })
})
