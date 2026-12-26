# Tools

Node scripts, run as TypeScript without a build. Node built-ins only.

| Where | Holds |
|---|---|
| `farm-art/` | Tillwick's pixel art as data (`art/`) and the bake into `src/farm/assets/`. Spec: `specs/farm/art.md` |
| `verify.ts` | `npm run verify`: every check, one line each |
| `check-paths.ts` | Broken doc links, stale paths in the guides, playtest imports, CSS `url()` targets, size of the root `CLAUDE.md` |

- After an art change run `npm run farm:art` and commit the generated files with it. `verify` fails when they are stale.

Test: `npx vitest run tools`.
