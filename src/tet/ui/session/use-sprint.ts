// React side of the Sprint session (thin): creates the session, binds the keyboard, exposes its snapshot.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { RefCallback } from 'react'
import type { Playfield } from '../../render/index.ts'
import { bindKeyboard, createKeyRouter } from '../input/keys.ts'
import { createSeedSource, devSeed } from '../seed.ts'
import type { Settings } from '../settings.ts'
import type { KeyValueStore } from '../storage.ts'
import { probe } from './probe.ts'
import { createSprintSession } from './sprint.ts'
import type { SprintSession, SprintSnapshot } from './sprint.ts'

const IDLE_SNAPSHOT: SprintSnapshot = {
  phase: 'idle',
  hud: { linesLeft: 40, ppsText: '0.00', finesseFaults: 0, pieces: 0, bestText: null },
  countdownLabel: null,
  finish: null,
  toppedOut: null,
}
const NO_UNSUBSCRIBE = (): void => {}
const subscribeNothing = (): (() => void) => NO_UNSUBSCRIBE
const idleSnapshot = (): SprintSnapshot => IDLE_SNAPSHOT

export interface UseSprint {
  snapshot: SprintSnapshot
  timerRef: RefCallback<HTMLSpanElement>
  onReady(playfield: Playfield | null): void
  retry(): void
}

function fillRandom(array: Uint32Array): Uint32Array {
  return crypto.getRandomValues(array)
}

/** Runs one Sprint session for as long as the calling component stays mounted. */
export function useSprint(settings: Settings, store: KeyValueStore): UseSprint {
  const settingsRef = useRef(settings)
  const timerNodeRef = useRef<HTMLSpanElement | null>(null)
  const [session, setSession] = useState<SprintSession | null>(null)
  const sessionRef = useRef<SprintSession | null>(null)
  // The layout flip at 900 px swaps the timer's span; hand every new node to the live session.
  const timerRef = useCallback<RefCallback<HTMLSpanElement>>((node) => {
    timerNodeRef.current = node
    sessionRef.current?.setTimerNode(node)
  }, [])
  useEffect(() => {
    settingsRef.current = settings
  })

  useEffect(() => {
    const router = createKeyRouter(settingsRef.current.keys)
    // Dev only: a fixed seed from ?seed=N (sprint.md rule 9.2). Dead code in a production build.
    const fixedSeed = import.meta.env.DEV ? devSeed(window.location.search) : null
    const created = createSprintSession({
      now: () => performance.now(),
      epochNow: () => Date.now(),
      requestFrame: (callback) => requestAnimationFrame(callback),
      cancelFrame: (id) => cancelAnimationFrame(id),
      store,
      seed: createSeedSource(fillRandom, fixedSeed),
      getSettings: () => settingsRef.current,
      router,
    })
    const unbind = bindKeyboard(window, router, created.onEdges, () => performance.now())
    const onVisibility = (): void => created.setHidden(document.visibilityState === 'hidden')
    document.addEventListener('visibilitychange', onVisibility)
    created.setTimerNode(timerNodeRef.current)
    probe.session = {
      phase: () => created.getSnapshot().phase,
      state: () => created.getState(),
      opponent: () => null,
      roomCode: () => null,
    }
    sessionRef.current = created
    created.begin()
    setSession(created)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      unbind()
      created.dispose()
      probe.session = null
      sessionRef.current = null
      setSession(null)
    }
  }, [store])

  const snapshot = useSyncExternalStore(
    session === null ? subscribeNothing : session.subscribe,
    session === null ? idleSnapshot : session.getSnapshot,
  )

  return {
    snapshot,
    timerRef,
    onReady(playfield) {
      probe.playfield = playfield
      sessionRef.current?.setPlayfield(playfield)
    },
    retry() {
      sessionRef.current?.restart()
    },
  }
}
