import { useEffect, useRef, useState } from 'react'
import { createSession } from './session.ts'
import type { Session } from './session.ts'

const CONTROLS = [
  ['W A S D', 'Move'],
  ['Mouse', 'Look'],
  ['Space', 'Jump, wall jump'],
  ['Shift', 'Sprint'],
  ['Ctrl or C', 'Slide'],
  ['C in the air', 'Dive, release to pull out'],
  ['Hold left mouse', 'Grapple'],
  ['E at speed', 'Super jump, S higher, W further'],
  ['R', 'Start again'],
] as const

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
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const surface = canvas.current!
    const lost = (): void => setError('The graphics context was lost. Reload the page.')
    surface.addEventListener('webglcontextlost', lost)
    try {
      session.current = createSession(
        surface,
        { speed: speed.current!, bar: bar.current!, mode: mode.current!, leap: leap.current!, time: time.current!, cross: cross.current!, result: result.current! },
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
        {CONTROLS.map(([key, action]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{action}</dd>
          </div>
        ))}
      </dl>
      {(error !== null || !playing) && (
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
              <p className="note">In a window, slide with C: the browser reads Ctrl and W together as “close tab”.</p>
            </>
          )}
        </section>
      )}
    </main>
  )
}
