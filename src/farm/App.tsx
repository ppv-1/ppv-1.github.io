// Tillwick's shell (specs/farm/ui.md rules 2, 3, 8, 11.3, 12): navigation, storage and the player key,
// session creation and disposal, solo pause reasons, the save on page hide, and the DEV probe.
import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { createFarm, toSave } from './engine/index.ts'
import type { FarmSave } from './engine/index.ts'
import { createCoopSession, resolveFarmUrl } from './net/index.ts'
import type { FarmSession } from './protocol/session.ts'
import { devSeed } from './ui/dev-seed.ts'
import { NAV_START, navReduce, pausesSolo } from './ui/nav.ts'
import { CoopScreen, type CoopAttempt } from './ui/screens/CoopScreen.tsx'
import { MenuScreen } from './ui/screens/MenuScreen.tsx'
import { beginHostChain, chainSaveWriter, continueStep, newFarmStep, type HostChain } from './ui/screens/start-flow.ts'
import { PlayScreen } from './ui/screens/PlayScreen.tsx'
import { isSoloSession, probe } from './ui/session/probe.ts'
import { createSoloSession } from './ui/session/solo.ts'
import { createSaveStore, loadName, loadPlayerKey, saveName } from './ui/storage.ts'
import type { KeyValueStore, LoadResult, SaveStore } from './ui/storage.ts'

interface Env {
  kv: KeyValueStore | null
  store: SaveStore
  playerKey: string
}

/** `window.localStorage`, or null when touching it throws (rule 2.1). */
function openStorage(): KeyValueStore | null {
  try {
    const storage = window.localStorage
    storage.getItem('farm.playerKey')
    return storage
  } catch {
    return null
  }
}

function randomHex32(): string {
  return crypto.randomUUID().replace(/-/g, '')
}

/** A u32 seed for a new farm; DEV builds take `?seed=N` instead (rule 3.9). */
function newSeed(): number {
  if (import.meta.env.DEV) {
    const forced = devSeed(window.location.search)
    if (forced !== null) return forced
  }
  const out = new Uint32Array(1)
  crypto.getRandomValues(out)
  return out[0] ?? 0
}

function createEnv(): Env {
  const kv = openStorage()
  return { kv, store: createSaveStore(kv), playerKey: loadPlayerKey(kv, randomHex32) }
}

