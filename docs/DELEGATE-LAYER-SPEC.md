# DELEGATE (Layer 2) — "The orchestrator shops the grid"

_Design spec for the Layer-2 feature: making the coding-agent's own orchestrator model (Opus in Claude Code / GPT-5 in Codex) cost-aware, so it delegates grunt sub-tasks to the cheapest capable source — cheap cloud, the user's **own idle GPU (free)**, or the grid — while keeping the hard reasoning for itself. Extends [MVP-BUILD-SPEC.md](MVP-BUILD-SPEC.md). Synthesized from three independent Opus passes (protocol architect / model-behavior engineer / VC-impact), which converged._

**Why this feature exists:** Layer 1 (interception) is a smart proxy — a partner's reflex is "Cloudflare ships that next quarter." DELEGATE changes *who decides*: the most expensive, most centralized thing in the AI stack — the frontier model — is caught on camera **voluntarily handing its grunt work to a free laptop and keeping only the thinking.** The frontier model becomes a *customer of the grid*. Anthropic will let Opus delegate to *their* Haiku; it will **never** let Opus delegate to your local Qwen or a neighbor's node. Only a neutral layer can. That's "neutrality is structural" (application Q5) turned into a live demo a lab literally cannot build.

---

## 1. The core principle (non-negotiable)

Every delegation has two decisions, and they live in different places:

| Decision | Who decides | Why |
|---|---|---|
| **WHETHER** to delegate, and **WHAT** the sub-task is | **The orchestrator model** | Semantic judgment — "is this self-contained and routine?" Only the model holding the context can call it. |
| **WHERE** it runs (local GPU / cheap cloud / frontier) | **Our router** (the Layer-1 core) | Economic + capability matching — deterministic, cheap, reliable. |

**The model never sees a price.** It expresses a *capability need* (`needs: {reasoning: low, tools: false}`); the router maps need → cheapest capable backend. Letting the model price-shop causes two pathologies: it anchors on model names it knows (ignoring your grid) and it burns premium orchestrator tokens reasoning about pennies. Strip the choice.

Implemented literally by **`skip_classify`**: the model's `needs` tags *are* the semantic classification the Layer-1 router would otherwise compute, so for delegated calls the router skips Stage-1 classification and goes straight from Stage-0 (hard constraints) to Stage-2 (arbitration). The model did the semantic half; the router does the economic half.

---

## 2. Two delivery mechanisms

Both reuse the same Layer-1 router core. Ship both; they aren't equals.

| | **A. MCP `delegate` tool** | **B. Native `grid-worker` subagents** |
|---|---|---|
| Host | Any MCP agent (Codex, Cursor, Claude Code, Aider) | Claude Code (primary), via `.claude/agents/*.md` |
| How it routes | A local sidecar (`grid-delegate --mcp`) calls our OpenAI router | Subagent's `model:` resolves through our router |
| Needs Anthropic shim? | **No** — sidecar speaks OpenAI to the router | **Yes** — subagent model calls go through `ANTHROPIC_BASE_URL` → `/v1/messages` |
| Who runs the sub-task's tools | The sidecar, locally (allow-listed) | **Claude Code itself, locally** (native Read/Edit/Bash) |
| Delegation feels like | An explicit tool call | The orchestrator *spontaneously spawning a subagent* — better demo |
| Role | **Portable floor** — works everywhere, smallest build | **Claude Code power-path + demo star** |

**Recommendation:** MCP tool first (Week 1, no shim, proves the loop end-to-end and portably). Native subagents second (Week 2) for the superior "Opus spontaneously delegates" money shot. Path B's big advantage: Claude Code executes the subagent's *tools* locally and correctly; we serve only the cheap *brain*. Cleanest possible "delegate to your own GPU" story.

---

## 3. Protocol reconciliation (revises the original locked decision)

The original [MVP-BUILD-SPEC.md](MVP-BUILD-SPEC.md) locked "OpenAI protocol only, no Anthropic shim, demo with Aider/Cline." **DELEGATE revises this**, narrowly and deliberately:

