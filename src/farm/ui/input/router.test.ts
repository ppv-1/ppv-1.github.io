import { describe, expect, it } from 'vitest'
import { createInputRouter, type InputRouter, type KeyInput } from './router.ts'

function down(code: string, extra: Partial<KeyInput> = {}): KeyInput {
  return { type: 'down', code, repeat: false, ctrlKey: false, metaKey: false, altKey: false, inTextField: false, ...extra }
}
function up(code: string, extra: Partial<KeyInput> = {}): KeyInput {
  return { ...down(code, extra), type: 'up' }
}
function on(): InputRouter {
  return createInputRouter({ enabled: true })
}

describe('router filters (FU-AC-5)', () => {
  it('a repeat down gives nothing and is not prevented', () => {
    const r = on()
    expect(r.key(down('Space', { repeat: true }))).toEqual({ commands: [], preventDefault: false, movementDown: false })
  })

  it('Ctrl, Meta and Alt downs and text-field events give nothing and are not prevented', () => {
    const r = on()
    for (const extra of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { inTextField: true }]) {
      const res = r.key(down('KeyW', extra))
      expect(res.commands).toEqual([])
      expect(res.preventDefault).toBe(false)
    }
    expect(r.key(up('KeyW', { inTextField: true })).preventDefault).toBe(false)
  })

  it('a disabled router gives nothing', () => {
    const r = createInputRouter()
    expect(r.enabled).toBe(false)
    expect(r.key(down('KeyW')).commands).toEqual([])
    expect(r.key(down('Space')).commands).toEqual([])
    expect(r.key(down('Space')).preventDefault).toBe(false)
  })

  it('reads code, not key: KeyW moves up whatever the layout letter', () => {
    const r = on()
    const input = { ...down('KeyW'), key: 'z' }
    expect(r.key(input).commands).toEqual([{ kind: 'move', run: false, dx: 0, dy: -1 }])
  })

  it('unbound codes are ignored and not prevented', () => {
    expect(on().key(down('KeyZ'))).toEqual({ commands: [], preventDefault: false, movementDown: false })
  })

  it('maps each discrete action and prevents the bound code', () => {
    const r = on()
    expect(r.key(down('Space'))).toEqual({ commands: [{ kind: 'use' }], preventDefault: true, movementDown: false })
    r.key(up('Space'))
    expect(r.key(down('KeyE')).commands).toEqual([{ kind: 'interact' }])
    expect(r.key(down('Digit1')).commands).toEqual([{ kind: 'slot', slot: 0 }])
    expect(r.key(down('Numpad8')).commands).toEqual([{ kind: 'slot', slot: 7 }])
    expect(r.key(down('KeyQ')).commands).toEqual([{ kind: 'cycle', dir: -1 }])
    expect(r.key(down('KeyR')).commands).toEqual([{ kind: 'cycle', dir: 1 }])
    expect(r.key(down('KeyI')).commands).toEqual([{ kind: 'inventory' }])
    expect(r.key(down('KeyM'))).toEqual({ commands: [{ kind: 'map' }], preventDefault: true, movementDown: false })
    expect(r.key(down('Escape')).commands).toEqual([{ kind: 'pause' }])
  })

  it('while asleep only pause and interact pass', () => {
    const r = on()
    r.setAsleep(true)
    expect(r.key(down('KeyW')).commands).toEqual([])
    expect(r.key(down('KeyW')).movementDown).toBe(true)
    expect(r.key(down('Space')).commands).toEqual([])
    expect(r.key(down('Digit2')).commands).toEqual([])
    expect(r.key(down('KeyM')).commands).toEqual([])
    expect(r.key(down('KeyE')).commands).toEqual([{ kind: 'interact' }])
    expect(r.key(down('Escape')).commands).toEqual([{ kind: 'pause' }])
    r.setAsleep(false)
    expect(r.key(down('KeyD')).commands).toEqual([{ kind: 'move', run: false, dx: 1, dy: 0 }])
  })

  it('falling asleep forgets held keys without a move, so waking and pressing again moves', () => {
    const r = on()
    r.key(down('KeyW'))
    r.setAsleep(true)
    expect(r.releaseAll()).toEqual([])
    r.setAsleep(false)
    expect(r.key(up('KeyW')).commands).toEqual([])
    expect(r.key(down('KeyW')).commands).toEqual([{ kind: 'move', run: false, dx: 0, dy: -1 }])
  })
})

