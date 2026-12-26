import { useEffect, useRef, useState } from 'react'
import { canTilt, encodeLevel, levelMap, levelProblem, MAX_PARTS, parseLevel } from '../engine/index.ts'
import type { Level, MapDef, Part } from '../engine/index.ts'
import { NAME_PATTERN } from '../NameForm.tsx'
import { formatTime } from '../time.ts'
import { Title } from '../Title.tsx'
import {
  BRUSHES, canSize, change, changePart, deleteDraft, loadDrafts, MAX_DRAFTS, newDraft, redo, saveDraft, START_BRUSH, startHistory, tilted, turnParts, undo,
} from './draft.ts'
import type { Aim, Brush, Draft, Side } from './draft.ts'
import { createEditorSession } from './editor-session.ts'
import type { EditorSession } from './editor-session.ts'

const KEYS = [
  ['W A S D, Space, C', 'Fly, up, down. Shift is fast'],
  ['Click', 'Place, or select'],
  ['1 to 9, Q', 'Parts, back to selecting'],
  ['R, F', 'Turn, tilt'],
  ['J L, I K, U O', 'Width, length, height'],
  ['G, V, X', 'Pick up, copy, delete'],
  ['Ctrl Z, Ctrl Y', 'Undo, redo'],
  ['Scroll', 'Distance in the open'],
  ['Tab', 'Mouse to the panels and back'],
] as const

const SIZE_KEYS: Readonly<Record<string, readonly [Side, 1 | -1]>> = {
  KeyJ: ['w', -1], KeyL: ['w', 1], KeyK: ['d', -1], KeyI: ['d', 1], KeyU: ['h', -1], KeyO: ['h', 1],
}
/** A field of the numbers panel: what it changes and how many of its steps make one unit. */
const FIELDS: readonly (readonly [keyof Part, string, number])[] = [
  ['x', 'Right, m', 4], ['y', 'Up, m', 4], ['z', 'Back, m', 4], ['w', 'Width, m', 2], ['h', 'Height, m', 2], ['d', 'Length, m', 2], ['yaw', 'Turn, °', 1 / 15], ['pitch', 'Slope, °', 1 / 5], ['up', 'Launch, m/s', 1],
]

export interface EditorProps {
  canvas: HTMLCanvasElement
  /** The draft to open at once, after a test. */
  open: string | null
  /** What the test showed, for the player to read. */
  note: string
  onTest: (draft: Draft, map: MapDef) => void
  onBack: () => void
  /** The submit part, when community levels are on. */
  submit?: (draft: Draft, ready: boolean) => React.ReactNode
}

