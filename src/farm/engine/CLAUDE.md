# Tillwick engine

Pure, deterministic rules in 10 ms ticks. `index.ts` is the public API and has a map of every module at its top: read that first.

- `types.ts` is frozen: a change needs the user's approval, and usually a save migration and a protocol step.
- Integers only in `FarmState`. Randomness comes from the seeded state (`rng.ts`, `stream.ts`); no clock, DOM or `Math.random`.
- Numbers live in `constants.ts` and match the spec. After release, a balance change needs a migration or a protocol step.
- Saves: `save.ts` is versioned (`SAVE_VERSION`), with one `save-<update>.ts` per update. Old saves must still load. The size limit is `MAX_SAVE_CHARS` in the protocol and in `firestore.rules`.
- Feature switches (`*_ON` in `constants.ts`) are never turned back off after release.
- `test-helpers.ts` builds states for tests. Import it only from tests.

Test: `npx vitest run src/farm/engine/<module>`, then the whole folder.
