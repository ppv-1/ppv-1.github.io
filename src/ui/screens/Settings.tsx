import { useEffect, useRef, useState } from 'react'
import type { HandlingSettings } from '../../engine/index.ts'
import { ARR_MAX_MS, DAS_MAX_MS, DEFAULT_SDF, SDF_MAX, SDF_MIN } from '../../engine/constants.ts'
import { useFocusOnMount } from '../hooks.ts'
import {
  ACTION_LABELS,
  BINDABLE_ACTIONS,
  bindKey,
  clampHandling,
  keyLabel,
  resetHandling,
  resetKeys,
  swapKey,
} from '../settings.ts'
import type { BindableAction, Settings as SettingsModel } from '../settings.ts'

export interface SettingsProps {
  settings: SettingsModel
  /** False when the last write to storage failed; the values still apply for this session. */
  saved: boolean
  /** Called with the full new value on every change; the caller persists it. */
  onChange: (next: SettingsModel) => void
  onBack: () => void
}

interface Conflict {
  action: BindableAction
  code: string
  other: BindableAction
}

function handlingText(handling: HandlingSettings) {
  return {
    das: `${handling.das} ms`,
    arr: handling.arr === 0 ? '0 ms (instant)' : `${handling.arr} ms`,
    sdf: handling.sdf === 'instant' ? 'Instant' : `${handling.sdf}x`,
  }
}

