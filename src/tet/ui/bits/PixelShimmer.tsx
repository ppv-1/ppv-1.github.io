// Adapted from "Pixel Card" of React Bits by David Haz (https://reactbits.dev), MIT + Commons Clause licence.
// Changes for tet: square pixels only, snapped to whole CSS pixels; colours come from the mino tokens; the
// canvas sits inside its parent control and never takes focus or pointer events; it listens to the parent's
// hover and keyboard focus; no glow, spotlight, click pulse, intro, twinkle or idle loop (the frame loop stops
// once the reveal settles); nothing is rendered at all when motion is reduced (ui.md rule 16.7, U-AC-57).
import { useEffect, useRef } from 'react'
import { motionAllowed, tokenColors } from './motion.ts'

export interface PixelShimmerProps {
  /** Colour tokens from `src/tet/style.css`, for example `['--mino-i', '--mino-o']`. */
  tokens: readonly string[]
  /** The Reduce motion setting; when true (or under `prefers-reduced-motion`) nothing is drawn. */
  reduced: boolean
}

const GAP = 9 // CSS px between pixel centres
const PIXEL = 4 // CSS px, the largest pixel
const REVEAL_S = 0.32 // time for the reveal front to cross the control
const STEP_S = 0.12 // fade time of one pixel
const PEAK_ALPHA = 0.6
// The field starts right of the label: pixel alpha steps up over these fractions of the width.
const FIELD_FROM = 0.4
const FIELD_STEPS = 4

export function PixelShimmer({ tokens, reduced }: PixelShimmerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const enabled = motionAllowed(reduced)
  const tokenKey = tokens.join(',')

  useEffect(() => {
    const canvas = canvasRef.current
    const host = canvas?.parentElement
    const ctx = canvas?.getContext('2d')
    if (!enabled || !canvas || !host || !ctx) return undefined
    const colors = tokenColors(tokenKey.split(','))
    if (colors.length === 0) return undefined

    let width = 0
    let height = 0
    let xs: number[] = []
    let ys: number[] = []
    let tint: number[] = []
    let size: number[] = []
    let jitter: number[] = []
    let presence: number[] = []
    let delay: number[] = []
    let active = false
    let hovering = false
    let changedAt = 0
    let last = 0
    let raf = 0

    const build = (): void => {
      const rect = host.getBoundingClientRect()
      const w = Math.max(1, Math.round(rect.width))
      const h = Math.max(1, Math.round(rect.height))
      if (w === width && h === height) return
      width = w
      height = h
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(w * ratio)
      canvas.height = Math.round(h * ratio)
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      xs = []
      ys = []
      tint = []
      size = []
      jitter = []
      for (let x = GAP / 2; x < w; x += GAP) {
        for (let y = GAP / 2; y < h; y += GAP) {
          xs.push(Math.round(x))
          ys.push(Math.round(y))
          tint.push(Math.floor(Math.random() * colors.length))
          size.push(Math.max(2, Math.round(PIXEL * (0.5 + Math.random() * 0.5))))
          jitter.push(Math.random())
        }
      }
      presence = xs.map(() => 0)
      delay = xs.map(() => 0)
    }

    const schedule = (originX: number, originY: number): void => {
      const far = Math.hypot(Math.max(originX, width - originX), Math.max(originY, height - originY)) || 1
      for (let i = 0; i < xs.length; i++) {
        const d = Math.hypot(xs[i] - originX, ys[i] - originY) / far
        delay[i] = active ? d * REVEAL_S * 0.85 + jitter[i] * REVEAL_S * 0.15 : (1 - d) * REVEAL_S * 0.4
      }
    }

    const draw = (dt: number, elapsed: number): boolean => {
      ctx.clearRect(0, 0, width, height)
      let moving = false
      for (let c = 0; c < colors.length; c++) {
        ctx.fillStyle = colors[c]
        for (let i = 0; i < xs.length; i++) {
          if (tint[i] !== c) continue
          const goal = active ? 1 : 0
          const target = elapsed >= delay[i] ? goal : presence[i]
          const next = target > presence[i] ? Math.min(1, presence[i] + dt / STEP_S) : Math.max(target, presence[i] - dt / STEP_S)
          if (next !== goal) moving = true // still fading, or still waiting for its delay
          presence[i] = next
          if (next <= 0) continue
          const field = Math.min(FIELD_STEPS, Math.max(0, Math.floor(((xs[i] / width - FIELD_FROM) / (1 - FIELD_FROM)) * (FIELD_STEPS + 1))))
          if (field === 0) continue
          ctx.globalAlpha = PEAK_ALPHA * next * (field / FIELD_STEPS)
          const s = size[i]
          ctx.fillRect(xs[i] - Math.floor(s / 2), ys[i] - Math.floor(s / 2), s, s)
        }
      }
      ctx.globalAlpha = 1
      return moving
    }

    const frame = (now: number): void => {
      raf = 0
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60
      last = now
      const moving = draw(dt, now / 1000 - changedAt)
      if (moving) raf = requestAnimationFrame(frame)
      else last = 0
    }

    const setActive = (value: boolean, x?: number, y?: number): void => {
      if (value === active) return
      build()
      active = value
      changedAt = performance.now() / 1000
      schedule(x ?? width / 2, y ?? height / 2)
      if (!raf) raf = requestAnimationFrame(frame)
    }

    const local = (event: PointerEvent): [number, number] => {
      const rect = host.getBoundingClientRect()
      return [event.clientX - rect.left, event.clientY - rect.top]
    }
    const onEnter = (event: PointerEvent): void => {
      if (event.pointerType === 'touch') return
      hovering = true
      setActive(true, ...local(event))
    }
    const onLeave = (event: PointerEvent): void => {
      hovering = false
      if (!host.matches(':focus-visible')) setActive(false, ...local(event))
    }
    const onFocus = (): void => {
      if (host.matches(':focus-visible')) setActive(true)
    }
    const onBlur = (): void => {
      if (!hovering) setActive(false)
    }

    host.addEventListener('pointerenter', onEnter)
    host.addEventListener('pointerleave', onLeave)
    host.addEventListener('focus', onFocus)
    host.addEventListener('blur', onBlur)
    return () => {
      cancelAnimationFrame(raf)
      host.removeEventListener('pointerenter', onEnter)
      host.removeEventListener('pointerleave', onLeave)
      host.removeEventListener('focus', onFocus)
      host.removeEventListener('blur', onBlur)
    }
  }, [enabled, tokenKey])

  if (!enabled) return null
  return <canvas className="pixel-shimmer" ref={canvasRef} aria-hidden="true" />
}
