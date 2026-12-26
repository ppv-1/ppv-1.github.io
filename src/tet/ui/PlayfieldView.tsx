// React host for the PixiJS playfield (ui.md rule 9). It draws no frames: the session loop calls render().
import { useEffect, useRef } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { createPlayfield, fitCell, LAYOUT, PARTS } from '../render/index.ts'
import type { Playfield } from '../render/index.ts'

export interface PlayfieldViewProps {
  versus: boolean
  reducedMotion: boolean
  /** Called with the playfield when ready, and with null when it is destroyed. */
  onReady: (playfield: Playfield | null) => void
  /** Called once if the WebGL context is lost or init fails. */
  onError: (message: string) => void
  /** Overlays (countdown, panels) centred over the board region; they track the canvas size. */
  children?: ReactNode
  /** Stats column under the hold box (ui.md rule 15.1); omit under 900 px, where the screen shows the compact strip. */
  stats?: ReactNode
}

const CONTEXT_LOST_TEXT = 'Graphics context lost, reload the page'
const INIT_FAILED_TEXT = 'Graphics could not start'
// Board region in cells (ui.md rule 2.3), used to place DOM labels and overlays.
const BOARD_X = PARTS.board.x
const BOARD_ROWS_TOP = PARTS.board.r
const BOARD_W = PARTS.board.w
const BOARD_H = PARTS.board.h
const HOLD_X = PARTS.hold.x
const NEXT_X = PARTS.next.x
const OPPONENT_X = PARTS.mini.x
const LABEL_ROW = 1
const STATS_ROW = 7
const STATS_W = 5
const STATS_H = 15

function cellStyle(x: number, r: number, w?: number, h?: number): CSSProperties {
  return {
    left: `calc(var(--cell) * ${x})`,
    top: `calc(var(--cell) * ${r})`,
    ...(w !== undefined ? { width: `calc(var(--cell) * ${w})` } : {}),
    ...(h !== undefined ? { height: `calc(var(--cell) * ${h})` } : {}),
  }
}

export function PlayfieldView({ versus, reducedMotion, onReady, onError, children, stats }: PlayfieldViewProps) {
  const outerRef = useRef<HTMLDivElement | null>(null)
  const hostRef = useRef<HTMLDivElement | null>(null)
  const playfieldRef = useRef<Playfield | null>(null)
  const reducedRef = useRef(reducedMotion)
  const callbacks = useRef({ onReady, onError })

  useEffect(() => {
    callbacks.current = { onReady, onError }
    reducedRef.current = reducedMotion
    playfieldRef.current?.setReducedMotion(reducedMotion)
  })

  useEffect(() => {
    const outer = outerRef.current
    const host = hostRef.current
    if (!outer || !host) return undefined
    let cancelled = false
    let playfield: Playfield | null = null
    let observer: ResizeObserver | null = null
    let currentCell = 0
    let lostHandler: (() => void) | null = null

    const cellFor = (width: number, height: number): number => fitCell(width, height, window.devicePixelRatio || 1, versus)
    const applyCell = (cell: number): void => {
      outer.style.setProperty('--cell', `${cell / (window.devicePixelRatio || 1)}px`)
    }

    currentCell = cellFor(outer.clientWidth, outer.clientHeight)
    applyCell(currentCell)

    createPlayfield({ host, cellPx: currentCell, versus, reducedMotion: reducedRef.current }).then(
      (created) => {
        if (cancelled) {
          created.destroy()
          return
        }
        playfield = created
        playfieldRef.current = created
        lostHandler = () => callbacks.current.onError(CONTEXT_LOST_TEXT)
        created.canvas.addEventListener('webglcontextlost', lostHandler)
        observer = new ResizeObserver((entries) => {
          const entry = entries[0]
          if (!entry || !playfield) return
          const cell = cellFor(entry.contentRect.width, entry.contentRect.height)
          if (cell === currentCell) return
          currentCell = cell
          playfield.resize(cell)
          applyCell(cell)
        })
        observer.observe(outer)
        callbacks.current.onReady(created)
      },
      (error: unknown) => {
        if (cancelled) return
        callbacks.current.onError(error instanceof Error && error.message ? error.message : INIT_FAILED_TEXT)
      },
    )

    return () => {
      cancelled = true
      observer?.disconnect()
      if (playfield) {
        if (lostHandler) playfield.canvas.removeEventListener('webglcontextlost', lostHandler)
        playfield.destroy()
        playfieldRef.current = null
        callbacks.current.onReady(null)
      }
    }
  }, [versus])

  const cols = versus ? LAYOUT.colsVersus : LAYOUT.cols
  return (
    <div className="playfield-host" ref={outerRef}>
      <div
        className="playfield-canvas"
        ref={hostRef}
        style={{ position: 'relative', width: `calc(var(--cell) * ${cols})`, height: `calc(var(--cell) * ${LAYOUT.rows})` }}
      >
        <div className="field-labels" aria-hidden="true">
          <span className="field-label" style={cellStyle(HOLD_X, LABEL_ROW)}>
            HOLD
          </span>
          <span className="field-label" style={cellStyle(BOARD_X, LABEL_ROW)}>
            YOU
          </span>
          <span className="field-label" style={cellStyle(NEXT_X, LABEL_ROW)}>
            NEXT
          </span>
          {versus && (
            <span className="field-label" style={cellStyle(OPPONENT_X, LABEL_ROW)}>
              OPPONENT
            </span>
          )}
        </div>
        {stats !== undefined && (
          <div className="stats-overlay" style={cellStyle(HOLD_X, STATS_ROW, STATS_W, STATS_H)}>
            {stats}
          </div>
        )}
        <div className="overlay" style={cellStyle(BOARD_X, BOARD_ROWS_TOP, BOARD_W, BOARD_H)}>
          {children}
        </div>
      </div>
    </div>
  )
}
