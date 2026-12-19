// Tillwick's shell (specs/farm/ui.md rules 2, 3, 8, 11.3, 12): navigation, storage and the player key,
// session creation and disposal, solo pause reasons, the save on page hide, and the DEV probe. Accounts and saved
// worlds: rule 16.
import { useCallback, useEffect, useReducer, useRef, useState, useSyncExternalStore } from 'react'
import { ACCOUNT_ERROR_TEXT, createBrowserAccounts } from './account/index.ts'
import type { AccountErrorKind, Accounts, Conflict, SoloWorld, WorldRow } from './account/types.ts'
import { createFarm, toSave } from './engine/index.ts'
import type { FarmSave } from './engine/index.ts'
import { createCoopSession, resolveFarmUrl } from './net/index.ts'
import type { CoopOptions } from './net/index.ts'
import type { FarmSession } from './protocol/session.ts'
import { devSeed } from './ui/dev-seed.ts'
import { NAV_START, navReduce, pausesSolo } from './ui/nav.ts'
import { ConflictSheet, DEFAULT_CHOICE } from './ui/panels/index.ts'
import type { NewFarmChoice } from './ui/panels/index.ts'
import { AccountOverlays } from './ui/screens/AccountOverlays.tsx'
import { CoopScreen, type CoopAttempt } from './ui/screens/CoopScreen.tsx'
import { MenuScreen } from './ui/screens/MenuScreen.tsx'
import { beginHostChain, chainSaveWriter, continueStep, needsConfirm, newFarmStep, replaceText, type HostChain } from './ui/screens/start-flow.ts'
import { PlayScreen } from './ui/screens/PlayScreen.tsx'
import { createStoreGate, leaveWorld, prepareShare, type StoreGate } from './ui/screens/world-session.ts'
import { atWorldLimit, copyWorldName, suggestedWorldName } from './ui/screens/worlds-view.ts'
import { isSoloSession, probe } from './ui/session/probe.ts'
import { createSoloSession } from './ui/session/solo.ts'
import { createSaveStore, loadName, loadPlayerKey, saveName } from './ui/storage.ts'
import type { KeyValueStore, LoadResult, SaveStore } from './ui/storage.ts'

interface Env {
  kv: KeyValueStore | null
  store: SaveStore
  playerKey: string
  accounts: Accounts
}

/** The saved solo world being played, or waiting for an answer to its conflict. */
interface ActiveWorld {
  world: SoloWorld
  gate: StoreGate
}

/** How often a running solo world is asked whether its cloud copy conflicts, real ms. */
const CONFLICT_POLL_MS = 500
const FARM_URL = resolveFarmUrl(import.meta.env.VITE_FARM_URL)
const NO_FARM_TEXT = 'The farm in this browser could not be read, so nothing was copied.'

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

function createEnv(accounts: Accounts | undefined): Env {
  const kv = openStorage()
  return {
    kv,
    store: createSaveStore(kv),
    playerKey: loadPlayerKey(kv, randomHex32),
    accounts: accounts ?? createBrowserAccounts({ kv, farmUrl: FARM_URL }),
  }
}

/** The choice made in the World settings sheet. "Host my farm" makes a new farm only if its save is gone by then. */
function newFarmOf(attempt: CoopAttempt): NewFarmChoice | undefined {
  return attempt.kind === 'host' || attempt.kind === 'newWorld' ? (attempt.choice ?? DEFAULT_CHOICE) : undefined
}

/** `worldKey` is made once per Host press and kept for Retry, so a lost answer never makes a second world. */
function coopRole(attempt: CoopAttempt, chain: HostChain | null, worldKey: string): CoopOptions['role'] {
  switch (attempt.kind) {
    case 'host':
      return { kind: 'host', save: chain?.hostSave ?? null }
    case 'join':
      return { kind: 'guest', code: attempt.code }
    case 'newWorld':
      return { kind: 'world', world: { create: attempt.worldName, key: worldKey } }
    case 'world':
      return { kind: 'world', world: { open: attempt.id } }
  }
}