export function Settings({ settings, saved, onChange, onBack }: SettingsProps) {
  const heading = useFocusOnMount<HTMLHeadingElement>()
  const [armed, setArmed] = useState<BindableAction | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [conflict, setConflict] = useState<Conflict | null>(null)
  const [lastSdf, setLastSdf] = useState<number>(typeof settings.handling.sdf === 'number' ? settings.handling.sdf : DEFAULT_SDF)
  const buttons = useRef(new Map<BindableAction, HTMLButtonElement>())
  const refocus = useRef<BindableAction | null>(null)

  const latest = useRef({ settings, armed, conflict, onChange, onBack })
  useEffect(() => {
    latest.current = { settings, armed, conflict, onChange, onBack }
  })

  const finish = (): void => {
    refocus.current = latest.current.armed
    setArmed(null)
    setConflict(null)
    setMessage(null)
  }

  // Return focus to the row's Rebind button once capture ends.
  useEffect(() => {
    if (armed === null && refocus.current !== null) {
      buttons.current.get(refocus.current)?.focus()
      refocus.current = null
    }
  }, [armed])

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const { settings: current, armed: action, conflict: pending } = latest.current
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (action === null) {
        if (event.code === 'Escape' && !event.repeat) {
          event.preventDefault()
          latest.current.onBack()
        }
        return
      }
      // Capture is armed: this key belongs to the rebinding flow.
      event.preventDefault()
      event.stopPropagation()
      if (event.repeat) return
      if (event.code === 'Escape') {
        finish()
        return
      }
      if (pending !== null) return
      const result = bindKey(current.keys, action, event.code)
      if (result.kind === 'reserved') {
        setMessage('That key is reserved')
      } else if (result.kind === 'same') {
        finish()
      } else if (result.kind === 'ok') {
        latest.current.onChange({ ...current, keys: result.keys })
        finish()
      } else {
        setConflict({ action, code: event.code, other: result.other })
        setMessage(`${keyLabel(event.code)} is used by ${ACTION_LABELS[result.other]}`)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const arm = (action: BindableAction): void => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    setConflict(null)
    setMessage(null)
    setArmed(action)
  }

  const doSwap = (): void => {
    if (conflict === null) return
    onChange({ ...settings, keys: swapKey(settings.keys, conflict.action, conflict.code) })
    finish()
  }

  const setHandling = (patch: Partial<HandlingSettings>): void => {
    onChange({ ...settings, handling: clampHandling({ ...settings.handling, ...patch }) })
  }

  const text = handlingText(settings.handling)
  const instant = settings.handling.sdf === 'instant'
  const sdfValue = typeof settings.handling.sdf === 'number' ? settings.handling.sdf : lastSdf

  return (
    <main className="screen">
      <div className="settings">
        <div className="settings-head">
          <h1 className="screen-heading" ref={heading} tabIndex={-1}>
            Settings
          </h1>
          <button type="button" className="btn btn-small" onClick={onBack}>
            Back
          </button>
        </div>
        {!saved && (
          <p className="warning" role="status">
            Settings could not be saved. They stay active until you close the page.
          </p>
        )}

        <section className="settings-group" aria-labelledby="keys-title">
          <h2 id="keys-title" className="screen-heading" style={{ fontSize: '1.15rem' }}>
            Keys
          </h2>
          {BINDABLE_ACTIONS.map((action) => {
            const isArmed = armed === action
            return (
              <div key={action} className={`setting-row${isArmed ? ' is-armed' : ''}`}>
                <span id={`key-label-${action}`}>{ACTION_LABELS[action]}</span>
                <span className="setting-key" aria-live="polite">
                  {isArmed ? 'Press a key' : keyLabel(settings.keys[action])}
                </span>
                <button
                  type="button"
                  className="btn btn-small"
                  aria-labelledby={`key-label-${action} key-btn-${action}`}
                  id={`key-btn-${action}`}
                  ref={(el) => {
                    if (el) buttons.current.set(action, el)
                    else buttons.current.delete(action)
                  }}
                  onClick={() => arm(action)}
                >
                  Rebind
                </button>
                {isArmed && (
                  <div className="setting-note" role="status">
                    <span>{message ?? 'Press a key (Escape cancels)'}</span>
                    {conflict !== null && (
                      <>
                        <button type="button" className="btn btn-small btn-primary" onClick={doSwap}>
                          Swap
                        </button>
                        <button type="button" className="btn btn-small" onClick={finish}>
                          Cancel
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            )
          })}
          <div className="row-actions">
            <button type="button" className="btn btn-small" onClick={() => onChange(resetKeys(settings))}>
              Reset keys
            </button>
          </div>
        </section>

        <section className="settings-group" aria-labelledby="handling-title">
          <h2 id="handling-title" className="screen-heading" style={{ fontSize: '1.15rem' }}>
            Handling
          </h2>
          <div className="slider-row">
            <label htmlFor="das">DAS</label>
            <input
              id="das"
              type="range"
              min={0}
              max={DAS_MAX_MS}
              step={1}
              value={settings.handling.das}
              onChange={(e) => setHandling({ das: e.currentTarget.valueAsNumber })}
            />
            <output htmlFor="das" className="readout">
              {text.das}
            </output>
            <span className="muted slider-hint">Delay before a held direction starts to repeat</span>
          </div>
          <div className="slider-row">
            <label htmlFor="arr">ARR</label>
            <input
              id="arr"
              type="range"
              min={0}
              max={ARR_MAX_MS}
              step={1}
              value={settings.handling.arr}
              onChange={(e) => setHandling({ arr: e.currentTarget.valueAsNumber })}
            />
            <output htmlFor="arr" className="readout">
              {text.arr}
            </output>
            <span className="muted slider-hint">Time between repeats</span>
          </div>
          <div className="slider-row">
            <label htmlFor="sdf">Soft drop</label>
            <input
              id="sdf"
              type="range"
              min={SDF_MIN}
              max={SDF_MAX}
              step={1}
              value={sdfValue}
              disabled={instant}
              onChange={(e) => {
                setLastSdf(e.currentTarget.valueAsNumber)
                setHandling({ sdf: e.currentTarget.valueAsNumber })
              }}
            />
            <output htmlFor="sdf" className="readout">
              {text.sdf}
            </output>
            <span className="muted slider-hint">Soft drop speed</span>
          </div>
          <div className="check-row">
            <input
              id="sdf-instant"
              type="checkbox"
              checked={instant}
              onChange={(e) => setHandling({ sdf: e.currentTarget.checked ? 'instant' : lastSdf })}
            />
            <label htmlFor="sdf-instant">Instant soft drop</label>
          </div>
          <div className="row-actions">
            <button type="button" className="btn btn-small" onClick={() => onChange(resetHandling(settings))}>
              Reset handling
            </button>
          </div>
        </section>

        <section className="settings-group" aria-labelledby="display-title">
          <h2 id="display-title" className="screen-heading" style={{ fontSize: '1.15rem' }}>
            Display
          </h2>
          <div className="check-row">
            <input
              id="reduce-motion"
              type="checkbox"
              checked={settings.reduceMotion}
              onChange={(e) => onChange({ ...settings, reduceMotion: e.currentTarget.checked })}
            />
            <label htmlFor="reduce-motion">Reduce motion (no shake, softer flash)</label>
          </div>
        </section>

        <div className="row-actions">
          <button type="button" className="btn btn-primary" onClick={onBack}>
            Back
          </button>
          <span className="muted">Escape also goes back</span>
        </div>
      </div>
    </main>
  )
}
