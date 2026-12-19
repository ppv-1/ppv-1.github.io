// The one React component that mounts the PixiJS canvas (specs/farm/ui.md rule 11.1). It creates and destroys the
// renderer, keeps the canvas bitmap at round(css * dpr), reports pointer input in backing px and draws no frames:
// the play loop does that.
import { useEffect, useRef, type ReactNode } from 'react'
import { createFarmRenderer, type FarmRenderer } from '../render/index.ts'

export const GRAPHICS_LOST_TEXT = 'Graphics stopped. Reload the page.'
export const GRAPHICS_FAILED_TEXT = 'Graphics could not start in this browser. Reload the page to try again.'

export interface FarmPointerEvent {
  kind: 'move' | 'leave' | 'down' | 'wheel'
  /** Canvas backing px. */ xPx: number
  yPx: number
  /** `MouseEvent.button` for `down`, else 0. */ button: number
  /** Wheel delta for `wheel`, else 0. */ deltaY: number
}

export interface FarmViewProps {
  reducedMotion: boolean
  onReady(renderer: FarmRenderer | null): void
  onError(message: string): void
  onPointer(event: FarmPointerEvent): void
  children?: ReactNode
}

function backingSize(el: HTMLElement): { w: number; h: number } {
  const rect = el.getBoundingClientRect()
  const dpr = window.devicePixelRatio || 1
  return { w: Math.max(1, Math.round(rect.width * dpr)), h: Math.max(1, Math.round(rect.height * dpr)) }
}

export function FarmView({ reducedMotion, onReady, onError, onPointer, children }: FarmViewProps) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const rendererRef = useRef<FarmRenderer | null>(null)
  // Callbacks are read through refs so the renderer is created once per mount, not once per render.
  const callbacks = useRef({ onReady, onError, onPointer })
  const reducedRef = useRef(reducedMotion)

  useEffect(() => {
    callbacks.current = { onReady, onError, onPointer }
  })

  useEffect(() => {
    reducedRef.current = reducedMotion
    rendererRef.current?.setReducedMotion(reducedMotion)
  }, [reducedMotion])

  useEffect(() => {
    const host = hostRef.current
    if (host === null) return
    let cancelled = false
    let observer: ResizeObserver | null = null
    let canvas: HTMLCanvasElement | null = null
    const onLost = (e: Event): void => {
      e.preventDefault()
      callbacks.current.onError(GRAPHICS_LOST_TEXT)
    }

    const { w, h } = backingSize(host)
    createFarmRenderer({ host, widthPx: w, heightPx: h, reducedMotion: reducedRef.current }).then(
      (renderer) => {
        // A renderer that arrives after unmount (StrictMode mounts twice) is destroyed and never reported.
        if (cancelled) {
          renderer.destroy()
          return
        }
        rendererRef.current = renderer
        canvas = renderer.canvas
        canvas.addEventListener('webglcontextlost', onLost)
        observer = new ResizeObserver(() => {
          const size = backingSize(host)
          if (size.w !== renderer.widthPx || size.h !== renderer.heightPx) renderer.resize(size.w, size.h)
        })
        observer.observe(host)
        const size = backingSize(host)
        if (size.w !== renderer.widthPx || size.h !== renderer.heightPx) renderer.resize(size.w, size.h)
        callbacks.current.onReady(renderer)
      },
      () => {
        if (!cancelled) callbacks.current.onError(GRAPHICS_FAILED_TEXT)
      },
    )

    return () => {
      cancelled = true
      observer?.disconnect()
      canvas?.removeEventListener('webglcontextlost', onLost)
      const renderer = rendererRef.current
      rendererRef.current = null
      if (renderer !== null) {
        callbacks.current.onReady(null)
        renderer.destroy()
      }
    }
  }, [])

  useEffect(() => {
    const host = hostRef.current
    if (host === null) return
    const toBacking = (e: MouseEvent): { xPx: number; yPx: number } => {
      const rect = host.getBoundingClientRect()
      const renderer = rendererRef.current
      const sx = renderer !== null && rect.width > 0 ? renderer.widthPx / rect.width : window.devicePixelRatio || 1
      const sy = renderer !== null && rect.height > 0 ? renderer.heightPx / rect.height : window.devicePixelRatio || 1
      return { xPx: Math.floor((e.clientX - rect.left) * sx), yPx: Math.floor((e.clientY - rect.top) * sy) }
    }
    const onMove = (e: MouseEvent): void => callbacks.current.onPointer({ kind: 'move', ...toBacking(e), button: 0, deltaY: 0 })
    const onLeave = (e: MouseEvent): void => callbacks.current.onPointer({ kind: 'leave', ...toBacking(e), button: 0, deltaY: 0 })
    const onDown = (e: MouseEvent): void => {
      // Keep keyboard focus off the canvas so Space and Enter never reach a button afterwards.
      e.preventDefault()
      callbacks.current.onPointer({ kind: 'down', ...toBacking(e), button: e.button, deltaY: 0 })
    }
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault()
      callbacks.current.onPointer({ kind: 'wheel', ...toBacking(e), button: 0, deltaY: e.deltaY })
    }
    const onMenu = (e: Event): void => e.preventDefault()
    host.addEventListener('mousemove', onMove)
    host.addEventListener('mouseleave', onLeave)
    host.addEventListener('mousedown', onDown)
    host.addEventListener('wheel', onWheel, { passive: false })
    host.addEventListener('contextmenu', onMenu)
    return () => {
      host.removeEventListener('mousemove', onMove)
      host.removeEventListener('mouseleave', onLeave)
      host.removeEventListener('mousedown', onDown)
      host.removeEventListener('wheel', onWheel)
      host.removeEventListener('contextmenu', onMenu)
    }
  }, [])

  return (
    <div className="tw-view">
      <div ref={hostRef} className="tw-view-canvas" aria-hidden="true" />
      {children}
    </div>
  )
}
