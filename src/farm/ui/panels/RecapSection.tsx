// One recap in the day summary (specs/farm/almanac.md rule 9.5b and c). Both titles share one style on purpose.
import { ItemIcon } from './ItemIcon.tsx'
import type { Recap } from './recap.ts'

const TITLES = {
  top: { text: 'Top earner', icon: 'icon.pennant' },
  lightest: { text: 'Lightest purse', icon: 'icon.gold' },
} as const

export function RecapSection({ heading, recap }: { heading: string; recap: Recap }) {
  return (
    <>
      <h3 className="pnl-sub">{heading}</h3>
      <ul className="pnl-list">
        {recap.lines.map((line) => (
          <li key={line.playerId} className="pnl-row pnl-recap-row">
            <span className="pnl-name">
              <span className="pnl-recap-who">
                <span className="pnl-strong">{line.name}</span>
                {line.title === null ? null : (
                  <span className="pnl-recap-title">
                    <ItemIcon frame={TITLES[line.title].icon} size={16} /> {TITLES[line.title].text}
                  </span>
                )}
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
