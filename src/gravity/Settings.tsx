import { useEffect, useState } from 'react'
import { ACTIONS, DEFAULT_KEYS, keyName, normalCode, rebind } from './keys.ts'
import type { Action, Keys } from './keys.ts'
import { MAX_LOOK, MIN_LOOK } from './storage.ts'
import { Title } from './Title.tsx'

interface SettingsProps {
  keys: Keys
  onChange: (keys: Keys) => void
  look: number
  onLook: (look: number) => void
  ghost: boolean
  /** Whose run the ghost shows, or why there is none. */
  ghostNote: string
  onGhost: (on: boolean) => void
  onBack: () => void
}

export function Settings({ keys, onChange, look, onLook, ghost, ghostNote, onGhost, onBack }: SettingsProps) {
  const [waiting, setWaiting] = useState<{ action: Action; slot: 0 | 1 } | null>(null)
  const [refused, setRefused] = useState('')

  useEffect(() => {
    if (waiting === null) return undefined
    const events = new AbortController()
    // Capture on the window comes before every button, so the chosen key or click does nothing else.
    const options = { capture: true, signal: events.signal }
    const swallow = (e: Event): void => {
      e.preventDefault()
      e.stopPropagation()
    }
    const choose = (code: string): void => {
      const next = rebind(keys, waiting.action, waiting.slot, code)
      if (next) onChange(next)
      else setRefused(`${keyName(code)} is the only key of another control. Give that one a different key first.`)
      setWaiting(null)
    }
    window.addEventListener('keydown', (e) => {
      swallow(e)
      if (e.repeat || e.code === '') return
      if (e.code === 'Escape') setWaiting(null)
      else if (waiting.slot === 1 && (e.code === 'Delete' || e.code === 'Backspace')) choose('')
      else choose(normalCode(e.code))
    }, options)
    // A button is taken when its click completes, so no late click reaches the page.
    for (const type of ['click', 'auxclick'] as const) {
      window.addEventListener(type, (e) => {
        swallow(e)
        choose(`Mouse${e.button}`)
      }, options)
    }
    window.addEventListener('wheel', (e) => {
      swallow(e)
      if (e.deltaY !== 0) choose(e.deltaY < 0 ? 'WheelUp' : 'WheelDown')
    }, { ...options, passive: false })
    for (const type of ['mousedown', 'mouseup'] as const) window.addEventListener(type, swallow, options)
    return () => events.abort()
  }, [waiting, keys, onChange])

  return (
    <section className="sheet settings" onContextMenu={(e) => e.preventDefault()}>
      <Title>Settings</Title>
      <label className="look">
        <span>Mouse sensitivity</span>
        <input type="range" min={MIN_LOOK} max={MAX_LOOK} step={0.05} value={look} aria-valuetext={`${look.toFixed(2)} times`} onChange={(e) => onLook(Number(e.target.value))} />
        <output>{look.toFixed(2)}</output>
      </label>
      <label className="ghost">
        <input type="checkbox" checked={ghost} onChange={(e) => onGhost(e.target.checked)} />
        <span>Race the ghost of the best run</span>
      </label>
      {ghost && ghostNote !== '' && <p className="note">{ghostNote}</p>}
      <p>Choose a control, then press a key or mouse button, or scroll. A key already in use swaps places. Esc cancels. The second key is optional: Delete clears it.</p>
      <p role="status" className="refused">
        {refused}
      </p>
      <ul>
        {ACTIONS.map(([action, label]) => (
          <li key={action}>
            <span>{label}</span>
            {([0, 1] as const).map((slot) => {
              const active = waiting?.action === action && waiting.slot === slot
              return (
                <button
                  key={slot}
                  type="button"
                  className="plain"
                  aria-label={`${label}, ${slot === 0 ? 'first' : 'second'} key: ${keyName(keys[action][slot])}`}
                  data-waiting={active}
                  data-empty={keys[action][slot] === ''}
                  onClick={() => {
                    setRefused('')
                    setWaiting({ action, slot })
                  }}
                >
                  {active ? 'Press a key' : keyName(keys[action][slot])}
                </button>
              )
            })}
          </li>
        ))}
      </ul>
      <button type="button" onClick={onBack}>
        Done
      </button>
      <button type="button" className="plain" onClick={() => onChange(DEFAULT_KEYS)}>
        Reset to default keys
      </button>
    </section>
  )
}