/** The list of drafts, and the draft that is open. */
export function Editor({ canvas, open, note, onTest, onBack, submit }: EditorProps) {
  const [drafts, setDrafts] = useState(loadDrafts)
  const [current, setCurrent] = useState(() => loadDrafts().find((d) => d.id === open) ?? null)
  const [asking, setAsking] = useState<string | null>(null)
  if (current) {
    return (
      <Build
        key={current.id}
        canvas={canvas}
        first={current}
        note={note}
        onTest={onTest}
        submit={submit}
        onBack={() => {
          setDrafts(loadDrafts())
          setCurrent(null)
        }}
      />
    )
  }
  return (
    <section className="sheet board">
      <Title>Your levels</Title>
      <p>Levels are kept in this browser. Clearing its site data deletes them.</p>
      {drafts.length === 0 && <p>None yet.</p>}
      <ul className="rows">
        {drafts.map((d) => (
          <li key={d.id}>
            <span>{d.name}</span>
            <button type="button" className="plain" onClick={() => setCurrent(d)}>
              Open
            </button>
            <button
              type="button"
              className="plain"
              onClick={() => {
                if (asking !== d.id) return setAsking(d.id)
                deleteDraft(d.id)
                setDrafts(loadDrafts())
              }}
            >
              {asking === d.id ? 'Really delete' : 'Delete'}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" disabled={drafts.length >= MAX_DRAFTS} onClick={() => setCurrent(newDraft())}>
        {drafts.length >= MAX_DRAFTS ? `At most ${MAX_DRAFTS} levels` : 'New level'}
      </button>
      <button type="button" className="plain" onClick={onBack}>
        Back to menu
      </button>
    </section>
  )
}

/** A number that applies while it is typed, and may be empty or half typed until the field is left. */
function NumberField({ label, step, value, onChange }: { label: string; step: number; value: number; onChange: (value: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null)
  return (
    <label>
      {label}
      <input
        type="number"
        step={step}
        value={typed ?? value}
        onBlur={() => setTyped(null)}
        onChange={(e) => {
          setTyped(e.target.value)
          if (!Number.isNaN(e.target.valueAsNumber)) onChange(e.target.valueAsNumber)
        }}
      />
    </label>
  )
}

interface BuildProps extends Omit<EditorProps, 'open'> {
  first: Draft
}

function Build({ canvas, first, note, onTest, onBack, submit }: BuildProps) {
  const [draft, setDraft] = useState(first)
  const [history, setHistory] = useState(() => startHistory(parseLevel(first.text, true)!))
  const [brush, setBrush] = useState<Brush | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [captured, setCaptured] = useState(false)
  const [message, setMessage] = useState(note)
  const session = useRef<EditorSession | null>(null)
  const level = history.now
  const chosen = selected === null ? undefined : level.parts[selected]

  function edit(next: Level): void {
    setHistory((h) => change(h, next))
    setMessage('')
  }
  /** The part the keys and the numbers work on: the brush in hand, or the selected one. */
  const subject = brush?.parts.length === 1 ? brush.parts[0] : brush ? undefined : chosen
  function alter(next: Part | null): void {
    if (!next) return setMessage('That is outside the limits.')
    if (brush) return setBrush({ ...brush, parts: [next] })
    if (selected !== null) edit({ ...level, parts: level.parts.map((p, i) => (i === selected ? next : p)) })
  }
  function choose(next: Brush | null): void {
    setBrush(next)
    setSelected(null)
  }

  function place(parts: Part[], at: Aim): void {
    if (brush === START_BRUSH) {
      const start = { ...level.start, x: Math.round(at.x * 4), y: Math.round(at.y * 4), z: Math.round(at.z * 4) }
      const moved = parseLevel(encodeLevel({ ...level, start }), true)
      if (!moved) return setMessage('That is outside the limits.')
      edit(moved)
      return choose(null)
    }
    if (level.parts.length + parts.length > MAX_PARTS) return setMessage(`A level has at most ${MAX_PARTS} parts.`)
    if (parts.some((p) => !changePart(p, {}))) return setMessage('That is outside the limits.')
    edit({ ...level, parts: [...level.parts, ...parts] })
  }

  function key(code: string, ctrl: boolean): void {
    if (ctrl) {
      if (code === 'KeyZ' || code === 'KeyY') {
        setHistory(code === 'KeyZ' ? undo : redo)
        setSelected(null)
      }
      return
    }
    const number = /^Digit([1-9])$/.exec(code)
    if (number) return choose(BRUSHES[Number(number[1]) - 1]!)
    const size = SIZE_KEYS[code]
    if (size && subject && canSize(subject, size[0])) return alter(changePart(subject, { [size[0]]: subject[size[0]] + size[1] }))
    if (code === 'Tab') return document.exitPointerLock()
    if (code === 'KeyQ') return choose(null)
    if (code === 'KeyF' && subject) return alter(changePart(tilted(subject), {}))
    if (code === 'KeyR') {
      if (brush === START_BRUSH || (!brush && selected === level.parts.length)) return edit({ ...level, start: { ...level.start, yaw: (level.start.yaw + 1) % 24 } })
      if (brush) return setBrush({ ...brush, parts: turnParts(brush.parts) })
      if (chosen) alter(changePart(turnParts([chosen])[0]!, {}))
      return
    }
    if (code === 'KeyG' && selected === level.parts.length) return choose(START_BRUSH)
    if (!chosen || selected === null) return
    const rest = { ...level, parts: level.parts.filter((_, i) => i !== selected) }
    if (code === 'KeyG' || code === 'KeyV') {
      if (code === 'KeyG') edit(rest)
      choose({ label: 'In hand', parts: [{ ...chosen, x: 0, y: 0, z: 0 }] })
    } else if (code === 'KeyX' || code === 'Delete' || code === 'Backspace') {
      edit(rest)
      setSelected(null)
    }
  }

  // The session lives as long as the page; it always calls the newest handlers.
  const handlers = useRef({ place, key })
  useEffect(() => {
    handlers.current = { place, key }
  })
  useEffect(() => {
    session.current = createEditorSession(canvas, parseLevel(first.text, true)!, {
      onPlace: (parts, at) => handlers.current.place(parts, at),
      onSelect: setSelected,
      onKey: (code, ctrl) => handlers.current.key(code, ctrl),
      onCapture: setCaptured,
    })
    return () => {
      session.current?.destroy()
      session.current = null
    }
  }, [canvas, first])
  useEffect(() => session.current?.setLevel(level), [level])
  useEffect(() => session.current?.setBrush(brush), [brush])
  useEffect(() => session.current?.setSelected(selected), [selected])

  // Saved at once, so closing the page loses nothing.
  const text = encodeLevel(level)
  const now: Draft = { ...draft, text }
  useEffect(() => {
    if (!saveDraft({ ...draft, text })) setMessage('This browser did not save the level. Its storage may be full.')
  }, [draft, text])
  // Tab also leads back from the panels to flying, except out of a text field, where it moves on as usual.
  useEffect(() => {
    const back = (e: KeyboardEvent): void => {
      // The same press may just have freed the mouse.
      if (e.code !== 'Tab' || e.defaultPrevented || document.pointerLockElement !== null || document.activeElement !== document.body) return
      e.preventDefault()
      session.current?.capture()
    }
    window.addEventListener('keydown', back)
    return () => window.removeEventListener('keydown', back)
  }, [])

  const problem = levelProblem(level) ?? (new RegExp(`^${NAME_PATTERN}$`).test(draft.name.trim()) && draft.name.trim().length >= 3 ? null : 'Give the level a name of 3 to 24 letters and digits.')
  const proven = draft.proof?.text === text
  return (
    <>
      <div className="cross" data-target={brush ? 'anchor' : 'surface'} aria-hidden="true" hidden={!captured} />
      <section className="tools" aria-label="Parts">
        <button type="button" className="plain" aria-pressed={brush === null} onClick={() => choose(null)}>
          Q Select
        </button>
        {BRUSHES.map((b, i) => (
          <button key={b.label} type="button" className="plain" aria-pressed={brush?.label === b.label} onClick={() => choose(b)}>
            {i < 9 ? `${i + 1} ` : ''}
            {b.label}
          </button>
        ))}
        {!captured && (
          <button type="button" onClick={() => session.current?.capture()}>
            Fly and place
          </button>
        )}
      </section>
      <section className="inspector" aria-label="Level">
        <label>
          Name
          <input value={draft.name} maxLength={24} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        </label>
        <label>
          What it is about, optional
          <input value={draft.hint} maxLength={120} onChange={(e) => setDraft({ ...draft, hint: e.target.value.replace(/[^ -~]/g, '') })} />
        </label>
        <label className="tick">
          <input type="checkbox" checked={level.closed} onChange={(e) => edit({ ...level, closed: e.target.checked })} />
          Closed: only red blocks hold a grapple
        </label>
        {subject && (
          <fieldset>
            <legend>{brush ? 'In hand' : 'Selected'}: {subject.kind === 'anchor' ? 'red block' : subject.kind}</legend>
            {FIELDS.filter(([field]) => (
              field === 'x' || field === 'y' || field === 'z' ? !brush : field === 'w' || field === 'h' || field === 'd' ? canSize(subject, field) : field === 'yaw' ? subject.kind !== 'anchor' : field === 'pitch' ? canTilt(subject.kind) : subject.kind === 'pad'
            )).map(([field, label, steps]) => (
              <NumberField key={field} label={label} step={1 / steps} value={Number(subject[field]) / steps} onChange={(n) => alter(changePart(subject, { [field]: Math.round(n * steps) }))} />
            ))}
          </fieldset>
        )}
        <p role="status">{message || (proven && draft.proof ? `Finished in ${formatTime(draft.proof.ms)}.` : `${level.parts.length} of ${MAX_PARTS} parts.`)}</p>
        <button type="button" disabled={problem !== null} onClick={() => onTest({ ...now, name: draft.name.trim() }, levelMap(level, `t-${draft.id}`, draft.name.trim(), draft.hint))}>
          Test from the start
        </button>
        {problem !== null && <p>{problem}</p>}
        {submit?.(now, proven && problem === null)}
        <button type="button" className="plain" onClick={onBack}>
          Your levels
        </button>
      </section>
      <dl className="controls">
        {KEYS.map(([name, action]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{action}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}
