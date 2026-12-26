# 2. Agent workflow map

## 2.1 Components (CONFIRMED by inspection)

| Component | Where | In git | Loads in a cloud session |
|---|---|---|---|
| Project instructions | `CLAUDE.md` (240 lines, 40,921 bytes) | yes | yes, always, and in every subagent |
| Specs | `specs/` (21 files, 843 kB) | yes | on demand |
| Plans and check logs | `specs/PLAN.md`, `specs/farm/PLAN.md` | yes | on demand |
| Handoffs | `specs/farm/handoffs/` (20 files, 50 kB) | yes | on demand |
| Skills | `.agents/skills/` (37 folders, 342 kB of `SKILL.md`) | yes | **no**: the links in `.claude/skills/` are local only |
| Skill pins | `skills-lock.json` (44 pins) | yes | n/a |
| Subagent files | `.claude/agents/` (`design-explorer`, `design-critic`) | **no** (`.git/info/exclude`) | no |
| Hooks | none in the repo | n/a | only the user-level `ponytail` plugin hook |
| Slash commands | none in the repo | n/a | n/a |
| MCP servers | `.mcp.json`: `playwright@0.0.88` (Edge), `shadcn@latest` | yes | both start; Playwright's Edge is missing; nothing in `src/` uses shadcn |
| CI | `.github/workflows/pages.yaml` (manual deploy) | yes | n/a |
| Settings | `.claude/settings*.json` | no | no |

## 2.2 Dependency map

```mermaid
flowchart TD
  U[User] --> M["Main session (fable)<br/>orchestration, sign-off"]
  CM["CLAUDE.md<br/>rules + model routing + skill table + decisions log"] --> M
  CM --> SA
  M -->|"brief + explicit model"| SA["Subagents<br/>haiku: run and report<br/>sonnet: implement<br/>opus: engine, review, design"]
  SP["specs/*.md<br/>acceptance criteria"] --> M
  SP --> SA
  PL["PLAN.md<br/>tasks, owners, check log"] <--> M
  SA -->|"handoff note"| HO["specs/farm/handoffs/"]
  HO --> SA
  SK[".agents/skills/ (37)"] -. "local link only" .-> SA
  SK -. "local link only" .-> M
  MCP["MCP: playwright, shadcn"] --> M
  SA --> V["Checks: tsc, eslint, vitest, playtest/*.mjs"]
  M --> V
  V -->|"real output cited"| PL
  M -->|"branch + PR"| GH[GitHub]
  GH -. "no checks run" .-> GH
  GH -->|"merge to master"| RD["Render auto-deploy"]
  U -->|"manual"| PG["Pages deploy"]
```

## 2.3 How work has actually run (from the repo)

| Fact | Value | Source |
|---|---|---|
| Commits | 168 across 5 active days (124 on one day) | `git log` |
| Merged PRs | 43 | merge commits |
| Commits whose subject starts with "fix" | 33 (20%) | `git log --grep` |
| Lines | +213,909 / -43,083 | `git log --shortstat` |
| Recorded escalations | 0 ("No escalation" in every phase note) | `CLAUDE.md` log, `specs/farm/PLAN.md` |
| Review loops | 3 code reviews + 2 design critiques per release, all findings fixed | check logs |
| Handoff size | mean 2.5 kB, fixed headings (Result, Interfaces, seeds) | `specs/farm/handoffs/` |

The pattern that works: spec first, a contract task that freezes types, then parallel lanes with disjoint paths, one short handoff per lane, read-only review at the end. Keep it.

## 2.4 Problems

