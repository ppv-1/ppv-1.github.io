# Conventions and engine invariants

Part of the [guide index](../../CLAUDE.md).

## Code conventions

- TypeScript strict. No `any` (use `unknown` and narrow). No `@ts-ignore`; `@ts-expect-error` only with a reason.
- `tsconfig.json` flags that bite: `erasableSyntaxOnly` (no `enum`, `namespace` or parameter properties; use string unions and `as const`), `verbatimModuleSyntax` (use `import type`), `noUnusedLocals`, `noUnusedParameters`.
- Named exports only. Exception: config files a tool requires as default export.
- Relative imports include the extension (`./board.ts`, `./Hud.tsx`), so Node can run shared code without a build.
- File names: `kebab-case.ts` for modules, `PascalCase.tsx` for React components. Types `PascalCase`, values `camelCase`, constants `UPPER_SNAKE_CASE`.
- Game-rule numbers live in named constants that match the spec. No magic numbers.
- Tests are co-located: `<name>.test.ts` beside the module, in the directory of the agent that owns it. Import `describe`, `it`, `expect` from `vitest` (no globals).
- Comments explain why, not what.

## Engine invariants

- **Pure and deterministic.** The same seed and the same input log give an identical final state. No `Date.now`, `performance.now`, `Math.random`, timers or I/O inside `src/tet/engine/`.
- **Seeded RNG.** All randomness (7-bag, garbage hole column) comes from the seeded generator in the state.
- **Fixed-timestep simulation.** The engine advances in fixed 1 ms ticks of integer game time. Callers accumulate real time and call `advance(state, events, untilMs)`; the engine never reads a clock.
- **Inputs are timestamped events** (`InputEvent`). DAS, ARR and SDF are resolved inside the engine from key-down and key-up events, so a recorded log replays exactly.
- **Rendering only reads state.** Render and UI never mutate `GameState`. Effects are driven by the `GameEvent`s that `advance` returns.
- `src/tet/engine/types.ts` is **frozen after Phase 1**. Changing it needs the user's approval.
- **Tillwick's engine (`src/farm/engine/`) follows the same rules**, with 10 ms ticks, timestamped intents (`Intent`) and integers only in `FarmState`. `src/farm/engine/types.ts` is frozen since 2026-12-19.
