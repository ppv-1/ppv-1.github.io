import { useCallback, useEffect, useRef, useState } from 'react'
import { boardId, MAPS } from './engine/index.ts'
import { decodeGhost } from './ghost.ts'
import { keyName, parseKeys } from './keys.ts'
import type { Action, Keys } from './keys.ts'
import { BOARD_ON, Leaderboard } from './Leaderboard.tsx'
import type { FinishedRun } from './Leaderboard.tsx'
import { createSession } from './session.ts'
import type { Session } from './session.ts'
import { Settings } from './Settings.tsx'
import { parseLook, readStored, writeStored } from './storage.ts'
import { formatTime } from './time.ts'

function controls(keys: Keys): [string, string][] {
  const name = (action: Action): string => keyName(keys[action][0])
  return [
    [`${name('forward')} ${name('left')} ${name('back')} ${name('right')}`, 'Move'],
    ['Mouse', 'Look'],
    [name('jump'), 'Jump, wall jump'],
    [name('sprint'), 'Sprint'],
    [`${name('slide')} or ${name('dive')}`, 'Slide'],
    [`${name('dive')} in the air`, 'Dive, release to pull out'],
    [`Hold ${name('grapple')}`, 'Grapple'],
    [`${name('superJump')} at speed`, `Super jump, ${name('back')} higher, ${name('forward')} further`],
    [`${name('tapStrafe')} in the air`, `Tap strafe, with ${name('left')} or ${name('right')}`],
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
  const notice = useRef<HTMLParagraphElement>(null)
  const session = useRef<Session | null>(null)
  const [playing, setPlaying] = useState(false)
  const [started, setStarted] = useState(false)
  const [map, setMap] = useState(() => MAPS.find((m) => m.id === readStored('map')) ?? MAPS[0])
  const [page, setPage] = useState<'menu' | 'settings' | 'board'>('menu')
  const [finished, setFinished] = useState<FinishedRun | null>(null)
  const [keys, setKeys] = useState(() => parseKeys(readStored('keys')))
  const [look, setLook] = useState(() => parseLook(readStored('look')))
  const [ghostOn, setGhostOn] = useState(() => readStored('ghost') !== 'off')
  const [ghostNote, setGhostNote] = useState('')
  // Raised after a save or a new name, which may have changed the best run.
  const [saves, setSaves] = useState(0)
  const [error, setError] = useState<string | null>(null)

  // A new map builds a new session, which takes the settings as they are then.
  const settingsNow = useRef({ keys, look })
  useEffect(() => {
    settingsNow.current = { keys, look }
  })

  useEffect(() => {
    const surface = canvas.current!
    const lost = (): void => setError('The graphics context was lost. Reload the page.')
    surface.addEventListener('webglcontextlost', lost)
    try {
      session.current = createSession(
        surface,
        { speed: speed.current!, bar: bar.current!, mode: mode.current!, leap: leap.current!, time: time.current!, cross: cross.current!, notice: notice.current! },
        map,
        settingsNow.current.keys,
        settingsNow.current.look,
        (next) => {
          setPlaying(next)
          if (next) setStarted(true)
        },
        (ms, recording) => {
          setFinished({ ms, recording })
          setPage('board')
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
  }, [map])

  useEffect(() => {
    let current = true
    const show = (data: Int16Array | null, note: string): void => {
      if (!current) return
      session.current?.setGhost(data)
      setGhostNote(note)
    }
    async function load(): Promise<void> {
      if (!ghostOn) return show(null, '')
      if (!BOARD_ON) return show(null, 'The leaderboard is not connected in this build.')
      try {
        const best = await (await import('./leaderboard.ts')).bestGhost(boardId(map))
        const data = best && decodeGhost(best.data)
        if (best && data) show(data, `Ghost: ${best.entry.name}, ${formatTime(best.entry.ms)}`)
        else show(null, 'No recorded run on the leaderboard yet.')
      } catch {
        show(null, 'The ghost could not be loaded.')
      }
    }
    void load()
    return () => {
      current = false
    }
  }, [ghostOn, saves, map])

  const reloadGhost = useCallback((): void => setSaves((n) => n + 1), [])
  const changeKeys = useCallback((next: Keys): void => {
    setKeys(next)
    writeStored('keys', JSON.stringify(next))
    session.current?.setKeys(next)
  }, [])
  const changeLook = (next: number): void => {
    setLook(next)
    writeStored('look', String(next))
    session.current?.setLook(next)
  }
  const changeGhost = (next: boolean): void => {
    setGhostOn(next)
    writeStored('ghost', next ? 'on' : 'off')
  }
  const changeMap = (id: string): void => {
    const next = MAPS.find((m) => m.id === id)
    if (!next) return
    setMap(next)
    setStarted(false)
    setGhostNote('')
    writeStored('map', id)
  }
  const showMenu = (): void => {
    setFinished(null)
    setPage('menu')
  }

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
      <div className="clock">
        <p className="time" ref={time} />
        {ghostNote.startsWith('Ghost') && <p>{ghostNote}</p>}
      </div>
      <div className="cross" ref={cross} aria-hidden="true" hidden={!playing} />
      <p className="notice" ref={notice} role="status" hidden>
        The browser has not captured the mouse. Click to capture it.
      </p>
      <dl className="controls">
        {controls(keys).map(([key, action]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{action}</dd>
          </div>
        ))}
      </dl>
      {page === 'settings' && error === null && !playing && <Settings keys={keys} onChange={changeKeys} look={look} onLook={changeLook} ghost={ghostOn} ghostNote={ghostNote} onGhost={changeGhost} onBack={showMenu} />}
      {page === 'board' && error === null && !playing && (
        <Leaderboard
          map={map}
          run={finished}
          onSaved={reloadGhost}
          onAgain={() => {
            showMenu()
            session.current?.restart()
            session.current?.play(document.fullscreenElement !== null)
          }}
          onBack={() => {
            // A finished run cannot be continued, so the menu offers a new one.
            if (finished !== null) {
              session.current?.restart()
              setStarted(false)
            }
            showMenu()
          }}
        />
      )}
      {(error !== null || (!playing && page === 'menu')) && (
        <section className="sheet">
          <h1>Gravity Line</h1>
          {error !== null ? (
            <p role="alert">{error}</p>
          ) : (
            <>
              <p>{started ? 'Paused. Your run waits where you left it.' : map.hint}</p>
              {MAPS.length > 1 && (
                <label className="map">
                  <span>Map</span>
                  <select value={map.id} onChange={(e) => changeMap(e.target.value)}>
                    {[false, true].map((closed) => (
                      <optgroup key={String(closed)} label={closed ? 'Closed: red blocks only' : 'Open: grapple anything'}>
                        {MAPS.filter((m) => (m.anchorsOnly ?? false) === closed).map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
              )}
              <button type="button" onClick={() => session.current?.play(true)}>
                {started ? 'Continue in full screen' : 'Play in full screen'}
              </button>
              <button type="button" className="plain" onClick={() => session.current?.play(false)}>
                {started ? 'Continue in this window' : 'Play in this window'}
              </button>
              <button type="button" className="plain" onClick={() => setPage('settings')}>
                Settings and controls
              </button>
              <button type="button" className="plain" onClick={() => setPage('board')}>
                Leaderboard
              </button>
              <a href="../">All games</a>
              {keys.slide.includes('ControlLeft') && keys.forward.includes('KeyW') && (
                <p className="note">In a window, slide with {keyName(keys.dive[0])}: the browser reads Ctrl and W together as “close tab”.</p>
              )}
            </>
          )}
        </section>
      )}
    </main>
  )
}
