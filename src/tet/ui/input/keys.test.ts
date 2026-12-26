import { describe, expect, it } from 'vitest'
import { createKeyRouter } from './keys.ts'
import type { KeyLikeEvent } from './keys.ts'
import { defaultKeys } from '../settings.ts'

interface Ev extends KeyLikeEvent {
  prevented: number
}

function ev(code: string, extra: Partial<KeyLikeEvent> = {}): Ev {
  const e: Ev = {
    code,
    repeat: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    timeStamp: 100,
    prevented: 0,
    preventDefault() {
      e.prevented += 1
    },
    ...extra,
  }
  return e
}

function enabledRouter() {
  const router = createKeyRouter(defaultKeys())
  router.setEnabled(true, 0)
  return router
}

describe('router basics (U-AC-34)', () => {
  it('turns a bound keydown and keyup into press and release', () => {
    const r = enabledRouter()
    const d = ev('KeyC', { timeStamp: 5 })
    expect(r.keyDown(d)).toEqual([{ action: 'hold', type: 'press', timeStamp: 5 }])
    expect(d.prevented).toBe(1)
    expect(r.keyUp(ev('KeyC', { timeStamp: 9 }))).toEqual([{ action: 'hold', type: 'release', timeStamp: 9 }])
  })
  it('repeat yields no action but still prevents default', () => {
    const r = enabledRouter()
    r.keyDown(ev('Space'))
    const rep = ev('Space', { repeat: true })
    expect(r.keyDown(rep)).toEqual([])
    expect(rep.prevented).toBe(1)
  })
  it('a repeat without a prior press yields nothing', () => {
    const r = enabledRouter()
    expect(r.keyDown(ev('Space', { repeat: true }))).toEqual([])
    expect(r.held()).toEqual([])
  })
  it('an unbound code yields nothing and is not prevented', () => {
    const r = enabledRouter()
    const e = ev('KeyQ')
    expect(r.keyDown(e)).toEqual([])
    expect(e.prevented).toBe(0)
  })
  it('keyup without a keydown yields nothing', () => {
    const r = enabledRouter()
    expect(r.keyUp(ev('KeyC'))).toEqual([])
  })
  it('a second press of a held action is ignored', () => {
    const r = enabledRouter()
    r.keyDown(ev('KeyC'))
    expect(r.keyDown(ev('KeyC'))).toEqual([])
  })
})

describe('modifiers and disabled (U-AC-35)', () => {
  it('ignores ctrl, meta and alt without preventing', () => {
    const r = enabledRouter()
    for (const mod of ['ctrlKey', 'metaKey', 'altKey'] as const) {
      const e = ev('KeyR', { [mod]: true })
      expect(r.keyDown(e)).toEqual([])
      expect(e.prevented).toBe(0)
    }
  })
  it('a disabled router passes nothing and prevents nothing', () => {
    const r = createKeyRouter(defaultKeys())
    const e = ev('Space')
    expect(r.keyDown(e)).toEqual([])
    expect(e.prevented).toBe(0)
    expect(r.keyUp(ev('Space'))).toEqual([])
  })
})

describe('layout independence (U-AC-36)', () => {
  it('uses code, not key', () => {
    const keys = { ...defaultKeys(), hold: 'KeyQ' }
    const r = createKeyRouter(keys)
    r.setEnabled(true, 0)
    const e = { ...ev('KeyQ'), key: 'a' }
    expect(r.keyDown(e)).toEqual([{ action: 'hold', type: 'press', timeStamp: 100 }])
  })
})

describe('releases (U-AC-37)', () => {
  function pressAll(r: ReturnType<typeof createKeyRouter>) {
    // Press in reverse list order: release must still be in list order.
    for (const code of ['KeyC', 'Space', 'ArrowLeft']) r.keyDown(ev(code))
  }
  const expected = (t: number) => [
    { action: 'moveLeft', type: 'release', timeStamp: t },
    { action: 'hardDrop', type: 'release', timeStamp: t },
    { action: 'hold', type: 'release', timeStamp: t },
  ]
  it('releaseAll releases each held action once in list order', () => {
    const r = enabledRouter()
    pressAll(r)
    expect(r.releaseAll(50)).toEqual(expected(50))
    expect(r.releaseAll(60)).toEqual([])
  })
  it('disabling with keys down releases them once', () => {
    const r = enabledRouter()
    pressAll(r)
    expect(r.setEnabled(false, 70)).toEqual(expected(70))
    expect(r.setEnabled(false, 80)).toEqual([])
    expect(r.held()).toEqual([])
  })
  it('held lists physically down actions in list order', () => {
    const r = enabledRouter()
    pressAll(r)
    expect(r.held()).toEqual(['moveLeft', 'hardDrop', 'hold'])
  })
  it('changing bindings releases held actions first', () => {
    const r = enabledRouter()
    r.keyDown(ev('KeyC'))
    const edges = r.setBindings({ ...defaultKeys(), hold: 'KeyX' }, 3)
    expect(edges).toEqual([{ action: 'hold', type: 'release', timeStamp: 3 }])
    expect(r.keyDown(ev('KeyX'))).toHaveLength(1)
  })
})
