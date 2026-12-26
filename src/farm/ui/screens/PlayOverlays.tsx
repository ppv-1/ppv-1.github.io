// The overlays of the play screen (specs/farm/ui.md rule 8). Kept apart from the HUD so their refresh tick
// re-renders only the open panel, never the HUD.
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { MAX_PLAYERS } from '../../engine/index.ts'
import type { PackOpenedEvent, RejectReason, ShopItemId, TileXY, UpgradeLevel, YearEnd } from '../../engine/index.ts'
import type { FarmSession, SessionPlayer } from '../../protocol/session.ts'
import { LEDGER_ON } from '../input/bindings.ts'
import type { NavAction, NavState } from '../nav.ts'
import type { TipsMemory } from '../storage.ts'
import {
  BoardPanel,
  ChestPanel,
  cloudSaveLine,
  ControlsPanel,
  EndedNotice,
  GuidePanel,
  InventoryPanel,
  lastSaveText,
  LedgerBook,
  LiftSheet,
  MapPanel,
  MysterySection,
  PausePanel,
  ShippingPanel,
  ShopPanel,
  SleepPrompt,
  SummaryPanel,
  SuppliesPanel,
  UpgradesSection,
  YearEndPanel,
} from '../panels/index.ts'
import type { LedgerPlace } from '../panels/book.ts'
import { inventorySlots, sortBag } from '../panels/inventory-pick.ts'
import { liftPrompt } from '../panels/lift-prompt.ts'
import { daysLeftText, deliverActions, orderCards } from '../panels/orders.ts'
import { packets, packLeftText, packRows } from '../panels/packs.ts'
import { channelRow, shipAll, shipRows, shopHoursText, shopRows } from '../panels/rows.ts'
import { hasSupplies, shopTabs } from '../panels/shop-tabs.ts'
import { ripeNote } from '../panels/rarity-text.ts'
import type { DaySummary } from '../panels/summarize.ts'
import { upgradeRows } from '../panels/upgrades.ts'

/** Panels showing live farm data re-read the state this often while open, real ms. */
const PANEL_REFRESH_MS = 250
const ENDED_FALLBACK_TEXT = 'The farm closed.'

export interface OpenedPack {
  event: PackOpenedEvent
  /** Every packet is turned over. */ done: boolean
}

export interface PlayOverlaysProps {
  session: FarmSession
  nav: NavState
  dispatch(action: NavAction): void
  saveFailed(): boolean
  summary: DaySummary | null
  /** Where the book opens, and its setter. */ ledger: LedgerPlace
  onLedger(next: LedgerPlace): void
  /** The year that overlay `yearEnd` recaps. */ yearEnd: YearEnd | null
  shopResult: string | null
  /** The pack the local player opened since the shop sheet opened. */
  pack: OpenedPack | null
  reducedMotion: boolean
  shipResult: string | null
  boardResult: string | null
  /** The chest that overlay `chest` shows. */ chestTile: TileXY | null
  /** The pen or tree that overlay `lift` asks about. */ liftTile: TileXY | null
  /** The answer to the local player's last `store`, a new object each time. */ chestAnswer: { refused: RejectReason | null } | null
  quantities: Partial<Record<ShopItemId, number>>
  /** Co-op players for the pause sheet, else null. */
  players: readonly SessionPlayer[] | null
  endedReason: string | null
  /** The sheet of overlay `conflict`; App owns the saved world behind it (rule 16.5). */ conflictSheet: ReactNode
  /** The first-steps memory and its saving setter, for the guide's tips switch. */
  tips: TipsMemory
  onTips(next: TipsMemory): void
  onQuantity(item: ShopItemId, quantity: number): void
  /** Every packet of `pack` is turned over. */
  onPackOpened(): void
  /** A buy, upgrade or ship was sent: the old result line is cleared. */
  onShopAction(): void
  onQuit(): void
  /** The day summary, or the year recap after it, is done: the farm goes on. */ onSummaryClosed(): void
}