/** `accounts` is a test seam; the page renders `<App />` and gets the browser's own. */
export function App({ accounts: injected }: { accounts?: Accounts } = {}) {
  const [env] = useState(() => createEnv(injected))
  const { accounts } = env
  const account = useSyncExternalStore(accounts.subscribe, accounts.getState)
  const [nav, dispatch] = useReducer(navReduce, NAV_START)
  const [load, setLoad] = useState<LoadResult>(() => env.store.load())
  const [session, setSession] = useState<FarmSession | null>(null)
  const [coopStartedAt, setCoopStartedAt] = useState(0)
  const sessionRef = useRef<FarmSession | null>(null)
  // The last Host or Join and, for Host, its backup chain, so Retry repeats it without a second backup (rule 2.7).
  const lastAttempt = useRef<{ name: string; attempt: CoopAttempt; chain: HostChain | null; worldKey: string } | null>(null)
  // The co-op host's own save writes (sync.md rule 12.6); a guest never writes.
  const coopSaveFailed = useRef(false)
  /** Changes with the session, so the play screen of a replaced session starts clean. */
  const [sessionKey, setSessionKey] = useState(0)
  const activeWorld = useRef<ActiveWorld | null>(null)
  const [conflict, setConflict] = useState<{ name: string; conflict: Conflict } | null>(null)
  /** The last write of a world that was just left; the next open waits for it (rule 16.4). */
  const leaving = useRef<Promise<void>>(Promise.resolve())
  /** Counts the player's starts, so the answer to an open that was left behind is dropped. */
  const openSeq = useRef(0)
  const [openingId, setOpeningId] = useState<string | null>(null)
  const [sharing, setSharing] = useState<WorldRow | null>(null)
  const [deleting, setDeleting] = useState<WorldRow | null>(null)
  /** Name of the saved co-op world being opened from the list. */
  const [openingWorld, setOpeningWorld] = useState<string | null>(null)
  /** Name of a copy that has not succeeded yet: a retry under the same name cannot make a second world. */
  const copyName = useRef<{ uid: string; name: string } | null>(null)
  /** The seed of the new world, kept until a create works: accounts.ts knows a retry by its save text. */
  const worldSeed = useRef<number | null>(null)
  const [accountNotice, setAccountNotice] = useState<{ text: string; warn: boolean } | null>(null)

  const replaceSession = useCallback((next: FarmSession | null) => {
    sessionRef.current?.dispose()
    sessionRef.current = next
    probe.session = next
    setSession(next)
    setSessionKey((n) => n + 1)
  }, [])

  // StrictMode runs this twice; the second start would only repeat the first.
  const accountsStarted = useRef(false)
  useEffect(() => {
    if (accountsStarted.current) return
    accountsStarted.current = true
    accounts.start()
  }, [accounts])

  /** Starts a new open (or none), which makes every earlier one stale. */
  const beginOpen = useCallback((id: string | null): number => {
    setOpeningId(id)
    setAccountNotice(null)
    openSeq.current += 1
    return openSeq.current
  }, [])
  const abandonOpen = useCallback(() => {
    setOpeningId(null)
    openSeq.current += 1
  }, [])

  /** After the session is disposed: its last save is written by then. */
  const leaveActiveWorld = useCallback(() => {
    const active = activeWorld.current
    activeWorld.current = null
    setConflict(null)
    if (active !== null) leaving.current = leaveWorld(active.world)
    void leaving.current.then(() => accounts.refresh())
  }, [accounts])

  // Dispose whatever is running when the page itself unmounts.
  useEffect(
    () => () => {
      sessionRef.current?.dispose()
      sessionRef.current = null
      probe.session = null
      activeWorld.current?.world.close()
      activeWorld.current = null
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
    leaveActiveWorld()
    coopSaveFailed.current = false
    setLoad(env.store.load())
    dispatch({ type: 'toMenu' })
  }, [env, replaceSession, leaveActiveWorld])

  const startSolo = useCallback(
    (save: FarmSave) => {
      beginOpen(null)
      const solo = createSoloSession({
        playerId: env.playerKey,
        name: loadName(env.kv),
        save,
        store: env.store,
        nowMs: performance.now(),
      })
      replaceSession(solo)
      dispatch({ type: 'play' })
    },
    [env, replaceSession, beginOpen],
  )

  const onNewFarm = useCallback(
    (choice: NewFarmChoice): boolean => {
      const save = toSave(createFarm(newSeed(), choice.settings, choice.startingGold))
      // The old save, whatever it holds, goes to the backup key before anything new is written (rule 2.6).
      if (needsConfirm(env.store.load()) && !env.store.replace(save)) return false
      startSolo(save)
      return true
    },
    [env, startSolo],
  )

  // New farm and Continue read the store again when pressed, so a save from another tab is seen (rule 2.7).
  const onRequestNew = useCallback((): boolean => {
    const step = newFarmStep(env.store)
    setLoad(step.load)
    return step.confirm
  }, [env])

  const onContinue = useCallback(() => {
    const step = continueStep(env.store)
    setLoad(step.load)
    if (step.save !== null) startSolo(step.save)
  }, [env, startSolo])

  const connectCoop = useCallback(
    (name: string, attempt: CoopAttempt, chain: HostChain | null, worldKey: string) => {
      // Hosting the farm of this browser stays a guest's business, whoever is signed in.
      const { phase, user: known } = accounts.getState()
      // Without the provider there is no token, so a remembered user still joins as a guest.
      const user = attempt.kind === 'host' || phase !== 'signedIn' ? null : known
      lastAttempt.current = { name, attempt, chain, worldKey }
      coopSaveFailed.current = false
      const write = chain === null ? (save: FarmSave) => env.store.write(save) : chainSaveWriter(env.store, chain)
      const coop = createCoopSession({
        url: FARM_URL,
        playerId: user?.playerId ?? env.playerKey,
        name,
        role: coopRole(attempt, chain, worldKey),
        newFarm: newFarmOf(attempt),
        ...(user === null ? {} : { token: () => accounts.token() }),
        storeSave: (save) => {
          coopSaveFailed.current = !write(save)
        },
      })
      setCoopStartedAt(performance.now())
      replaceSession(coop)
    },
    [env, accounts, replaceSession],
  )

  // A Host press starts a new chain from a fresh read of the store; Retry reuses it (rule 2.7).
  const startCoop = useCallback(
    (name: string, attempt: CoopAttempt) => {
      saveName(env.kv, name)
      connectCoop(name, attempt, attempt.kind === 'host' ? beginHostChain(env.store, attempt.choice === null) : null, randomHex32())
    },
    [env, connectCoop],
  )

  const onRetry = useCallback(() => {
    const last = lastAttempt.current
    if (last !== null) connectCoop(last.name, last.attempt, last.chain, last.worldKey)
  }, [connectCoop])

  const onCoopBack = useCallback(() => {
    replaceSession(null)
    leaveActiveWorld()
    setLoad(env.store.load())
    dispatch({ type: 'toMenu' })
  }, [env, replaceSession, leaveActiveWorld])

  const onCoop = useCallback(() => {
    beginOpen(null)
    setOpeningWorld(null)
    dispatch({ type: 'openCoop' })
  }, [beginOpen])

  const playWorld = useCallback(
    (world: SoloWorld, save: FarmSave) => {
      const { user } = accounts.getState()
      if (user === null) {
        world.close()
        return
      }
      const gate = createStoreGate(world.store)
      activeWorld.current = { world, gate }
      const solo = createSoloSession({
        playerId: user.playerId,
        name: accounts.memberName(world.id) ?? loadName(env.kv),
        save,
        store: gate.store,
        cloud: () => world.cloud(),
        nowMs: performance.now(),
      })
      setConflict(null)
      replaceSession(solo)
      dispatch({ type: 'close' })
      dispatch({ type: 'play' })
    },
    [env, accounts, replaceSession],
  )

  const onPlayWorld = useCallback(
    async (row: WorldRow) => {
      const seq = beginOpen(row.id)
      await leaving.current
      const opened = await accounts.openSolo(row.id)
      if (seq !== openSeq.current) {
        if (opened.ok) opened.value.close()
        return
      }
      setOpeningId(null)
      if (!opened.ok) {
        setAccountNotice({ text: `${row.name}: ${ACCOUNT_ERROR_TEXT[opened.error]}`, warn: true })
        void accounts.refresh()
        return
      }
      const world = opened.value
      const found = world.conflict()
      if (found === null) {
        playWorld(world, world.save())
        return
      }
      activeWorld.current = { world, gate: createStoreGate(world.store) }
      setConflict({ name: world.name, conflict: found })
      dispatch({ type: 'close' })
      dispatch({ type: 'open', overlay: 'conflict' })
    },
    [accounts, beginOpen, playWorld],
  )

  const onCreateWorld = useCallback(
    async (choice: NewFarmChoice, name: string): Promise<string | null> => {
      const seq = beginOpen(null)
      worldSeed.current ??= newSeed()
      const made = await accounts.createSolo(name, loadName(env.kv), toSave(createFarm(worldSeed.current, choice.settings, choice.startingGold)))
      if (!made.ok) return ACCOUNT_ERROR_TEXT[made.error]
      worldSeed.current = null
      if (seq === openSeq.current) playWorld(made.value, made.value.save())
      else made.value.close()
      return null
    },
    [env, accounts, beginOpen, playWorld],
  )

  const onOpenCoopWorld = useCallback(
    (row: WorldRow) => {
      beginOpen(null)
      setOpeningWorld(row.name)
      dispatch({ type: 'openCoop' })
      connectCoop(accounts.memberName(row.id) ?? loadName(env.kv), { kind: 'world', id: row.id }, null, randomHex32())
    },
    [env, accounts, beginOpen, connectCoop],
  )

  const onShareConfirmed = useCallback(async (): Promise<string | null> => {
    if (sharing === null) return null
    const seq = beginOpen(null)
    await leaving.current
    const result = await prepareShare(accounts, sharing.id)
    if (!result.ok) return 'text' in result ? result.text : ACCOUNT_ERROR_TEXT[result.error]
    if (seq === openSeq.current) onOpenCoopWorld(sharing)
    return null
  }, [accounts, sharing, beginOpen, onOpenCoopWorld])

  const onDeleteWorld = useCallback(async (): Promise<string | null> => {
    if (deleting === null) return null
    await leaving.current
    const result = await accounts.deleteWorld(deleting.id)
    if (!result.ok) return ACCOUNT_ERROR_TEXT[result.error]
    setAccountNotice({ text: deleting.memberCount > 1 ? `You left ${deleting.name}.` : `${deleting.name} was deleted.`, warn: false })
    dispatch({ type: 'close' })
    return null
  }, [accounts, deleting])

  const onUpload = useCallback(async (): Promise<string | null> => {
    const seq = beginOpen(null)
    // Read now, so a save from another tab is seen (rule 2.7).
    const fresh = env.store.load()
    setLoad(fresh)
    if (fresh.kind !== 'ok') return NO_FARM_TEXT
    const name = loadName(env.kv)
    const { user, worlds } = accounts.getState()
    const uid = user?.uid ?? ''
    if (copyName.current?.uid !== uid) copyName.current = { uid, name: copyWorldName(name, worlds) }
    const copied = await accounts.upload(copyName.current.name, name, fresh.save, env.playerKey)
    if (!copied.ok) return ACCOUNT_ERROR_TEXT[copied.error]
    copyName.current = null
    if (seq === openSeq.current) {
      setAccountNotice({ text: `Copied to your account as ${copied.value.name}.`, warn: false })
      dispatch({ type: 'close' })
    }
    return null
  }, [env, accounts, beginOpen])

  const onDeleteAccount = useCallback(async (): Promise<AccountErrorKind | null> => {
    const result = await accounts.deleteAccount()
    if (!result.ok) return result.error
    const kept = env.store.load().kind === 'ok' ? ' The farm in this browser is still here.' : ''
    setAccountNotice({ text: `Your account was deleted.${kept}`, warn: false })
    return null
  }, [env, accounts])

  // Rule 16.5: a conflict that appears while the world is played. Asked again until the sheet is open, because the
  // day summary goes first.
  useEffect(() => {
    if (session === null || !isSoloSession(session) || activeWorld.current === null) return
    const id = window.setInterval(() => {
      const world = activeWorld.current?.world
      const found = world?.conflict() ?? null
      if (world === undefined || found === null) return
      setConflict((shown) => shown ?? { name: world.name, conflict: found })
      dispatch({ type: 'open', overlay: 'conflict' })
    }, CONFLICT_POLL_MS)
    return () => window.clearInterval(id)
  }, [session])

  const onPickCopy = useCallback(
    async (pick: 'mine' | 'theirs'): Promise<AccountErrorKind | null> => {
      const active = activeWorld.current
      if (active === null) return null
      const playing = sessionRef.current !== null
      // From here on the old session must not write over the copy that was picked, not even when it is disposed.
      if (pick === 'theirs') active.gate.setOpen(false)
      const settled = await active.world.resolve(pick)
      if (activeWorld.current !== active) return null
      if (settled.ok) {
        if (pick === 'mine' && playing) {
          setConflict(null)
          dispatch({ type: 'close' })
        } else {
          playWorld(active.world, settled.value)
        }
        return null
      }
      if (pick === 'theirs' && settled.error === 'notFound') {
        dispatch({ type: 'close' })
        toMenu()
        setAccountNotice({ text: `${active.world.name} is a co-op world now. Open it from the list.`, warn: false })
        return null
      }
      active.gate.setOpen(true)
      return settled.error
    },
    [playWorld, toMenu],
  )

  const onConflictLater = useCallback(() => {
    dispatch({ type: 'back' })
    leaveActiveWorld()
  }, [leaveActiveWorld])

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

  const conflictSheet = (inPlay: boolean) =>
    conflict === null ? null : (
      <ConflictSheet
        worldName={conflict.name}
        conflict={conflict.conflict}
        onPick={onPickCopy}
        onClose={inPlay ? undefined : onConflictLater}
      />
    )

  if (nav.screen === 'play' && session !== null) {
    return (
      <PlayScreen
        key={sessionKey}
        session={session}
        kv={env.kv}
        nav={nav}
        dispatch={dispatch}
        saveFailed={saveFailed}
        onQuit={toMenu}
        onSummaryClosed={onSummaryClosed}
        conflictSheet={conflictSheet(true)}
      />
    )
  }
  if (nav.screen === 'coop') {
    return (
      <CoopScreen
        saveLabel={load.kind === 'ok' ? load.label : null}
        replaces={replaceText(load)}
        initialName={loadName(env.kv)}
        account={
          account.phase !== 'signedIn'
            ? null
            : { suggestedWorld: suggestedWorldName(loadName(env.kv)), atLimit: atWorldLimit(account.worlds) }
        }
        opening={openingWorld}
        session={session}
        startedAt={coopStartedAt}
        onRequestNew={onRequestNew}
        onStart={startCoop}
        onRetry={onRetry}
        onBack={onCoopBack}
        onRunning={onRunning}
      />
    )
  }
  return (
    <MenuScreen
      load={load}
      nav={nav}
      dispatch={dispatch}
      onRequestNew={onRequestNew}
      onNewFarm={onNewFarm}
      onContinue={onContinue}
      onCoop={onCoop}
      kv={env.kv}
      account={{
        state: account,
        notice: accountNotice,
        openingId,
        onPlay: (row) => void onPlayWorld(row),
        onOpen: onOpenCoopWorld,
        onShare: (row) => {
          beginOpen(null)
          setSharing(row)
          dispatch({ type: 'open', overlay: 'openFriends' })
        },
        onDelete: (row) => {
          beginOpen(null)
          setDeleting(row)
          dispatch({ type: 'open', overlay: 'deleteWorld' })
        },
        onRefresh: () => void accounts.refresh(),
        onStart: () => accounts.start(),
      }}
    >
      <AccountOverlays
        nav={nav}
        dispatch={dispatch}
        accounts={accounts}
        state={account}
        saveLabel={load.kind === 'ok' ? load.label : null}
        shareName={sharing?.name ?? null}
        deleteRow={deleting}
        suggestedWorld={copyWorldName(loadName(env.kv), account.worlds)}
        onCreateWorld={onCreateWorld}
        onShare={onShareConfirmed}
        onDeleteWorld={onDeleteWorld}
        onUpload={onUpload}
        onDeleteAccount={onDeleteAccount}
        onAbandon={abandonOpen}
      />
      {nav.overlay === 'conflict' && conflictSheet(false)}
    </MenuScreen>
  )
}
