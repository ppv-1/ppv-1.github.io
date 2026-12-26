# Verification (definition of done)

Part of the [guide index](../../CLAUDE.md).

`npm run verify -- --all` runs items 1 and 2, lint, the art check and the path check in one go. All of these pass, with the real command output shown:
1. `npx tsc --noEmit` and `npx tsc --noEmit -p server` are clean.
2. `npm test` passes and covers: SRS kicks for every piece and rotation state; 7-bag gives each piece once per 7 draws; same seed gives the same sequence; T-spin and mini detection; garbage cancel maths; lock-delay reset cap; replay of a recorded input log gives an identical final board.
3. `npm run build` succeeds.
4. Browser playtest on the dev server: a finished 40-line sprint (screenshot); two tabs in one room with garbage sent both ways (screenshot of both boards); no console errors.
5. Every command in [commands.md](commands.md) runs as written, and the guides match the code.
6. Tillwick: `npm run typecheck` covers the farm server and tools; `npm test` also covers growth per day, watering, season wither, energy, buy and sell maths, the versioned save round trip, determinism replay, intent validation and the 4-player cap; the build has the three pages and `grep -riE "stardew|pelican town|junimo|harvest moon" docs/` finds nothing; `node playtest/farm/solo.mjs` and `node playtest/farm/coop.mjs` exit 0 with 0 console errors, and so do the four account playtests.