export function PlayOverlays(props: PlayOverlaysProps) {
  const { session, nav, dispatch } = props
  const overlay = nav.overlay
  const [, setTick] = useState(0)
  // The pause sheet is live too: opening it writes a save, and its "last saved" line must show that write.
  const live = overlay === 'inventory' || overlay === 'shop' || overlay === 'shipping' || overlay === 'board' || overlay === 'chest' || overlay === 'lift' || overlay === 'summary' || overlay === 'yearEnd' || overlay === 'ledger' || overlay === 'pause'

  useEffect(() => {
    if (!live) return
    const id = window.setInterval(() => setTick((n) => n + 1), PANEL_REFRESH_MS)
    return () => window.clearInterval(id)
  }, [live])

  const close = (): void => dispatch({ type: 'close' })
  const back = (): void => dispatch({ type: 'back' })
  const me = session.playerId
  const state = session.state()
  const prompt = overlay === 'lift' ? liftPrompt(state, me, props.liftTile) : null

  // Another farmer changed or took what the question was about.
  const moot = overlay === 'lift' && prompt === null
  useEffect(() => {
    if (moot) dispatch({ type: 'close', only: 'lift' })
  }, [moot, dispatch])

  switch (overlay) {
    case 'inventory':
      return (
        <InventoryPanel
          slots={inventorySlots(state, me)}
          onMove={(from, to) => session.send({ type: 'moveItem', from, to })}
          sort={sortBag(state, me)}
          onSort={() => session.send({ type: 'sortBag' })}
          onClose={close}
        />
      )
    case 'shop': {
      const pack = props.pack
      // What the closed packets hold is not told before they are turned over.
      const packLeft = packLeftText(state, pack === null || pack.done ? 0 : pack.event.seeds.length)
      const opened = pack === null ? null : { id: pack.event.t, packets: packets(pack.event.seeds, state.settings), turned: pack.done }
      if (hasSupplies()) {
        return (
          <SuppliesPanel
            tabs={shopTabs(state, me, props.quantities)}
            hoursText={shopHoursText(state)}
            gold={state.gold}
            result={props.shopResult}
            packLeft={packLeft}
            opened={opened}
            reducedMotion={props.reducedMotion}
            onOpened={props.onPackOpened}
            onQuantity={props.onQuantity}
            onAct={(action) => {
              props.onShopAction()
              session.send(action)
            }}
            onPick={props.onShopAction}
            onClose={close}
          />
        )
      }
      return (
        <ShopPanel
          rows={shopRows(state, me, props.quantities)}
          channelRow={channelRow(state, me, props.quantities)}
          hoursText={shopHoursText(state)}
          gold={state.gold}
          result={props.shopResult}
          onQuantity={props.onQuantity}
          onBuy={(item, count) => {
            props.onShopAction()
            session.send({ type: 'buy', item, count })
          }}
          mystery={
            <MysterySection
              rows={packRows(state, me)}
              leftText={packLeft}
              opened={opened}
              reducedMotion={props.reducedMotion}
              onBuy={(row) => {
                props.onShopAction()
                session.send({ type: 'buyPack', size: row.size })
              }}
              onOpened={props.onPackOpened}
            />
          }
          onClose={close}
        >
          <UpgradesSection
            rows={upgradeRows(state, me)}
            onUpgrade={(row) => {
              props.onShopAction()
              session.send({ type: 'upgrade', line: row.line, level: (row.level + 1) as UpgradeLevel })
            }}
          />
        </ShopPanel>
      )
    }
    case 'shipping':
      return (
        <ShippingPanel
          data={shipRows(state, me)}
          result={props.shipResult}
          onShip={(slot, count) => session.send({ type: 'ship', slot, count })}
          all={shipAll(state, me)}
          // Read the state at the press: the rows on screen can be one refresh old.
          onShipAll={() => shipAll(session.state(), me)?.actions.forEach((action) => session.send(action))}
          onClose={close}
        />
      )
    case 'board':
      return (
        <BoardPanel
          cards={orderCards(state, me)}
          daysLeft={daysLeftText(state)}
          ribbons={state.ribbons}
          result={props.boardResult}
          // Read the state at the press: the cards on screen can be one refresh old.
          onDeliver={(order) => deliverActions(session.state(), me, order).forEach((action) => session.send(action))}
          onClose={close}
        />
      )
    case 'chest':
      return props.chestTile === null ? null : (
        <ChestPanel
          state={state}
          me={me}
          tile={props.chestTile}
          answer={props.chestAnswer}
          running={session.status().phase === 'running'}
          onSend={(action) => session.send(action)}
          // Also called when the chest is gone, maybe after another sheet took its place.
          onClose={() => dispatch({ type: 'close', only: 'chest' })}
        />
      )
    case 'lift':
      return prompt === null ? null : (
        <LiftSheet
          prompt={prompt}
          onLift={() => {
            if (props.liftTile !== null) session.send({ type: 'useItem', tx: props.liftTile.x, ty: props.liftTile.y })
            close()
          }}
          onClose={close}
        />
      )
    case 'map':
      return <MapPanel getState={() => session.state()} me={me} onClose={close} />
    case 'summary':
      return props.summary === null ? null : (
        <SummaryPanel
          summary={props.summary}
          state={state}
          ripeNote={ripeNote(state)}
          onStart={() => {
            // A solo game stays paused until the recap is closed too (ledger.md rule 8.7).
            if (props.yearEnd === null) props.onSummaryClosed()
            else dispatch({ type: 'open', overlay: 'yearEnd' })
          }}
        />
      )
    case 'yearEnd':
      return props.yearEnd === null ? null : <YearEndPanel end={props.yearEnd} state={state} coop={session.mode === 'coop'} onStart={props.onSummaryClosed} />
    case 'ledger':
      return <LedgerBook state={state} me={me} place={props.ledger} onPlace={props.onLedger} onSend={(action) => session.send(action)} onClose={back} />
    case 'pause': {
      const status = session.status()
      const failed = props.saveFailed()
      const tzOffset = new Date().getTimezoneOffset()
      const save =
        status.cloud === undefined
          ? { text: lastSaveText(status.savedAt, failed, tzOffset), warn: failed }
          : cloudSaveLine(status.cloud, session.mode, failed, tzOffset)
      return (
        <PausePanel
          mode={session.mode}
          save={save}
          settings={state.settings}
          players={props.players ?? undefined}
          roomCode={status.roomCode ?? undefined}
          maxPlayers={MAX_PLAYERS}
          onResume={close}
          onGuide={() => dispatch({ type: 'open', overlay: 'guide' })}
          onLedger={LEDGER_ON ? () => dispatch({ type: 'open', overlay: 'ledger' }) : undefined}
          onControls={() => dispatch({ type: 'open', overlay: 'controls' })}
          onQuit={props.onQuit}
          onClose={close}
        />
      )
    }
    case 'controls':
      return <ControlsPanel onClose={back} />
    case 'guide':
      return <GuidePanel settings={state.settings} skills={state.skills} coop={session.mode === 'coop'} tips={props.tips} onTips={props.onTips} onClose={back} />
    case 'sleep':
      return (
        <SleepPrompt
          onSleep={() => {
            session.send({ type: 'sleep' })
            close()
          }}
          onClose={close}
        />
      )
    case 'ended':
      return <EndedNotice reason={props.endedReason ?? ENDED_FALLBACK_TEXT} onMenu={props.onQuit} />
    case 'conflict':
      return props.conflictSheet
    default:
      return null
  }
}
