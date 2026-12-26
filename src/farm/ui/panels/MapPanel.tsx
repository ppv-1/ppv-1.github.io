// The farm map on M (specs/farm/clearing.md rule 9). The picture, the legend and the lines come from `map-panel.ts`.
import { useEffect, useRef, useState } from 'react'
import type { FarmState } from '../../engine/index.ts'
import { MAP_PX_H, MAP_PX_W, MAP_REFRESH_MS, mapFacts, mapLegend, mapPixels, mapRgba } from './map-panel.ts'
import { Sheet } from './Sheet.tsx'

export interface MapPanelProps {
  /** The farm as it is now: the panel reads it when it opens and every MAP_REFRESH_MS. */ getState(): FarmState
  me: string
  onClose(): void
}

interface PixelsProps {
  /** Palette indices of `mapPixels` or of a legend entry. */ pixels: Uint8Array
  width: number
  height: number
  className: string
  /** Omit when the text beside it says it. */ label?: string
}

function Pixels({ pixels, width, height, className, label }: PixelsProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    ref.current?.getContext('2d')?.putImageData(new ImageData(mapRgba(pixels), width, height), 0, 0)
  }, [pixels, width, height])
  return <canvas ref={ref} width={width} height={height} className={className} role={label === undefined ? undefined : 'img'} aria-label={label} aria-hidden={label === undefined} />
}

export function MapPanel({ getState, me, onClose }: MapPanelProps) {
  const read = (): { pixels: Uint8Array; facts: string[] } => ({ pixels: mapPixels(getState(), me), facts: mapFacts(getState(), me) })
  const [shown, setShown] = useState(read)
  const [legend] = useState(mapLegend)

  useEffect(() => {
    const id = window.setInterval(() => setShown(read()), MAP_REFRESH_MS)
    return () => window.clearInterval(id)
    // `getState` answers with the farm of the moment, so the first one serves for as long as the panel is open.
  }, [])

  return (
    <Sheet title="Farm map" onClose={onClose} className="pnl-map-sheet">
      <div className="pnl-map-row">
        <Pixels pixels={shown.pixels} width={MAP_PX_W} height={MAP_PX_H} className="pnl-map" label="Map of the farm" />
        <div className="pnl-map-side">
          <ul className="pnl-map-legend">
            {legend.map((entry) => (
              <li key={entry.label}>
                <Pixels pixels={entry.pixels} width={entry.size} height={entry.size} className="pnl-swatch" />
                {entry.label}
              </li>
            ))}
          </ul>
          <div className="pnl-map-facts">
            {shown.facts.map((fact) => (
              <p key={fact}>{fact}</p>
            ))}
          </div>
        </div>
      </div>
    </Sheet>
  )
}