describe('held keys to move (FU-AC-6)', () => {
  it('the newest key wins: W, D, release D, A, release A gives up, right, up, left, up', () => {
    const r = on()
    expect(r.key(down('KeyW')).commands).toEqual([{ kind: 'move', run: false, dx: 0, dy: -1 }])
    expect(r.key(down('KeyD')).commands).toEqual([{ kind: 'move', run: false, dx: 1, dy: 0 }])
    expect(r.key(up('KeyD')).commands).toEqual([{ kind: 'move', run: false, dx: 0, dy: -1 }])
    expect(r.key(down('KeyA')).commands).toEqual([{ kind: 'move', run: false, dx: -1, dy: 0 }])
    expect(r.key(up('KeyA')).commands).toEqual([{ kind: 'move', run: false, dx: 0, dy: -1 }])
  })

  it('releasing an older key changes nothing; opposite keys never cancel', () => {
    const r = on()
    r.key(down('KeyA'))
    expect(r.key(down('KeyD')).commands).toEqual([{ kind: 'move', run: false, dx: 1, dy: 0 }])
    expect(r.key(up('KeyA')).commands).toEqual([])
    expect(r.key(up('KeyD')).commands).toEqual([{ kind: 'move', run: false, dx: 0, dy: 0 }])
  })

  it('emits nothing for a repeated state', () => {
    const r = on()
    r.key(down('KeyW'))
    expect(r.key(down('ArrowUp')).commands).toEqual([])
    expect(r.key(up('ArrowUp')).commands).toEqual([])
    expect(r.key(down('KeyW', { repeat: true })).commands).toEqual([])
  })

  it('arrows and WASD combine', () => {
    const r = on()
    expect(r.key(down('ArrowLeft')).commands).toEqual([{ kind: 'move', run: false, dx: -1, dy: 0 }])
    expect(r.key(down('KeyS')).commands).toEqual([{ kind: 'move', run: false, dx: 0, dy: 1 }])
    expect(r.key(down('KeyA')).commands).toEqual([{ kind: 'move', run: false, dx: -1, dy: 0 }])
    expect(r.key(up('ArrowLeft')).commands).toEqual([])
    expect(r.key(up('KeyA')).commands).toEqual([{ kind: 'move', run: false, dx: 0, dy: 1 }])
  })

  it('blur with nothing held emits nothing; blur while moving emits one (0,0)', () => {
    const r = on()
    r.key(down('KeyW'))
    r.key(up('KeyW'))
    expect(r.releaseAll()).toEqual([])
    const r2 = on()
    r2.key(down('KeyW'))
    r2.key(down('KeyD'))
    expect(r2.releaseAll()).toEqual([{ kind: 'move', run: false, dx: 0, dy: 0 }])
    expect(r2.releaseAll()).toEqual([])
    // Keys released after the blur do nothing; a fresh press moves again.
    expect(r2.key(up('KeyW')).commands).toEqual([])
    expect(r2.key(down('KeyW')).commands).toEqual([{ kind: 'move', run: false, dx: 0, dy: -1 }])
  })

  it('disabling releases held keys once; an up while disabled still releases', () => {
    const r = on()
    r.key(down('KeyD'))
    expect(r.setEnabled(false)).toEqual([{ kind: 'move', run: false, dx: 0, dy: 0 }])
    expect(r.setEnabled(false)).toEqual([])
    expect(r.setEnabled(true)).toEqual([])
    r.key(down('KeyS'))
    // An up in a text field of a code pressed through the router releases it (text fields are never prevented).
    expect(r.key(up('KeyS', { inTextField: true }))).toEqual({
      commands: [{ kind: 'move', run: false, dx: 0, dy: 0 }],
      preventDefault: false,
      movementDown: false,
    })
  })

  it('a movement key down reports movementDown for hover clearing', () => {
    expect(on().key(down('ArrowDown')).movementDown).toBe(true)
    expect(on().key(down('Space')).movementDown).toBe(false)
  })
})

