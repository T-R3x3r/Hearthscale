# Strategy decision memo

_2026-07-14. Output of an adversarial review (four independent Opus agents: one told to kill the idea, one strategist, two product architects). This memo supersedes the endgame described in [DESIGN-schnapsidee.md](DESIGN-schnapsidee.md) and [YC-APPLICATION-ANSWERS.md](YC-APPLICATION-ANSWERS.md)._

---

## 1. The finding: the feed-in marketplace dies on arithmetic

Nobody had ever done the unit economics of **one node feeding into the grid**. Here it is.

An RTX 4090 (~450W) running an 8B model, well-batched, generously ~400 tok/s:

| | |
|---|---|
| 12 idle hours **at 100% utilisation** | ~17.3M output tokens |
| Market price a buyer would actually pay (Groq / DeepInfra, Llama-3.1-8B output) | **$0.08 / M** |
| **Gross revenue** | **~$1.38 / night** |
| Electricity (5.4 kWh) — US @ $0.15/kWh | −$0.81 |
| Electricity — Germany @ €0.30/kWh | −€1.62 |
| **Net, US, at 100% utilisation** | **~$0.57 / night** |
| **Net, Germany** | **negative** |
| Our 10% take | **~$0.14 / night** → ~$50/yr per node at a utilisation that never happens. Realistically **$5–15/yr.** |

**This is not a pricing accident — it is physics.** An H100 at batch-256 gets roughly **25× the tokens per watt** of a consumer GPU at low batch. Batching *is* the economics of transformer serving; a single-user GPU at batch-1 wastes most of its FLOPs waiting on memory bandwidth. The price we would have to undercut is set by exactly the thing we cannot beat.

So the founding intuition — *"underused capex makes local AI expensive; unlock the idle capacity and you get cheap supply"* — **inverts the actual physics.** The idle capacity we'd unlock is *expensive* supply with a privacy story attached.

**The reframe that saves the good half:** in rooftop solar, the money was never in feed-in — feed-in tariffs have been slashed everywhere. Home solar economics are **self-consumption**: you avoid buying power you'd otherwise buy. Our own analogy, followed honestly, argues *against* the marketplace and *for* **running your own work on hardware you already paid for.**

**The one honest escape hatch:** feed-in only clears if compute becomes scarce enough that token prices rise far above marginal datacenter cost. That *is* the original "why now" bet (demand outruns supply) — but it is a speculative bet on a shortage, not a product. Do not build on it.

---

## 2. The "on-prem app platform → grid supply" bridge is inverted

A proposed narrower wedge was: *"an easy way to build and ship internal AI apps for your org on your own hardware"* — with the hypothesis that **customers pay you to install local inference capacity, solving the grid's two-sided supply cold-start.**

**Two independent agents killed this, and they're right:**

- **It selects for the customers who can never be suppliers.** The buyer purchases on-prem *precisely because* data must not leave and outsiders must not execute on their metal. Compliance-motivated local hardware is definitionally anti-multi-tenant. Asking a hospital CISO to let strangers' jobs run inside the clinical network is not a checkbox — it's a career-ending conversation.
- **The grid roadmap poisons the sale.** Every enterprise security questionnaire asks some version of *"can this software accept externally-originated workloads?"* If the answer is yes, the deal dies. To sell the platform you would have to credibly promise never to build the grid.
- **The solar analogy breaks exactly where we leaned on it.** Feed-in works for solar because the exported unit is *electrons* — no data, no attack surface. Compute is **code execution on your network.**

The bridge isn't weak. It's **anti-correlated**: it acquires precisely the supply that can never be sold.

---

## 3. The on-prem pivot: right pain, wrong buyer, wrong room

The pain is real (regulated orgs genuinely cannot use cloud AI; ~70% of enterprises plan to scale on-prem/edge AI by 2028). But:

