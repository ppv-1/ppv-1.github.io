# Models, agents and skills

Part of the [guide index](../../CLAUDE.md).

## Model routing

Token cost is a goal. Every delegated agent gets an explicit model. Never let one inherit the session model.

| Model | Use for |
|---|---|
| haiku | Read-only and mechanical work: repo and asset inspection, online search and summaries, measuring the sprite strip, running typecheck/test/build and reporting output, checking these commands run. |
| sonnet | Default for implementation: renderer and asset slicing, React UI and settings, server and net client, integration, Vitest tests from the specs, fixing failing checks, browser playtests. |
| opus | Correctness-critical logic and judgement: engine spec and implementation (SRS kicks, lock delay, T-spin, garbage maths, determinism), protocol spec, read-only code review, vetting downloaded skill files. |
| fable | Main session only: orchestration, plan and spec sign-off, final synthesis. Never spawn Fable subagents. |

- How to pass it: Agent tool `model: "haiku" | "sonnet" | "opus"`; workflow scripts `agent(prompt, { model: 'sonnet' })`; subagent files `model:` in the frontmatter.
- Escalate one tier (haiku → sonnet → opus) only after 2 failed attempts at the same task. Record each escalation.
- Brief each agent with what it needs: the relevant spec, `src/tet/engine/types.ts`, and the paths it owns. Never the whole conversation or repo.
- Prefer one agent per directory over one per file. No verifier agent for work a test already covers.
- Tillwick (user decisions, 2026-12-19): its UI, art and design work goes to **opus** agents that load the design skills first; and the build is swarmed, many agents in parallel, each owning a disjoint path set listed in `specs/farm/PLAN.md` (still one writer per path).

## Skills and agents

Load the skill before the work it covers.

| Job | Skill or agent |
|---|---|
| Writing a workflow script | `workflow-authoring` (built in) |
| Any PixiJS code | `pixijs`, then `pixijs-rendering` |
| Shell (DOM) visual changes | `no-ai-slop`, Layer 1 only, under ui.md rule 16 |
| Fixed-timestep loop; play-and-improve cycle | `game-loop` |
| Key capture, DAS/ARR, buffered input, rebinding | `input-systems` |
| Line-clear flash, shake | `game-feel` |
| Browser verification | `web-game-playtest`, with `playwright` driving installed Edge (`channel: 'msedge'`). Never download a browser. |
| Tillwick UI, HUD and the landing page | `website-design`, `impeccable`, `no-ai-slop`, `game-ui-ux` (opus) |
| Tillwick art, camera, saves | `create-game-assets`, `camera-systems`, `save-systems` |
| Design variants; design critique | `design-explorer` and `design-critic` agents, model opus |
| Design and gameplay review in a real browser | `anthropic-skills:chrome-browser` (Claude in Chrome, localhost pages only); Playwright MCP on installed Edge |
| Read-only code review | `feature-dev:code-reviewer` agent, model opus |
| Plain-English review of a change; smallest-change mode (only when the user asks) | `ponytail-review`; `ponytail` |
| Tillwick sound; frame-rate work | `audio-design`; `performance-optimization` |
| Gravity Line movement feel; its shaders and lighting | `physics-tuning`; `shader-programming`, `game-visuals` |
| Throwaway experiment to answer one design question | `prototype-fast` |
| Player-facing or scope trade-off; checking before "done" | `principle-experience-first`; `principle-prove-it-works` |
| Prose: agent hand-offs; guides and docs; removing AI tells | `asd-ste100`; `technical-writing`; `unslop` |
| Stress-testing a plan with the user (only when they ask) | `grill-me` |
| Read-only repo search | `Explore` agent, model haiku |

Third-party candidates were vetted on 2026-12-18 (opus read each file in full): `spec-driven-development`, `incremental-implementation`, `agent-browser` and five subagent files. The user decided to install none of them (see the log).

Skills that fit no game here were removed on 2026-12-27 ([decisions](../decisions.md)). Pinned skill files are never edited, so some "see also" lines still name a removed skill: ignore those. `pixijs`, `website-design`, `impeccable` and the design agents may exist only on the owner's machine.

Install rule: skill files go in `.agents/skills/<name>/` with a link at `.claude/skills/<name>`, and a pin in `skills-lock.json` (`source`, `commit`, `skillPath`, `computedHash`, `sourceType`). Subagents go in `.claude/agents/`.
