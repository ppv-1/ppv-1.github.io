// Loads the baked spritesheet of art.md rule 7 (src/farm/assets/atlas.json + sheet.png) once per page.
import { Assets, Spritesheet } from 'pixi.js'
import type { SpritesheetData, Texture } from 'pixi.js'
import { missingSprites } from './sprites.ts'

/** Frame name to texture, as the atlas names them. Each texture carries its anchor as `defaultAnchor`. */
export type TextureBook = Readonly<Record<string, Texture>>

// A glob so that a missing bake is a clear runtime error and not a failed import.
const urls = import.meta.glob('../assets/{atlas.json,sheet.png}', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>
const ATLAS_URL = urls['../assets/atlas.json']
const SHEET_URL = urls['../assets/sheet.png']

let cached: Promise<TextureBook> | null = null

async function load(): Promise<TextureBook> {
  if (!ATLAS_URL || !SHEET_URL) throw new Error('The farm spritesheet is missing. Run npm run farm:art.')
  const [res, sheetTexture] = await Promise.all([
    fetch(ATLAS_URL),
    Assets.load<Texture>({ src: SHEET_URL, parser: 'texture' }),
  ])
  if (!res.ok) throw new Error(`Could not load the farm atlas (${res.status})`)
  const data = (await res.json()) as SpritesheetData
  if (!sheetTexture) throw new Error('Could not load the farm spritesheet')
  sheetTexture.source.scaleMode = 'nearest'
  sheetTexture.source.autoGenerateMipmaps = false
  const sheet = new Spritesheet(sheetTexture, data)
  await sheet.parse()
  const book: Record<string, Texture> = sheet.textures
  const missing = missingSprites(Object.keys(book))
  if (missing.length > 0) throw new Error(`The farm atlas lacks ${missing.length} sprites, first: ${missing[0]}`)
  for (const t of Object.values(book)) t.source.scaleMode = 'nearest'
  return book
}

/** The atlas stays in `Assets` and in this cache between mounts (ui.md rule 5.2). */
export function loadAtlas(): Promise<TextureBook> {
  if (!cached) {
    cached = load().catch((e: unknown) => {
      cached = null
      throw e
    })
  }
  return cached
}
