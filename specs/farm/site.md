# Site spec: two games, one site

Status: Phase 1, signed off by the main session on 2026-12-19. Rules: [CLAUDE.md](../../CLAUDE.md). Related: [game.md](game.md), [sync.md](sync.md), [ui.md](ui.md), [art.md](art.md), [PLAN.md](PLAN.md). tet's shell: [../ui.md](../tet/ui.md).

## Purpose

Define how the GitHub Pages site offers two games (tet and the farm game "Tillwick"), what changes in tet, how the build is laid out, and where the two game servers run, so the landing page, the entry files, the root config and the hosting can be built and checked without guessing.

## Scope

`index.html` (landing), `tet/index.html`, `farm/index.html`, `src/site/` (landing styles and assets), the one link added to tet's menu, the URL constant of tet's four playtest scripts, `vite.config.ts` (pages), `render.yaml`, `.env.production`, `farm-server/src/gateway.ts` and `farm-server/src/host.ts`. Everything inside each game is out of scope here.

## Definitions

| Term | Meaning |
|---|---|
| landing | The page at the site root that offers both games |
| page | One HTML entry file that Vite builds into `docs/` |
| tet relay | The existing `ws` server in `server/` (specs/tet/protocol.md) |
| farm server | The Colyseus server in `farm-server/` (sync.md) |
| gateway | A small `node:http` front server that forwards each connection to the tet relay or the farm server by URL path |

## Rules

### 1. Structure: a Vite multi-page build (decision)

Two structures were compared.

| | One React app with a game picker that lazy-loads each game | Vite multi-page build (chosen) |
|---|---|---|
| URLs | One page. GitHub Pages has no rewrite rule, so each game would be a hash route (`/#tet`) | Real pages: `/`, `/tet/`, `/farm/` |
| tet's current URL `/` | Shows the picker. tet's entry file `src/tet/main.tsx` must change to mount the picker | Shows the landing. tet's code is untouched and gets its own page |
| Style isolation | Both games' global CSS ends up in one document. tet's `body`, `button` and font rules would leak into the farm game unless tet's stylesheet is rewritten | Each page loads only its own stylesheet. Nothing leaks |
| JS loaded on the landing | React plus the picker | None of either game. The landing is static HTML and CSS |
| Change to tet | `src/tet/main.tsx` and `src/tet/style.css` | One new HTML file, one menu link, one URL constant in the playtests |
| Shared code | One bundle graph | Rollup still shares common chunks (PixiJS, React) between the two game pages |

Decision: **multi-page**. The farm game must share nothing visual with tet, and tet's files must not be restyled; only separate documents give both without touching tet's stylesheet.

| Page | Source file | Entry module | Built to |
|---|---|---|---|
| Landing | `index.html` | none, or `src/site/landing.ts` if a script is needed | `docs/index.html` |
| tet | `tet/index.html` | `/src/tet/main.tsx` (unchanged) | `docs/tet/index.html` |
| Farm | `farm/index.html` | `/src/farm/main.tsx` | `docs/farm/index.html` |

1. `vite.config.ts` lists the three pages in `build.rollupOptions.input`. `outDir` stays `docs`, `emptyOutDir` stays true, `base` stays `/` (the repo is a user site served from the domain root).
2. The dev server serves the same three paths with no extra config.
3. What happens to tet's current URL: `/` now shows the landing, and tet is one click away at `/tet/`. tet has no router and no shareable deep links, so no link breaks. Storage is per origin, so tet's settings and best time (`tet.*` keys) carry over.

### 2. The only changes to tet

1. `index.html` at the root becomes the landing. Its old content moves, unchanged, into the new file `tet/index.html` (same favicon, viewport, title `tet`, `<div id="root">`, script `/src/tet/main.tsx`).
2. tet's menu gets one link after the controls hint: text "All games", `href="../"`. It uses tet's own muted text style and focus ring; no new colour, font or component. tet's spec records it ([../ui.md](../tet/ui.md) rule 1.6).
3. tet's four playtest scripts open `/tet/` instead of `/` (the `goto` URLs only).
4. Nothing else in `src/tet/engine/`, `src/tet/render/`, `src/tet/net/`, `src/tet/ui/`, `src/tet/App.tsx`, `src/tet/main.tsx`, `src/tet/style.css` or `server/` changes. No file of tet is moved or renamed.

### 3. Isolation between the games

