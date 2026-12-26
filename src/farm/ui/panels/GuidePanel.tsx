// The "How to play" sheet (specs/farm/ui.md rule 17.1). Text and numbers come from `guide.ts`.
import { DEFAULT_SETTINGS, SKILL_LINES } from '../../engine/index.ts'
import type { FarmState, ItemId, WorldSettings } from '../../engine/index.ts'
import { tipsToggleLabel, toggleTips } from '../hud/tips.ts'
import type { TipsMemory } from '../storage.ts'
import { guideAnimalRows, guideClearingRows, guideColourRows, guideCropRows, guideFishRows, guideHappinessRows, guideHitRows, guideMachineRows, guidePerkRows, guideSections, guideTreeRows, guideWildRows, guideWorkRows } from './guide.ts'
import { ItemIcon } from './ItemIcon.tsx'
import { packCropRows } from './packs.ts'
import { rarityFrame, rarityTable } from './rarity-text.ts'
import { Sheet } from './Sheet.tsx'
import { SKILL_NAMES } from './skills-model.ts'

export interface GuidePanelProps {
  /** The farm's own settings; omit on the menu, where no farm runs. */ settings?: WorldSettings
  /** The farm's skills: they change the energy, the chances and the machine times; omit on the menu. */ skills?: FarmState['skills']
  /** The farm's upgrades: they change the energy; omit on the menu. */ upgrades?: FarmState['upgrades']
  /** A co-op farm; by default only the menu shows the co-op section. */ coop?: boolean
  tips: TipsMemory
  onTips(next: TipsMemory): void
  onClose(): void
}

/** The topics that stand open at first; the others are a list of headings to pick from. */
const OPEN_TOPICS: readonly string[] = ['Goal', 'The daily loop']

