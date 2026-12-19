// Frame lookup for `ItemIcon`. No React and no DOM: it maps an atlas frame to background CSS values.
const SHEET_URLS = import.meta.glob<string>('../../assets/sheet.png', { eager: true, query: '?url', import: 'default' })
const FRAMES = import.meta.glob<Record<string, AtlasFrame>>('../../assets/atlas.json', { eager: true, import: 'frames' })
const METAS = import.meta.glob<{ size?: { w: number; h: number } }>('../../assets/atlas.json', { eager: true, import: 'meta' })

/** The part of an atlas entry the icon needs. */
export interface AtlasFrame {
  frame: { x: number; y: number; w: number; h: number }
}

/** Art pixels per icon edge; icons are drawn at whole multiples of it. */
export const ICON_ART_PX = 16

const sheetUrl: string = Object.values(SHEET_URLS)[0] ?? ''
const frames: Record<string, AtlasFrame> = Object.values(FRAMES)[0] ?? {}
const metaOf = Object.values(METAS)[0] ?? {}
const sheetW = metaOf.size?.w ?? 0
const sheetH = metaOf.size?.h ?? 0

export interface IconCss {
  width: string
  height: string
  backgroundImage?: string
  backgroundSize?: string
  backgroundPosition?: string
}

/**
 * Background CSS for `frame` drawn `size` px wide; an unknown frame gives the box only. A known `overlay` frame (the rarity
 * marker, almanac.md rule 15.11) is drawn over it in the same box: the first layer of a CSS background list is on top.
 */
export function iconStyle(frame: string, size: number, overlay?: string): IconCss {
  const box = { width: `${size}px`, height: `${size}px` }
  const k = Math.max(1, Math.floor(size / ICON_ART_PX))
  const layers = [overlay, frame].flatMap((id) => {
    const entry = id === undefined ? undefined : frames[id]
    return entry === undefined || sheetUrl === '' || sheetW === 0 ? [] : [entry]
  })
  if (layers.length === 0 || frames[frame] === undefined) return box
  return {
    ...box,
    backgroundImage: layers.map(() => `url("${sheetUrl}")`).join(', '),
    backgroundSize: layers.map(() => `${sheetW * k}px ${sheetH * k}px`).join(', '),
    backgroundPosition: layers.map((entry) => `${-entry.frame.x * k}px ${-entry.frame.y * k}px`).join(', '),
  }
}

/** True when the atlas holds `frame`. */
export function hasFrame(frame: string): boolean {
  return frames[frame] !== undefined
}
