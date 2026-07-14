# MVP Build Spec — "The Grid for AI Compute"

_Engineering spec for the 3-week YC-application MVP. Synthesized from three independent Opus design passes (pragmatist / VC-impact / systems-architect), all of which converged on this architecture._

**Working codename:** `grid` (company name TBD — see [YC-APPLICATION-ANSWERS.md](YC-APPLICATION-ANSWERS.md)). Placeholder domains below: `api.grid.dev` (router), `get.grid.dev` (install), `app.grid.dev` (dashboard). Swap when the name + .com are locked.

**Locked decisions (from planning):**
- Router speaks the **OpenAI protocol only**. Demo agent is **Aider or Cline** (OpenAI-compatible). No Anthropic shim in the MVP.
- Everything in the request path is **real**. We stub breadth, polish, and money-movement — never the data plane.

---

## 1. Scope & non-goals

### In scope (must be real and work for a stranger installing off Hacker News)
1. OpenAI-compatible router that classifies each request and routes to **cheap cloud / frontier / local node**.
2. A **provider node** (single Go binary) that registers idle local compute and serves inference over an outbound WebSocket.
3. Live **savings** accounting (buyer) + **earnings** accounting (provider node).
4. A **dashboard** showing both, live, plus a request feed and node status.
5. **Dead-simple install** for both sides (one env change / one curl command).
6. A filmable **end-to-end demo** proving routing + feed-in is one system.

### Explicit non-goals (stub honestly, label "roadmap" on camera)
- TEEs / GPU attestation (privacy is policy + no-persistence + own-node routing for now).
- Real payouts (Stripe Connect) — earnings accrue as **real numbers**, no money moves.
- Anthropic / other protocol translation.
- Marketplace price discovery / auctions (fixed posted rates + greedy matching).
- Multi-region, autoscaling, org RBAC, billing/invoicing, embeddings/vision endpoints.
- Trained routing model beyond a small classifier; general eval harness beyond the sampled judge.
- Windows provider node (macOS + Linux first; Windows only if Week 3 has slack).

---

## 2. System architecture

```
   Coding agent (Aider / Cline)
        │  OpenAI /v1/chat/completions  (base_url override)
        ▼
   ┌──────────────────────────────────────────────┐
   │  ROUTER / CONTROL PLANE  (FastAPI, Fly.io)     │
   │   • API-key auth                               │
   │   • classify → {difficulty, task_class}        │
   │   • policy → pick cheapest eligible source     │
   │   • dispatch + stream (SSE passthrough)        │
   │   • ledger write (savings + earnings)          │
   │   • WS registry (holds node sockets)           │
   │   • verifier queue (async sampled judge)       │
   └───┬──────────────┬───────────────┬─────────────┘
   cheap│         frontier│        local│ (outbound WSS, node-initiated)
       ▼               ▼               ▼
  OpenRouter/Groq   OpenRouter   ┌─────────────────────┐
  (cheap models)    (frontier)   │ PROVIDER NODE (Go)  │
                                 │  ollama + qwen2.5-  │
                                 │  coder:7b / llama3.1│
                                 └─────────────────────┘

   Postgres (Neon)  ← accounts, api_keys, nodes, request_ledger, trust_scores
   Next.js dashboard (Vercel)  ← SSE / 2s-poll ← control plane
```