export function App() {
  const [env] = useState(createEnv)
  const [nav, dispatch] = useReducer(navReduce, NAV_START)
  const [load, setLoad] = useState<LoadResult>(() => env.store.load())
  const [session, setSession] = useState<FarmSession | null>(null)
  const [coopStartedAt, setCoopStartedAt] = useState(0)
  const sessionRef = useRef<FarmSession | null>(null)
  // The last Host or Join and, for Host, its backup chain, so Retry repeats it without a second backup (rule 2.7).
  const lastAttempt = useRef<{ name: string; attempt: CoopAttempt; chain: HostChain | null } | null>(null)
  // The co-op host's own save writes (sync.md rule 12.6); a guest never writes.
  const coopSaveFailed = useRef(false)

  const replaceSession = useCallback((next: FarmSession | null) => {
    sessionRef.current?.dispose()
    sessionRef.current = next
    probe.session = next
    setSession(next)
  }, [])

  // Dispose whatever is running when the page itself unmounts.
  useEffect(
    () => () => {
      sessionRef.current?.dispose()
      sessionRef.current = null
      probe.session = null
    },
    [],
  )

  useEffect(() => {
    probe.screen = nav.screen
    probe.overlay = nav.overlay
  }, [nav])

  // Rule 11.3: the pause and Controls overlays pause a solo farm.
  useEffect(() => {
    if (session !== null && isSoloSession(session)) session.setPaused('menu', pausesSolo(nav) === 'menu')
  }, [session, nav])

  // A hidden tab pauses a solo farm and saves it; so does leaving the page (rule 3.6).
  useEffect(() => {
    if (session === null || !isSoloSession(session)) return
    const onVisibility = (): void => {
      const hidden = document.visibilityState === 'hidden'
      session.setPaused('hidden', hidden)
      if (hidden) session.saveNow()
    }
    const onPageHide = (): void => {
      session.saveNow()
    }
    onVisibility()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', onPageHide)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onPageHide)
    }
  }, [session])

  const toMenu = useCallback(() => {
    replaceSession(null)
    coopSaveFailed.current = false
    setLoad(env.store.load())
    dispatch({ type: 'toMenu' })
  }, [env, replaceSession])

  const startSolo = useCallback(
    (start: { kind: 'new'; seed: number } | { kind: 'save'; save: FarmSave }) => {
      const solo = createSoloSession({
        playerId: env.playerKey,
        name: loadName(env.kv),
        start,
        store: env.store,
        nowMs: performance.now(),
      })
      replaceSession(solo)
      dispatch({ type: 'play' })
    },
    [env, replaceSession],
  )

  const onNewFarm = useCallback(
    (replace: boolean): boolean => {
      const seed = newSeed()
      // The old save, whatever it holds, goes to the backup key before anything new is written (rule 2.6).
      if (replace && !env.store.replace(toSave(createFarm(seed)))) return false
      startSolo({ kind: 'new', seed })
      return true
    },
    [env, startSolo],
  )

  // New farm and Continue read the store again when pressed, so a save from another tab is seen (rule 2.7).
  const onRequestNew = useCallback((): boolean => {
    const step = newFarmStep(env.store)
    setLoad(step.load)
    if (step.confirm) return true
    onNewFarm(false)
    return false
  }, [env, onNewFarm])

  const onContinue = useCallback(() => {
    const step = continueStep(env.store)
    setLoad(step.load)
    if (step.save !== null) startSolo({ kind: 'save', save: step.save })
  }, [env, startSolo])

  const connectCoop = useCallback(
    (name: string, attempt: CoopAttempt, chain: HostChain | null) => {
      lastAttempt.current = { name, attempt, chain }
      coopSaveFailed.current = false
      const write = chain === null ? (save: FarmSave) => env.store.write(save) : chainSaveWriter(env.store, chain)
      const coop = createCoopSession({
        url: resolveFarmUrl(import.meta.env.VITE_FARM_URL),
        playerId: env.playerKey,
        name,
        role: attempt.kind === 'host' ? { kind: 'host', save: chain?.hostSave ?? null } : { kind: 'guest', code: attempt.code },
        storeSave: (save) => {
          coopSaveFailed.current = !write(save)
        },
      })
      setCoopStartedAt(performance.now())
      replaceSession(coop)
    },
    [env, replaceSession],
  )

  // A Host press starts a new chain from a fresh read of the store; Retry reuses it (rule 2.7).
  const startCoop = useCallback(
    (name: string, attempt: CoopAttempt) => {
      saveName(env.kv, name)
      connectCoop(name, attempt, attempt.kind === 'host' ? beginHostChain(env.store, attempt.useSave) : null)
    },
    [env, connectCoop],
  )

  const onRetry = useCallback(() => {
    const last = lastAttempt.current
    if (last !== null) connectCoop(last.name, last.attempt, last.chain)
  }, [connectCoop])

  const onCoopBack = useCallback(() => {
    replaceSession(null)
    setLoad(env.store.load())
    dispatch({ type: 'toMenu' })
  }, [env, replaceSession])

  const onRunning = useCallback(() => dispatch({ type: 'play' }), [])

  const saveFailed = useCallback((): boolean => {
    const current = sessionRef.current
    if (current !== null && isSoloSession(current)) return current.saveFailed()
    return coopSaveFailed.current
  }, [])

  const onSummaryClosed = useCallback(() => {
    const current = sessionRef.current
    if (current !== null && isSoloSession(current)) current.setPaused('summary', false)
  }, [])

  if (nav.screen === 'play' && session !== null) {
    return (
      <PlayScreen
        session={session}
        nav={nav}
        dispatch={dispatch}
        saveFailed={saveFailed}
        onQuit={toMenu}
        onSummaryClosed={onSummaryClosed}
      />
    )
  }
  if (nav.screen === 'coop') {
    return (
      <CoopScreen
        saveLabel={load.kind === 'ok' ? load.label : null}
        initialName={loadName(env.kv)}
        session={session}
        startedAt={coopStartedAt}
        onStart={startCoop}
        onRetry={onRetry}
        onBack={onCoopBack}
        onRunning={onRunning}
      />
    )
  }
  return (
    <MenuScreen load={load} nav={nav} dispatch={dispatch} onRequestNew={onRequestNew} onNewFarm={onNewFarm} onContinue={onContinue} />
  )
}
