// The year recap (specs/farm/ledger.md rule 8.7): the book of the day summary once more, after winter's last night.
import type { FarmState, YearEnd } from '../../engine/index.ts'
import { StartBook, useBookLayout } from './Book.tsx'
import { ItemIcon, Sprite } from './ItemIcon.tsx'
import { RecapSection } from './RecapSection.tsx'
import { GoalList } from './YearChapter.tsx'
import { yearRecap } from './year-recap.ts'

const HOUSE_WIDTH = 112
const HOUSE_HEIGHT = 64

export interface YearEndPanelProps {
  end: YearEnd
  state: FarmState
  coop: boolean
  /** "Start Spring 1". No Close button, no Escape. */ onStart(): void
}

export function YearEndPanel({ end, state, coop, onStart }: YearEndPanelProps) {
  const { layout } = useBookLayout()
  const recap = yearRecap(end, state, coop)
  return (
    <StartBook
      leftTitle={recap.title}
      left={
        <>
          {recap.goals.length === 0 ? null : <GoalList goals={recap.goals} />}
          {recap.goalsNote === null ? null : <p>{recap.goalsNote}</p>}
          {recap.stampsText === null ? null : (
            <div className="pnl-written">
              <ItemIcon frame="icon.stamp" size={48} />
              <div>
                <p className="pnl-strong tw-num">{recap.stampsText}</p>
                {recap.opened.map((text) => (
                  <p key={text}>{text}</p>
                ))}
              </div>
            </div>
          )}
          {recap.house === null ? null : (
            <div className="pnl-recap-house">
              <Sprite frames={[recap.house]} width={HOUSE_WIDTH} height={HOUSE_HEIGHT} scale={1} />
            </div>
          )}
        </>
      }
      rightTitle="The year in numbers"
      right={
        <>
          {recap.numbers.length === 0 ? null : (
            <dl className="pnl-numbers" style={{ gridTemplateColumns: `repeat(${layout.numberColumns}, minmax(0, 1fr))` }}>
              {recap.numbers.map((number) => (
                <div key={number.label}>
                  <dt>{number.label}</dt>
                  <dd className="tw-num">{number.value}</dd>
                </div>
              ))}
            </dl>
          )}
          {recap.standings === null ? null : <RecapSection heading={recap.standings.heading} recap={recap.standings.recap} />}
          {recap.logText === null ? null : <p className="pnl-sub tw-num">{recap.logText}</p>}
          {recap.skills.length === 0 ? null : (
            <ul className="pnl-recap-skills">
              {recap.skills.map((skill) => (
                <li key={skill.name}>
                  <ItemIcon frame={skill.icon} size={32} />
                  <span className="pnl-name">
                    <span className="pnl-strong">{skill.name}</span> <span className="tw-label tw-num">{skill.levelText}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      }
      button={recap.button}
      onStart={onStart}
    />
  )
}
