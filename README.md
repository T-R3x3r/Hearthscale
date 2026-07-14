# YC Project — working repo

Thinking, specs, and application drafts for the YC application. Company name TBD.

> **Start with [`docs/IDEA-INVENTORY.md`](docs/IDEA-INVENTORY.md)** — every idea we've had, with an honest verdict on each and the reasoning behind it. It's written so a person *or a coding agent* can get fully up to speed from that one file.
>
> Then [`docs/STRATEGY-DECISION.md`](docs/STRATEGY-DECISION.md) for the full argument. Both supersede parts of the older docs: an adversarial review found a company-critical flaw in the feed-in/marketplace economics, and the recommended direction has changed.
>
> **There are now three live company ideas**, not one:
> 1. **DELEGATE** ([`docs/DELEGATE-LAYER-SPEC.md`](docs/DELEGATE-LAYER-SPEC.md)) — the AI-compute direction. Most shippable.
> 2. **The accountable authorship layer** ([`docs/HUMAN-PROVENANCE.md`](docs/HUMAN-PROVENANCE.md)) — proving human authorship, sold to platforms drowning in AI slop, then to the labs running out of human data. Bigger, more daring, and the only idea that gets *stronger* if AGI arrives.
> 3. **The agent-economy ideas** ([`docs/AGENT-ECONOMY.md`](docs/AGENT-ECONOMY.md)) — **TOLL** (make agent submissions post a refundable stake), **RESCUE → ATTEST** (catch agents when they fail, then sign for them when they succeed), and the **Verification Exchange**.
>
> **And ideas 2 and 3 may be the same company.** Four independent agents converged on one thesis: *generation collapsed in cost, verification did not.* When generation is free, the only thing with value is **accountability**, and the business is making it **costly to be wrong**. That is the mechanism in HUMAN-PROVENANCE, aimed at humans — and in TOLL, aimed at agents. Often the buyer is the same drowning platform.
>
> 4. **The batch-theme ideas** ([`docs/BATCH-THEMES.md`](docs/BATCH-THEMES.md)) — from ~800 YC companies (W25–S26). **PARITY** (SAP ECC→S/4HANA cutover assurance: sell the *proof*, not the migration) and **MDR** (the AI-native EU medtech regulatory department). Both German, both with a hard deadline doing the selling.
>
> **THE RULE, derived independently by two agents in different lanes — run every idea through it:**
> **Where an external oracle issues a binding written verdict on every unit of work, AI cracks the incumbent, and the accumulated corpus of past verdicts is the moat. Where correctness rests on human judgement, AI does not crack the incumbent — it becomes a feature the incumbent ships for free.**
>
> Nothing here has been validated with a single customer conversation. That remains the actual next step. `AGENT-ECONOMY.md` and `BATCH-THEMES.md` each end with experiments that settle real questions with data, not opinions.

## Where the thinking stands (as of 2026-07-14)

**The original thesis:** *"The grid for AI compute: route it or sell it back."* An OpenAI/Anthropic-compatible router sits in front of a company's AI traffic and routes each task to the cheapest source that's provably good enough (cheap cloud model / their own local hardware / frontier only when needed), taking a share of the savings. Endgame: hardware owners feed idle capacity back into a grid, like selling solar.

**What survived scrutiny:**
- ✅ **The router** — routing each task to the cheapest capable source.
- ✅ **DELEGATE** — making a coding agent's orchestrator (e.g. Opus in Claude Code) cost-aware, so it delegates grunt subtasks to a cheap model or **your own idle GPU, free**, while keeping the hard reasoning. This is now the recommended product.
- ✅ **Local hardware as *self-consumption*** — running your own work on hardware you already paid for.

**What did not survive:**
- ❌ **The feed-in marketplace** (selling idle GPU time to strangers) — dies on arithmetic. See the strategy memo. A well-batched 4090 nets roughly **$0.57/night at 100% utilisation** and is **negative in Germany**, because hyperscale batched inference gets ~25× better tokens/watt. Idle consumer GPUs are structurally the *most expensive* way to serve commodity tokens.
- ❌ **The "on-prem app platform → grid supply" bridge** — inverted. Compliance-driven buyers purchase local hardware *precisely because* outsiders must not run on it.

## Layout

```
docs/
  STRATEGY-DECISION.md      ← start here. The verdict + open experiments.
  DESIGN-schnapsidee.md     The original long-form thesis.
  YC-APPLICATION-ANSWERS.md Paste-ready application answers (needs rewriting per the memo).
  MVP-BUILD-SPEC.md         3-week engineering spec: router + local node + dashboard.
  DELEGATE-LAYER-SPEC.md    The DELEGATE feature — now the recommended product.
assets/                     Earlier decks, PDFs, video script.
```

## Open questions

- [ ] Company name + .com.
- [ ] Run the three validation experiments in the strategy memo (all cheap, one takes 10 minutes).
- [ ] Rewrite `YC-APPLICATION-ANSWERS.md` around DELEGATE with the honest economics.
- [ ] Fill in the team / domain-expertise section (still `[FILL IN]`).
- [ ] Pull the real number: what % of our own AI spend is frontier models doing work a cheap model handles?
