// "Farm supplies" (specs/farm/clearing.md rule 10.6, stock.md rule 15.1, pantry.md rule 7.5): the shelf with tabs and tiles, or with an index and
// rows on the Stock tab, or with one index on the Pond and pantry tab, and the ticket with what is picked and the one button. The goods come from `shopTabs`. It replaces `ShopPanel` once `HAS_SUPPLIES`.
import { Fragment, useId, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import type { ShopItemId } from '../../engine/index.ts'
import type { LocalAction } from '../../protocol/session.ts'
import { ARROWS } from './InventoryPanel.tsx'
import { ItemIcon } from './ItemIcon.tsx'
import { MaterialCosts } from './MaterialCosts.tsx'
import { PackNotes, PacketReveal } from './MysterySection.tsx'
import type { PacketRevealProps } from './MysterySection.tsx'
import type { Packet } from './packs.ts'
import { stopHeldEnter, usePressGuard } from './press-guard.ts'
import { QuantityField } from './QuantityField.tsx'
import { MAX_QUANTITY } from './rows.ts'
import { CardPair } from './Sheet.tsx'
import { pickGood, pickSection, SHOP_TITLE, stepRow, stepSection, stepTab, stepTile } from './shop-tabs.ts'
import type { ShopGood, ShopTabId, ShopTabView, StockSectionId } from './shop-tabs.ts'

/** Squares in the picture of how wide a tool works: the widest level fills them. */
const SWATH_SQUARES = 5

/** What is open and picked; null is the first one. */
interface Pick {
  tab: ShopTabId
  /** Only a tab with an index has sections. */ section: StockSectionId | null
  good: string | null
}

export interface SuppliesPanelProps {
  /** `shopTabs(state, me, quantities)`. */ tabs: readonly ShopTabView[]
  /** `shopHoursText(state)`, shown while the shop is closed. */ hoursText: string
  /** `state.gold`. */ gold: number
  /** One result line: what was bought or why not; null for none. */ result: string | null
  /** `packLeftText(state, hidden)`. */ packLeft: string
  /** The pack opened since the shop opened, or null; `id` is new for each pack. */ opened: { id: number; packets: readonly Packet[] } | null
  reducedMotion: PacketRevealProps['reducedMotion']
  /** Every packet is open. */ onOpened: PacketRevealProps['onOpened']
  onQuantity(item: ShopItemId, quantity: number): void
  /** The button was pressed: the caller sends `good.action`. */ onAct(action: LocalAction): void
  /** Another tile was picked: the caller clears `result`, which was about the last one. */ onPick(): void
  onClose(): void
}

export function SuppliesPanel(props: SuppliesPanelProps) {
  const { tabs, gold, result, onAct, onPick, onQuantity, onClose } = props
  const [at, setAt] = useState<Pick>({ tab: 'seeds', section: null, good: null })
  const mayPress = usePressGuard()
  const id = useId()
  const tabButtons = useRef<Partial<Record<ShopTabId, HTMLButtonElement | null>>>({})
  const sectionButtons = useRef<Partial<Record<StockSectionId, HTMLButtonElement | null>>>({})
  const tiles = useRef<(HTMLButtonElement | null)[]>([])
  const ticket = useRef<HTMLDivElement>(null)
  const toTicket = useRef(false)

  // After the draw, so a tile that was just clicked finds its own controls on the ticket.
  useLayoutEffect(() => {
    if (!toTicket.current) return
    toTicket.current = false
    const root = ticket.current
    ;(root?.querySelector<HTMLElement>('.pnl-qty-input') ?? root?.querySelector<HTMLElement>('.pnl-ticket-act'))?.focus()
  })

  const picked = pickGood(tabs, at.tab, at.good)
  if (picked === null) return null
  const { tab } = picked
  // One index holds all of this tab's goods, under a heading for each section.
  const pantry = tab.id === 'pantry'
  const inSection = pantry ? null : pickSection(tab, at.section, at.good)
  const section = inSection?.section ?? null
  const good = inSection?.good ?? picked.good
  const goods = section?.goods ?? tab.goods
  const index = goods.indexOf(good)
  const closed = good.disabledReason === 'shopClosed'

  const choose = (next: Pick): void => {
    setAt(next)
    if (next.tab !== tab.id || next.good !== good.id) onPick()
  }

  const onTabKey = (event: KeyboardEvent): void => {
    const next = stepTab(tabs, tab.id, event.key)
    if (next === null) return
    event.preventDefault()
    choose({ tab: next, section: null, good: null })
    tabButtons.current[next]?.focus()
  }

  const onSectionKey = (event: KeyboardEvent): void => {
    const next = section === null ? null : stepSection(tab.sections, section.id, event.key)
    if (next === null) return
    event.preventDefault()
    choose({ tab: tab.id, section: next, good: null })
    sectionButtons.current[next]?.focus()
  }

  const onTileKey = (event: KeyboardEvent): void => {
    stopHeldEnter(event)
    const direction = ARROWS[event.key]
    const next = section !== null || pantry ? stepRow(goods.length, index, event.key) : direction === undefined ? null : stepTile(goods.length, index, direction)
    if (next === null) return
    event.preventDefault()
    choose({ tab: tab.id, section: section?.id ?? null, good: goods[next]?.id ?? null })
    tiles.current[next]?.focus()
  }

  /** The tiles of a tab, or the rows of a section. */
  const goodsGroup = (className: string, label: string): ReactNode => (
    <div className={className} role="group" aria-label={label} onKeyDown={onTileKey}>
      {goods.map((g, i) => (
        <button
          key={g.id}
          ref={(el) => {
            tiles.current[i] = el
          }}
          type="button"
          className={g === good ? 'pnl-tile tw-selected' : 'pnl-tile'}
          aria-pressed={g === good}
          tabIndex={g === good ? 0 : -1}
          data-autofocus={g === good || undefined}
          onClick={() => {
            toTicket.current = true
            choose({ tab: tab.id, section: section?.id ?? null, good: g.id })
          }}
        >
          <ItemIcon frame={g.frame} size={32} />
          <span className="pnl-name">
            <span className="pnl-good-line">
              <span className="pnl-strong">{g.name}</span>
              {g.placed === null ? null : <span className="tw-label tw-num">{g.placed}</span>}
              <span className={g.goldShort ? 'tw-label tw-warn pnl-short' : 'tw-label'}>{section === null ? g.priceText : g.line}</span>
            </span>
            <MaterialCosts lines={g.tileMaterials} />
          </span>
        </button>
      ))}
    </div>
  )

  const pantryRow = (g: ShopGood): ReactNode => {
    // The shelf says once above the rows that the shop is closed.
    const refused = closed ? null : g.disabledText
    return (
      <button
        key={g.id}
        ref={(el) => {
          tiles.current[goods.indexOf(g)] = el
        }}
        type="button"
        className={g === good ? 'pnl-index-row tw-selected' : 'pnl-index-row'}
        aria-pressed={g === good}
        tabIndex={g === good ? 0 : -1}
        onClick={() => {
          toTicket.current = true
          choose({ tab: tab.id, section: null, good: g.id })
        }}
      >
        <ItemIcon frame={g.frame} size={32} />
        <span className="pnl-name">
          <span>{g.name}</span>
          {refused !== null ? <span className="tw-label tw-warn">{refused}</span> : g.placed === null ? null : <span className="tw-label tw-num">{g.placed}</span>}
        </span>
        <span className="tw-num">{g.priceText}</span>
      </button>
    )
  }

  const soldOut = tab.id === 'packs' && good.disabledReason === 'packSoldOut' ? good.disabledText : null

  const shelf = (
    <>
      <div className="pnl-tabs" role="tablist" aria-label="Goods" onKeyDown={onTabKey}>
        {tabs.map((t) => (
          <button
            key={t.id}
            ref={(el) => {
              tabButtons.current[t.id] = el
            }}
            type="button"
            role="tab"
            id={`${id}-${t.id}`}
            className={t === tab ? 'pnl-tab tw-selected' : 'pnl-tab'}
            aria-selected={t === tab}
            aria-controls={`${id}-goods`}
            tabIndex={t === tab ? 0 : -1}
            onClick={() => choose({ tab: t.id, section: null, good: null })}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div id={`${id}-goods`} className="pnl-goods" role="tabpanel" aria-labelledby={`${id}-${tab.id}`}>
        {closed ? <p className="tw-warn pnl-hours">{props.hoursText}</p> : null}
        {tab.id === 'packs' ? <PackNotes leftText={props.packLeft} soldOutText={soldOut} /> : null}
        {pantry ? (
          <div role="group" aria-label={tab.label} onKeyDown={onTileKey}>
            {tab.sections.map((s) => (
              <Fragment key={s.id}>
                <h3 className="pnl-sub pnl-pantry-head">{s.label}</h3>
                {s.goods.map(pantryRow)}
              </Fragment>
            ))}
          </div>
        ) : section === null ? (
          goodsGroup('pnl-tiles', tab.label)
        ) : (
          <div className="pnl-sections">
            <div className="pnl-index" role="tablist" aria-orientation="vertical" aria-label="Sections" onKeyDown={onSectionKey}>
              {tab.sections.map((s) => (
                <button
                  key={s.id}
                  ref={(el) => {
                    sectionButtons.current[s.id] = el
                  }}
                  type="button"
                  role="tab"
                  id={`${id}-${s.id}`}
                  className={s === section ? 'pnl-tab tw-selected' : 'pnl-tab'}
                  aria-selected={s === section}
                  aria-controls={`${id}-section`}
                  tabIndex={s === section ? 0 : -1}
                  onClick={() => choose({ tab: tab.id, section: s.id, good: null })}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <div id={`${id}-section`} className="pnl-section" role="tabpanel" aria-labelledby={`${id}-${section.id}`}>
              <h3 className="pnl-sub pnl-section-head">
                {section.label}
                {section.placed === null ? null : <span className="tw-num">{section.placed}</span>}
              </h3>
              {section.limitText === null ? null : <p className="tw-warn pnl-hours">{section.limitText}</p>}
              {/* The key makes a newly opened section start at its top. */}
              <div key={section.id} className="pnl-section-goods">
                {goodsGroup('pnl-rows', section.label)}
              </div>
            </div>
          </div>
        )}
        {tab.id !== 'packs' || props.opened === null ? null : (
          <PacketReveal key={props.opened.id} packets={props.opened.packets} reducedMotion={props.reducedMotion} onOpened={props.onOpened} />
        )}
      </div>
    </>
  )

  const { item, action } = good
  // The shelf already says once that the shop is closed or that today's pack is gone, and the button that nothing is better.
  const reason = closed || soldOut !== null || action === null ? null : good.disabledText

  const points = good.points.length === 0 ? (
    <p className="pnl-ticket-facts">{good.facts}</p>
  ) : (
    <dl className="pnl-points">
      {good.points.map((point) => (
        <Fragment key={point.word}>
          <dt>{point.word}</dt>
          <dd className={good.boxes == null || point.word !== PLACED ? undefined : 'pnl-placed tw-num'}>
            {good.boxes == null || point.word !== PLACED ? null : <Boxes {...good.boxes} />}
            {point.text}
          </dd>
        </Fragment>
      ))}
    </dl>
  )

  return (
    <CardPair
      title={SHOP_TITLE}
      className={pantry ? 'pnl-supplies pnl-pantry' : 'pnl-supplies'}
      shelf={shelf}
      ticket={
        <div ref={ticket} className="pnl-ticket-parts">
          <div className="pnl-head">
            <span>
              You have <span className="tw-num pnl-strong">{gold}</span> gold
            </span>
            <button type="button" className="tw-btn pnl-close" onClick={onClose}>
              Close
            </button>
          </div>
          <div className="pnl-ticket-what">
            <ItemIcon frame={good.frame} size={48} />
            <div className="pnl-name">
              <h3 className="pnl-ticket-name">{good.name}</h3>
              {pantry ? null : <span className="tw-label">{good.line}</span>}
            </div>
          </div>
          {good.widths === null ? null : <Widths widths={good.widths} />}
          {pantry ? (
            <div className="pnl-ticket-scroll">
              {points}
              {good.example == null ? null : <Example example={good.example} />}
            </div>
          ) : (
            points
          )}
          {/* On the Pond and pantry tab the point "Costs" says it. */}
          {pantry || (good.total === null && good.materials.length === 0) ? null : (
            <div className="pnl-ticket-cost">
              {good.total === null ? null : (
                <span className="pnl-mat">
                  <ItemIcon frame="icon.gold" size={16} />
                  <span className={good.total > gold ? 'tw-num tw-warn pnl-short' : 'tw-num'}>{good.total} gold</span>
                </span>
              )}
              <MaterialCosts lines={good.materials} />
            </div>
          )}
          {item === null || good.quantity === null ? null : (
            <QuantityField key={good.id} value={good.quantity} max={MAX_QUANTITY} itemName={good.name} onChange={(n) => onQuantity(item, n)} />
          )}
          <p className="pnl-ticket-result" aria-live="polite">
            {result !== null ? result : reason === null ? '' : <span className="tw-warn">{reason}</span>}
          </p>
          <button
            type="button"
            className="tw-btn tw-btn-primary pnl-ticket-act"
            aria-disabled={good.disabledReason !== null || action === null}
            onKeyDown={stopHeldEnter}
            onClick={() => {
              if (good.disabledReason === null && action !== null && mayPress()) onAct(action)
            }}
          >
            {good.button}
          </button>
        </div>
      }
    />
  )
}

/** The point of a machine that has a box for each one the farm may place. */
const PLACED = 'Placed'

function Boxes({ filled, total }: NonNullable<ShopGood['boxes']>) {
  return (
    <span className="pnl-boxes" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={i < filled ? 'pnl-box-on' : undefined} />
      ))}
    </span>
  )
}

/** What one load is worth. */
function Example({ example }: { example: NonNullable<ShopGood['example']> }) {
  return (
    <p className="pnl-example">
      <span>
        <ItemIcon frame={example.from.frame} size={32} />
        <span>{example.fromText}</span>
      </span>
      <span>
        <span className="pnl-becomes">becomes</span>
        <ItemIcon frame={example.to.frame} size={32} />
        <span>{example.toText}</span>
      </span>
    </p>
  )
}

/** How many tiles a tool line works on now and at the next level. The facts say it in words. */
function Widths({ widths }: { widths: NonNullable<ShopGood['widths']> }) {
  const rows = [
    { width: widths.now, label: 'now' },
    ...(widths.next === null ? [] : [{ width: widths.next, label: widths.nextLabel }]),
  ]
  return (
    <div className="pnl-widths" aria-hidden="true">
      {rows.map((row) => (
        <div key={row.label}>
          {Array.from({ length: SWATH_SQUARES }, (_, i) => (
            <span key={i} className={Math.abs(2 * i - (SWATH_SQUARES - 1)) < row.width ? 'pnl-square pnl-square-on' : 'pnl-square'} />
          ))}
          <span className="tw-label">{row.label}</span>
        </div>
      ))}
    </div>
  )
}
