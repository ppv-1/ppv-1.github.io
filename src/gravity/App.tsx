import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import type { Draft } from './editor/draft.ts'
import { boardId, MAPS } from './engine/index.ts'
import type { MapDef } from './engine/index.ts'
import type { LevelInfo } from './community/cloud.ts'
import { communityOn, editorOn } from './flags.ts'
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

// Loaded only when opened, so nobody downloads them by just playing.
const Editor = lazy(() => import('./editor/Editor.tsx').then((m) => ({ default: m.Editor })))
const Submit = lazy(() => import('./community/Submit.tsx').then((m) => ({ default: m.Submit })))
const Community = lazy(() => import('./community/Community.tsx').then((m) => ({ default: m.Community })))
const LevelActions = lazy(() => import('./community/LevelActions.tsx').then((m) => ({ default: m.LevelActions })))
const Review = lazy(() => import('./community/Review.tsx').then((m) => ({ default: m.Review })))

/** A map that is not in the list: a draft being tested, a submission under review, or a community level. */
type Custom = { map: MapDef } & ({ kind: 'test'; draft: Draft } | { kind: 'review'; recording: string; ms: number } | { kind: 'community'; info: LevelInfo })

/** Community levels need the cloud as well as the flag. */
const community = communityOn && BOARD_ON
/** `?level=` from the address, once: afterwards the page follows what is open. */
const linked = community ? new URLSearchParams(window.location.search).get('level') : null

/** Aiming needs a mouse or a trackpad. */
const FINE_POINTER = window.matchMedia('(any-pointer: fine)')