1. No module under `src/farm/` or `farm-server/` imports from `src/tet/engine/`, `src/tet/render/`, `src/tet/net/`, `src/tet/ui/`, `src/tet/App.tsx`, `src/tet/main.tsx` or `src/tet/style.css`. No tet module imports from `src/farm/`. ESLint enforces both. The one exception is `farm-server/src/host.ts`, which starts the tet relay through `server/src/relay.ts` (rule 5).
2. `src/site/` imports neither game's code. It may reference image files it owns.
3. Storage keys: tet keeps `tet.*`; the farm game uses `farm.*` only.
4. The farm page loads no tet font and no tet stylesheet, and the reverse.

### 4. Landing page

1. Static HTML and CSS. No React and no PixiJS. A script is allowed only for progressive enhancement and stays under 5 kB.
2. Exactly three game entries, in this order: tet, the farm game, Gravity Line (added by the user on 2026-12-26; [spec](../gravity/game.md)). Each entry is ONE link (`<a href="tet/">`, `<a href="farm/">`, `<a href="gravity/">`) that wraps the game's name, one sentence about it, its modes ("Solo sprint. 1v1 versus." and "Solo. Co-op for 1 to 4."), and a preview drawn from that game's own art. So each game is one click from the landing.
3. The landing belongs to neither game. Its frame (background, heading, footer) is neutral; each entry carries its own game's colours and typeface inside its own bounds. The frame uses a system font stack. The look is fixed by the chosen design direction in [ui.md](ui.md).
4. Keyboard: Tab reaches the three links in order, with a visible focus ring. Text contrast is at least 4.5:1.
5. No request leaves the site's own host.
6. Layout holds at 1440x900 and 800x700 with no horizontal scroll; the entries wrap when a row has no room, and under 700 px of width they stack.
7. **Look (decision, 2026-12-19, with ui.md rule 15).** Frame: background `#e9e7e1`, text `#1f1f1f`, muted text `#55534d`, system font stack, the heading "Three small games", one footer line "All three run in the browser on a computer with a keyboard. Nothing to install." The entries sit side by side, each 324 px wide at most (320 px of content inside a 2 px border, so the preview shows at an exact 2x), 16 px apart, of equal height (the shorter one stretches), and stack under 700 px. No horizontal scroll at 360 px of width and more, shadow included. **tet's entry** uses tet's own tokens and font: its dark surface, a still board built from squares in the mino colours, the wordmark "tet" in Chakra Petch 600 with tet's accent bar, then "Stack blocks fast." and the modes line. **Tillwick's entry** is a seed packet: a crimped top strip, the baked preview scene, then a paper label with "Tillwick" in Bitter 800, "Grow a small farm, alone or with friends.", a 2 px ink rule and the modes line; 2 px ink border and a hard 3 px ink shadow; square corners. Focus on either link is the same neutral ring that belongs to neither game: a 3 px outline `#1d4ed8` at 4 px offset.
8. **Assets.** The landing imports no code from either game. Its CSS and HTML may point, by URL only, at each game's font files (`src/tet/ui/fonts/`, `src/farm/ui/fonts/`) and at one baked preview image, `src/farm/assets/preview.png` (a farm scene of 160 x 96 art px composed by the art bake from the sheet's own sprites, shown with `image-rendering: pixelated` at a whole multiple). tet's preview is plain HTML and CSS squares. Gravity Line's preview is `src/site/gravity-preview.webp`, a frame of the game itself at 640 x 384. The landing has no script.

### 5. Servers and hosting (decision)

Facts from Render's docs on 2026-12-19 (https://render.com/docs/free): 750 free instance hours per workspace per month, shared by all free web services; a free service spins down after 15 minutes without inbound traffic and takes about a minute to wake; WebSockets are supported; when the hours run out, every free web service in the workspace is suspended until the next month.

| | Colyseus inside the existing `tet-relay` service (chosen) | A second free service |
|---|---|---|
| Hours | One service can use at most 24 x 31 = 744 h, under the 750 h pool. It can never run out | Two services share the pool. If both are busy for more than 375 h each, both are suspended, and tet's Versus goes down with them |
| Cold start | One. A player who wakes the service for one game has woken it for both | One per game |
| URL | Same host. tet's `VITE_WS_URL` is unchanged | A second host and a second URL |
| Cost | A gateway (about 100 lines) in front of two local ports | None |

