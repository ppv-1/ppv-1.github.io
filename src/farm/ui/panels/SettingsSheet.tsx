// "World settings" (specs/farm/almanac.md rule 14.8): the one sheet behind every way of making a farm. The create button
// has the focus on open; with the Overgrowth choice it is two cards and opens on Preset (clearing.md rule 10.7). The sheet is one form with
// Create as its submit button, so Enter on a choice or in the name field makes the farm, and one key makes a Standard farm either way.
import { useId, useState } from 'react'
import type { SyntheticEvent } from 'react'
import lightScene from '../../assets/overgrowth-light.png'
import offScene from '../../assets/overgrowth-off.png'
import wildScene from '../../assets/overgrowth-wild.png'
import { cleanWorldName } from '../../protocol/index.ts'
import { useEscape } from '../screens/dom.ts'
import { WORLD_NAME_RULE_TEXT } from '../screens/worlds-view.ts'
import { applyPreset, choiceRows, CUSTOM_HELP, DEFAULT_CHOICE, overgrowthChoices, presetOf, PRESETS, setChoice } from './farm-settings.ts'
import type { NewFarmChoice, OvergrowthChoice } from './farm-settings.ts'
import { stopHeldEnter } from './press-guard.ts'
import { CardPair, Sheet } from './Sheet.tsx'
import { ErrorLine, useAction } from './WorldSheets.tsx'

export interface SettingsSheetProps {
  createLabel: string
  busyLabel: string
  /** The recap row: co-op farms and cloud worlds only. */ withRecap: boolean
  /** A new world is named here; omit when there is no name or the screen behind already asked for it. */ initialName?: string
  /** Which saved farm of this browser the new one replaces; null when there is none. */ replaces?: string | null
  /** Resolves to null when it worked, else to the text to show. `name` is "" without a name field. */
  onCreate(choice: NewFarmChoice, name: string): Promise<string | null>
  onClose(): void
}

interface ChoiceProps<T extends string> {
  label: string
  help: string
  options: readonly { value: T; label: string; checked: boolean }[]
  /** The checked option has the focus on open. */ autoFocus?: boolean
  onPick(value: T): void
}

function Choice<T extends string>({ label, help, options, autoFocus = false, onPick }: ChoiceProps<T>) {
  const id = useId()
  return (
    <fieldset className="pnl-choice" aria-describedby={id}>
      <legend>{label}</legend>
      <div className="pnl-options">
        {options.map((o) => (
          <label key={o.value} className={o.checked ? 'pnl-option tw-selected' : 'pnl-option'}>
            <input type="radio" className="tw-visually-hidden" name={`${id}-choice`} value={o.value} checked={o.checked} data-autofocus={(autoFocus && o.checked) || undefined} onChange={() => onPick(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
      <p id={id} className="tw-help">
        {help}
      </p>
    </fieldset>
  )
}

const SCENES: Readonly<Record<OvergrowthChoice['value'], string>> = { off: offScene, light: lightScene, wild: wildScene }

/** Rule 10.7b of clearing.md: three pictures, one above the other, as one radio group. */
function OvergrowthPictures({ options, onPick }: { options: readonly OvergrowthChoice[]; onPick(value: OvergrowthChoice['value']): void }) {
  const id = useId()
  return (
    <fieldset className="pnl-choice pnl-scenes">
      <legend className="pnl-ticket-name">Overgrowth</legend>
      {options.map((o) => (
        <label key={o.value} className={o.checked ? 'pnl-scene tw-selected' : 'pnl-scene'}>
          <input type="radio" className="tw-visually-hidden" name={id} value={o.value} checked={o.checked} onChange={() => onPick(o.value)} />
          <span className="pnl-scene-picture" style={{ backgroundImage: `url("${SCENES[o.value]}")` }} aria-hidden="true" />
          <span className="pnl-scene-name">{o.label}</span>
          <span className="tw-help">{o.text}</span>
        </label>
      ))}
    </fieldset>
  )
}

export function SettingsSheet({ createLabel, busyLabel, withRecap, initialName, replaces = null, onCreate, onClose }: SettingsSheetProps) {
  const [choice, setChosen] = useState<NewFarmChoice>(DEFAULT_CHOICE)
  const [name, setName] = useState(initialName ?? '')
  const { busy, error, run } = useAction()
  // Closing would not stop the work, so the sheet stays until it ends (every cloud call has a time limit).
  useEscape(!busy, onClose)
  const named = initialName !== undefined
  const clean = named ? cleanWorldName(name) : ''
  const preset = presetOf(choice)
  const overgrowth = overgrowthChoices(choice)

  const create = (event: SyntheticEvent): void => {
    event.preventDefault()
    if (clean !== null) run(() => onCreate(choice, clean))
  }

  const rows = (
    <>
      {named ? (
        <div className="tw-field">
          <label className="tw-label" htmlFor="tw-world-name">
            World name
          </label>
          <input
            id="tw-world-name"
            className="tw-input"
            value={name}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={clean === null}
            aria-describedby="tw-world-name-rule"
            onChange={(e) => setName(e.target.value)}
          />
          <p id="tw-world-name-rule" className={clean === null ? 'tw-help tw-warn' : 'tw-help'}>
            {clean === null ? WORLD_NAME_RULE_TEXT : 'You play it alone, and can open it to friends later.'}
          </p>
        </div>
      ) : null}
      <Choice
        label="Preset"
        help={PRESETS.find((p) => p.id === preset)?.help ?? CUSTOM_HELP}
        options={PRESETS.map((p) => ({ value: p.id, label: p.label, checked: p.id === preset }))}
        autoFocus={overgrowth !== null}
        onPick={(id) => setChosen((c) => applyPreset(c, id))}
      />
      <div className="pnl-choices">
        {choiceRows(choice, withRecap).map((row) => (
          <Choice key={row.key} label={row.label} help={row.help} options={row.options} onPick={(value) => setChosen((c) => setChoice(c, row.key, value))} />
        ))}
      </div>
    </>
  )
  const foot = (
    <div className="pnl-foot">
      <ErrorLine text={error} />
      <p id="pnl-settings-final">
        {replaces} <span className="pnl-strong">These cannot be changed later.</span>
      </p>
      <div className="pnl-pair">
        <button
          type="submit"
          className="tw-btn tw-btn-primary"
          data-autofocus={overgrowth === null || undefined}
          aria-describedby="pnl-settings-final"
          aria-disabled={busy || clean === null}
        >
          {busy ? busyLabel : createLabel}
        </button>
        <button type="button" className="tw-btn" aria-disabled={busy} onClick={busy ? undefined : onClose}>
          Cancel
        </button>
      </div>
    </div>
  )

  const cards =
    overgrowth === null ? (
      <Sheet title="World settings" onClose={onClose} closeDisabled={busy} className="pnl-settings">
        {rows}
        {foot}
      </Sheet>
    ) : (
      <CardPair
        title="World settings"
        className="pnl-world"
        shelf={rows}
        ticket={
          <>
            <OvergrowthPictures options={overgrowth} onPick={(value) => setChosen((c) => setChoice(c, 'overgrowth', value))} />
            {foot}
          </>
        }
      />
    )
  // The form has no box of its own, so it adds no gap to the screen behind. The Enter that opened the sheet, still held, must not submit it.
  return (
    <form style={{ display: 'contents' }} onSubmit={create} onKeyDown={stopHeldEnter}>
      {cards}
    </form>
  )
}
