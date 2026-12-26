// The Skills chapter of the farm ledger (specs/farm/ledger.md rule 8.2): four lines on the left, the chosen one on the right.
import type { FarmState, SkillLine } from '../../engine/index.ts'
import { PageHead, useRowKeys } from './Book.tsx'
import { ItemIcon, Sprite } from './ItemIcon.tsx'
import { BED_FRAME, skillCards, skillPage } from './skills-model.ts'

/** Beds of soil with a ripe crop for each level (rule 8.2). Decoration: the level is said in words beside it. */
export function PlantedRow({ beds }: { beds: readonly (string | null)[] }) {
  return (
    <span className="pnl-beds" aria-hidden="true">
      {beds.map((bed, i) => (
        <Sprite key={i} frames={bed === null ? [BED_FRAME] : [BED_FRAME, bed]} width={16} height={16} scale={2} />
      ))}
    </span>
  )
}

/** A finished part stands in ink; the number beside it says the same. */
export function Bar({ percent }: { percent: number }) {
  return (
    <span className="pnl-order-bar" aria-hidden="true">
      <span style={{ width: `${percent}%` }} />
    </span>
  )
}

export function SkillsLeft({ state, title, at, onPick }: { state: FarmState; title: string; at: number; onPick(index: number): void }) {
  const cards = skillCards(state)
  const { rows, onKeyDown } = useRowKeys(cards.length, at, onPick)
  return (
    <>
      <PageHead title={title} />
      <div className="pnl-skills" role="group" aria-label="Skill lines" onKeyDown={onKeyDown}>
        {cards.map((card, i) => (
          <button
            key={card.line}
            ref={(el) => {
              rows.current[i] = el
            }}
            type="button"
            className={i === at ? 'pnl-skill tw-selected' : 'pnl-skill'}
            aria-pressed={i === at}
            tabIndex={i === at ? 0 : -1}
            onClick={() => onPick(i)}
          >
            <span className="pnl-skill-head">
              <ItemIcon frame={card.icon} size={32} />
              <span className="pnl-skill-name">{card.name}</span> <span className="tw-label tw-num">{card.levelText}</span>
            </span>
            <PlantedRow beds={card.beds} />
          </button>
        ))}
      </div>
    </>
  )
}

export function SkillsRight({ state, line }: { state: FarmState; line: SkillLine }) {
  const page = skillPage(state, line)
  return (
    <>
      <h3 className="pnl-ticket-name tw-num">{page.title}</h3>
      <div className="pnl-progress">
        <Bar percent={page.percent} />
        <span className="tw-num pnl-strong">{page.progressText}</span>
      </div>
      <p>{page.feedsText}</p>
      {page.xpText === '' ? null : <p className="tw-label">{page.xpText}</p>}
      <ul className="pnl-list">
        {page.perks.map((perk) => (
          <li key={perk.level} className={perk.owned ? 'pnl-row pnl-perk pnl-perk-owned' : 'pnl-row pnl-perk'}>
            <span className="pnl-perk-level tw-num">
              <span className="tw-visually-hidden">Level </span>
              {perk.level}
            </span>
            <span className="pnl-name">
              <span>{perk.text}</span>
              {perk.reason === null ? null : <span className="tw-label">{perk.reason}</span>}
            </span>
            <span className="tw-label tw-num">
              {perk.owned ? <span aria-hidden="true">{'\u2713 '}</span> : null}
              {perk.note}
            </span>
          </li>
        ))}
      </ul>
    </>
  )
}
