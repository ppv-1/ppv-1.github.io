// Same shape as ui/camera.ts CameraView (ui.md rule 13.1); declared here because render may not import ui/.
export interface Camera {
  zoom: number
  offsetX: number
  offsetY: number
  widthPx: number
  heightPx: number
}

/**
 * Decorative tree rows drawn above map row 0. The camera may scroll up by this many tiles, so the HUD strip
 * lies over them and never over the map (ui.md rules 4.4 and 15.11).
 */
export const TOP_OVERSCAN_ROWS = 2
