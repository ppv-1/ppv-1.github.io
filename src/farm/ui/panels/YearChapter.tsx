// The Year chapter of the farm ledger (specs/farm/ledger.md rule 8.4): the goals on the left; stamps, house colours and coats on the right.
import { useId, useState } from 'react'
import type { FarmState } from '../../engine/index.ts'
import type { LocalAction } from '../../protocol/session.ts'
import type { BookLayout } from './book.ts'
import { PageHead } from './Book.tsx'
import { ItemIcon, Sprite } from './ItemIcon.tsx'
import { Bar } from './SkillsChapter.tsx'
import { COLOUR_BUTTONS, colourPicker, stampCard, yearPage } from './year-model.ts'
import type { ColourKind, ColourPicker, ColourTile, GoalRow } from './year-model.ts'

const TILE = 16

export function GoalList({ goals }: { goals: readonly GoalRow[] }) {
  return (
    <ul className="pnl-list">
      {goals.map((goal) => (
        <li key={goal.text} className="pnl-row pnl-goal">
          <Sprite frames={goal.marker === null ? [goal.frame] : [goal.frame, goal.marker]} width={TILE} height={TILE} scale={2} />
          <span className="pnl-name">
            <span className="pnl-strong">{goal.text}</span>
            <span className="pnl-progress">
              <Bar percent={goal.percent} />
              <span className="tw-num pnl-strong">{goal.progressText}</span>
            </span>
          </span>
          {goal.done ? (
            <span className="pnl-goal-done">
              <ItemIcon frame="icon.stamp" size={32} /> Done
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  )
}

export function YearLeft({ state }: { state: FarmState }) {
  const page = yearPage(state)
  return (
    <>
      <PageHead title={page.title}>{page.offLeft === null ? <span className="tw-label tw-num">{page.daysLeft}</span> : null}</PageHead>
      {page.offLeft === null ? (
        <>
          <GoalList goals={page.goals} />
          <p className="tw-label">{page.note}</p>
        </>
      ) : (
        <p>{page.offLeft}</p>
      )}
    </>
  )
}

function Stamps({ state, columns }: { state: FarmState; columns: number }) {
  return (
    <ol className="pnl-stamps" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {stampCard(state).places.map((place) => (
        <li key={place.stamp} className={!place.opens ? undefined : place.earned ? 'pnl-stamp-opens' : 'pnl-stamp-locked'} aria-hidden={place.label === '' || undefined}>
          {place.label === '' ? null : <span className="tw-visually-hidden">{place.label}</span>}
          {place.text === '' ? (
            <ItemIcon frame={place.earned ? 'icon.stamp' : 'icon.stamp.empty'} size={32} />
          ) : (
            <span className="pnl-stamp-text" aria-hidden="true">
              <b className="tw-num">{place.stamp}</b> {place.text.slice(String(place.stamp).length + 1)}
            </span>
          )}
        </li>
      ))}
    </ol>
  )
}

/** The wall with a whole window, in art px of the house sprite: where the strip of a tile starts, and its height. */
const WALL_FROM = [4, 37] as const
const WALL_HEIGHT = 16

function TilePicture({ kind, frames }: { kind: ColourKind; frames: ColourTile['frames'] }) {
  return kind === 'house' ? (
    <Sprite className="pnl-wall" frames={frames} height={WALL_HEIGHT} scale={2} from={WALL_FROM} />
  ) : (
    // Head and shirt of the farmer.
    <Sprite frames={frames} width={TILE} height={TILE} scale={2} />
  )
}

/** The house or the farmer on this season's ground; a tile of the sheet cannot repeat in CSS, so each one is drawn. */
function Preview({ preview: { ground, frames, width, height }, scale }: { preview: ColourPicker['preview']; scale: number }) {
  const tiles = Array.from({ length: Math.ceil(height / TILE) * (width / TILE) }, (_, i) => Math.min(TILE, height - Math.floor(i / (width / TILE)) * TILE))
  return (
    <span className="pnl-preview" style={{ width: width * scale, height: height * scale }}>
      {tiles.map((tileHeight, i) => (
        <Sprite key={i} frames={[ground]} width={TILE} height={tileHeight} scale={scale} />
      ))}
      <Sprite className="pnl-preview-top" frames={frames} width={width} height={height} scale={scale} />
    </span>
  )
}

export interface YearRightProps {
  state: FarmState
  me: string
  layout: BookLayout
  /** Which of House and My coat shows. */ kind: ColourKind
  onKind(kind: ColourKind): void
  onSend(action: LocalAction): void
}

export function YearRight({ state, me, layout, kind, onKind, onSend }: YearRightProps) {
  const name = useId()
  const [picked, setPicked] = useState<Record<ColourKind, string | null>>({ house: null, coat: null })
  const off = yearPage(state).offRight
  if (off !== null) return <p>{off}</p>
  const picker = colourPicker(state, me, kind, picked[kind], layout.narrow)
  const { action } = picker
  return (
    <>
      <Stamps state={state} columns={layout.stampColumns} />
      <div className="pnl-tabs">
        {COLOUR_BUTTONS.map((button) => (
          <button
            key={button.kind}
            type="button"
            className={button.kind === kind ? 'pnl-tab tw-selected' : 'pnl-tab'}
            aria-pressed={button.kind === kind}
            onClick={() => onKind(button.kind)}
          >
            {button.text}
          </button>
        ))}
      </div>
      <Preview preview={picker.preview} scale={kind === 'house' ? layout.houseScale : layout.farmerScale} />
      <div className="pnl-colours" role="radiogroup" aria-label={picker.label}>
        {picker.tiles.map((tile) => (
          <label key={tile.colour} className={`pnl-colour${tile.state === 'locked' ? ' pnl-colour-locked' : ''}${tile.chosen ? ' tw-selected' : ''}`}>
            <input
              type="radio"
              className="tw-visually-hidden"
              name={`${name}.${kind}`}
              checked={tile.chosen}
              aria-disabled={tile.state === 'locked' || undefined}
              onChange={() => {
                if (tile.state !== 'locked') setPicked({ ...picked, [kind]: tile.colour })
              }}
            />
            <TilePicture kind={kind} frames={tile.frames} />
            <span className="pnl-strong">{tile.name}</span> <span className="tw-label tw-num">{tile.text}</span>
          </label>
        ))}
      </div>
      <div className="pnl-paint">
        <span className="tw-label pnl-reason" aria-live="polite">
          {picker.reason ?? ''}
        </span>
        <button
          type="button"
          className="tw-btn tw-btn-primary"
          aria-disabled={action === null}
          onClick={() => {
            if (action !== null) onSend(action)
          }}
        >
          {picker.button}
        </button>
      </div>
    </>
  )
}