/** What a proof may take: the leaderboard's lowest time, and as long as a recording lasts. */
const MIN_PROOF_MS = 5000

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
  const [listed, setListed] = useState(() => MAPS.find((m) => m.id === readStored('map')) ?? MAPS[0])
  const [custom, setCustom] = useState<Custom | null>(null)
  const map = custom?.map ?? listed
  const [page, setPage] = useState<'menu' | 'settings' | 'board' | 'editor' | 'community' | 'review'>('menu')
  const [communityNote, setCommunityNote] = useState('')
  const building = page === 'editor'
  /** The draft to open in the editor, and what its last test showed. */
  const [editing, setEditing] = useState<{ id: string | null; note: string }>({ id: null, note: '' })
  // Set by a click that starts a map at once; the new session then plays without another click.
  const playNow = useRef(false)
  const [finished, setFinished] = useState<FinishedRun | null>(null)
  const [keys, setKeys] = useState(() => parseKeys(readStored('keys')))
  const [look, setLook] = useState(() => parseLook(readStored('look')))
  const [ghostOn, setGhostOn] = useState(() => readStored('ghost') !== 'off')
  const [ghostNote, setGhostNote] = useState('')
  // Raised after a save or a new name, which may have changed the best run.
  const [saves, setSaves] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [canAim, setCanAim] = useState(FINE_POINTER.matches)
  useEffect(() => {
    const update = (): void => setCanAim(FINE_POINTER.matches)
    FINE_POINTER.addEventListener('change', update)
    return () => FINE_POINTER.removeEventListener('change', update)
  }, [])

  // Back on the menu, the focus goes to the button that opened the page, or to the title after a pause.
  const menu = useRef<HTMLElement>(null)
  const cameFrom = useRef<string | null>(null)
  const onMenu = !playing && page === 'menu'
  useEffect(() => {
    if (!onMenu) cameFrom.current = page
    else if (cameFrom.current !== null) (menu.current?.querySelector<HTMLElement>(`[data-opens='${cameFrom.current}']`) ?? menu.current?.querySelector('h1'))?.focus()
  }, [onMenu, page])

  // A new map builds a new session, which takes the settings as they are then.
  const settingsNow = useRef({ keys, look })
  useEffect(() => {
    settingsNow.current = { keys, look }
  })

  useEffect(() => {
    // The editor draws on the same canvas with a session of its own.
    if (building) return undefined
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
          if (custom?.kind === 'test') return finishTest(custom.draft, ms, recording)
          if (custom?.kind === 'review') return leaveLevel('review')
          setFinished({ ms, recording })
          setPage('board')
        },
      )
      if (playNow.current) session.current.play(document.fullscreenElement !== null)
      playNow.current = false
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The graphics could not start.')
    }
    return () => {
      surface.removeEventListener('webglcontextlost', lost)
      session.current?.destroy()
      session.current = null
    }
  }, [map, building, custom])

  useEffect(() => {
    let current = true
    const show = (data: Int16Array | null, note: string): void => {
      if (!current) return
      session.current?.setGhost(data)
      setGhostNote(note)
    }
    async function load(): Promise<void> {
      if (custom?.kind === 'review') return show(decodeGhost(custom.recording), `Ghost: the creator, ${formatTime(custom.ms)}`)
      if (!ghostOn || building || custom?.kind === 'test') return show(null, '')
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
  }, [ghostOn, saves, map, building, custom])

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
    setListed(next)
    setStarted(false)
    setGhostNote('')
    writeStored('map', id)
  }
  /** Opens a community level; the address then is its link. */
  function openLevel(info: LevelInfo, opened: MapDef): void {
    setCustom({ kind: 'community', map: opened, info })
    setStarted(false)
    setPage('menu')
    window.history.replaceState(null, '', `?level=${info.id}`)
  }
  /** Back to the built-in maps, on the given page. */
  function leaveLevel(to: 'menu' | 'community' | 'review', note = ''): void {
    setCustom(null)
    setFinished(null)
    setStarted(false)
    setCommunityNote(note)
    setPage(to)
    if (community) window.history.replaceState(null, '', window.location.pathname)
  }
  useEffect(() => {
    if (linked === null) return
    const gone = (): void => leaveLevel('community', 'That level does not exist, or is not available any more.')
    void import('./community/cloud.ts').then((cloud) => cloud.openLevel(linked)).then((found) => (found ? openLevel(found.info, found.map) : gone()), gone)
    // Only the address the page was opened with.
  }, [])

  /** Back from a test to the draft it came from. */
  function openEditor(id: string | null, note: string): void {
    setEditing({ id, note })
    setCustom(null)
    setStarted(false)
    setPage('editor')
  }
  /** A finished test proves the draft, as long as its text stays the same. */
  function finishTest(draft: Draft, ms: number, recording: string | null): void {
    const good = ms >= MIN_PROOF_MS && recording !== null
    void import('./editor/draft.ts').then((drafts) => {
      if (good) drafts.saveDraft({ ...draft, proof: { text: draft.text, ms, recording } })
      openEditor(draft.id, good ? `Finished in ${formatTime(ms)}. The level can be finished.` : `Finished in ${formatTime(ms)}. A level to submit has to take between 5 seconds and 5 minutes.`)
    })
  }
  const showMenu = (): void => {
    setFinished(null)
    setPage('menu')
  }

  return (
    <main>
      <canvas ref={canvas} aria-label="Gravity Line, a 3D course seen from behind the runner" />
      <section className="readout" aria-label="Movement" hidden={building}>
        <p className="speed">
          <span ref={speed}>0</span> m/s
        </p>
        <span className="track">
          <span ref={bar} />
        </span>
        <p className="mode" ref={mode} />
        <p className="leap" ref={leap} />
      </section>
      <div className="clock" hidden={building}>
        <p className="time" ref={time} />
        {ghostNote.startsWith('Ghost') && <p>{ghostNote}</p>}
      </div>
      <div className="cross" ref={cross} aria-hidden="true" hidden={!playing} />
      <p className="notice" ref={notice} role="status" hidden>
        The browser has not captured the mouse. Click to capture it.
      </p>
      <dl className="controls" hidden={building}>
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
      {building && error === null && canvas.current && (
        <Suspense fallback={null}>
          <Editor
            key={`${editing.id} ${editing.note}`}
            canvas={canvas.current}
            open={editing.id}
            note={editing.note}
            onTest={(draft, tested) => {
              setCustom({ kind: 'test', map: tested, draft })
              playNow.current = true
              setStarted(false)
              setPage('menu')
            }}
            onBack={showMenu}
            submit={community ? (draft, ready) => <Submit draft={draft} ready={ready} /> : undefined}
          />
        </Suspense>
      )}
      {page === 'community' && error === null && (
        <Suspense fallback={null}>
          <Community note={communityNote} onPlay={openLevel} onReview={() => leaveLevel('review')} onBack={() => leaveLevel('menu')} />
        </Suspense>
      )}
      {page === 'review' && error === null && (
        <Suspense fallback={null}>
          <Review
            onPlay={(sent, opened) => {
              setCustom({ kind: 'review', map: opened, recording: sent.recording, ms: sent.ms })
              setStarted(false)
              setPage('menu')
            }}
            onBack={() => leaveLevel('community')}
          />
        </Suspense>
      )}
      {(error !== null || onMenu) && (
        <section className="sheet" ref={menu}>
          <h1 tabIndex={-1}>{custom ? custom.map.name : 'Gravity Line'}</h1>
          {error !== null ? (
            <p role="alert">{error}</p>
          ) : (
            <>
              {custom?.kind === 'community' && <p>By {custom.info.author}.</p>}
              <p>{started ? 'Paused. Your run waits where you left it.' : map.hint}</p>
              {MAPS.length > 1 && !custom && (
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
              {canAim ? (
                <>
                  <button type="button" onClick={() => session.current?.play(true)}>
                    {started ? 'Continue in full screen' : 'Play in full screen'}
                  </button>
                  <button type="button" className="plain" onClick={() => session.current?.play(false)}>
                    {started ? 'Continue in this window' : 'Play in this window'}
                  </button>
                </>
              ) : (
                <p className="needs">Gravity Line needs a keyboard and a mouse.</p>
              )}
              <button type="button" className="plain" data-opens="settings" onClick={() => setPage('settings')}>
                Settings and controls
              </button>
              {custom?.kind === 'test' ? (
                <button type="button" className="plain" onClick={() => openEditor(custom.draft.id, '')}>
                  Back to building
                </button>
              ) : custom?.kind === 'review' ? null : (
                <button type="button" className="plain" data-opens="board" onClick={() => setPage('board')}>
                  Leaderboard
                </button>
              )}
              {custom && custom.kind !== 'test' && (
                <button type="button" className="plain" onClick={() => leaveLevel(custom.kind)}>
                  {custom.kind === 'review' ? 'Back to review' : 'Other levels'}
                </button>
              )}
              {community && !custom && (
                <button type="button" className="plain" data-opens="community" onClick={() => leaveLevel('community')}>
                  Community levels
                </button>
              )}
              {editorOn && !custom && (
                <button type="button" className="plain" data-opens="editor" onClick={() => openEditor(null, '')}>
                  Build a level
                </button>
              )}
              {custom?.kind === 'community' && (
                <Suspense fallback={null}>
                  <LevelActions info={custom.info} />
                </Suspense>
              )}
              <a href="../">All games</a>
              {canAim && keys.slide.includes('ControlLeft') && keys.forward.includes('KeyW') && (
                <p className="note">In a window, slide with {keyName(keys.dive[0])}: the browser reads Ctrl and W together as “close tab”.</p>
              )}
            </>
          )}
        </section>
      )}
    </main>
  )
}
