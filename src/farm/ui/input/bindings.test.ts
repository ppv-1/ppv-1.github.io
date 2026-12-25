import { describe, expect, it } from 'vitest'
import { actionOf, DEFAULT_BINDINGS, FARM_ACTIONS, keyLabel, LEDGER_ON } from './bindings.ts'

describe('DEFAULT_BINDINGS (FU-AC-4)', () => {
  it('equals the rule 6 table', () => {
    expect(DEFAULT_BINDINGS).toEqual({
      moveUp: ['KeyW', 'ArrowUp'],
      moveDown: ['KeyS', 'ArrowDown'],
      moveLeft: ['KeyA', 'ArrowLeft'],
      moveRight: ['KeyD', 'ArrowRight'],
      run: ['ShiftLeft', 'ShiftRight'],
      use: ['Space'],
      interact: ['KeyE'],
      slot1: ['Digit1', 'Numpad1'],
      slot2: ['Digit2', 'Numpad2'],
      slot3: ['Digit3', 'Numpad3'],
      slot4: ['Digit4', 'Numpad4'],
      slot5: ['Digit5', 'Numpad5'],
      slot6: ['Digit6', 'Numpad6'],
      slot7: ['Digit7', 'Numpad7'],
      slot8: ['Digit8', 'Numpad8'],
      slotPrev: ['KeyQ'],
      slotNext: ['KeyR'],
      inventory: ['KeyI'],
      map: ['KeyM'],
      ledger: ['KeyL'],
      pause: ['Escape'],
      ping: ['KeyF'],
      cheer: ['KeyC'],
    })
    // The ledger's key is free until the book is released.
    expect([...FARM_ACTIONS].sort()).toEqual(Object.keys(DEFAULT_BINDINGS).filter((action) => LEDGER_ON || action !== 'ledger').sort())
    expect(actionOf('KeyL')).toBe(LEDGER_ON ? 'ledger' : null)
  })

  it('puts no code in two actions, and actionOf maps each code back', () => {
    const codes = FARM_ACTIONS.flatMap((a) => DEFAULT_BINDINGS[a])
    expect(new Set(codes).size).toBe(codes.length)
    for (const a of FARM_ACTIONS) for (const c of DEFAULT_BINDINGS[a]) expect(actionOf(c)).toBe(a)
    expect(actionOf('KeyZ')).toBeNull()
  })

  it('keyLabel covers every bound code', () => {
    expect(keyLabel('KeyW')).toBe('W')
    expect(keyLabel('ArrowUp')).toBe('Up')
    expect(keyLabel('ShiftLeft')).toBe('Shift')
    expect(keyLabel('ShiftRight')).toBe('Shift')
    expect(keyLabel('Space')).toBe('Space')
    expect(keyLabel('Digit1')).toBe('1')
    expect(keyLabel('Numpad1')).toBe('Num 1')
    expect(keyLabel('Escape')).toBe('Esc')
    for (const a of FARM_ACTIONS) {
      for (const c of DEFAULT_BINDINGS[a]) {
        const label = keyLabel(c)
        if (c !== 'Space') expect(label).not.toBe(c)
        expect(label.length).toBeGreaterThan(0)
        expect(label.length).toBeLessThanOrEqual(6)
      }
    }
  })
})