Decision: **one service, routed by path**.

1. Production entry: `node farm-server/src/host.ts`. It starts the tet relay with the unchanged `startRelay` on a local port, the farm server on a second local port, and the gateway on `PORT`.
2. Gateway routing: a WebSocket upgrade or an HTTP request whose path is `/farm` or starts with `/farm/` goes to the farm server with the `/farm` prefix removed. Every other upgrade or request goes to the tet relay, byte for byte. The gateway holds no game logic. Its upstream WebSocket connections set `noDelay`: without it, a frame sent soon after another waited up to 40 ms inside the gateway (ST-AC-12).
3. `render.yaml`: the service keeps its name `tet-relay` (so its URL does not change) and only `startCommand` changes. `.env.production` keeps `VITE_WS_URL` and gains `VITE_FARM_URL=https://tet-relay.onrender.com/farm`.
4. Development needs no gateway: `npm run server` (tet relay, port 8787) and `npm run farm:server` (farm server, port 2567) run on their own. The farm client's default is `http://localhost:2567`.
5. Nothing is deployed by this work. The change takes effect only when the user pushes.
6. Accounts ([accounts.md](accounts.md) rule 10): the farm server reads `FIREBASE_PROJECT_ID` and `FIREBASE_SERVICE_ACCOUNT` from the Render dashboard, and the farm page gets three `VITE_FIREBASE_*` values at build time, from the repository's Actions secrets. The manual "Deploy Pages" workflow builds the site itself and does not upload the committed `docs/`. Without them both work as before, with accounts off. The final world save fits inside the host's 5 s shutdown wait. The farm page may contact Firebase only after the player asks to sign in or was signed in before; Gravity Line's page only when its leaderboard opens or its ghost is on ([rules 17 and 18](../gravity/game.md)).

## Acceptance criteria

- ST-AC-1 [build] `npm run build` writes `docs/index.html`, `docs/tet/index.html` and `docs/farm/index.html`.
- ST-AC-2 [playtest] The landing shows exactly three game links, `tet/`, `farm/`, then `gravity/`. Following the first shows tet's menu (a button named "40-Line Sprint"); following the second shows the farm game's menu.
- ST-AC-13 [playtest] The landing's footer reads "All three run in the browser on a computer with a keyboard. Nothing to install." (`node playtest/gravity/menus.mjs`).
- ST-AC-3 [playtest] The landing has no `canvas`, requests no host but its own, and loads no JavaScript file larger than 5 kB.
- ST-AC-4 [playtest] `node playtest/tet/sprint.mjs`, `versus.mjs`, `settings.mjs` and `production.mjs` exit 0 against `/tet/`.
- ST-AC-5 [playtest] tet's menu shows the link "All games"; following it shows the landing.
- ST-AC-6 [lint] `npm run lint` fails if a file under `src/farm/` imports from a tet directory, or a tet file imports from `src/farm/`.
- ST-AC-7 [build] `grep -riE "stardew|pelican town|junimo|harvest moon" docs/` prints nothing.
- ST-AC-8 [unit] Through the gateway, a `ws` client at `/` receives the tet relay's `welcome` frame, and a Colyseus client pointed at `/farm` creates and joins a room.
- ST-AC-9 [unit] A request to the gateway for a path that neither server knows gets that server's own answer; the gateway never throws on a closed or refused upstream (the client socket is closed).
- ST-AC-10 [playtest] On the built site the farm page has no `window.__farm` and `docs/` has no `__farm` text.
- ST-AC-11 [unit] When the production host closes, a farm client connected through the gateway receives close code 4001 (not an abnormal close), and the host's `close()` then resolves.
- ST-AC-12 [unit] The gateway opens its upstream WebSocket connection with `noDelay`.

## Task breakdown

Tasks `S1` to `S5` in [PLAN.md](PLAN.md).

## Assumptions

1. The site stays a user site at the domain root, so `base: '/'` is right. A project site would need a relative base.
2. Render's health check keeps working: a plain request to `/` gets the same answer from the relay as today, because the gateway forwards it unchanged.
3. The template leftovers `public/vite.svg` and the Vite `README.md` text were removed on 2026-12-27.

## Out of scope

A site name or brand, analytics, a service worker, a 404 page, redirects from old asset URLs, deploying, and any change to tet beyond rule 2.

## Open questions

None.
