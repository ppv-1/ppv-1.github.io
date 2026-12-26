# Spec index

Specs define behaviour as numbered rules and testable acceptance criteria (AC). Find the row, then open only that section: `grep -n '^##' <file>` lists the headings with their line numbers, and an AC id such as `CL-AC-20` can be searched directly.

Where two Tillwick specs differ, the later update wins (almanac, then clearing, stock, pantry, ledger).

## Shared

| File | Covers |
|---|---|
| [guide/](guide/) | How to work here: [architecture](guide/architecture.md), [conventions](guide/conventions.md), [workflow](guide/workflow.md), [agents](guide/agents.md), [commands](guide/commands.md), [verification](guide/verification.md) |
| [git.md](git.md) | Branches, commits, pushes, PRs |
| [decisions.md](decisions.md) | Dated log of decisions and known gaps |

## tet

| File | AC | Rules, by number |
|---|---|---|
| [engine](tet/engine.md) | E-AC | 1 coordinates, 2 constants, 3 RNG and bag, 4 shapes, 5 and 6 kicks, 7 ticks, 8 piece lifecycle, 9 DAS/ARR/SDF, 11 line clear, 12 hold, 13 T-spin, 14 clear kinds, 15 combo, 16 stats, 17 garbage, 18 events, 19 API, 20 replay |
| [sprint](tet/sprint.md) | S-AC | 1 flow, 2 countdown, 3 timer, 5 finish, 6 restart, 7 personal best, 8 top-out, 10 hidden tab |
| [versus](tet/versus.md) | V-AC | 1 phases, 2 create and join, 3 lobby, 4 start, 5 play screen, 6 garbage and mini view, 7 result, 8 errors and leaving |
| [protocol](tet/protocol.md) | P-AC | 1 transport, 2 room codes, 3 room states, 5 messages, 6 validation, 7 limits, 8 input stream, 9 client modules |
| [ui](tet/ui.md) | U-AC | 1 screens, 2 layout, 3 mino slicing, 5 drawing, 6 effects, 7 performance, 8 renderer API, 10 settings, 11 keys, 12 loop, 13 dev hooks, 14 storage, 16 identity |
| [PLAN](tet/PLAN.md) | | History: the finished build plan |

## Tillwick

| File | AC | Rules, by number |
|---|---|---|
| [game](farm/game.md) | G-AC | 1 time, 3 calendar, 4 day end, 5 map, 6 movement, 7 reach, 8 tools, 9 crops, 10 energy, 11 economy, 12 inventory, 13 players, 14 RNG, 15 intents, 16 events, 17 save, 19 API |
| [sync](farm/sync.md) | N-AC | 1 transport, 3 identity, 4 room codes, 6 schema, 7 converters, 9 and 10 messages, 11 version, 12 session, 13 steps and prediction, 14 connection states, 15 reconnect, 16 server entry points |
| [ui](farm/ui.md) | FU-AC | 2 storage, 3 solo session, 4 camera, 5 renderer, 6 and 7 input, 8 screens, 9 HUD, 10 messages, 11 frame loop, 12 DEV handle, 14 accessibility, 15 look, 16 accounts, 17 guidance |
| [accounts](farm/accounts.md) | W-AC | 2 accounts, 3 world record, 5 opening, 6 saving, 7 rooms, 8 deleting, 9 access rules, 10 configuration, 11 failures |
| [art](farm/art.md) | A-AC | 1 sizes, 2 palette, 3 sprite data, 5 manifest, 7 atlas, 8 bake, 9 landing preview |
| [site](farm/site.md) | ST-AC | 1 pages, 3 isolation, 4 landing page, 5 servers and hosting. Covers the whole site |
| [almanac](farm/almanac.md) | AL-AC | 2 weather, 3 season orders, 4 upgrades, 5 water channels, 6 recap, 7 pings, 14 world settings, 15 rarity, 16 luck, 17 mystery seeds |
| [clearing](farm/clearing.md) | CL-AC | 1 larger map, 2 performance, 3 overgrowth, 4 tools, 5 materials, 6 chest, 7 bag, 8 sound, 9 map panel, 16 wild seeds |
| [stock](farm/stock.md) | SK-AC | 1 fixtures, 2 pens, 3 animals, 4 daily loop, 5 products, 6 orchard, 7 compost, 8 fences, 10 orders |
| [pantry](farm/pantry.md) | PP-AC | 1 to 4 fishing, 5 and 6 machines, 7 interface, 8 orders |
| [ledger](farm/ledger.md) | LG-AC | 1 skills, 2 perks, 3 log, 4 year goals, 6 colours, 7 co-op, 13 final balance |
| [roadmap](farm/roadmap.md) | | The four updates and the user's answers |
| [design-brief](farm/design-brief.md) | | Mood, palette, type, pixel-art rules, copy voice |
| [balance-report](farm/balance-report.md) | | Measured economy and how to run it again |
| [PLAN](farm/PLAN.md), [handoffs/](farm/handoffs/) | | History: phases, path ownership, check log, lane notes |

## Gravity Line

| File | AC | Covers |
|---|---|---|
| [game](gravity/game.md) | GL-AC | The game: movement, maps (rule 19), leaderboard (17), ghost (18), "Adding a map" |
| [editor](gravity/editor.md) | GE-AC | Level editor and community levels, behind flags: 2 level text, 4 editor, 5 proof, 6 submission, 7 review, 9 community page |
