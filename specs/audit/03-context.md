# 3. Context management audit

Token figures marked ESTIMATE use 4 bytes per token. Figures marked CONFIRMED come from the API usage records in this session's transcript.

## 3.1 What a session pays before it works

| Item | Size | Label |
|---|---|---|
| Main session, first request (system prompt, tool schemas, MCP tools, hook text, `CLAUDE.md`) | **105,794 tokens** | CONFIRMED |
| Subagent, first request | **26,428 and 26,505 tokens** | CONFIRMED |
| `CLAUDE.md` | 40,921 bytes, about 10,200 tokens | ESTIMATE |
| of which the decisions log | 23,935 bytes (58%), about 6,000 tokens | ESTIMATE |
| Peak context in this session | 193,034 tokens, no compaction | CONFIRMED |
| Cache reads in this session's main thread | 5.26 M tokens over 35 requests | CONFIRMED |

Reading: every request re-reads the whole context from cache, so the fixed start cost is paid on each of the 35 requests. A 6,000-token log is about 210,000 cache-read tokens in this one session, and it is paid again inside every subagent. Most of the 106k is the harness (tool and MCP schemas), which the repo controls only through `.mcp.json`.

## 3.2 On-demand cost

| Document | Bytes | Tokens (ESTIMATE) |
|---|---|---|
| `specs/farm/ui.md` | 89,790 | 22,400 |
| `specs/farm/clearing.md` | 89,351 | 22,300 |
| `specs/farm/pantry.md` | 68,599 | 17,100 |
| `specs/farm/stock.md` | 65,601 | 16,400 |
| `specs/farm/ledger.md` | 63,020 | 15,800 |
| `specs/farm/almanac.md` | 62,188 | 15,500 |
| `specs/farm/sync.md` | 53,180 | 13,300 |
| All specs | 843,065 | 211,000 |
| `src/farm/engine/types.ts` (1,024 lines), briefed to most agents | | about 10,000 |

An agent told to read "the relevant spec" for a Clearing UI task takes `clearing.md` + `ui.md` + `types.ts`: about 55,000 tokens before its first edit (ESTIMATE). The two opus reviews in this audit peaked at 242k and 263k tokens each.

## 3.3 Inefficiencies

| # | Inefficiency | Evidence | Label |
|---|---|---|---|
| X1 | The decisions log is always loaded, though most lines matter to one subsystem once | `CLAUDE.md` lines 150 to 240 | CONFIRMED |
| X2 | Specs are whole-file units: no index, no stable section map, so an agent reads 20k tokens to use one rule | `specs/farm/*.md` | CONFIRMED |
| X3 | No per-directory notes: facts such as "protocol versions go up together" or "the bake has a `--check`" live only in the root file or in a 90 kB spec | no nested `CLAUDE.md` | CONFIRMED |
| X4 | Repeated discovery: each new session must find the test helpers, playtest helpers and DEV handles again. Nothing lists them except the hook-generated codebase map, which is user-level, not in the repo | `farm-server/src/test-helpers.ts`, `playtest/lib.mjs`, `src/farm/ui/dev.ts` | CONFIRMED |
| X5 | Tool output is unbounded: a full vitest run prints thousands of lines; playtests print JSON blobs; nothing in the workflow tells agents to keep only the tail | commands in `CLAUDE.md` | CONFIRMED |
| X6 | Handoffs exist only for the almanac phase (20 files). The four roadmap updates, the largest work, left none; their knowledge is in `PLAN.md` prose and the log | `specs/farm/handoffs/` | CONFIRMED |
| X7 | The check logs in `PLAN.md` mix plan, status and history in one 39 kB file that every lane reads to find its row | `specs/farm/PLAN.md` | CONFIRMED |
| X8 | Skills are large on activation: mean 9.2 kB, `prompt-master` 33 kB, `asd-ste100` 16.6 kB (239 kB with its references) | `.agents/skills/` | CONFIRMED |

## 3.4 Skill audit

Verdicts: **keep** (named in `CLAUDE.md` and fits), **merge**, **remove** (fits neither game or duplicates), **move** (useful to the user, not to this repo). "Refs" is how many times `CLAUDE.md` names it.

