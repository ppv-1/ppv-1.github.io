# 4. Observability architecture

## 4.1 Finding: the data already exists

Claude Code writes one JSONL transcript per session and one per subagent (`~/.claude/projects/<project>/<session>.jsonl` and `<session>/subagents/agent-<id>.jsonl`). Each API response carries a usage record. Nothing reads them today (W9 in 02).

[scripts/agent-metrics.mjs](scripts/agent-metrics.mjs) reads them with Node built-ins. Its output for this audit session, as proof:

| Thread | Model | Requests | Output tokens | Cache write | Cache read | Peak context | Tool calls | Tool errors |
|---|---|---|---|---|---|---|---|---|
| Main session | fable | 35 | 33,464 | 136,084 | 5,256,742 | 193,034 | 39 | 2 |
| Multiplayer review | opus | 13 | 20,635 | 242,133 | 2,058,912 | 242,135 | 78 | 2 |
| Client review | opus | 6 | 17,331 | 263,499 | 727,995 | 263,501 | 79 | 0 |

(Taken before the report was written; the session went on after it.)

## 4.2 What can and cannot be measured

| Metric | Source | Status |
|---|---|---|
| Input, output, cache-write, cache-read tokens per request | transcript `message.usage` | **Measured** |
| Thinking tokens | `usage.output_tokens_details.thinking_tokens` | **Measured** where the field is present |
| Tokens per agent | one transcript per subagent | **Measured** |
| Model per request | `message.model` | **Measured** |
| Tool calls by name, failed tool results | `tool_use`, `tool_result.is_error` | **Measured** |
| Skills activated | `Skill` tool calls | **Measured** (only skills invoked through the tool) |
| Agents spawned, parent-child | `Agent` calls; the `subagents/` folder | **Measured** |
| Compactions | `compact_boundary` records | **Measured** (0 seen so far, so the record name is unverified here) |
| Session wall time | first and last timestamp | **Measured**, includes time waiting for the user |
| Subagent run time | the harness reports `duration_ms` at hand-back (179 s and 143 s here) | **Measured** by the harness; the script's first-to-last figure overstates it |
| Time in tools against time in the model | gap between a `tool_use` and its `tool_result` | **Derivable**, not in the script yet |
| Test duration, pass or fail | vitest JSON reporter; playtest exit codes | **Measured** by a wrapper (05-testing) |
| Cost | tokens times the price list | **Estimate**: prices are not in the transcript and change |
| Tokens per skill | none | **Not exposed.** A skill's text enters the context once and is then part of every cached read. Only its size at activation can be attributed |
| Time planning against implementing | none | **Not exposed.** Inferable from plan-mode markers and tool mix; treat as an estimate |
| Tokens per workflow stage | none directly | **Estimate**, by splitting a transcript at handoff or commit timestamps |
| Rework | fix commits after a feature PR; review findings counted in handoffs | **Measured** from git, once handoffs carry a count |
| Production incidents | none | **Missing instrumentation**: the server logs nothing structured and exposes no health or metrics route |

## 4.3 Recommended design: three small pieces, no service

```mermaid
flowchart LR
  T["Transcripts<br/>~/.claude/projects/**.jsonl"] --> P["agent-metrics.mjs --json"]
  V["verify script<br/>(check, duration, exit code)"] --> E
  H["Handoff 'Metrics' lines<br/>(task id, model, retries, review findings)"] --> E
  G["git log<br/>(PRs, fix commits)"] --> P
  P --> E["metrics/runs.jsonl<br/>one line per session or lane"]
  E --> D["dashboard.html<br/>static page, reads the JSONL, no server"]
  subgraph Later["Only if needed"]
    O["Claude Code OpenTelemetry export"] --> C["OTel collector"] --> GR["Grafana or Langfuse"]
  end
```

1. **Collector: the script, run by a hook.** A `Stop` or `SessionEnd` hook in project settings runs `agent-metrics.mjs --json` on that session's transcript and appends one line per thread to `metrics/runs.jsonl` with a task id (branch name) and task category (from the branch prefix). Hooks receive the transcript path, so this is exact, not sampled. `.claude/settings*.json` is on the do-not-touch list: you add the hook, or approve it.
2. **Event log: structured JSON lines.** Fields: `ts, session, thread, parent, kind (session|subagent|check), model, task, category, tokens{in,out,cacheW,cacheR,thinking}, peakContext, tools{}, skills{}, toolErrors, compactions, seconds, result`. Checks add `check, exit, seconds`.
3. **Dashboard: one static HTML file** that loads the JSONL and draws:
   - **Timeline:** one row per thread, bars from first to last record, children under their parent (the parent link is the folder).
   - **Performance:** tokens and seconds per task; cached against uncached tokens; seconds by check.
   - **Analytics:** tool calls by name, skills by activation count and size, tasks ranked by tool errors and by fix commits, checks ranked by total seconds.
   - **History:** the same charts filtered by date, with a marker per optimisation (for example "log moved out of CLAUDE.md").

Cost: one script (exists), one hook line, one HTML file. No database, no daemon, no new dependency.

## 4.4 Live view

A live graph needs events while agents run. Two options, in order of cost:

- **Built in:** the harness already shows running agents, and `/workflows` shows workflow runs live. Use this first.
- **Hook stream:** `PreToolUse`, `PostToolUse` and `SubagentStop` hooks append one line each to `metrics/events.jsonl`; the dashboard polls the file. Add this only if the built-in view proves too thin, because every hook adds latency to every tool call.

## 4.5 Options weighed

| Option | Gives | Costs | Verdict |
|---|---|---|---|
| Transcript parser + JSONL + static page | Everything in 4.2 marked Measured; history; works offline; data stays on your machine | Not live; cost is an estimate | **Recommended now** |
| Claude Code's OpenTelemetry export (environment variables turn it on) to a local collector | Live counters for tokens, cost, sessions, tool results; standard format | A collector and a store must run; cloud sessions need a reachable endpoint and the network allowlist | **Second step**, if live cost per session becomes a real need. Check the current variable names in the Claude Code docs before setting it up |
| Grafana + Prometheus | Dashboards and alerts on the OTel data; also the right home for server metrics later | Two more services to run | Only with the OTel step, and only if the game server gets a metrics route too |
| Langfuse (self-hosted) | Trace trees, per-generation cost | Several services (database, analytics store, cache, storage); built for apps you instrument, and the agent loop here is not yours to instrument | **Not recommended** |
| Hosted tracing products | Zero setup | Transcripts contain your code and prompts; they would leave your machine | Not recommended |

## 4.6 Server observability (the product side)

Missing instrumentation, CONFIRMED: no health route, no counters, no structured logs. The smallest useful addition, proposed for Phase 2:

- `GET /healthz` on the gateway: rooms and sockets per game, event-loop delay p99 (`perf_hooks.monitorEventLoopDelay`, used in this audit's probe without touching the code), heap, uptime, protocol versions.
- One JSON log line per room create and dispose, and per save write with its size and duration.
- A free uptime pinger on `/healthz` gives crash and cold-start history at no cost. It also keeps the free instance awake, which you may or may not want (free hours).

## 4.7 Success measures

- After one week: every merged PR has a line in `runs.jsonl` with tokens, seconds and model per thread.
- The dashboard answers, without reading a transcript: which task cost the most, which check takes the longest in total, which lane had the most tool errors.
- Before-and-after comparison exists for at least the `CLAUDE.md` split and the test selection change.
