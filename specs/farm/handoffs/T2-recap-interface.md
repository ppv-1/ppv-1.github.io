# T2 co-op recap and pings, interface

> History. Paths are as they were before 2026-12-27: tet's `src/{engine,render,net,ui}` is now in `src/tet/`, its specs in `specs/tet/`, `playtest/farm-x.mjs` is `playtest/farm/x.mjs`, and the rules of `CLAUDE.md` are in `specs/guide/`.

## Result

- The morning summary shows the day recap. After the last day of a season it also shows the season recap. Both are in co-op only.
- The `recap` setting works. `topOnly` hides only "Lightest purse". `off` hides the recaps, the pennant and the recap text in How to play.
- F and C draw a mark on the canvas of every player. The top earner wears a pennant on the name plate.
- A purchase by another player shows a toast.

## Files

- `src/farm/ui/panels/recap.ts`: `recap`, `shownRecap` and `pennantHolders`. All are pure.
- `src/farm/ui/panels/RecapSection.tsx`: one recap. `SummaryPanel.tsx` uses it two times.
- `src/farm/ui/panels/summarize.ts`: new fields `recap`, `seasonRecap` and `paidBack`. The gold paid back is not in `orderLines` now.
- `src/farm/render/pings.ts` (pure), `ping-layer.ts` and `plate.ts`. `plate.ts` holds the name plate code that was in `actors.ts`.
- `RenderFrame.pennants`: `play-loop.ts` sets it from `dayEnded.tallies`.
- `guide.ts`: section "Playing together". It shows on a co-op farm and on the menu.
- Specs: almanac.md rules 6.5f, 7.4, 7.5 (new) and 9.5 to 9.7. ui.md rules 5.4, 6, 8 and 17.1.

## How to check

- Command: npx vitest run src/farm/ui src/farm/render
- Command: node playtest/farm-recap.mjs. Screenshots: `playtest/out/farm-recap/`.
- ESLint ignores the folder `playtest`. Use: npx eslint src/farm

## Open

- No browser test shows `topOnly` or `off`, or more than two players. Unit tests check the two settings.
- The pennant is gone after a reload. Rule 7.4 permits this.
- The toast for `packOpened` is not built. The pack agent adds it.
- A mark can stand below a HUD card when its tile is below that card.

## Do not

- Do not add a warning mark or a warning colour to "Lightest purse".
- Do not put the recap in the solo summary. `summarize` has the parameter `coop` for this.
