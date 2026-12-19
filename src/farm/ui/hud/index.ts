// Public surface of the HUD components (specs/farm/ui.md rules 9, 15.6, 15.7). The shell mounts these.
export { Hud } from './Hud.tsx'
export type { HudProps, HudRoomBadge } from './Hud.tsx'
export { createClockWriter } from './clock-writer.ts'
export type { ClockWriter, ClockNodes } from './clock-writer.ts'
export { RoomCode } from './RoomCard.tsx'
export type { RoomCodeProps } from './RoomCard.tsx'
export { Banner } from './Banner.tsx'
export type { BannerProps } from './Banner.tsx'
