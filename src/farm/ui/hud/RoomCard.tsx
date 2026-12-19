// The co-op room code with its Copy button (specs/farm/ui.md rule 8.6). Shown in the HUD strip at 900 px and more
// and in the pause sheet at every width; the separate room card is gone (rule 15.6: nothing else along the top).
import { useEffect, useRef, useState } from 'react'
import './hud.css'

export interface RoomCodeProps {
  /** The room code, 6 characters. */ code: string
  /** Extra class on the wrapper. */ className?: string
  /**
   * In the HUD strip during play: the button is out of the Tab order and drops focus after a click, so Space never
   * presses it (rule 8.5). Keyboard players copy from the pause sheet.
   */
  inPlay?: boolean
  /** Copies the code; defaults to `navigator.clipboard.writeText`. A rejection selects the code instead. */
  copy?: (text: string) => Promise<void>
}

/** How long "Copied" shows, ms (rule 8.6). */
const COPIED_MS = 2000

function clipboardCopy(text: string): Promise<void> {
  if (typeof navigator === 'undefined' || navigator.clipboard === undefined) return Promise.reject(new Error('no clipboard'))
  return navigator.clipboard.writeText(text)
}

export function RoomCode({ code, className, inPlay = false, copy = clipboardCopy }: RoomCodeProps) {
  const [copied, setCopied] = useState(false)
  const codeRef = useRef<HTMLSpanElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current)
    },
    [],
  )

  const onCopy = (): void => {
    copy(code).then(
      () => {
        setCopied(true)
        if (timer.current !== null) clearTimeout(timer.current)
        timer.current = setTimeout(() => setCopied(false), COPIED_MS)
      },
      () => {
        const node = codeRef.current
        const selection = typeof window === 'undefined' ? null : window.getSelection()
        if (node === null || selection === null) return
        const range = document.createRange()
        range.selectNodeContents(node)
        selection.removeAllRanges()
        selection.addRange(range)
      },
    )
  }

  return (
    <span className={className === undefined ? 'hud-room-code' : `hud-room-code ${className}`}>
      <span ref={codeRef} className="hud-num tw-num hud-code">
        {code}
      </span>
      <button
        type="button"
        className="tw-btn hud-copy"
        aria-label={copied ? 'Copied' : 'Copy room code'}
        tabIndex={inPlay ? -1 : undefined}
        onClick={(event) => {
          onCopy()
          if (inPlay) event.currentTarget.blur()
        }}
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </span>
  )
}
