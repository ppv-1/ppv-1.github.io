// Shared by the Ledger playtests (specs/farm/ledger.md). Builds on farm-stock-helpers.mjs; nothing in src/ imports it.
// The book is read by its roles and texts from ledger.md rule 8, not by class names.
import { dialog, press, sleep, waitOverlay, waitUntil } from './farm-helpers.mjs'
import { act, check, closeSheet, place } from './farm-stock-helpers.mjs'

export const SIZES = [{ width: 1280, height: 720 }, { width: 800, height: 700 }]

export const flat = (text) => text.replace(/\s+/g, ' ')
export const sheetText = async (page) => flat(await dialog(page).innerText())
export const record = (save) => Object.values(save.players)[0]

/** Text of the open book matches, within a few seconds. */
export const reads = (page, pattern) => waitUntil(async () => pattern.test(await sheetText(page)), { timeoutMs: 4000, what: String(pattern) }).then(() => true, () => false)

export async function openBook(page) {
  await press(page, 'KeyL')
  await waitOverlay(page, 'ledger')
  await sleep(200)
}

export const chosenTab = async (page) => flat(await dialog(page).locator('[role="tab"][aria-selected="true"]').innerText())

export const focusInfo = (page) =>
  page.evaluate(() => {
    const a = document.activeElement
    return { role: a?.getAttribute('role') ?? a?.tagName.toLowerCase(), selected: a?.getAttribute('aria-selected'), text: (a?.textContent ?? '').replace(/\s+/g, ' ').trim() }
  })

/** A button or tile, by keyboard. */
export async function keyPress(locator, page, key = 'Enter') {
  await locator.focus()
  await act(page, key)
}

/** LG-AC-40: the dialog is in the window, and no box in it that could scroll or clip has more content than room. */
export async function noScroll(page, label) {
  const bad = await page.evaluate(() => {
    const root = document.querySelector('[role="dialog"]')
    const r = root.getBoundingClientRect()
    const out = []
    if (r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(`dialog ${Math.round(r.width)}x${Math.round(r.height)} at ${Math.round(r.left)},${Math.round(r.top)}`)
    for (const e of [root, ...root.querySelectorAll('*')]) {
      // 1 px boxes are text for a screen reader.
      if (e.clientWidth <= 2 || e.clientHeight <= 2) continue
      const s = getComputedStyle(e)
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue
      if (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1) out.push(`${e.tagName}.${e.className}: ${e.scrollWidth}x${e.scrollHeight} in ${e.clientWidth}x${e.clientHeight}`)
    }
    return out
  })
  check(`${label}: nothing scrolls`, bad.length === 0, bad.slice(0, 4).join(' | '))
}

/** Ship one of the first produce row, keys only. */
export async function shipOne(page) {
  await place(page, 21, 5, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'shipping')
  await sleep(700) // the press guard
  await keyPress(dialog(page).getByRole('button', { name: 'Ship 1', exact: true }).first(), page)
  await closeSheet(page)
}

/** Sleep and leave the summary open; returns its text. */
export async function toSummary(page) {
  await place(page, 5, 5, 'up')
  await press(page, 'KeyE')
  await waitOverlay(page, 'sleep')
  await dialog(page).getByRole('button', { name: 'Sleep' }).click()
  await waitOverlay(page, 'summary', 15_000)
  await sleep(700) // the summary button ignores input for 600 ms
  return sheetText(page)
}

export async function startButton(page, name) {
  await keyPress(dialog(page).getByRole('button', { name }), page)
}

export async function dayStarts(page) {
  await startButton(page, /^Start (Spring|Summer|Autumn|Winter) \d+$/)
  await waitUntil(async () => (await page.evaluate(() => window.__farm.overlay)) === null, { what: 'summary closed' })
  await sleep(150)
}