- **Add one thin `POST /v1/messages` (Anthropic Messages) adapter** to the router. It does **not** duplicate routing — it translates Anthropic ↔ canonical at the edges and calls the same `classify → policy → dispatch → stream → ledger` core. ~1 module + an SSE-event translator. This is the price of native Claude Code subagents (Path B), and it's cheap.
- Once Claude Code is pointed at us via `ANTHROPIC_BASE_URL`, **all** its calls arrive (there's one base URL, no per-subagent endpoint). We **pass the orchestrator (Opus) turns straight through to Anthropic** (`route: frontier passthrough` — keep the brain real and expensive) and **only cheapen the subagent turns** (identified by the `grid-*` subagent model id / `CLAUDE_CODE_SUBAGENT_MODEL`). "Keep Opus real frontier" is achieved by passthrough, not by avoiding the shim.
- The **MCP path (A) needs no shim at all**, so it remains the smallest way to demo Claude Code if the shim slips.

Demo star is now **Claude Code**, not Aider/Cline (Aider stays a Layer-1 fallback demo).

---

## 4. What the model is told (capability menu, not prices)

Behavior is installed on three consistent surfaces. Copy below is shippable.

### 4a. CLAUDE.md / system-append — the objective function
```markdown
## Cost-aware delegation (grid)

You have workers available for routine sub-tasks. Delegating routine work keeps
you focused on the hard reasoning and is dramatically cheaper — a worker may run
on the user's own idle hardware at no marginal cost.

Delegate a sub-task to a worker when ALL THREE hold:
  1. Self-contained — fully specified by what you put in the prompt; the worker
     needs no context you're holding in your head.
  2. Verifiable — you can confirm the result is correct in a few seconds.
  3. Off the critical path — a wrong answer would be caught by your check, not
     silently trusted.

Good to delegate: summarizing files/diffs/logs, extracting symbols or call sites,
mechanical reformatting, docstrings/boilerplate from a clear spec, first-draft
tests for a single given function, reading a batch of files into a digest,
triage/classification.

Keep for yourself: cross-file reasoning, architecture and interface decisions,
the final edit that lands in the user's files, anything needing tools or
multi-step loops, security-sensitive logic, and any task you can't state without
pasting your working context.

How to delegate: use the `delegate` tool (or spawn a grid-worker subagent).
Describe the task fully and state what it needs: reasoning level (low/medium/high)
and whether tools are required. Do NOT choose which model or machine runs it — the
grid routes it to the cheapest capable source automatically. Your job is to decide
WHAT to delegate; routing is handled for you.

Always sanity-check a worker's result before you rely on it. If it looks wrong,
incomplete, or off — discard it and do the task yourself. When in doubt about
whether something is safe to delegate, keep it. Never delegate the reasoning;
delegate the grunt work.
```
Every clause is deliberate: **"keeps you focused"** frames delegation as serving the model's own goal (compliance is far higher than "be cheap," which the model reads as "be worse"); **"own idle hardware, no marginal cost"** defuses the trained "cheaper = worse" instinct; **ALL THREE** is a conjunction, not a menu; **"do NOT choose which model"** is the load-bearing anti-price-shop block; **"when in doubt, keep it"** + **"always sanity-check"** are the two reliability rails, placed last for recency.

### 4b. Native subagents — ship task-shaped, not one generic worker
The orchestrator invokes subagents by **retrieving against their `description`**. Named, task-shaped agents encode the taxonomy into the tool surface so the model doesn't re-derive eligibility each time. Ship ~5: `grid-summarize`, `grid-extract`, `grid-boilerplate`, `grid-testdraft`, `grid-callsites`.
```markdown
---
name: grid-summarize
description: >
  Use for condensing self-contained material into a digest: summarizing a file,
  a diff, a log dump, an error trace, search results, or docs. Invoke when you
  need the gist of something bulky but the summarization needs no cross-file
  reasoning. Give it the full material in the prompt. Review the digest before
  relying on it. Do NOT use for tasks needing tools or judgment across sources.
model: grid-auto        # virtual model id → router picks the backend
tools: Read
---
You are a focused summarization worker. Read the provided material and return a
tight, faithful digest. Do not speculate beyond the text. If the material is
insufficient, say so plainly rather than guessing.
```
`model: grid-auto` = our virtual id → router selects backend (satisfies §1). The worker's "say so plainly rather than guessing" line is high-leverage: a weak model that **abstains** when under-contextualized is safe; one that guesses is a landmine.

### 4c. MCP `delegate` tool schema (portable path)
```json
{
  "name": "delegate",
  "description": "Delegate a self-contained, routine sub-task to a worker so you can stay focused on hard reasoning. The grid routes it to the cheapest capable source — a fast cheap model or the user's own idle hardware — so you never choose a model or worry about cost. Delegate ONLY when the task is (1) fully specified by your prompt, (2) verifiable in seconds, and (3) off the critical reasoning path. Ideal for: summarizing files/diffs/logs, extracting symbols/call sites, mechanical reformatting, boilerplate/docstrings from a clear spec, first-draft tests for a single provided function, reading a batch of files into a digest, triage/classification. Do NOT delegate cross-file reasoning, architecture decisions, the final edit that lands in the user's files, tool-heavy work, or anything you can't fully specify without pasting your working context. Always review the result before relying on it; when in doubt, do it yourself.",
  "input_schema": {
    "type": "object",
    "required": ["task", "context", "needs"],
    "properties": {
      "task":    {"type": "string", "description": "Complete, self-contained instruction. The worker cannot see your conversation or files."},
      "context": {"type": "string", "description": "All material to operate on (file contents, diff, log), pasted in full."},
      "needs": {
        "type": "object",
        "required": ["reasoning", "tools"],
        "properties": {
          "reasoning": {"type": "string", "enum": ["low","medium","high"], "description": "Most delegatable work is 'low'. 'high' is always kept on frontier."},
          "tools":     {"type": "boolean", "description": "If true, will NOT go to a local model."},
          "format":    {"type": "string", "description": "Optional expected output shape, e.g. 'JSON list of {file,line}', so the result can be auto-validated."}
        }
      },
      "quality":   {"type": "string", "enum": ["draft","standard","high"], "default": "standard"},
      "sensitive": {"type": "boolean", "default": false, "description": "If true, never leaves the user's own machines (own-node local or no-retention frontier; never a stranger node)."}
    }
  }
}
```
No `model`, no `tier`, no `price`, no `provider`. `needs` expresses capability; the router resolves placement. `context` mandatory → combats the #1 quality killer (context loss across the boundary).

---

## 5. Eligibility taxonomy — the 3 tests

Give the model a sharp principle + exemplars, not a 40-row table (it won't hold a table mid-task).

**Delegate only when all three hold: (1) self-contained · (2) verifiable · (3) off the critical path.**

**GREEN (delegate — the grunt):** summarize/condense (file, diff, log, error dump, docs); extract/locate (call sites, exported symbols, signatures, grep-and-report); mechanical transforms (reformat, rename in a pasted block, JSON↔YAML, docstrings, type hints); boilerplate from a clear spec; first-draft unit tests for a single provided function; batch file reads → structured digest; classification/triage.

**RED (keep, or route to tool-capable frontier — never local):** cross-file / whole-repo reasoning; architecture & interface decisions; **the final edit that lands in the user's files** (delegates draft; the orchestrator owns the commit — this single rule prevents the worst on-camera outcome); anything tool-heavy or agentic (`tools:true` → Stage-0 law: never local); debugging that needs the live mental model; security-sensitive/destructive reasoning; anything you can't state without pasting half your context.

**Gray-zone heuristic handed to the model:** *"If describing the sub-task to a contractor would take longer than doing it, don't delegate. If you'd have to trust their answer without checking, don't delegate. When unsure, keep it."*

---

## 6. Lifecycle, translation, and reuse of the Layer-1 core

**Path B (Claude Code subagent — model routed, tools local):**
```
1. Opus hits a grunt step → invokes grid-summarize with a full prompt.
2. Claude Code runs the subagent; its model = "grid-auto".
3. CC → POST {ANTHROPIC_BASE_URL}/v1/messages { model:"grid-auto", system, messages, tools, stream }
4. ROUTER /v1/messages adapter → canonical. Stage-0: tools present + delegate-lane
   → tool-capable cheap/mid (never a 7B); tool-free turns → local 7B eligible.
   Stage-1 SKIPPED. Stage-2: cheapest healthy source clearing the trust bar.
5. Dispatch (httpx cloud, or job frame down a node WS) → stream tokens.
6. Adapter translates source SSE → Anthropic SSE back to CC.
7. If the turn is a tool_use, CC EXECUTES THE TOOL LOCALLY (reads/edits the user's
   files), appends tool_result, loops to 3. The agentic loop is entirely client-side;
   we only ever serve model turns.
8. Subagent emits `RESULT:` → CC returns it to Opus. Opus spent ~0 premium tokens on grunt.
9. Router writes one ledger row per model turn (savings; node payout if local).
```

**Path A (MCP delegate):** orchestrator calls `delegate(...)` → sidecar → `POST /v1/delegate` (thin superset of chat/completions with `_hints:{task_class, skip_classify:true}`) → core routes → stream → sidecar wraps `{status:"ok", result, grid:{route, node_id, verified, ...}}` → returned to orchestrator. A delegated sub-task that itself needs tools runs a **bounded local tool-loop in the sidecar** (allow-listed, hard cap ~6 turns/60s), each turn a separate router call; **the loop lives in the sidecar, never the router** (router stays stateless single-turn).

**Tool-call translation — one canonical representation, one locus.** Adapters at the edges only: `anthropic.py`, `openai.py` (Ollama is OpenAI-shaped → reuses it), `canonical.py`. Never translate tool formats in two places — this is the biggest correctness win. Key mappings: Anthropic `tool_use{id,name,input(obj)}` ↔ OpenAI `tool_calls[]{id,function.name,function.arguments(JSON string)}`; Anthropic `tool_result{tool_use_id}` ↔ OpenAI `role:tool,tool_call_id`. SSE: internal stream → Anthropic `message_start / content_block_start / (text|input_json)_delta / content_block_stop / message_delta / message_stop`; usage from **our own token count**, never the source's self-report.

**Reuse:** Layer 2 adds only three thin things — the `/v1/messages` adapter, the `/v1/delegate` endpoint (~40 lines: parse hints → build canonical → `core.route()` → wrap), and the `grid-delegate` MCP sidecar. The one routing-behavior delta is the **delegate lane**: Stage-0's "tools → frontier, never local" relaxes to "tools → cheapest *tool-capable* source" (the orchestrator already asserted this is grunt work); tool-free stays local-first.
```yaml
lanes:
  delegate:
    skip_classify: true
    tools_present: tool_capable_cheap   # not "frontier"
    prefer: local                       # marginal ~$0 on own node
    quality_floor: { draft: 0.0, standard: "trust_lcb>=0.85", high: "trust_lcb>=0.95 or frontier" }
```

---

## 7. Verify-before-trust (reuses the moat machinery)

Three layered checks at the delegation boundary — no single check trusted alone:
1. **Deterministic, live, free, blocking.** If `needs.format` declared: does output parse to shape? Test-drafts: does code tree-sit? Extraction: are cited file/line refs real? **Validate-then-fallback:** on failure, the router silently retries frontier *before returning* — the orchestrator often never learns a cheap attempt was made.
2. **Orchestrator sanity-check, prompted, semantic.** The objective function tells Opus to glance at the result and discard if off (framed as *free and expected*, so it actually does it). Catches "valid but wrong" a parser can't.
3. **Sampled frontier-judge, async (~15%, higher early).** Delegation rubric → updates `trust_scores` keyed by `(model, task_class, difficulty_bucket)` — **the same table the router gates placement on.** So delegation quality auto-tunes future placement: if `qwen2.5-coder:7b` grades poorly on `testdraft`, the LCB gate stops sending test-drafts local. **Delegation and the moat share one machine — build nothing new for QA.**

Plus the architectural safety rail: **never delegate the write.** Delegates produce drafts/digests; every human-visible artifact passes through the frontier model on integration.

---

## 8. Guardrails against the four failure modes
- **Over-delegation (dangerous):** conjunctive "all three" + "when in doubt keep it"; never delegate the write; validate-then-fallback; `reasoning:high` → frontier regardless.
- **Under-delegation (kills the number):** positive framing; task-shaped subagents lower activation energy; empirical A/B of invitation strength; **don't** force it (that's Layer 1's job — Layer 2 is volitional).
- **Tool-heavy → weak local:** hard block inherited from Stage-0 (`tools:true` → never local), stated twice.
- **Context loss:** mandatory `context`; worker instructed to abstain when under-specified; orchestrator sanity-check.

---

## 9. Metrics & the traction number
Log `delegated`, `parent_request_id`, `subtask_class` on the ledger. Watch two on the wall: **Layer-2 savings %** (headline) and **quality-regression rate (< 5%, hard ceiling)**. Also track delegation rate, delegated-token share, local-served share of delegation, fallback rate, escalation rate, and **net savings after verification cost** (must be comfortably positive).

**The un-fakeable YC line, from dogfooding your own Claude Code for ~2.5 weeks:**
> *"On our own coding traffic, the orchestrator delegated 38% of its subtasks; we cut those tokens' cost by 54%, a third served on hardware we already owned — free — with a 3% quality-regression rate, and every regression was caught before it reached the code."*

Layer 1's number says "we found waste." DELEGATE's says "the frontier model itself *chose* to route half its work to free hardware, and our code was fine." The second is a behavioral proof of the whole thesis, measured on the founders' own machines. Bonus artifact: a time-lapse of the real `trust_scores` table filling in for `code-edit` on the local model — the moat compounding.

---

## 10. The demo — "The Delegation Board" + shot list

An **Act 2 appended to the existing grid demo** (~50s). Screen: left = real Claude Code on a real repo (pointed at us); right = `app.grid.dev/delegate`.

**The one screen (vertical supply chain — expensive brain on top, cheap hands below, reads as gravity):**
```
🧠 OPUS · orchestrator · FRONTIER   (keeps reasoning · api design · migration)  12,400 tok · $0.11
        delegates ↓ ↓ ↓   (3 live job wires)
─ THE MENU (router shops this) ───────────────────────────────
  cheap cloud llama-3.1-8b $0.02   ★ YOUR MACBOOK qwen2.5-coder $0.00 IDLE   neighbor node $0.01
                                     ◄── all 3 landed here (trust .93)
THIS TASK  ▐████████████░░░ 81% served LOCAL · FREE
$0.11 spent · $0.94 saved · 1 laptop earned $0.03
✓ tests passed  ✓ callsites compiled  ✓ migration valid
```
Non-negotiables: **Opus tile stays visibly on top, still working** (if Opus disappears the story becomes "you downgraded my model" — the wrong, scary story); the three supply lanes = cheap cloud / your hardware / grid; animated job wires (work in flight); the 81%-local bar + twin saved/earned line; the green ✓ verification row (rebuts "cheap = worse" on this exact task).

**Shot list:** (0) type one chunky real task ("add cursor pagination to `/transactions`, update the 3 call sites, add a migration, write tests"). (1) Opus plans and in its own transcript shows `● I'll handle the migration + API contract myself; ⤷ Delegating: write-tests / update-callsites / generate-migration → subagent`. (2) **Killer frame:** the three delegated calls dock into the free local tile; counters move in one frame — Opus frontier tokens tick slow/expensive, delegated tokens tick fast at **$0.0000**, "81% of this task served locally · free." (3) click a delegated result → real working diff; toggle the decision tooltip: *"Opus tagged this `code-edit`; router → local node (trust 0.93) → $0.00."* (4) the laptop's **earnings** ticker (from Act 1) is still climbing — it's getting paid for the work Opus sent it.

**The single frame to be able to screenshot:** Claude Code's transcript saying `⤷ Delegating → subagent` with a green `served by: your-macbook (local · $0.00)` tag, beside the board showing Opus feeding free local supply and "81% of this task served locally · free."

**Narrative (15s, non-technical):** *"The smartest, most expensive AI in the room decides which of its own tasks are grunt work — and hands those to a free laptop instead of doing them itself. We're the marketplace it shops."* Analogy: *"A senior surgeon does the incision himself but hands the stitching to a nurse — and we built the hospital where he can hire any nurse in the world by the minute, including the free one next door. The lab that makes the surgeon only lets him hire its own nurses. We let him hire anyone's."*

---

## 11. Three-week build slice (real vs stubbed) — ~5–6 incremental days on top of the MVP

**Week 1 — MCP `delegate` tool + objective function, cloud-only.**
- REAL: `grid-delegate` MCP sidecar (single-shot, no local tool-loop yet); `/v1/delegate` reusing core with `skip_classify`; `needs`→`task_class` map; delegate-lane YAML; `grid` metadata; escalate-on-failure; `delegation_events` logging + deterministic checks + validate-then-fallback; CLAUDE.md + tool-description copy.
- STUB: local backends (cloud cheap only), native subagents, Anthropic shim, the judge.
- **Gate:** during real dogfood coding, Codex *and* Claude Code (via MCP tool) offload summarize/extract/code-gen to a cheap cloud model; savings + non-trivial delegation rate with <5% deterministic-check failure show in the ledger.

**Week 2 — native subagents + Anthropic shim + local backends + tool translation + judge.**
- REAL: `/v1/messages` Anthropic adapter incl. full SSE translation; `grid-auto` virtual model + delegate-lane tool relaxation; the ~5 `.claude/agents/*.md` workers; tool-call translation with a real test matrix; sidecar bounded local tool-loop; local eligibility for `reasoning:low, tools:false` → delegated grunt served by the second machine (the Layer-1 grid node); sampled judge → `trust_scores` gating.
- **Gate:** Opus in Claude Code spontaneously delegates a multi-file mechanical edit; the worker's *model* runs on the local GPU while CC executes edits locally; kill the node mid-delegation → seamless frontier fallback; Opus's own token spend on the grunt step ≈ 0.

**Week 3 — harden, verify, film.**
- REAL: escalation/timeout budgets; `quality:high` → trust gating; deterministic gate + validate-then-fallback on structured outputs; the Delegation Board tab (ledger columns `delegated`, `parent_request_id`, `subtask_class`); sensitive → own-node enforcement; lock the traction number; freeze prompt copy after final A/B.
- **Gate:** a stranger's Claude Code, pointed at us with the subagents installed, delegates real work to their own idle GPU; kill/restart invisible; numbers real and defensible; demo filmed with a backup take.

**Empirical tuning loop (runs through all 3 weeks):** instrument first; dogfood from Week-1 Day-4; weekly-triage the over- and under-delegation tails (most fixes are exemplar edits, not logic); A/B the ~200-token objective function across dogfood sessions; **ratchet, don't leap** — start with summarize+extract, cloud-only; add boilerplate+testdraft in Week 2; add local backends last, once `trust_scores` have data. Never widen eligibility and add a weaker backend in the same week.

---

## 12. Risks & what NOT to build
**Top risks:** (1) **Opus doesn't delegate on the demo task** (spawning is probabilistic) → rehearse the exact repo+prompt 10×, engineer irresistible subagent descriptions, backup take. (2) **Local mangles a subtask on camera** → delegated work is plain mechanical completions + validate-then-fallback; rehearse tasks known to pass local. (3) **Reads as "you downgraded my Opus"** → keep the Opus tile on top still reasoning; the surgeon framing. (4) **"Just subagents with a different env var — Anthropic ships this free"** → lean in: the env var is the *seam*; the neutral marketplace behind it (your GPU + strangers + trust-proofing + payout) is the company, and only a neutral layer can offer the whole grid. (5) **Anthropic SSE fidelity** (strict ordering → a malformed stream hangs the agent) → golden-transcript parity test harness, Day 1 of Week 2. (6) **Two protocols flake live** → route only subagents through us; QA on the demo machine.

**Do NOT over-build:** no custom orchestration model / delegation fine-tune (use the native seam — building your own orchestrator is a months-long trap that *weakens* the "built on native seams" credibility); no learned should-delegate classifier (prompt + taxonomy suffices); no delegation-specific eval harness (reuse judge + `trust_scores`); no auto-decomposition planner (the model already decomposes well); no per-delegation price surfaced to the model, ever; no cross-tenant stranger-node delegation in 3 weeks (own-nodes + cloud is the honest story; same roadmap slot as TEEs); no router-side agentic loops (loops are client-side; router is stateless single-turn).

---

## 13. Open decisions
- [ ] Confirm the Anthropic `/v1/messages` shim is in scope for Week 2 (needed for native subagents / the best demo). If time-boxed out, the MCP path still delivers a (slightly less magical) Claude Code demo with zero shim.
- [ ] Pick the rehearsed demo repo + task where delegation fires near-deterministically.
- [ ] Decide the initial delegate-eligible classes for Week 1 (recommend: summarize + extract only).
- [ ] Names: `delegate` tool, `grid-auto`/`grid-delegate` model id, the `grid-*` subagent set.

---

_Source: three independent Opus passes (protocol architect / model-behavior engineer / VC-impact) + orchestrator synthesis. Extends [MVP-BUILD-SPEC.md](MVP-BUILD-SPEC.md); thesis in [DESIGN-schnapsidee.md](DESIGN-schnapsidee.md), [YC-APPLICATION-ANSWERS.md](YC-APPLICATION-ANSWERS.md)._