describe('held action (FU-AC-50)', () => {
  const useUp = { kind: 'actionUp', action: 'use' }
  const interactUp = { kind: 'actionUp', action: 'interact' }

  it('Space and E down give the command; their up gives actionUp; a repeat down gives nothing', () => {
    const r = on()
    expect(r.key(down('Space')).commands).toEqual([{ kind: 'use' }])
    expect(r.key(down('Space', { repeat: true })).commands).toEqual([])
    expect(r.key(up('Space'))).toEqual({ commands: [useUp], preventDefault: true, movementDown: false })
    expect(r.key(up('Space')).commands).toEqual([])
    r.key(down('KeyE'))
    expect(r.key(up('KeyE')).commands).toEqual([interactUp])
  })

  it('blur, disabling and falling asleep each give exactly one actionUp, then the up gives nothing', () => {
    const r = on()
    r.key(down('Space'))
    expect(r.releaseAll()).toEqual([useUp])
    expect(r.key(up('Space')).commands).toEqual([])
    r.key(down('Space'))
    expect(r.setEnabled(false)).toEqual([useUp])
    expect(r.setEnabled(false)).toEqual([])
    r.setEnabled(true)
    r.key(down('KeyE'))
    expect(r.setAsleep(true)).toEqual([interactUp])
    expect(r.setAsleep(true)).toEqual([])
    expect(r.key(up('KeyE')).commands).toEqual([])
  })

  it('E down while asleep gives interact, starts no hold, and its up gives nothing', () => {
    const r = on()
    r.setAsleep(true)
    expect(r.key(down('KeyE')).commands).toEqual([{ kind: 'interact' }])
    expect(r.key(up('KeyE')).commands).toEqual([])
  })

  it('E down while Space is held gives actionUp for use, then interact; the old up gives nothing', () => {
    const r = on()
    r.key(down('Space'))
    expect(r.key(down('KeyE')).commands).toEqual([useUp, { kind: 'interact' }])
    expect(r.key(up('Space')).commands).toEqual([])
    expect(r.key(up('KeyE')).commands).toEqual([interactUp])
  })
})

describe('running (rule 7.3, FU-AC-64)', () => {
  const right = (run: boolean) => [{ kind: 'move', dx: 1, dy: 0, run }]

  it('Shift held while walking runs; Shift alone says nothing', () => {
    const r = on()
    expect(r.key(down('ShiftLeft'))).toEqual({ commands: [], preventDefault: true, movementDown: false })
    expect(r.key(down('KeyD')).commands).toEqual(right(true))
    expect(r.key(up('ShiftLeft')).commands).toEqual(right(false))
    expect(r.key(down('ShiftRight')).commands).toEqual(right(true))
    expect(r.key(up('KeyD')).commands).toEqual([{ kind: 'move', dx: 0, dy: 0, run: false }])
    expect(r.key(up('ShiftRight')).commands).toEqual([])
  })

  it('either Shift key is enough', () => {
    const r = on()
    r.key(down('KeyD'))
    expect(r.key(down('ShiftLeft')).commands).toEqual(right(true))
    expect(r.key(down('ShiftRight')).commands).toEqual([])
    expect(r.key(up('ShiftLeft')).commands).toEqual([])
    expect(r.key(up('ShiftRight')).commands).toEqual(right(false))
  })

  it('blur and falling asleep forget Shift', () => {
    const r = on()
    r.key(down('ShiftLeft'))
    r.releaseAll()
    expect(r.key(down('KeyD')).commands).toEqual(right(false))
    r.key(down('ShiftLeft'))
    r.setAsleep(true)
    r.setAsleep(false)
    expect(r.key(down('KeyD')).commands).toEqual(right(false))
  })
})

describe('ping keys (almanac.md rule 9.6)', () => {
  it('F gives a look ping and C a cheer, and both codes are prevented', () => {
    const r = on()
    expect(r.key(down('KeyF'))).toEqual({ commands: [{ kind: 'ping', ping: 'look' }], preventDefault: true, movementDown: false })
    expect(r.key(down('KeyC'))).toEqual({ commands: [{ kind: 'ping', ping: 'cheer' }], preventDefault: true, movementDown: false })
  })

  it('does not repeat while held, and the up gives nothing', () => {
    const r = on()
    r.key(down('KeyF'))
    expect(r.key(down('KeyF', { repeat: true })).commands).toEqual([])
    expect(r.key(up('KeyF')).commands).toEqual([])
    expect(r.key(down('KeyF')).commands).toEqual([{ kind: 'ping', ping: 'look' }])
  })

  it('does nothing while a sheet is open, a field takes text, a modifier is held or the player sleeps', () => {
    const r = on()
    expect(r.key(down('KeyF', { inTextField: true })).commands).toEqual([])
    expect(r.key(down('KeyC', { ctrlKey: true })).commands).toEqual([])
    r.setEnabled(false)
    expect(r.key(down('KeyF')).commands).toEqual([])
    r.setEnabled(true)
    r.setAsleep(true)
    expect(r.key(down('KeyC')).commands).toEqual([])
  })

  it('does not stop a held walk or a run', () => {
    const r = on()
    r.key(down('ShiftLeft'))
    r.key(down('KeyD'))
    expect(r.key(down('KeyF')).commands).toEqual([{ kind: 'ping', ping: 'look' }])
    expect(r.key(up('KeyD')).commands).toEqual([{ kind: 'move', dx: 0, dy: 0, run: false }])
  })
})
