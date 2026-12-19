import { describe, expect, it } from 'vitest'
import { bindKeys } from './keys-dom.ts'
import { createInputRouter, type InputCommand } from './router.ts'

class FakeVisibility extends EventTarget {
  visibilityState: DocumentVisibilityState = 'visible'
}
class FakeInput extends EventTarget {
  readonly tagName = 'INPUT'
}

function key(type: 'keydown' | 'keyup', code: string, extra: Record<string, unknown> = {}): Event {
  const e = new Event(type, { cancelable: true })
  Object.assign(e, { code, repeat: false, ctrlKey: false, metaKey: false, altKey: false, ...extra })
  return e
}

function setup(target: EventTarget = new EventTarget()) {
  const visibility = new FakeVisibility()
  const router = createInputRouter({ enabled: true })
  const got: InputCommand[] = []
  let hoverClears = 0
  const binder = bindKeys({ target, visibility, router, onCommands: (c) => got.push(...c), onMovementKey: () => hoverClears++ })
  return { target, visibility, binder, got, hoverClears: () => hoverClears }
}

describe('bindKeys (FU-AC-5, 6 DOM part)', () => {
  it('feeds the router by code and prevents bound keys only', () => {
    const { target, got, hoverClears } = setup()
    const w = key('keydown', 'KeyW', { key: 'z' })
    target.dispatchEvent(w)
    expect(w.defaultPrevented).toBe(true)
    expect(hoverClears()).toBe(1)
    const f5 = key('keydown', 'F5')
    target.dispatchEvent(f5)
    expect(f5.defaultPrevented).toBe(false)
    const ctrl = key('keydown', 'KeyS', { ctrlKey: true })
    target.dispatchEvent(ctrl)
    expect(ctrl.defaultPrevented).toBe(false)
    expect(got).toEqual([{ kind: 'move', run: false, dx: 0, dy: -1 }])
  })

  it('blur and a hidden tab release held keys once', () => {
    const { target, visibility, got } = setup()
    target.dispatchEvent(key('keydown', 'KeyD'))
    target.dispatchEvent(new Event('blur'))
    target.dispatchEvent(new Event('blur'))
    target.dispatchEvent(key('keydown', 'KeyA'))
    visibility.visibilityState = 'hidden'
    visibility.dispatchEvent(new Event('visibilitychange'))
    expect(got).toEqual([
      { kind: 'move', run: false, dx: 1, dy: 0 },
      { kind: 'move', run: false, dx: 0, dy: 0 },
      { kind: 'move', run: false, dx: -1, dy: 0 },
      { kind: 'move', run: false, dx: 0, dy: 0 },
    ])
  })

  it('ignores events from a text field and does not prevent them', () => {
    const { target, got } = setup(new FakeInput())
    const e = key('keydown', 'KeyW')
    target.dispatchEvent(e)
    expect(e.defaultPrevented).toBe(false)
    expect(got).toEqual([])
  })

  it('dispose removes every listener', () => {
    const { target, visibility, binder, got } = setup()
    target.dispatchEvent(key('keydown', 'KeyD'))
    binder.dispose()
    binder.dispose()
    target.dispatchEvent(key('keydown', 'Space'))
    target.dispatchEvent(new Event('blur'))
    visibility.visibilityState = 'hidden'
    visibility.dispatchEvent(new Event('visibilitychange'))
    const late = key('keyup', 'KeyD')
    target.dispatchEvent(late)
    expect(late.defaultPrevented).toBe(false)
    expect(got).toEqual([{ kind: 'move', run: false, dx: 1, dy: 0 }])
  })
})
