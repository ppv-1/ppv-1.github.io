# tet, Tillwick and Gravity Line

Three original browser games on one GitHub Pages site.

| Game | Page | What it is |
|---|---|---|
| **tet** | `/tet/` | Block stacking: a 40-line sprint, or real-time 1v1 by room code |
| **Tillwick** | `/farm/` | A farming sim, alone or with up to four players on one farm |
| **Gravity Line** | `/gravity/` | A 3D movement platformer against the clock |

## Quick start

You need Node 24.

```
npm install
npm run dev
```

Open the address it prints. For online play, start a server in a second terminal: `npm run server` for tet, `npm run farm:server` for Tillwick.

## Find your way around

```
index.html, tet/, farm/, gravity/   the four HTML pages
src/tet/        tet: engine, render, net, ui
src/farm/       Tillwick: engine, protocol, render, net, account, ui
src/gravity/    Gravity Line: engine, render, React shell
src/site/       landing page styles
server/         tet's WebSocket relay
farm-server/    Tillwick's server, and the host that runs both in production
tools/          pixel-art bake, repo checks
playtest/       browser playtests, by game
specs/          what the games do and why; start at specs/README.md
docs/           build output, do not edit
```

Each game keeps its rules in an `engine/` folder with no graphics, clock or network. That is the place to start reading.

## Change something

1. Find the rule in the [spec index](specs/README.md) and change the spec first.
2. Write a failing test beside the code, then make it pass.
3. Run `npm run verify`: types, lint, tests, art and doc links, for the games you changed (`npm run verify -- --all` for everything). Nothing runs them for you: the "Verify" workflow on GitHub does all the checks and the build, but only when you start it by hand.
4. Play it, or run a script from `playtest/`.

[Conventions](specs/guide/conventions.md), [who may import what](specs/guide/architecture.md) and [every command](specs/guide/commands.md) are in `specs/guide/`. Coding agents start at [CLAUDE.md](CLAUDE.md).

## Deploy

- **Pages:** run the "Deploy Pages" workflow by hand. It builds the site itself; the committed `docs/` is not used.
- **Servers:** Render redeploys on every merge to `master` ([render.yaml](render.yaml)).
- When a change raises Tillwick's protocol version, release both together.
