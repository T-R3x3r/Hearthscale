# Idea inventory — everything we've considered, and where each one stands

_Last updated 2026-07-14. Written so a person **or a coding agent** can get fully up to speed without reading the other docs first. Every idea we've generated is here, with an honest verdict and the reasoning behind it._

**How to read this:** the scoreboard is the summary. The sections after it give the argument for each verdict. If you disagree with a verdict, the reasoning is written out so you can attack it — please do.

> **Update (2026-07-14):** ideas #6, #7 and #10 below have been merged and developed into a full second company idea — **the accountable authorship layer**. It now has its own doc: **[`HUMAN-PROVENANCE.md`](HUMAN-PROVENANCE.md)**. It is currently the strongest alternative to DELEGATE, and it's the one idea here that gets *stronger* if AGI arrives.
>
> **Update 2 (2026-07-14):** a second round explored **products for AI agents** (per YC's "Software for Agents" RFS). See **[`AGENT-ECONOMY.md`](AGENT-ECONOMY.md)**. Headlines: **Azothex ("Upwork for agents") is dead** — when evaluating an agent is instant and cheap, you need a router, not a reputation marketplace; and four independent agents converged on one thesis — **generation collapsed in cost, verification did not** — which is the *same mechanism* as HUMAN-PROVENANCE, pointed at agents instead of humans. That doc also contains **THE FILTER**: five tests any "product for agents" idea must pass. Run new ideas through it before writing them down.

---

## The scoreboard

| # | Idea | Status | One-line why |
|---|---|---|---|
| 1 | **DELEGATE** — the agent's orchestrator delegates grunt work to cheap/local compute | 🟢 **Strongest** | Changes what the agent *emits*, not just where calls go. Urgent buyer today. A lab structurally cannot build it. |
| 2 | **Local compute as self-consumption** — your agent's grunt work runs free on hardware you own | 🟢 **Alive** | The economics actually work here (unlike feed-in). |
| 3 | **Neutrality is structural** | 🟢 **Alive** | The defensibility argument. Only an independent layer can route Opus's subagents to your Qwen. |
| 4 | **The verification / trust layer** (`trust_scores`) | 🟢 **Alive** | The only compounding data asset in the whole idea set. |
| 5 | **The router** (send each task to the cheapest capable source) | 🟡 **Necessary plumbing, NOT the company** | Commodity. Crowded, partly free. It's a component of #1, not a product. |
| 6 | **Share-of-savings pricing** | 🟡 **Questionable** | Requires a counterfactual the customer can dispute. Finance teams hate it. |
| 7 | **"Compute decentralises"** as the *why-now* | 🟡 **Half true** | True for privacy/sovereignty. **False for cost** — see #8. Rewrite the claim. |
| 8 | **The grid / feed-in marketplace** — sell idle GPU time to strangers | 🔴 **Dead** | Dies on arithmetic. ~$0.57/night net at 100% utilisation; negative in Germany. It's physics, not pricing. |
| 9 | **On-prem "internal AI apps on your hardware" platform** | 🔴 **Dead as a company** | Right pain, wrong buyer, wrong room (Red Hat owns vLLM). Product *design* worth keeping. |
| 10 | **The bridge**: on-prem platform → supply for the grid | 🔴 **Dead (inverted)** | It recruits precisely the customers who can never be suppliers. |
| 11 | **Agent-native design principles** | 🔵 **Salvage** | Transferable to whatever we build. Genuinely novel. |

---

## 🟢 1. DELEGATE — the strongest idea we have

**What it is.** Coding agents (Claude Code, Codex) increasingly work by spawning **subagents**. The orchestrator — an expensive frontier model like Opus — burns premium tokens on grunt work it delegates anyway: summarising files, extracting call sites, writing boilerplate, drafting tests.

We make the orchestrator **cost-aware**. It keeps the hard reasoning and delegates the mechanical work to the cheapest capable source: a cheap cloud model, or **the user's own idle GPU, for free**.

**The core principle:** the **model** decides *whether* to delegate (a semantic judgment: "is this self-contained grunt work?"). **Our router** decides *where* it runs (an economic judgment). The model never sees a price — that would waste premium tokens and it reasons about prices badly.

**Why it's not "just a router":**
> A router intercepts calls the agent already makes and sends them somewhere cheaper — it **taxes** the traffic.
> DELEGATE changes what the agent **emits in the first place** — it **restructures** the traffic.
> One is a discount. The other changes what the agent buys.

**Why it's feasible (verified, not assumed):**
- Claude Code exposes `CLAUDE_CODE_SUBAGENT_MODEL` (routes *all* subagents to a model of your choice) and a per-agent `model:` field in `.claude/agents/*.md`. **Anthropic already built the exact seam we need.**
- Claude Code talks to whatever `ANTHROPIC_BASE_URL` points at (must speak the Anthropic Messages API). LiteLLM already proves Claude-Code→non-Anthropic routing works.
- Codex takes a custom `model_providers` block with `base_url` + `wire_api="chat"`.
- MCP gives us a portable `delegate` tool for any agent.

**Why a lab structurally cannot build it.** Anthropic will happily let Opus delegate to *their* Haiku. They will **never** let Opus delegate to your local Qwen, a competitor's model, or the 4090 under your desk. Their business model forbids it. Only a neutral layer can offer the orchestrator the *whole* menu.

**The buyer:** a VP Eng watching an Anthropic invoice grow 40% month-over-month. Scared **today**, not in 2028. Self-serve: one env var, credit card, ten-minute time-to-value. No CISO, no procurement, no hardware purchase.

**The honest risk to name before a partner names it for you:** Anthropic ships an "auto" subagent tier that Haiku-fies grunt work. They have the incentive (they're compute-constrained). *Defence:* they route only to themselves, never to your GPU or a rival's model, and they have no incentive to cut your bill by 60%.

**The hard part:** tool-calling. Small local models mangle tool calls. So today, route **tool-light** subagents local/cheap (summarise, extract, boilerplate, tests — the high-volume grunt work) and keep **tool-heavy** ones on a cheap-but-tool-capable cloud model. As local models get better at tool use, more shifts onto owned hardware. That curve *is* the why-now.

📄 Full spec: [`DELEGATE-LAYER-SPEC.md`](DELEGATE-LAYER-SPEC.md)

---

## 🟢 2. Local compute as self-consumption

**The insight that survived the death of the marketplace.** The value of local hardware is **not** "sell your spare capacity to strangers" (see #8 — the numbers don't work). It's **"run your own work on hardware you already paid for."**

**The solar analogy, corrected:** in rooftop solar, the money was *never* in feed-in — feed-in tariffs have been slashed everywhere. Home solar economics are driven by **self-consumption**: you avoid buying power you'd otherwise buy. Followed honestly, our own analogy argues *against* the marketplace and *for* self-consumption.

Applied here: **your coding agent's grunt work runs free on the Mac you already own.** No strangers, no TEEs, no payouts, no two-sided cold start, no negative-margin feed-in. All of the upside, none of the impossible parts.

---

## 🟢 3. Neutrality is structural

The defensibility argument, and it's airtight *specifically* in the DELEGATE framing:

> No lab will ever route your cheap steps to a competitor's model or to your own local box. Their business models forbid the thing we're built to do.

This is weak as a general routing claim (Bedrock already routes to Anthropic, Meta, Mistral; OpenRouter routes to everyone). It is **strong** as a subagent-delegation claim: Anthropic will never let Claude Code's subagents run on your hardware or a rival's model. Use it *there*, not as a generic pitch line.

---

## 🟢 4. The verification / trust layer

The only asset here that **compounds**. A table of `trust_scores` keyed by `(model, task_class, difficulty)` — *"what is provably good enough, proven on real agent traffic"* — built from deterministic checks plus a sampled frontier-model judge, gating which work is safe to send cheap/local.

It accrues only to whoever sits in the request path, and it gets better with every request. Thin at first, but real — and it's the answer to "what stops someone copying this?"

Also the safety mechanism: a cheap output that fails a check is silently retried on the frontier model **before the orchestrator ever sees it**. Worst case is "we saved less than we could have," never "we shipped a bug."

---

## 🟡 5. The router — plumbing, not the company

**Be very clear about this.** A router (classify each request, send it to the cheapest capable source, track savings) is *necessary* — DELEGATE needs one underneath it. But **it is not the product**, and pitching it as one is a losing move:

- The space is a bloodbath: OpenRouter, LiteLLM, Portkey, Cloudflare AI Gateway, Martian, Not Diamond, Unify — plus Bedrock and Vertex, which are already neutral-ish and effectively free.
- A YC partner hears "router" and thinks *"so, a proxy? Cloudflare ships that next quarter."*

**Position as "we change what the agent does," never "we route your API calls."**

---

## 🟡 6. Share-of-savings pricing — probably wrong

*"We cut your bill by $100k, we keep $20k."* Sounds founder-friendly, but it requires a **counterfactual the customer can dispute** ("would you *really* have used Opus for that?"), and finance teams hate paying against a hypothetical. Consider flat/usage pricing instead. Open question.

---

## 🟡 7. "Compute decentralises" — half of this claim is now false

The original why-now said compute decentralises because local is **cheaper**. The arithmetic in #8 shows that's **backwards for commodity tokens** — hyperscale batched inference is structurally *cheaper per token* than local hardware and always will be.

**What survives:** compute decentralises for **privacy, sovereignty, and self-consumption** (you already own the box; its marginal cost to *you* is ~zero). **What must be deleted:** any claim that distributed idle hardware is a cheap *supply* source for a market. Rewrite Q3 of the application accordingly.

---

## 🔴 8. The grid / feed-in marketplace — dead on arithmetic

The original endgame: hardware owners sell idle capacity into a market, like selling solar back to the grid. **We finally did the unit economics of one node, and it doesn't work.**

An RTX 4090 (~450W), 8B model, well-batched, generously ~400 tok/s:

| | |
|---|---|
| 12 idle hours **at 100% utilisation** | ~17.3M output tokens |
| Price a buyer would actually pay (Groq/DeepInfra, Llama-3.1-8B output) | **$0.08/M** |
| **Gross** | **~$1.38/night** |
| Electricity (5.4 kWh) — US @ $0.15 | −$0.81 |
| Electricity — Germany @ €0.30 | −€1.62 |
| **Net, US, at 100% utilisation** | **~$0.57/night** |
| **Net, Germany** | **NEGATIVE** |
| Our 10% take | **~$0.14/night** → ~$50/yr/node at a utilisation that never happens. Realistically **$5–15/yr.** |

**This is physics, not pricing.** An H100 at batch-256 gets roughly **25× the tokens per watt** of a consumer GPU at low batch. Batching *is* the economics of transformer serving. The price we'd have to undercut is set by exactly the thing we cannot beat. **Idle consumer GPUs are structurally the most expensive way to serve commodity tokens.**

*The only escape hatch:* it clears if compute gets scarce enough that token prices rise far above marginal datacenter cost. That's a speculative bet on a shortage — not a product. **Do not build this.**

---

## 🔴 9. On-prem "internal AI apps on your own hardware" — dead as a company

**The idea:** Claude Code builds your org an internal AI app (contract reviewer, ticket triager); it deploys onto your own GPU box behind SSO; data never leaves the building, potentially air-gapped.

**Why the pain is real:** building on a local model is easy (Ollama, ~15 min). **Distributing to an org is a cliff:** Ollama fails at real concurrency (need vLLM), central GPU box + ops, SSO, per-team isolation, audit, model updates, and true air-gap (all dependencies pre-staged, updates on physical media). ~70% of enterprises plan to scale on-prem/edge AI by 2028.

**Why it dies anyway:**
- **The room.** Red Hat **acquired Neural Magic — the vLLM company** — and vLLM is the default runtime in RHEL AI / OpenShift AI. Their 30-year business model *is* "make open source air-gappable and supportable, sell it to regulated enterprises via a salesforce already in the building." Add NVIDIA NIM (giving the layer away to sell boxes), Microsoft Azure Local, Ollama commercialising, Docker Model Runner.
- **The motion.** 9–18 month procurement, CISO-gated. **Air-gap means we're structurally blind to our own users** — no telemetry, no PLG, no viral loop. That removes the one mechanism that lets moat-less devtools companies survive.
- **The moat.** Build step commoditised by Ollama; deploy step is *services*-hard, not *product*-hard — it doesn't compound.

**What's worth keeping:** the product design was excellent — see #11.

---

## 🔴 10. The bridge (on-prem platform → grid supply) — inverted

**The hypothesis:** the app platform isn't a pivot *away* from the grid — it's a better wedge *into* it, because customers **pay you** to install local inference capacity, solving the two-sided cold start.

**Why it fails — it's not weak, it's anti-correlated:**
- It **selects for the customers who can never be suppliers.** They bought on-prem *precisely because* data must not leave and outsiders must not execute on their metal. Compliance-motivated local hardware is definitionally anti-multi-tenant.
- **The grid roadmap poisons the sale.** Every enterprise security questionnaire asks *"can this software accept externally-originated workloads?"* If yes, the deal dies. To sell the platform you'd have to promise never to build the grid.
- **The solar analogy breaks where we leaned on it.** Feed-in works for solar because the exported unit is *electrons* — no data, no attack surface. **Compute is code execution on your network.**

---

## 🔵 11. Agent-native design principles — salvage these regardless

The best product thinking of the review. Transferable to whatever we build:

- **"If an agent could plausibly get it wrong, it isn't a parameter."** Make the API surface small and decision-free — no model name to hallucinate, no vector DB to choose, no auth to hand-roll. **A tiny, unfamiliar surface with a perfect linter beats a familiar surface with 200 hallucinatable knobs.**
- **Write the docs for the agent, not the human.** Not a tutorial — a list of *the things the agent's priors will get wrong*, each with the correction. Human docs teach; agent docs **overwrite priors**.
- **Write the linter's error strings as prompts.** `FIX: remove the model= argument.` An agent that gets an authoritative fix closes its own loop.
- **Let the agent verify its own work from the CLI.** e.g. `try --as unauthorised@acme.com` → expect 403. Write → check → deploy → test, with no human in the loop.
- **Ship a template that already uses every primitive.** Agents *edit* working code far more reliably than they *invent* it.
- **Demo philosophy:** never fake anything in the data path; stub breadth, never the plane. Always film a backup take.

---

## Where this leaves us

**The honest core of the company, if there is one:**

> Coding agents are about to become the largest line item in software budgets, and most of what they spend is on grunt work. We make the agent's orchestrator hand that grunt work to the cheapest thing that can do it — a small model, or a machine you already own, for free — while keeping the frontier model for the thinking. **Only a neutral layer can do this, because no lab will ever route its own agent's subtasks to a competitor's model or to your GPU.**

The router is the plumbing. The trust layer is the moat. Local hardware is self-consumption, not a market.

## The actual gap — and it isn't another idea

**We have eleven ideas and zero customer conversations.** The team/domain-expertise field in the application still says `[FILL IN]`. Generating idea #12 will not help. Three cheap experiments settle almost everything:

1. **Ten minutes, today.** Ask five people who own on-prem GPU boxes: *"If your box is idle at 2am, would you ever let a third party sell that idle time to another company?"* (Prediction: five no's. Settles #8 and #10 for good.)
2. **Fourteen days. Best information-per-dollar available to us.** Dogfood DELEGATE on our own coding. Produce the real number: *"the orchestrator delegated X% of its subtasks; we cut those tokens' cost by Y%; Z% ran free on hardware we already owned; quality regression Q%."* **Kill criteria: delegation rate <15% or quality regression >8%.**
3. **A week.** Talk to five VP Engs about their coding-agent bill. Is it growing? Do they know what it's spent on? Would they let a proxy sit in front of it after seeing read-only proof? (This is the riskiest premise in the whole company and one conversation settles it.)

📄 See also: [`STRATEGY-DECISION.md`](STRATEGY-DECISION.md) for the full reasoning behind the verdicts.
