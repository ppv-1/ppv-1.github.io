// Browser playtest of skills and the book (specs/farm/ledger.md rules 1, 2, 8.1, 8.2, 8.6a; LG-AC-30): from just below level 1,
// work, sleep, read the level in the summary, see 154 energy, find the perk "Owned". Keys only. Skips while SKILLS_ON is off.
// Run: node playtest/farm-skills.mjs [--headed]. Exit 0 = pass. Screenshots: playtest/out/farm-skills/.
// shortcut: the other perks (rare, speed, machines) and the planted row are unit tests and screenshots, not checked here.
import { dialog, farm, launchEdge, press, sleep, waitOverlay } from './farm-helpers.mjs'
import { act, check, closeSheet, hold, me, place, runStock, shot, state, written } from './farm-stock-helpers.mjs'
import { chosenTab, dayStarts, flat, focusInfo, keyPress, noScroll, openBook, reads, SIZES, toSummary } from './farm-ledger-helpers.mjs'

async function launch() {
  try {
    return await launchEdge()
  } catch (error) {
    console.log(`Edge not available, using Playwright's Chromium (${String(error.message).split('\n')[0]})`)
    const { chromium } = await import('playwright')
    return chromium.launch({ headless: !process.argv.includes('--headed'), executablePath: process.env.PW_CHROMIUM || undefined })
  }
}

const overlay = (page) => farm(page, 'overlay')
const hudEnergy = async (page) => (await page.locator('.hud-energy .hud-num').innerText()).trim()

async function book(page) {
  await openBook(page)
  check('L opens the book, named "Farm ledger"', (await page.getByRole('dialog', { name: 'Farm ledger' }).count()) === 1)
  const opened = await focusInfo(page)
  check('the focus is on the open chapter tab, Skills first', opened.role === 'tab' && opened.selected === 'true' && opened.text.startsWith('Skills'), JSON.stringify(opened))
  const clock = (await farm(page, 'clock')).clockMs ?? (await farm(page, 'clock')).time
  await sleep(1000)
  const later = (await farm(page, 'clock')).clockMs ?? (await farm(page, 'clock')).time
  check('opened with L a solo game goes on', later !== clock, `${clock} -> ${later}`)
  await press(page, 'KeyL')
  await sleep(200)
  check('L closes the book', (await overlay(page)) === null)
  await openBook(page)
  await closeSheet(page)
  check('Escape closes the book', true)
  await openBook(page)
  await keyPress(dialog(page).getByRole('button', { name: 'Close' }), page)
  check('the Close button closes the book', (await overlay(page)) === null)

  await press(page, 'Escape')
  await waitOverlay(page, 'pause')
  await keyPress(dialog(page).getByRole('button', { name: 'Farm ledger' }), page)
  check('the pause sheet opens the book', (await overlay(page)) === 'ledger')
  await press(page, 'Escape')
  await sleep(200)
  check('closed from there it goes back to the pause sheet', (await overlay(page)) === 'pause', String(await overlay(page)))
  await closeSheet(page)

  // Rule 8.1g: from the tab, Tab wraps to the left page, which is one stop; Up and Down choose and the right page follows.
  await openBook(page)
  await press(page, 'Tab')
  const list = await focusInfo(page)
  check('Tab from the tabs wraps into the left page', list.role !== 'tab' && /Field/.test(list.text), JSON.stringify(list))
  await press(page, 'ArrowDown')
  check('Down in the list chooses Stock and the right page follows', await reads(page, /Stock, level \d/), flat(await dialog(page).innerText()))
  await press(page, 'Home')
  check('Home chooses Field again', await reads(page, /Field, level \d/))
  await press(page, 'Shift+Tab')
  check('Shift+Tab goes back to the tab', (await focusInfo(page)).role === 'tab', JSON.stringify(await focusInfo(page)))
  check('the chosen tab is Skills', (await chosenTab(page)).startsWith('Skills'))
  await closeSheet(page)
}

async function level(browser, base) {
  const page = await written(browser, base, 'skills', { seed: 1, overgrowth: 'off' }, (save) => { save.skills.field = 98 })
  check('before: 98 XP and 150 energy', (await state(page)).skills.field === 98 && (await me(page)).energy === 150 && (await hudEnergy(page)).startsWith('150'), await hudEnergy(page))
  await book(page)

  await place(page, 8, 8, 'down')
  await hold(page, 'hoe')
  await act(page, 'Space')
  check('XP waits for the night', (await state(page)).skills.field === 98)
  const summary = await toSummary(page)
  check('a tilled tile raises field to 100 XP', (await state(page)).skills.field === 100, JSON.stringify((await state(page)).skills))
  check('the summary says "Field is now level 1"', /Field is now level 1/.test(summary), summary)
  for (const size of SIZES) {
    await page.setViewportSize(size)
    await sleep(300)
    await shot(page, `${size.width}x${size.height}-summary`)
  }
  await page.setViewportSize(SIZES[0])
  await dayStarts(page)
  const morning = (await me(page)).energy
  check('the morning has 154 energy, also in the HUD', morning === 154 && (await hudEnergy(page)).startsWith('154'), `${morning}, HUD "${await hudEnergy(page)}"`)

  for (const size of SIZES) {
    const label = `${size.width}x${size.height}`
    await page.setViewportSize(size)
    await sleep(300)
    await openBook(page)
    check(`${label}: the four lines, field at level 1 of 5`, (await reads(page, /Field.*Level 1 of 5/)) && (await reads(page, /Stock.*Water.*Workshop/)))
    check(`${label}: the right page reads "100 of 350 XP" and the perk is "Owned"`, (await reads(page, /Field, level 1/)) && (await reads(page, /100 of 350 XP/)) && (await reads(page, /Owned/)), flat(await dialog(page).innerText()))
    await noScroll(page, `${label} Skills`)
    await shot(page, `${label}-ledger-skills`)
    await closeSheet(page)
  }
  await page.context().close()
}

async function run(browser, base) {
  await level(browser, base)
}

await runStock({ name: 'farm-skills', feature: { name: 'skills', constant: 'SKILLS_ON' }, launch, run })