| Skill | kB | Refs | Solves | Verdict |
|---|---|---|---|---|
| `ponytail` | 3.5 | 3 | Smallest complete change | keep |
| `ponytail-review` | 5.3 | 2 | Plain-language review | keep |
| `no-ai-slop` | 7.4 | 3 | DOM visual rules | keep |
| `unslop` | 2.3 | 0 | Same goal as `no-ai-slop` | remove (duplicate) |
| `web-game-playtest` | 5.5 | 2 | Browser verification loop | keep; rewrite its browser line to "Edge, else `PW_CHROMIUM`" |
| `pixijs-rendering` | 12.7 | 1 | Pixi draw cost | keep |
| `game-loop` | 6.9 | 1 | Fixed timestep | keep |
| `input-systems` | 13.7 | 1 | Key capture, rebinding | keep |
| `game-feel` | 11.1 | 1 | Flash, shake | keep |
| `game-ui-ux` | 11.1 | 1 | HUD and panels | keep |
| `create-game-assets` | 13.4 | 1 | Pixel art pipeline | keep |
| `camera-systems` | 10.1 | 1 | Camera | keep |
| `save-systems` | 11.8 | 1 | Versioned saves | keep |
| `asd-ste100` | 16.6 | 1 | Controlled-English handoffs | keep; its folder holds 239 kB of references, so the brief should name the ones a handoff needs |
| `technical-writing` | 4.4 | 0 | Prose rules | remove (overlaps `asd-ste100`) |
| `audio-design` | 12.2 | 0 | Sound | keep: Tillwick ships audio; add it to the table |
| `performance-optimization` | 13.4 | 0 | Profiling | keep for the perf budget; add it to the table |
| `procedural-gen`, `rpg`, `survival-crafting` | 10.5, 7.5, 7.3 | 0 | Genre advice used once in the almanac plan | remove: the specs now hold those rules |
| `router` | 10.1 | 0 | Picks engine skills that were deleted | remove |
| `prompt-master` | 33.5 | 0 | Prompt writing | move to user level |
| `grill-me`, `principle-experience-first`, `principle-prove-it-works` | 0.2, 1.2, 0.7 | 0 | Working style; the last repeats the workflow rules | move to user level or remove |
| `platformer`, `puzzle`, `visual-novel`, `dialogue-systems`, `physics-tuning`, `shader-programming`, `game-ai`, `ai-behavior-trees-utility-ai`, `game-jam`, `prototype-fast`, `game-docs`, `game-visuals` | 5.6 to 11.8 each | 0 | Other genres and stages | remove; reinstall one when a game needs it |

Result: 37 to 16 skills, 342 kB to about 160 kB of `SKILL.md`. Skills cost context only when activated, so the gain is fewer wrong activations and a table an agent can trust, not a smaller start. Removal touches `.agents/skills/` and `skills-lock.json`, both on the do-not-touch list: it needs your approval. The 7 pins without folders should go in the same change.

## 3.5 Proposed layering

| Layer | Content | When loaded | Target size |
|---|---|---|---|
| 0 Always | `CLAUDE.md`: project, commands, architecture table, invariants, conventions, workflow, routing, skill table, do-not-touch | every session and subagent | 16 kB, about 4k tokens |
| 1 Index | `specs/INDEX.md`: one line per spec section with its heading anchor and acceptance-criteria prefix (for example "clearing.md rule 3: overgrowth, CL-AC-10..19") | when a task names a rule | 6 kB |
| 2 Directory notes | `CLAUDE.md` in `src/farm/engine/`, `src/farm/protocol/`, `farm-server/`, `playtest/`: the 5 to 10 facts an editor of that folder needs (frozen types, version pair, test helpers, how to run its tests alone) | automatically when an agent works in that folder | 1 to 2 kB each |
| 3 Decisions | `specs/decisions.md`: the log moved as is, newest first, tagged by area | on demand; `CLAUDE.md` keeps only decisions that change daily behaviour | n/a |
| 4 Task package | Per lane: task row, spec section anchors (not whole files), owned paths, upstream handoff, the exact check command | in the agent brief | under 2 kB of brief |
| 5 Handoff | Fixed headings: Result (commands and last lines), Interfaces, Not done, Metrics (duration, model, retries) | written at lane end | 2 to 3 kB |
| Discard | Raw test output beyond the tail, playtest JSON, explored file contents, superseded plans | never carried forward | |

Rules to add to layer 0 (three lines): read spec sections through the index, not whole files; cap command output with `| tail -n 20` unless it failed; a lane ends with a handoff even when it is the only lane.

## 3.6 Source of truth

| Kind of knowledge | Single home |
|---|---|
| Rules of behaviour | `specs/<game>/*.md` |
| Conventions and boundaries | `CLAUDE.md` + `eslint.config.js` (the enforced copy wins) |
| Decisions and their dates | `specs/decisions.md` |
| Task state | `PLAN.md` (plan and ticks only; history moves to handoffs) |
| Interfaces between lanes | `handoffs/` |
| Measured numbers | `specs/audit/07-measurement.md`, then the metrics log |

## 3.7 How to know it worked

- First-request tokens of a main session and of a subagent (script column `firstContext`): expect about 6,000 fewer in each after the log moves.
- Cache-read tokens per merged PR.
- Peak context of lane agents: target under 120k for implementation lanes.
- Rework: fix commits per feature PR must not rise. If it does, the cut went too far; restore the removed context first, before any other change.
