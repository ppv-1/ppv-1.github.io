import { useEffect, useState } from 'react'
import { ACTIONS, DEFAULT_KEYS, keyName, normalCode, rebind } from './keys.ts'
import type { Action, Keys } from './keys.ts'
import { MAX_LOOK, MIN_LOOK } from './storage.ts'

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
  const [waiting, setWaiting] = useState<Action | null>(null)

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
      onChange(rebind(keys, waiting, code))
      setWaiting(null)
    }
    window.addEventListener('keydown', (e) => {
      swallow(e)
      if (e.repeat || e.code === '') return
      if (e.code === 'Escape') setWaiting(null)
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
      <h1>Settings</h1>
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
      <p>Choose a control, then press a key or mouse button, or scroll. A key already in use swaps places. Esc cancels.</p>
      <ul>
        {ACTIONS.map(([action, label]) => (
          <li key={action}>
            <span id={`key-${action}`}>{label}</span>
            <button type="button" className="plain" aria-describedby={`key-${action}`} data-waiting={waiting === action} onClick={() => setWaiting(action)}>
              {waiting === action ? 'Press a key' : keyName(keys[action])}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" autoFocus onClick={onBack}>
        Done
      </button>
      <button type="button" className="plain" onClick={() => onChange(DEFAULT_KEYS)}>
        Reset to default keys
      </button>
    </section>
  )
}
