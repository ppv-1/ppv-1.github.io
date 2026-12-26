# 8. Proposed target architecture

Nothing here is a rewrite. Each box is either what exists today or one extraction named in the roadmap.

## 8.1 Platform

```mermaid
flowchart TB
  subgraph Client["Static site (GitHub Pages, manual deploy)"]
    LP["Landing"]
    G1["tet"]
    G2["Tillwick"]
    G3["game 3"]
    SH["src/shared/: storage, key DOM wiring, Pixi mount,<br/>room codes, connection banner (extracted when game 3 starts)"]
    G1 --- SH
    G2 --- SH
    G3 --- SH
  end
  subgraph Server["Game host process"]
    GW["Gateway: route table, request filters, body limit,<br/>per-IP cap, /healthz, process guard"]
    KIT["Server kit: registry + global cap, rate limiter,<br/>heartbeat, version handshake, metrics"]
    S1["tet relay<br/>(client-authoritative)"]
    S2["Tillwick room<br/>(server-authoritative, Colyseus)"]
    S3["game 3 adapter<br/>(its own model)"]
    GW --> S1 & S2 & S3
    S1 --- KIT
    S2 --- KIT
    S3 --- KIT
  end
  FB[("Firestore: worlds, leases")]
  G1 & G2 & G3 -- "wss /<game>" --> GW
  S2 --> FB
  REL["One release button:<br/>page deploy + server deploy hook"] -.-> Client
  REL -.-> Server
```

| Concern | Generic | Per game |
|---|---|---|
| Routing, limits, health, crash safety | gateway + kit | caps and timeouts as config |
| Rooms by code | registry | room logic |
| Networking model | none imposed | relay, authoritative state, or lockstep |
| Persistence | save-write loop with dirty check and lease | document shape, migrations |
| Client shell | storage, input wiring, Pixi mount | engine, HUD, look (the "share nothing visual" rule stays) |
| Verification | harness layers in 05 section 5.6 | scripted player, state hash |

Scale path, each step taken only when `/healthz` crosses a trigger in 07 section 7.2:

1. Today: one free instance, all games.
2. One paid instance (no sleep, more CPU): removes the cold start and the first CPU ceiling with no code change.
3. One service per game: failure isolation; the gateway's route table points at hosts instead of local ports.
4. Several instances of one game: Colyseus presence and driver on a shared store, room-aware routing, and `worldOpen` across instances. The Firestore lease already protects saved worlds. tet needs only a shared registry or sticky routing by room code.

## 8.2 Development workflow

```mermaid
flowchart LR
  subgraph Context
    A0["CLAUDE.md (4k tokens): rules"]
    A1["specs/INDEX.md: section map"]
    A2["Directory notes"]
    A3["specs/decisions.md"]
    A4["Skills: 16, by task class"]
  end
  subgraph Work
    M["Main session: plan, sign-off"]
    L["Lane agents: one path set each"]
    R["Read-only review (opus)"]
  end
  subgraph Gates
    V["verify --changed (script)"]
    CI["PR checks (CI)"]
    RC["Release check (manual)"]
  end
  subgraph Observe
    TR["Transcripts"]
    MJ["metrics/runs.jsonl"]
    DB["Static dashboard"]
    HZ["/healthz + uptime ping"]
  end
  A0 --> M & L
  A1 & A2 & A3 & A4 -. "on demand" .-> M & L
  M -->|"task package"| L
  L -->|"handoff + metrics line"| M
  L --> V --> CI --> R --> RC
  TR --> MJ --> DB
  V --> MJ
  HZ --> DB
```

| Today | Target |
|---|---|
| One 41 kB instruction file, log included | 16 kB of rules; log, index and directory notes on demand |
| 37 skills, none available in the cloud | 16 skills, tracked so every session has them |
| Agents run and report checks | A script selects and runs; CI is the gate |
| Playtests need Edge and their own servers | Any Chromium; one harness; fault layer |
| Cost and time unrecorded | One metrics line per thread; static dashboard; before-and-after for each change |
| Server restarts on every merge; page by hand | One manual button releases both |
| Process dies on one bad request | Filtered at the gateway; faults cost one room |

## 8.3 What stays exactly as it is

- Pure, deterministic engines with frozen types and replay tests.
- ESLint-enforced import boundaries and "the games never import each other".
- Spec-first work with acceptance criteria, contract-then-lanes parallelism, one writer per directory.
- Explicit model per agent, one level of delegation.
- The manual page deploy.
- Two networking models side by side.