- **The room:** [Red Hat acquired Neural Magic — the vLLM company — and vLLM is now the default inference runtime in RHEL AI and OpenShift AI.](https://www.redhat.com/en/about/press-releases/red-hat-completes-acquisition-neural-magic-fuel-optimized-generative-ai-innovation-across-hybrid-cloud) Red Hat's entire 30-year model *is* "make open source air-gappable and supportable, sell it to regulated enterprises through a salesforce already in the building." Add NVIDIA NIM (giving the layer away to sell boxes), Microsoft Azure Local, Ollama commercialising, Docker Model Runner.
- **The motion:** 9–18 month procurement, CISO-gated, no product-led growth. **Air-gap means you are structurally blind to your own users** — no telemetry, no usage analytics, no viral loop. That removes the single mechanism that makes moat-less devtools companies survive.
- **The moat:** the build step is commoditised by Ollama; the deploy step is *services*-hard, not *product*-hard — it doesn't compound.

**Verdict: do not pivot to this.** (The product design work is still excellent and worth keeping — see §6.)

---

## 4. What survives: DELEGATE

Already spec'd in [DELEGATE-LAYER-SPEC.md](DELEGATE-LAYER-SPEC.md), currently mislabelled as "Layer 2." **Promote it to the product.**

The insight: the most expensive component in the AI stack is the frontier orchestrator model, and it burns most of its premium tokens on grunt work it could hand off. Make it cost-aware: it keeps the hard reasoning and delegates the mechanical work to a cheap model — or to **hardware you already own, for free**.

| | |
|---|---|
| **Buyer** | VP Eng watching an Anthropic invoice grow 40% MoM. Terrified **today**, not in 2028. |
| **Motion** | One env var. Credit card. 10-minute time-to-value. No CISO, no procurement, no GPU purchase. |
| **Moat** | `trust_scores` — *"what is provably good enough, proven on real agent traffic"* — compounds only for whoever sits in the path. Thin, but real. |
| **Neutrality (structural)** | Anthropic will happily let Opus delegate to Haiku. It will **never** let Opus delegate to your Qwen, a competitor's model, or the 4090 under your desk. **A lab is structurally forbidden from building this.** |
| **Local hardware** | Survives as **self-consumption**: "your agent's grunt work runs free on the Mac you already own." No strangers, no TEEs, no payouts, no cold start, no negative-margin feed-in. |
| **Demo** | Opus, visibly still reasoning on top, handing three subtasks to a free local laptop. Shot list already written. |

**Positioning:** *"we change what the agent does"* — **not** *"we route your API calls."* The first is a product; the second is a commodity in a bloodbath (OpenRouter, LiteLLM, Cloudflare AI Gateway, Bedrock).

**Candidate 50-char lines:**
- `Cut your coding agent's bill 60%. One line.` (42)
- `Your AI agents delegate. You stop overpaying.` (45)

**The risk to name in the application before a partner names it for you:** Anthropic ships an "auto" subagent tier that Haiku-fies grunt work. They have the incentive (they're compute-constrained). **Defence:** they route only to *themselves* — never to your GPU or a rival's model — and they have no incentive to cut your bill by 60%.

**Keep the grid as narrative horizon. Never as roadmap. Never near a security questionnaire.**

---

## 5. The real problem: zero customer conversations

Four documents, ~1,100 lines, **not one conversation with a buyer.** The domain-expertise field in the application still says `[FILL IN]`. The pivot debate is a *symptom* — re-architecting a thesis in a text editor is more pleasant than making phone calls.

### The three experiments, in priority order

**1. Settles the bridge. Ten minutes. Do it today.**
Ask five prospective on-prem buyers:
> *"If your GPU box is idle at 2am, would you ever let a third party sell that idle time to another company?"*

Predicted: five no's, at least one offended, at least one asks whether the product *has* that capability so they can rule you out. That is the whole bridge, settled before lunch.

**2. Settles DELEGATE. Fourteen days. Best information-per-dollar in the entire corpus.**
Dogfood it on our own coding. Produce the real number:
> *"On our own coding traffic, the orchestrator delegated X% of its subtasks. We cut those tokens' cost by Y%, Z% served on hardware we already owned, at a Q% quality-regression rate — every regression caught before it hit the code."*

Kill criteria: **delegation rate < 15%** or **quality regression > 8%** → the idea is dead, for the price of our own API bill.

**3. Settles the pivot. Ten days.**
Find five orgs with **all** of: (i) a named budget owner, (ii) a use case **currently blocked** because data can't leave, (iii) GPU hardware already bought or approved, (iv) **no platform team that would just build it themselves**, (v) would sign a €25k pilot LOI today, pre-product. Get 3 of 5 → it's alive. Predicted 0/5 — and clause (iv) is where they all die.

---

## 6. Worth salvaging regardless: the agent-native design ideas

The strongest product work of the review (from the on-prem design pass) transfers to *whatever* we build:

- **"If an agent could plausibly get it wrong, it isn't a parameter."** Make the API surface small and decision-free — no model name to hallucinate, no vector DB to choose, no auth to hand-roll.
- **Write the docs for the agent, not the human.** Not a tutorial — a list of *the things the agent's priors will get wrong*, each with the correction.
- **Write the linter's error strings as prompts.** `FIX: remove the model= argument.` An agent that can read an authoritative fix closes its own loop.
- **Let the agent verify its own work from the CLI** (e.g. `try --as someone-unauthorised@acme.com` → expect 403). Write → check → deploy → test, with no human in the loop.
- **Demo philosophy:** never fake anything in the data path; stub breadth, never the plane. Film a backup take.

---

## Recommendation

1. **Promote DELEGATE to the product.**
2. **Kill the feed-in marketplace on arithmetic** — and say so out loud in the application before a partner says it to you. Finding this now is a win.
3. **Keep the grid as the closing paragraph**, not the roadmap.
4. **Do not pivot on-prem.**
5. **Go and talk to eight humans before writing another document.**
