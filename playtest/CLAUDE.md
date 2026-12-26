# Playtests

Playwright scripts that drive the running games in installed Edge. Never download a browser. Each script starts and stops its own servers on free ports; exit 0 means pass. `--headed` shows the browser.

| Where | Holds |
|---|---|
| `lib.mjs` | Servers, browser, screenshots, error collection, `ROOT` |
| `emulators.mjs` | Firebase emulators (Java 21+) |
| `tet/`, `gravity/` | Their scripts; `tet/autoplay.mjs` is a test-only player |
| `farm/` | One script per feature; `helpers.mjs`, `stock-helpers.mjs`, `ledger-helpers.mjs` are shared |
| `farm/econ/` | Balance bots behind `specs/farm/balance-report.md` |
| `site/` | Checks of the built site: run `npm run build` first |
| `out/` | Screenshots and scratch output, git-ignored |

- Drive real key presses and clicks. Read state through `window.__tet` or `window.__farm`.
- Scripts are timing-sensitive: run a few at a time, and rerun a failure alone before you believe it.
- `farm/perf.mjs` compares with `farm/perf-baseline.json`. Run it with nothing else running.
- ESLint and TypeScript skip this folder; `npm run verify` checks only that relative imports resolve.
