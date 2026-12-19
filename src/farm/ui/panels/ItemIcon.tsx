// Item and HUD icons drawn from the baked spritesheet (specs/farm/ui.md rule 15.10): a CSS background of
// `sheet.png` scaled by a whole number, so every art pixel is a square block of screen pixels.
import type { Rarity } from '../../engine/index.ts'
import { iconStyle } from './icon-frame.ts'
import { rarityFrame } from './rarity-text.ts'

export type IconSize = 16 | 32 | 48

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
