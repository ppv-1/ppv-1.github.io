// Boots the PixiJS application (ui.md rule 5.1).
import { Application } from 'pixi.js'

/** Dark ground behind the map where the map is smaller than the view. */
export const BACKGROUND = 0x1b1812

export async function bootApplication(host: HTMLElement, widthPx: number, heightPx: number): Promise<Application> {
  const app = new Application()
  try {
    await app.init({
      preference: 'webgl',
      width: widthPx,
      height: heightPx,
      resolution: 1,
      autoDensity: false,
      antialias: false,
      roundPixels: true,
      autoStart: false,
      sharedTicker: false,
      background: BACKGROUND,
    })
  } catch (e) {
    try {
      app.destroy({ removeView: true }, { children: true })
    } catch {
      // init never finished; there is nothing more to release
    }
    throw e
  }
  const canvas = app.canvas
  canvas.style.display = 'block'
  // Keeps a CSS size that differs from the bitmap size crisp.
  canvas.style.imageRendering = 'pixelated'
  host.appendChild(canvas)
  return app
}
