# S world settings

> History. Paths are as they were before 2026-12-27: tet's `src/{engine,render,net,ui}` is now in `src/tet/`, its specs in `specs/tet/`, `playtest/farm-x.mjs` is `playtest/farm/x.mjs`, and the rules of `CLAUDE.md` are in `specs/guide/`.

## Result

- The sheet "World settings" opens for New farm, Host a new farm, New world and Host a new world.
- The choice reaches `createFarm` in solo, the create options in co-op, and the two cloud paths. Each retry sends the same choice.
- "Replace farm" now opens the sheet. The backup occurs when the player presses "Create farm".
- The sheet replaces `NewWorldSheet`. The world name is the first field of the sheet.
- The pause sheet lists the eight settings. A guest sees them too.
- The HUD, How to play, the day summary and the last-day notice use the settings of the farm. The menu has no farm, so its How to play shows Standard numbers and says so.
- The walk frames change faster on a fast farm.
- `ACTION_REPEAT_MIN_MS` is 90, not 125. With 125, a new test on a fast farm missed tiles at 60, 50, 45 and 30 frames per second.
- AL-AC-36, AL-AC-38 and AL-AC-45 have tests. AL-AC-37 has tests for the presets only.

## Interfaces

- `src/farm/ui/panels/farm-settings.ts`: `NewFarmChoice`, `DEFAULT_CHOICE`, `PRESETS`, `presetOf`, `choiceRows`, `setChoice`, `settingFacts`.
- `SettingsSheet` takes `withRecap`. Give it `initialName` to show the name field.
- `CoopOptions.newFarm` holds the settings and the gold. The session has no default for it.
- `guideSections(settings)` needs the settings of the farm.
- `createWithDefaults(page, label)` in `playtest/farm-helpers.mjs` presses the create button of the sheet.

## Open

- The main session changes 125 to 90 in three places: ui.md rule 1, ui.md FU-AC-51 and almanac.md rule 14.13.
- The main session adds the overlay `newFarm` to ui.md rule 8.
- The recap PR tests `topOnly` for AL-AC-37.
- Weather, orders, rare crops and recap have rows, but no effect until their PRs merge.
- `npx eslint playtest` fails, because `eslint.config.js` ignores that folder. This is not new.

## Do not

- Do not use `MAX_ENERGY`, `PASS_OUT_ENERGY`, `DAYS_PER_SEASON` or `MS_PER_DAY` in a text. Read the settings of the farm.
- Do not increase `ACTION_REPEAT_MIN_MS` above 96. A fast farm then misses tiles at 30 frames per second.
