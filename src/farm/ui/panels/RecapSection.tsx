// One recap in the day summary (specs/farm/almanac.md rule 9.5b and c): a list, or from the Pantry orders on a table (specs/farm/pantry.md
// rule 7.7b). Both titles share one style on purpose.
import { PANTRY_ORDERS_ON } from '../../engine/index.ts'
import { ItemIcon } from './ItemIcon.tsx'
import type { Recap, RecapLine } from './recap.ts'

const TITLES = {
  top: { text: 'Top earner', icon: 'icon.pennant' },
  lightest: { text: 'Lightest purse', icon: 'icon.gold' },
} as const

function Title({ title }: { title: RecapLine['title'] }) {
  return title === null ? null : (
    <span className="pnl-recap-title">
      <ItemIcon frame={TITLES[title].icon} size={16} /> {TITLES[title].text}
    </span>
  )
}

function RecapTable({ heading, recap }: { heading: string; recap: Recap }) {
  return (
    <>
      <table className="pnl-table pnl-recap-table" aria-label={heading}>
        <thead>
          <tr>
            {[heading, 'Best at', 'Earned'].map((head) => (
              <th key={head} scope="col" className="tw-label">{head}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {recap.lines.map((line) => (
            <tr key={line.playerId}>
              <th scope="row">
                <span className="pnl-recap-who">
                  {line.name} <Title title={line.title} />
                </span>
              </th>
              <td>{line.note}</td>
              <td className="tw-num">{line.earned} gold</td>
            </tr>
          ))}
        </tbody>
      </table>
      {recap.allEqual ? <p className="pnl-line">Everyone earned the same.</p> : null}
    </>
  )
}

export function RecapSection({ heading, recap }: { heading: string; recap: Recap }) {
  if (PANTRY_ORDERS_ON) return <RecapTable heading={heading} recap={recap} />
  return (
    <>
      <h3 className="pnl-sub">{heading}</h3>
      <ul className="pnl-list">
        {recap.lines.map((line) => (
          <li key={line.playerId} className="pnl-row pnl-recap-row">
            <span className="pnl-name">
              <span className="pnl-recap-who">
                <span className="pnl-strong">{line.name}</span>
                <Title title={line.title} />
              </span>
              {line.note === null ? null : <span className="tw-label">{line.note}</span>}
            </span>
            <span className="tw-num pnl-gold">{line.earned} gold</span>
          </li>
        ))}
      </ul>
      {recap.allEqual ? <p className="pnl-line">Everyone earned the same.</p> : null}
    </>
  )
}