**Single-request flow:** agent → auth → classify (`<5ms`, cached by prompt hash) → policy picks cheapest healthy source whose tier ≥ difficulty and eligibility matches → dispatch (httpx to cloud, or job frame down the node's open WS) → **stream tokens back verbatim** → on `done`, write ledger row (actual cost, counterfactual all-frontier cost, savings, node earnings if local) → **async**, sample ~15% into the verifier.

**Degradation direction is always "correct but not cheap," never "broken":** any downstream error (node dies mid-stream, model 500s, no node available in ~300ms) → transparent fallback to cloud/frontier. The agent never sees a failure.

---

## 3. Tech stack (locked)

| Layer | Choice | Notes |
|---|---|---|
| Router / control plane | **Python 3.12 + FastAPI + httpx + uvicorn** | async SSE, `tiktoken`, provider SDKs native |
| Host (router) | **Fly.io**, region `iad` | WebSocket-friendly, one `fly deploy` |
| DB | **Postgres (Neon)** | single source of truth; ledger + registry mirror |
| Live registry / job routing | in-process dict + Postgres mirror (add Redis only if load demands) | keep it a monolith for Week 1–2 |
| Cloud models | **OpenRouter** (one key: cheap + frontier). Optional **Groq/Together** for a dramatic cheap-latency win on camera | avoid N provider adapters |
| Local inference | **Ollama** (`qwen2.5-coder:7b`, `llama3.1:8b`) | OpenAI-compatible local API, self-pulls models |
| Provider node | **Go**, single static binary | zero runtime deps = survives stranger machines |
| Dashboard + site | **Next.js on Vercel**, live via **SSE (2s-poll fallback)** | one repo |
| Auth | magic-link (Supabase Auth or Clerk) + API keys `grid_sk_live_…` | minimal |

---

## 4. Data model (Postgres)

```sql
accounts        (id, email, created_at, default_frontier_model, sensitivity_policy)
api_keys        (id, account_id, key_hash, label, created_at, revoked_at)
nodes           (id, account_id, name, claim_code, status,          -- online|offline
                 models jsonb, vram_mb, tokens_per_sec, last_heartbeat_at, created_at)
request_ledger  (id, ts, account_id, api_key_id, task_class, difficulty,
                 route,                      -- cheap|frontier|local
                 model, node_id,
                 input_tokens, output_tokens, latency_ms,
                 realized_cost_usd,          -- what we paid / node payout
                 counterfactual_frontier_usd,-- all-frontier baseline for THIS request
                 savings_usd,                -- counterfactual - realized
                 node_payout_usd,            -- for local route
                 verified,                   -- bool|null (sampled)
                 trust_at_decision)
trust_scores    (model, task_class, difficulty_bucket,
                 alpha, beta,                -- Beta(successes+1, failures+1)
                 updated_at)                 -- PRIMARY KEY (model, task_class, difficulty_bucket)
price_table     (model, usd_per_1m_input, usd_per_1m_output, version)
```

Money numbers are **derived views** over `request_ledger` computed from real token counts + versioned `price_table`. A nightly job can recompute the whole dashboard if a price changes — no drift.

---

## 5. Router API contract

Implement **only**:
- `POST /v1/chat/completions` — streaming (SSE) + non-streaming. Byte-for-byte OpenAI-compatible response shape.
- `GET /v1/models` — advertise the virtual model ids we expose (e.g. `grid-auto`).
- `GET /health`.

Auth: `Authorization: Bearer grid_sk_live_…`. The client sends `model: "grid-auto"` (or any model — we override with routing). The response `model` field reports the source actually used so it's honest and debuggable.

**Never implement** embeddings/images/assistants in the MVP.

---

## 6. Routing decision engine

**Principle: never spend more deciding than you save.** No frontier LLM calls to classify.

### Stage 0 — hard constraints (deterministic, ~0ms)
- **`tools` / `function_call` present → frontier. NEVER local.** _(Highest-value scoping rule: 7B local models mangle tool-calls, and coding agents lean on them. This is what stops the demo breaking live.)_
- `response_format: json_schema` → bias frontier or a tool-capable cheap model.
- context length > cheap model window → eliminate that model.
- per-key policy (e.g. "never send code to local") → honor.
- vision / `n>1` → filter to capable backends.

### Stage 1 — cheap difficulty score (~2–5ms, cached by `sha256(prompt)`)
Heuristic first: token count, code-fence presence, system-prompt markers, "refactor/prove/debug across files" cues, task-class tag (chat / code-gen / code-edit / summarization / extraction / agent-step). Only when **ambiguous**, one tiny-model call (`llama-3.1-8b`, ~$0.00002) returning strict JSON `{difficulty 0-100, task_class, local_ok}`.

### Stage 2 — arbitration (difficulty × trust × price)
Config-driven YAML with sane per-account defaults:
```yaml
tiers:
  cheap:    [openrouter/llama-3.1-8b, local/qwen2.5-coder-7b]
  mid:      [openrouter/gpt-4o-mini, openrouter/claude-haiku]
  frontier: [openrouter/claude-sonnet, openrouter/gpt-4o]
route:
  difficulty < 30 : cheap      # prefer local if local_ok & node online & trust >= bar
  30..70          : mid
  difficulty > 70 : frontier
  tools_present   : frontier    # pass-through, never local
```
Within a tier, pick the cheapest **healthy** source; prefer **local** when eligible (marginal cost ~$0). Gate on the **lower confidence bound** of `trust_scores` (conservative until proven). On error/timeout → fail over down the list, then up a tier. Store a human-readable **`reason`** per decision ("short extraction, cheap-model trust 0.94 → local node #3") — shown on the dashboard, used for the demo's credibility.

---

## 7. Verification / "provably good enough" (the moat seed)

Real but sampled. Three tiers by cost:
1. **Deterministic checks (live path, free):** JSON parses against schema? code parses (tree-sitter)? tool-args valid? non-degenerate (no repetition loop)? **Validate-then-fallback:** for structured tasks, if the cheap output fails, transparently retry frontier *before responding* — the customer never sees a bad answer.
2. **Sampled frontier-judge (async, the core):** ~15% of cheap/local responses (higher early) → frontier grader with a rubric ("correct, complete, safe for this task? 0–1; would frontier have done materially better?"). Updates `trust_scores` (Beta α/β) for `(model, task_class, difficulty_bucket)`.
3. **Consensus (cheap-ish, optional):** run cheap twice / two cheap models, check agreement as a confidence proxy.

**The asset:** the `trust_scores` table is the seed of the data moat — "what's provably good enough, proven on real traffic," compounding per request. Demo it filling in live. **Do not** build a general eval harness in 3 weeks.

---

## 8. Provider node protocol (the "just works" trick)

**Connectivity solved by construction:** the node opens a **persistent outbound WSS** to `wss://api.grid.dev/node`. Outbound 443 works behind virtually every home/corporate NAT with zero config. **No inbound ports, no STUN/TURN, no hole-punching.** This is the single highest-leverage decision in the whole build.

### Lifecycle
1. `curl -fsSL https://get.grid.dev/node | sh` → installs Ollama if absent, pulls models, drops `grid-node` binary, prints a **claim code**, opens `app.grid.dev/claim?code=XXXX`.
2. User signs in, clicks "Claim this node" → node bound to account.
3. Node opens WSS, benchmarks (generate 200 tokens, measure tok/s), advertises `{models, vram_mb, tokens_per_sec, max_context}`, heartbeats every 15s.
4. Router pushes a job down the socket; node runs Ollama; streams tokens back up; router relays to the waiting agent.

### Frame format (length-prefixed JSON control + token chunks)
```
→ node   {type:"job",  job_id, model, messages, params}
← router {type:"delta", job_id, content}
← router {type:"done",  job_id, usage:{input_tokens, output_tokens}}
← router {type:"error", job_id, message}
  both   {type:"ping"} / {type:"pong"}     # 15s heartbeat
```
Multiplex many jobs over one socket via `job_id`. Heartbeat drop → mark offline within ~5s → stop dispatching → traffic fails over to cloud.

---

## 9. Provider node security (pragmatic 2026 model — stated honestly)

- **Outbound-only, TLS.** Node is a client, never a server. Nothing can reach into the operator's machine.
- **Inference only — no arbitrary code execution.** Jobs are prompts → tokens against models from **our signed catalog** (pulled by digest we specify). Installing `grid` cannot run attacker code on your box. **Lead with this** for the provider.
- **Container sandbox** (Docker/Podman): egress firewalled to *only* the controller endpoint, read-only root FS, dropped caps, memory/CPU cgroup cap, per-job tmpfs wiped after.
- **Data-privacy is scoped, not faked.** Default: route local **only to the customer's own registered nodes** (self-hosting — zero trust issue, and the real first use case). Cross-tenant traffic to strangers' nodes = **opted-in non-sensitive only** (for the public demo). Sensitive traffic → cloud/frontier. On camera: _"same-org local today; attested enclaves unlock stranger-to-stranger — that's the roadmap."_ Never claim a TEE you don't have.
- **Metering trust:** the **controller counts tokens independently** from the streamed output. Never trust the node's self-report for money.
- **Bad-node defense:** the sampled judge tanks a garbage node's trust score → it gets demoted/quarantined. Same machinery as the moat.

---

## 10. Metering & savings math

- Customer declares `default_frontier_model` at signup (e.g. `claude-sonnet`).
- Per request: `counterfactual_frontier_usd = tokens × price(default_frontier)`, `realized_cost_usd = tokens × price(actual_source)` (local ≈ $0 marginal), `savings_usd = counterfactual − realized`.
- `node_payout_usd = controller-counted output_tokens × node_rate` (posted $/1M below cheap-cloud price, above the node's electricity cost). Accrues to a per-node earnings balance. **No real payout rail** — the number is real, the money doesn't move yet.
- Matching = greedy: eligible nodes (model resident, VRAM free, trust ≥ bar) ranked by (idle first, highest tok/s, lowest recent latency). ~300ms budget then fall to cloud.

---

## 11. Website + dashboard

**Marketing site (`grid.dev`):** landing (50-char thesis, the two-counter hero animation, "Cut your AI bill" + "Sell your idle GPU" CTAs), docs/quickstart (copy-paste snippets both sides), manifesto (recycled from the application). A **live global counter** (total savings, requests routed, tokens fed back) reading off the real ledger = credibility anchor for an HN post.

**App (`app.grid.dev`, auth-gated):**
- **Overview / hero:** two big live numbers side by side — **$ saved** and **$ paid to node owners** (these two on one screen *are* the integrated thesis). Donut of route split (cheap / frontier / **local**).
- **Live request feed:** ts, task snippet, route tag (color), model, node, tokens, cost, saved, latency, quality ✓, **reason string**.
- **Savings over time** line chart + all-frontier counterfactual bar.
- **Grid view:** animated node dots + live job pulses (eye-candy that sells the thesis in one glance — worth one day).
- **Trust panel:** per-task-class cheap/local trust climbing over time (visualizes the moat).
- **My Nodes (provider):** status, model, VRAM, tok/s, requests served, **live earnings ticker**, utilization sparkline. _"Your idle 4090 earned $3.42 today serving 1.2M tokens."_
- **Settings:** API keys, `default_frontier_model`, sensitivity policy.

Invest a full day in **one beautiful hero graphic** (demand → 3 supply lanes → saved + earned). It's the screenshot for the app, the deck, and the HN post.

---

## 12. Install / onboarding

### Buyer (60 seconds — no SDK)
```bash
export OPENAI_BASE_URL=https://api.grid.dev/v1
export OPENAI_API_KEY=grid_sk_live_xxx
```
- **Aider:** `aider --openai-api-base https://api.grid.dev/v1 --openai-api-key grid_sk_live_xxx`
- **Cline/Roo (VS Code):** set "OpenAI Compatible" base URL + key.
- **Agent-onboards-itself shortcut** (delightful HN moment): a copy-paste prompt — _"Set my OpenAI base_url to https://api.grid.dev/v1 and key to grid_sk_live_xxx in this project's config, then run the tests to confirm it still works."_

### Provider (one line — must survive HN)
```bash
curl -fsSL https://get.grid.dev/node | sh
```
```
✓ Ollama detected (or: installing Ollama…)
✓ Pulling qwen2.5-coder:7b … done
✓ grid node installed.
→ Claim this node: https://app.grid.dev/claim?code=GRID-7QF2  (opening browser…)
Waiting for claim… ✓ Claimed as "simon-macbook"
● Online — serving the grid. Earnings will appear in your dashboard.
```
**"Just works" non-negotiables:** static Go binary (no runtime deps), idempotent/re-runnable, background model pull (heartbeat immediately), no root beyond install dir, works behind NAT (guaranteed by outbound WSS), **QA'd on fresh macOS + Ubuntu VMs before any public link.** Fallback: Docker one-liner.

---

## 13. Three-week task breakdown

### Week 1 — Router spine, cloud-only, dogfooded
- [ ] FastAPI `POST /v1/chat/completions` streaming + non-streaming, API-key auth — **REAL**
- [ ] OpenRouter integration (cheap + frontier)
- [ ] Classifier: Stage 0 heuristics + Stage 1 tiny-model (cached), YAML policy, tier failover
- [ ] `price_table`, `request_ledger`, savings math
- [ ] Minimal dashboard: live request feed + savings number (SSE)
- [ ] **Day 4: point your own coding agent at it; start accumulating the traction number**
- **Gate:** Aider completes a real multi-step task through the router; savings shown and rising.

### Week 2 — The grid (local provider node)
- [ ] `grid-node` Go binary: outbound WSS, Ollama client, token streaming, benchmark, heartbeat — **REAL**
- [ ] Control-plane WS registry + job dispatch + local-eligibility rules + failover-to-cloud
- [ ] Provider dashboard + earnings ledger + grid visual
- [ ] Shell installer + claim flow
- [ ] Verifier: deterministic checks (live validate-then-fallback) + sampled judge + `trust_scores` gating
- [ ] Container sandbox + egress lockdown + node auth (JWT) + controller-side token counting
- **Gate:** your agent's traffic served partly by a second physical machine; kill/restart failover is seamless.

### Week 3 — Harden for strangers + film
- [ ] Installer robustness on clean macOS + Ubuntu VMs (budget real time — this is where "works off HN" is won)
- [ ] Landing page + hero graphic + docs + magic-link auth
- [ ] Dashboard/grid polish, SSE→2s-poll fallback, rate limits, kill-switch, load test
- [ ] Lock the traction number; onboard 2–3 design partners; optional HN node-count launch
- [ ] **Rehearse the demo 10×; record a pre-recorded backup take**
- **Gate:** a stranger can run both one-liners and it works; the video is shot; the number is real.

---

## 14. Demo script (the money shot)

One continuous shot. Left: Aider/Cline on a real repo. Right: `app.grid.dev`.
1. **(15s)** Show the one-line config. Ask the agent for a real task ("add pagination + tests"). Requests light up the feed, tagged cheap/frontier, savings counter climbs. _(Router works.)_
2. **(40s — killer moment)** Pick up a **second clean laptop** (cofounder's). Run `curl get.grid.dev/node | sh`. ~60s later a node appears: **"MacBook — ONLINE."** Agent traffic flows to it; its **earnings counter ticks** while the buyer's **savings counter climbs** — two meters on one screen, on hardware that isn't yours.
3. **(20s — prove it's real)** Ctrl-C the node → traffic **fails over to cloud instantly**, agent never stutters → restart → it rejoins.
4. **(10s)** _"A router gets us in front of the traffic. The grid is where idle hardware sells it back. That laptop just earned money serving a coding agent it's never met. Same system. That's the grid for compute."_

**The single frame that sells it:** two counters — $ saved and $ earned — moving simultaneously on stranger-installed hardware. No competitor can film this; each owns only one half.

---

## 15. Traction play (fills the application's `[FILL IN]`)

- **Dogfood from Week 1 Day 4:** route your own team's coding-agent traffic for ~2.5 weeks → _"We cut our own AI bill by X%, and Y% was served by local hardware we already owned, earning $Z back."_ (Expect X in the 40–70% band for agent-heavy traffic — honest and defensible.)
- **2–3 design partners** from your network + the one eng lead who confirms they'd route after read-only proof (the application's stated riskiest premise — validate it live).
- **Optional HN supply signal:** post the provider one-liner, count nodes registered in 48h. _"N strangers plugged in idle hardware in two days"_ = a supply-side signal no competitor can show.

---

## 16. Top risks & mitigations

| Risk | Mitigation |
|---|---|
| Tool-calling agents break on local models | **`tools` present → frontier, never local.** Local serves plain completions only. |
| Node behind NAT unreachable | Outbound WSS, node-initiated. Solved by design. |
| Installer fails on a stranger's machine | Static Go binary, detect-existing-Ollama, pin versions, **test on clean VMs**, Docker fallback. |
| Added latency in hot path | Heuristic fast-path + prompt-hash cache; classify with timeout + default-route on miss; streaming hides model latency. |
| Quality drop breaks agent on camera | Conservative thresholds + guardrail retry-up-a-tier + rehearsed task mix; shadow-mode toggle for skeptics. |
| Privacy Q&A ("my code on a stranger's box") | Inference-only sandbox, no persistence, sensitive→own-nodes-only, TEEs as honest roadmap. |
| Savings number looks cooked | Per-request drill-down, transparent all-frontier baseline, real request rows, honest band not cherry-picked max. |
| "This is just a proxy / Cloudflare AI Gateway" | Never demo routing alone — always show the loop close (stranger's laptop earning). The integrated screenshot is the rebuttal. |
| Demo-day machine/network failure | Reliable hardware, hotspot backup, local control-plane fallback, **pre-recorded backup take**. |

---

## 17. Open decisions (before/while building)

- [ ] Lock the company name + buy the .com (blocks all placeholder domains above).
- [ ] Confirm cloud aggregator: OpenRouter alone, or OpenRouter + Groq/Together for the cheap-latency wow.
- [ ] Confirm the demo repo + task (rehearsed, known to pass on the local model).
- [ ] Decide: do we actually launch the provider node on HN inside the 3 weeks (real node-count traction), or just film? (Higher upside, higher risk.)
- [ ] Pull the real invoice % for the application before submitting.

---

_Source planning: three independent Opus agents (ship-fast pragmatist, VC-impact maximizer, systems architect) + orchestrator synthesis. Thesis docs: [DESIGN-schnapsidee.md](DESIGN-schnapsidee.md), [YC-APPLICATION-ANSWERS.md](YC-APPLICATION-ANSWERS.md)._
