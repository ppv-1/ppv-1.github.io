// Item and HUD icons drawn from the baked spritesheet (specs/farm/ui.md rule 15.10): a CSS background of
// `sheet.png` scaled by a whole number, so every art pixel is a square block of screen pixels.
import type { CSSProperties } from 'react'
import type { Rarity } from '../../engine/index.ts'
import { ICON_ART_PX, iconStyle } from './icon-frame.ts'
import { rarityFrame } from './rarity-text.ts'

export type IconSize = 16 | 32 | 48 | 96

export interface ItemIconProps {
  /** Atlas frame id, e.g. `item.hoe` or `icon.gold`. An unknown id draws an empty box. */ frame: string
  /** Whole multiples of 16 only (rule 15.10). */ size: IconSize
  /** Accessible name; omit for a decorative icon (aria-hidden). */ label?: string
  /** Draws the rarity marker in the lower left corner; common or absent draws none. */ rarity?: Rarity
}

export function ItemIcon({ frame, size, label, rarity = 'common' }: ItemIconProps) {
  const style = iconStyle(frame, size, rarityFrame(rarity) ?? undefined)
  return label === undefined ? (
    <span className="pnl-icon" style={style} aria-hidden="true" />
  ) : (
    <span className="pnl-icon" style={style} role="img" aria-label={label} />
  )
}

export interface SpriteProps {
  /** One frame, or two of one size: the second is drawn over the first. */ frames: readonly string[]
  /** Art pixels shown; without a width the class sets it. */ width?: number
  height: number
  /** Screen pixels for one art pixel; whole numbers only (rule 15.10). */ scale: number
  /** Art pixels left out at the left and the top. */ from?: readonly [number, number]
  className?: string
}

/** A decorative sprite that is not a 16 px icon, or a part of one: a house, a farmer, a pip. */
export function Sprite({ frames: [below = '', above], width, height, scale, from = [0, 0], className }: SpriteProps) {
  const css = iconStyle(below, ICON_ART_PX * scale, above)
  const style: CSSProperties = {
    ...css,
    width: width === undefined ? undefined : width * scale,
    height: height * scale,
    backgroundPosition: css.backgroundPosition?.replace(/(\S+)px (\S+)px/g, (_, x: string, y: string) => `${Number(x) - from[0] * scale}px ${Number(y) - from[1] * scale}px`),
  }
  return <span className={className === undefined ? 'pnl-icon' : `pnl-icon ${className}`} style={style} aria-hidden="true" />
}
