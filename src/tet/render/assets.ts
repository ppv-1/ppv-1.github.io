import { Assets, Rectangle, Texture } from 'pixi.js'
import stripUrl from '../../../assets/tetrimino.png?inline'
import { SLOT_COUNT, slotRect } from './slices.ts'

// ?inline embeds the strip as a data URI, so the asset file name never appears in a URL (ui.md rule 3).

/** Load the strip (cached by Assets, shared by later mounts) and cut one texture per slot. */
export async function loadSlotTextures(): Promise<Texture[]> {
  const strip = await Assets.load<Texture>({ src: stripUrl, parser: 'texture' })
  if (!strip) throw new Error('Could not load the mino strip')
  strip.source.scaleMode = 'nearest'
  strip.source.autoGenerateMipmaps = false
  const textures: Texture[] = []
  for (let i = 0; i < SLOT_COUNT; i++) {
    const r = slotRect(i)
    textures.push(new Texture({ source: strip.source, frame: new Rectangle(r.x, r.y, r.w, r.h) }))
  }
  return textures
}
