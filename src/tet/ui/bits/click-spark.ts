// Adapted from "Click Spark" of React Bits by David Haz (https://reactbits.dev), MIT + Commons Clause licence.
// Changes for tet: a hook instead of a wrapper element, so no layout changes; square sparks only, snapped to
// whole CSS pixels and coloured from the mino tokens; one short burst per press (a keyboard press bursts from
// the control's centre); no glow, ring, gravity or streak; the burst canvas is fixed, aria-hidden and takes no
// pointer events or focus; it is removed when its burst ends or the caller unmounts; nothing is drawn when
// motion is reduced (ui.md rule 16.7, U-AC-57).
import { useCallback, useEffect, useRef } from 'react'
import type { MouseEvent } from 'react'
import { motionAllowed, tokenColors } from './motion.ts'

const COUNT = 8
const SIZE = 4 // CSS px of one spark square
const REACH = 26 // CSS px the sparks travel
const DURATION_MS = 380
const BOX = REACH + SIZE * 2

interface Burst {
  canvas: HTMLCanvasElement
  raf: number
}

const easeOut = (t: number): number => 1 - Math.pow(1 - t, 3)

function burstAt(x: number, y: number, colors: readonly string[], live: Set<Burst>): void {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const ratio = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.round(BOX * 2 * ratio)
  canvas.height = Math.round(BOX * 2 * ratio)
  canvas.className = 'click-spark'
  canvas.setAttribute('aria-hidden', 'true')
  Object.assign(canvas.style, { left: `${Math.round(x - BOX)}px`, top: `${Math.round(y - BOX)}px`, width: `${BOX * 2}px`, height: `${BOX * 2}px` })
  document.body.appendChild(canvas)
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  const offset = Math.floor(Math.random() * colors.length)
  const burst: Burst = { canvas, raf: 0 }
  live.add(burst)
  const start = performance.now()
  const frame = (now: number): void => {
    const p = (now - start) / DURATION_MS
    ctx.clearRect(0, 0, BOX * 2, BOX * 2)
    if (p >= 1) {
      canvas.remove()
      live.delete(burst)
      return
    }
    const distance = 6 + (REACH - 6) * easeOut(p)
    const s = Math.max(1, Math.round(SIZE * (1 - p * 0.5)))
    ctx.globalAlpha = 1 - p * p
    for (let i = 0; i < COUNT; i++) {
      const angle = (i * Math.PI * 2) / COUNT
      ctx.fillStyle = colors[(i + offset) % colors.length]
      ctx.fillRect(Math.round(BOX + Math.cos(angle) * distance - s / 2), Math.round(BOX + Math.sin(angle) * distance - s / 2), s, s)
    }
    burst.raf = requestAnimationFrame(frame)
  }
  burst.raf = requestAnimationFrame(frame)
}

/**
 * Returns a click handler that bursts square sparks at the press point. Call it from the control's onClick.
 * `tokens` are colour token names from `src/tet/style.css`.
 */
export function useClickSpark(tokens: readonly string[], reduced: boolean): (event: MouseEvent<HTMLElement>) => void {
  const live = useRef(new Set<Burst>())
  const tokenKey = tokens.join(',')
  useEffect(() => {
    const bursts = live.current
    return () => {
      for (const burst of bursts) {
        cancelAnimationFrame(burst.raf)
        burst.canvas.remove()
      }
      bursts.clear()
    }
  }, [])
  return useCallback(
    (event: MouseEvent<HTMLElement>) => {
      if (!motionAllowed(reduced)) return
      const colors = tokenColors(tokenKey.split(','))
      if (colors.length === 0) return
      let { clientX: x, clientY: y } = event
      if (event.detail === 0) {
        // Keyboard activation: no pointer position, burst from the control's centre.
        const rect = event.currentTarget.getBoundingClientRect()
        x = rect.left + rect.width / 2
        y = rect.top + rect.height / 2
      }
      burstAt(x, y, colors, live.current)
    },
    [reduced, tokenKey],
  )
}
