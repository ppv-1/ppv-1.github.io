// Shared by Gravity Line's playtests.
import { launchEdge } from '../lib.mjs'

/** Installed Edge, or the Chromium that `PW_CHROMIUM` names. */
export async function launch() {
  try {
    return await launchEdge()
  } catch {
    const { chromium } = await import('playwright')
    return chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })
  }
}
