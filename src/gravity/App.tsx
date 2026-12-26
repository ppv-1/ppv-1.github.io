import { useCallback, useEffect, useRef, useState } from 'react'
import { keyName, loadKeys, saveKeys } from './keys.ts'
import type { Action, Keys } from './keys.ts'
import { createSession } from './session.ts'
import type { Session } from './session.ts'
import { Settings } from './Settings.tsx'

function controls(keys: Keys): [string, string][] {
  const name = (action: Action): string => keyName(keys[action])
  return [
    [`${name('forward')} ${name('left')} ${name('back')} ${name('right')}`, 'Move'],
    ['Mouse', 'Look'],
    [name('jump'), 'Jump, wall jump'],
    [name('sprint'), 'Sprint'],
    [`${name('slide')} or ${name('dive')}`, 'Slide'],
    [`${name('dive')} in the air`, 'Dive, release to pull out'],
    [`Hold ${name('grapple')}`, 'Grapple'],
    [`${name('superJump')} at speed`, `Super jump, ${name('back')} higher, ${name('forward')} further`],
    [name('restart'), 'Start again'],
  ]
}

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const speed = useRef<HTMLSpanElement>(null)
  const bar = useRef<HTMLSpanElement>(null)
  const mode = useRef<HTMLParagraphElement>(null)
  const leap = useRef<HTMLParagraphElement>(null)
  const time = useRef<HTMLParagraphElement>(null)
  const cross = useRef<HTMLDivElement>(null)
  const result = useRef<HTMLParagraphElement>(null)
  const session = useRef<Session | null>(null)
  const [playing, setPlaying] = useState(false)
  const [started, setStarted] = useState(false)
  const [settings, setSettings] = useState(false)
  const [keys, setKeys] = useState(loadKeys)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const surface = canvas.current!
    const lost = (): void => setError('The graphics context was lost. Reload the page.')
    surface.addEventListener('webglcontextlost', lost)
    try {
      session.current = createSession(
        surface,
        { speed: speed.current!, bar: bar.current!, mode: mode.current!, leap: leap.current!, time: time.current!, cross: cross.current!, result: result.current! },
        loadKeys(),
        (next) => {
          setPlaying(next)
          if (next) setStarted(true)
        },
      )
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The graphics could not start.')
    }
    return () => {
      surface.removeEventListener('webglcontextlost', lost)
      session.current?.destroy()
      session.current = null
    }
  }, [])

  const changeKeys = useCallback((next: Keys): void => {
    setKeys(next)
    saveKeys(next)
    session.current?.setKeys(next)
  }, [])

  return (
    <main>
      <canvas ref={canvas} aria-label="Gravity Line, a 3D course seen from behind the runner" />
      <section className="readout" aria-label="Movement">
        <p className="speed">
          <span ref={speed}>0</span> m/s
        </p>
        <span className="track">
          <span ref={bar} />
        </span>
        <p className="mode" ref={mode} />
        <p className="leap" ref={leap} />
      </section>
      <p className="time" ref={time} />
      <div className="cross" ref={cross} aria-hidden="true" hidden={!playing} />
      <p className="result" ref={result} role="status" hidden />
      <dl className="controls">
        {controls(keys).map(([key, action]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{action}</dd>
          </div>
        ))}
      </dl>
      {settings && error === null && !playing && <Settings keys={keys} onChange={changeKeys} onBack={() => setSettings(false)} />}
      {(error !== null || (!playing && !settings)) && (
        <section className="sheet">
          <h1>Gravity Line</h1>
          {error !== null ? (
            <p role="alert">{error}</p>
          ) : (
            <>
              <p>{started ? 'Paused. Your run waits where you left it.' : 'Slide off the first tower and keep your speed to the red checkered pad. Red blocks hold a grapple best.'}</p>
              <button type="button" onClick={() => session.current?.play(true)}>
                {started ? 'Continue in full screen' : 'Play in full screen'}
              </button>
              <button type="button" className="plain" onClick={() => session.current?.play(false)}>
                {started ? 'Continue in this window' : 'Play in this window'}
              </button>
              <button type="button" className="plain" onClick={() => setSettings(true)}>
                Settings and controls
              </button>
              <a href="../">All games</a>
              {keys.slide === 'ControlLeft' && keys.forward === 'KeyW' && (
                <p className="note">In a window, slide with {keyName(keys.dive)}: the browser reads Ctrl and W together as “close tab”.</p>
              )}
            </>
          )}
        </section>
      )}
    </main>
  )
}