export function GuidePanel({ settings, skills, upgrades, coop = settings === undefined, tips, onTips, onClose }: GuidePanelProps) {
  const colours = guideColourRows(settings ?? DEFAULT_SETTINGS)
  return (
    <Sheet title="How to play" onClose={onClose} className="pnl-guide">
      {settings === undefined ? <p className="pnl-line">These are the numbers of a Standard farm.</p> : null}
      <div>
      {guideSections(settings ?? DEFAULT_SETTINGS, coop, skills, upgrades).map((section) => (
        <details key={section.title} className="pnl-topic" open={OPEN_TOPICS.includes(section.title)}>
          <summary>
            <h3>{section.title}</h3>
          </summary>
          {section.steps.length === 0 ? null : (
            <ol className="pnl-steps">
              {section.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          )}
          {section.title === 'Crops' ? (
            <table className="pnl-table">
              <thead>
                <tr>
                  {['Crop', 'Seasons', 'Seed', 'Ripe in', 'Regrows', 'Sells for'].map((head) => (
                    <th key={head} scope="col" className="tw-label">{head}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {guideCropRows().map((row) => (
                  <tr key={row.item}>
                    <th scope="row">{row.name}</th>
                    <td>{row.seasons}</td>
                    <td className="tw-num">{row.seedPrice}</td>
                    <td>{row.ripeIn}</td>
                    <td>{row.regrows}</td>
                    <td className="tw-num">{row.sellPrice}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          {section.text.map((text) => (
            <p key={text} className="pnl-line">{text}</p>
          ))}
          {section.title === 'Mystery seeds' ? (
            <table className="pnl-table pnl-pack-table" aria-label="Crops from mystery packs">
              <thead>
                <tr>
                  {['Crop', 'In the bag', 'Ripe in', 'Sells for', 'What it does'].map((head) => (
                    <th key={head} scope="col" className="tw-label">{head}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {packCropRows(settings ?? DEFAULT_SETTINGS).map((row) => (
                  <tr key={row.crop}>
                    <th scope="row">
                      <ItemIcon frame={`item.${row.crop}`} size={32} />
                      {' '}{row.name}
                    </th>
                    <td className="tw-num">{row.inBag}</td>
                    <td>{row.ripeIn}</td>
                    <td className="tw-num">{row.sellPrice}</td>
                    <td>{row.effect}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          {section.title === 'Clearing land' ? (
            <table className="pnl-table" aria-label="What clears what">
              <thead>
                <tr>
                  {['Object', 'Hits', 'Tool', 'Tool level', 'Gives'].map((head) => (
                    <th key={head} scope="col" className="tw-label">{head}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {guideClearingRows(settings ?? DEFAULT_SETTINGS).map((row) => (
                  <tr key={row.name}>
                    <th scope="row">{row.name}</th>
                    <td className="tw-num">{row.hits}</td>
                    <td>{row.tool}</td>
                    <td className="tw-num">{row.level}</td>
                    <td>{row.gives}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          {section.title === 'Animals' ? <AnimalTables settings={settings ?? DEFAULT_SETTINGS} /> : null}
          {section.title === 'Orchard' ? (
            <table className="pnl-table" aria-label="Orchard trees">
              <thead>
                <tr>
                  {['Tree', 'Fruits in', 'Sapling', 'Fruit sells for'].map((head) => (
                    <th key={head} scope="col" className="tw-label">{head}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {guideTreeRows().map((row) => (
                  <tr key={row.item}>
                    <th scope="row">
                      <ItemIcon frame={`item.${row.item}`} size={32} />
                      {' '}{row.name}
                    </th>
                    <td>{row.seasons}</td>
                    <td className="tw-num">{row.price}</td>
                    <td className="tw-num">{row.sellPrice}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          {section.title === 'Wild seeds' ? (
            <table className="pnl-table" aria-label="Wild crops">
              <thead>
                <tr>
                  {['Crop', 'Season', 'Ripe in', 'Sells for'].map((head) => (
                    <th key={head} scope="col" className="tw-label">{head}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {guideWildRows().map((row) => (
                  <tr key={row.item}>
                    <th scope="row">
                      <ItemIcon frame={`item.${row.item}`} size={32} />
                      {' '}{row.name}
                    </th>
                    <td>{row.season}</td>
                    <td>{row.ripeIn}</td>
                    <td className="tw-num">{row.sellPrice}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          {section.title === 'Fishing' ? (
            <>
              <GuideTable
                label="Good presses"
                heads={['Good presses', 'What you catch']}
                rows={guideHitRows(settings ?? DEFAULT_SETTINGS).map((row) => [String(row.hits), row.result])}
              />
              <GuideTable
                label="Fish"
                heads={['Fish', 'Seasons', 'Weather', 'Time', 'Pond', 'Often', 'Sells for']}
                rows={guideFishRows().map((row) => [{ item: row.item, name: row.name }, row.seasons, row.weather, row.time, row.pond, row.often, row.sellPrice])}
              />
            </>
          ) : null}
          {section.title === 'Machines' ? (
            <GuideTable
              label="Machines"
              heads={['Machine', 'Takes', 'Gives', 'Time', 'Value', 'Price']}
              rows={guideMachineRows(settings ?? DEFAULT_SETTINGS, skills).map((row) => [{ item: row.item, name: row.name }, row.takes, row.gives, row.time, row.value.replace(' ', '\u00a0'), row.price])}
            />
          ) : null}
          {section.title === 'Skills' ? (
            <>
              <GuideTable label="Work" heads={['Work', 'Skill', 'XP']} rows={guideWorkRows().map((row) => [row.work, row.line, row.xp])} />
              <GuideTable
                label="Perks"
                heads={['Level', 'XP', ...SKILL_LINES.map((line) => SKILL_NAMES[line])]}
                rows={guidePerkRows(settings ?? DEFAULT_SETTINGS).map((row) => [row.level, row.xp, ...row.perks])}
              />
            </>
          ) : null}
          {section.title === 'The farm ledger' && colours.length > 0 ? <GuideTable label="House colours and coats" heads={['Stamps', 'Opens']} rows={colours.map((row) => [row.stamps, row.opens])} /> : null}
          {section.title === 'Rare crops' ? (
            <table className="pnl-table pnl-rarity-table" aria-label="Chances by rarity">
              <thead>
                <tr>
                  {['Rarity', 'Chance', 'Items from one harvest', 'Price against common'].map((head) => (
                    <th key={head} scope="col" className="tw-label">{head}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(rarityTable(settings ?? DEFAULT_SETTINGS) ?? []).map((row) => (
                  <tr key={row.rarity}>
                    <th scope="row">
                      <ItemIcon frame={rarityFrame(row.rarity) ?? ''} size={32} />
                      {' '}{row.word}
                    </th>
                    <td className="tw-num">{row.chance}</td>
                    <td className="tw-num">{row.items}</td>
                    <td className="tw-num">{row.price}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </details>
      ))}
      </div>
      <p className="pnl-line">A short first-steps card shows above the hotbar while you play.</p>
      <div className="pnl-actions">
        <button type="button" className="tw-btn" onClick={() => onTips(toggleTips(tips))}>
          {tipsToggleLabel(tips)}
        </button>
      </div>
    </Sheet>
  )
}

/** A cell: text, a number, or an item with its picture. */
type GuideCell = string | number | { item: ItemId; name: string }

/** The first cell of a row is its head. */
function GuideTable({ label, heads, rows }: { label: string; heads: readonly string[]; rows: readonly (readonly GuideCell[])[] }) {
  return (
    <table className="pnl-table" aria-label={label}>
      <thead>
        <tr>
          {heads.map((head) => (
            <th key={head} scope="col" className="tw-label">{head}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((cells, r) => (
          <tr key={r}>
            {cells.map((cell, i) => {
              const content = typeof cell !== 'object' ? cell : (
                <span className="pnl-guide-item">
                  <ItemIcon frame={`item.${cell.item}`} size={32} /> {cell.name}
                </span>
              )
              return i === 0 ? <th key={i} scope="row">{content}</th> : <td key={i} className={typeof cell === 'number' ? 'tw-num' : undefined}>{content}</td>
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** Under "Animals" (specs/farm/stock.md rule 15.10): the three species, and what happiness does. */
function AnimalTables({ settings }: { settings: WorldSettings }) {
  const happiness = guideHappinessRows(settings)
  const withLuck = happiness.some((row) => row.luck !== null)
  return (
    <>
      <table className="pnl-table" aria-label="Animals">
        <thead>
          <tr>
            {['Animal', 'Crate', 'Eats', 'Likes', 'Gives', 'Sells for'].map((head) => (
              <th key={head} scope="col" className="tw-label">{head}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {guideAnimalRows().map((row) => (
            <tr key={row.item}>
              <th scope="row">
                <ItemIcon frame={`item.${row.item}`} size={32} />
                {' '}{row.name}
              </th>
              <td className="tw-num">{row.price}</td>
              <td>{row.eats}</td>
              <td>{row.likes}</td>
              <td>{row.gives}</td>
              <td className="tw-num">{row.sellPrice}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <table className="pnl-table" aria-label="Happiness">
        <thead>
          <tr>
            {['Happiness', 'Mood', ...(withLuck ? ['Luck for its product'] : [])].map((head) => (
              <th key={head} scope="col" className="tw-label">{head}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {happiness.map((row) => (
            <tr key={row.word}>
              <th scope="row" className="tw-num">{row.range}</th>
              <td>{row.word}</td>
              {withLuck ? <td>{row.luck}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