| # | Problem | Evidence | Label |
|---|---|---|---|
| W1 | **Documented workflow does not run in the cloud.** No `node_modules` at start; Node 22.24 where the docs say 24; no Edge, and `playtest/lib.mjs:109` hard-codes `channel: 'msedge'` so `sprint`, `versus`, `farm-solo`, `farm-coop` exit 1 in 5 s; only 23 of 54 scripts read `PW_CHROMIUM` | measured here | CONFIRMED |
| W2 | **Skills named in `CLAUDE.md` do not exist for a cloud session**: none of the 37 load, and `pixijs`, `website-design`, `impeccable`, `design-explorer`, `design-critic` are not in the repo at all | `ls .agents/skills`, session skill list | CONFIRMED |
| W3 | **25 of 37 skills are never named in `CLAUDE.md`**; many fit neither game: `platformer`, `visual-novel`, `dialogue-systems`, `physics-tuning`, `shader-programming`, `game-jam`, `game-ai`, `ai-behavior-trees-utility-ai`, `puzzle`, `prototype-fast`, `prompt-master` (33 kB), `router` (routes to engines that were removed) | reference count per skill | CONFIRMED |
| W4 | **Stale pins:** `skills-lock.json` has 44 entries, 7 without a folder (`card-game`, `fps-shooter`, `itch-publish`, `level-design`, `roguelike`, `steam-publish`, `tower-defense`); `CLAUDE.md` says 37 | `skills-lock.json` | CONFIRMED |
| W5 | **Overlapping skills:** `no-ai-slop` and `unslop`; `technical-writing` and `asd-ste100`; `principle-prove-it-works` repeats the workflow rules; `performance-optimization` and `pixijs-rendering` overlap on draw cost | file contents | CONFIRMED overlap, HYPOTHESIS on cost |
| W6 | **Rules that conflict or drift:** "Never push" against "cloud sessions may push"; "keep under ~200 lines" at 240; `playwright` "installed Edge" against the cloud's Chromium; verification item 5 ("every command runs as written") is false in the cloud | `CLAUDE.md` | CONFIRMED |
| W7 | **Agents do deterministic work.** A haiku agent is assigned to run typecheck, test and build and report the output (`PLAN.md` G7, V2). That is one shell command with an exit code | `specs/farm/PLAN.md:122,167` | CONFIRMED |
| W8 | **No machine gate.** The definition of done is enforced by the agent that did the work. No CI, no pre-push hook | `.github/workflows/` | CONFIRMED |
| W9 | **No record of cost.** Model, effort and skills are planned per task, but duration, tokens, retries and rework are not written anywhere | `PLAN.md` | CONFIRMED |
| W10 | **MCP overhead with no use:** `shadcn` starts in every session (`npx shadcn@latest`, unpinned) and nothing uses it | `.mcp.json`, `CLAUDE.md` log | CONFIRMED |

## 2.5 Who should do what

| Work | Owner | Why |
|---|---|---|
| Orchestration, spec sign-off, final synthesis | Main session | Needs the whole picture |
| Run typecheck, lint, tests, build, name search and report | **A script** (`npm run verify`) and CI | Deterministic; an exit code is the report |
| Pick which checks a diff needs | **A script** (path map, 05-testing) | Deterministic |
| Inventory, sizes, counts, greps | **A script or one shell command** | This audit took the skill and test inventories with commands, not agents |
| Repo search across many files | haiku `Explore` | Cheap, read-only |
| Implementation in one directory | sonnet, one per path set | Current rule, works |
| Engine rules, protocol, security-relevant server code, read-only review | opus | Correctness-critical |
| UI and art for Tillwick | opus with design skills | Existing user decision |
| Deploy checks, protocol-pair check | CI job | Must not depend on memory |

## 2.6 Streamlined architecture

```mermaid
flowchart TD
  U[User] --> M["Main session"]
  subgraph Always["Always loaded (target 4k tokens)"]
    C1["CLAUDE.md: rules, commands, boundaries, routing"]
  end
  subgraph OnDemand["On demand"]
    D1["specs/decisions.md (the log)"]
    D2["specs/INDEX.md: section map of every spec"]
    D3["src/**/CLAUDE.md: per-directory notes"]
    D4["skills: 12 kept, by task class"]
    D5["handoffs/"]
  end
  Always --> M
  M -->|"task package: spec sections + owned paths + handoff"| A["Lane agents (sonnet / opus)"]
  OnDemand -.-> M
  OnDemand -.-> A
  A --> VS["npm run verify -- --changed<br/>(script picks the checks)"]
  VS --> CI["CI on PR: typecheck, lint, test, build"]
  A -->|"handoff + metrics line"| LOG["metrics/*.jsonl"]
  CI --> U
  LOG --> DB["Static dashboard"]
```

Changes against today: the log leaves `CLAUDE.md`; skills are pruned and made available to cloud sessions; scripts replace run-and-report agents; CI is the gate; every lane appends one metrics line. The hierarchy itself (main session, one level of subagents, no agents spawning agents) is already the right depth: do not add layers.

## 2.7 Skill selection by task class

| Task class | Load | Never load |
|---|---|---|
| Engine rule (either game) | none; the spec is the instruction | genre skills |
| Pixi rendering | `pixijs-rendering` | UI skills |
| Tillwick UI | `game-ui-ux`, `no-ai-slop` | `unslop` (duplicate) |
| Art bake | `create-game-assets` | |
| Input | `input-systems` | |
| Save format | `save-systems` | |
| Camera | `camera-systems` | |
| Effects | `game-feel` | |
| Browser check | `web-game-playtest` | |
| Review | `ponytail-review` | |
| Handoff or spec prose | `asd-ste100` | `technical-writing` (duplicate) |
| Any coding lane | `ponytail` | |

Per skill verdicts are in [03-context.md](03-context.md) section 3.4.
