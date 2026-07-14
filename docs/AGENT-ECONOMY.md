# Products for agents — what's left, and the one thing four agents independently found

_2026-07-14. Output of four independent Opus agents with non-overlapping lenses: first-principles whitespace, marketplaces, adversarial attack, and 2028 projection. Every load-bearing fact below was re-verified by hand before being written down; where a subagent overstated something, the correction is in the text._

---

## Read this first: the space is not what it looks like

Simon's starting question was: *"What services do agents need that don't exist yet?"* — prompted by [YC's Summer 2026 RFS **"Software for Agents"**](https://www.ycombinator.com/rfs), whose pitch is *"the next trillion users on the internet won't be people, they'll be AI agents."*

Two things came back, and they point in opposite directions from the obvious answer.

### 1. Every slot reachable by analogy is already taken

Recent YC batches have systematically filled the "give agents the human thing" grid:

| Human thing | Agent version | Who |
|---|---|---|
| Email | Inboxes for agents | **AgentMail** (S25, $6M seed, 500+ B2B customers) |
| Phone number | Numbers for agents | **AgentPhone** |
| Browser | Browser for agents | **StableBrowse** |
| Corporate card | Scoped payment credentials | **Allowance** |
| **Liability insurance** | **Insurance for agents** | **Klaimee** |
| Okta | "Okta for agents" | **Agentic Fabriq**, **Clawvisor**, **Didit** |
| Memory | Agent memory | **Memory Store**, **Wato** |
| Dev sandbox | DB sandboxes | **Ardent** |
| Datadog | "Datadog for agent reliability" | **Sentrial**, **Moda** |
| Guardrails | Pre-execution validation | **Salus** |
| APIs | Agent-first APIs | **Zatanna** |

Payment rails are consolidating on Google **AP2** (60+ partners incl. Mastercard, Amex, PayPal) and Coinbase **x402** (Stripe integrated Feb 2026; Cloudflare supports it; AWS previewed Bedrock AgentCore Payments in May 2026).

**Pattern-matching human services onto agents is now a saturated, low-alpha game.** If you can reach an idea by analogy, fifty teams who read the same RFS reached it too.

### 2. The demand side has already been tested at the highest possible level — and it failed

This is the finding that should change how we think about the whole category.

- **[OpenAI killed Instant Checkout on 4 March 2026](https://www.cnbc.com/2026/03/20/open-ai-agentic-shopping-etsy-shopify-walmart-amazon.html)**, five months after launch. It had the best distribution in commerce history (800M weekly users), a Stripe partnership, an open protocol, and "over a million merchants" nominally supporting it. **About a dozen of Shopify's millions of merchants actually integrated.** Walmart reported in-chat checkout converted at **one-third** the rate of sending the same shopper to walmart.com. OpenAI hadn't built sales-tax collection or fraud prevention. They retreated to *"discover in AI, buy on site."*
- **x402** — the agent payment rail Stripe, Cloudflare and AWS all shipped support for — is doing roughly **$28k/day at a ~$0.20 average payment, down ~92% from its December 2025 peak**, against a multi-billion-dollar ecosystem valuation. 165M transactions worth $50M cumulative is not an economy; it's a benchmark suite.
- **Browserbase** — the most mature, best-funded company of exactly this type ($67.5M raised, $300M valuation, 50M+ browser sessions) — is estimated at **~$4.4M revenue**, and much of its customer list is other AI startups.

> **Announcements are not demand.** Everyone has built *supply* for the agent economy. The agents aren't spending.

### 3. And the hyperscalers already shipped the primitives

**AWS Bedrock AgentCore went GA in October 2025** with Runtime, Memory, Gateway, **Identity, Policy, Browser, Code Interpreter, Observability and Evaluations** on one pricing page — and **AgentCore Identity is free** when consumed through Runtime or Gateway. Datadog shipped Agent Observability. Okta shipped Auth0 for AI Agents. ClickHouse acquired Langfuse. Anthropic acquired Stainless and wound down its hosted products.

Half the table above is a line item in someone else's bundle.

---

## The convergence — the actual finding

Four agents, given four different lenses and no contact with each other, arrived at **the same economic insight**:

> ## Generation collapsed in cost. Verification did not.
>
> For all of human history, producing a serious artifact and reviewing it cost within an order of magnitude of each other. **That single fact is what made every open system on earth work** — bug bounties, PR queues, job boards, peer review, procurement, hiring, app stores, reviews, the comment section.
>
> Agents broke it in eighteen months. **Generation went to zero. Review didn't move.**
>
> Every open inbox in the world is now running a negative-margin business and has no way to price its way out.

Each agent found this from a different direction, which is why I trust it:

| Lens | Independent conclusion |
|---|---|
| **Adversary** (what survives absorption?) | The only durable businesses own an asset that **isn't software** — a licence, a balance sheet, a regulator, a loss table, someone who can be sued. Everything else is a line item in AgentCore. |
| **Marketplaces** (what's scarce?) | The scarcest good in the agent economy is **someone who can be held responsible.** The durable markets have **humans supplying and agents buying** — the inversion of what everyone is building. |
| **Whitespace** (what has no human analogue?) | Make the sender **post a stake they lose when they're wrong.** The party that made the artifact cheap should internalise its cost. |
| **Horizon** (what's true in 2029?) | *"Cheap inference makes thinking free and leaves knowing-whether-the-thinking-was-right expensive."* The bottleneck moves from generating claims to **trusting** them. |

**One idea wearing four hats: when generation is free, the only thing with value is accountability, and the business is making it costly to be wrong.**

And note where we have seen this before. It is precisely the mechanism in **[HUMAN-PROVENANCE.md](HUMAN-PROVENANCE.md)** — stake a persistent reputation, make lying costly and auditable, *"you don't need to stop the liar, you need to stop the flood."* We wrote that for **humans**. The ideas below are the same mechanism pointed at **agents** — and often the buyer is the same drowning platform.

**These may be one company.**

---

## THE FILTER

Before any new "product for agents" idea gets written down, it must pass **all five**. Most fail on #1 or #5. If it fails, kill it — don't argue.

1. **The AgentCore test.** Open the [AWS Bedrock AgentCore pricing page](https://aws.amazon.com/bedrock/agentcore/pricing/). Is your idea on it? Then it isn't a startup, it's a line item, and one of its neighbours is already free. *Extension:* if Anthropic shipped this as a first-party SDK primitive next Tuesday, do you still have a business?
2. **The signature test.** Who signs the contract, and what about your product would be different if the end user were a human? If the only differences are pricing granularity, rate limits, and no 2FA — you're not building for agents, you're rebranding dev infra.
3. **The non-software-asset test.** Name the thing you own that is **not code and not an API**, as a **noun**: a licence, a balance sheet, a loss table, a sender reputation, an exclusive corpus, a hostile third party who trusts you. "Our integrations," "our DX," and "our API" are not nouns.
4. **The provenance test.** Name **five paying customers who are not AI startups, not YC companies, and not venture-funded in the last 24 months.** If you can't, your revenue is a closed loop that evaporates when agent funding tightens.
5. **The Instant Checkout test.** Point at a **number today** — not a protocol, not a partnership, not a merchant count — showing agents doing this at economic scale **without a human in the loop**. *"Over a million merchants support ACP"* was true. A dozen were live.

**Bonus disqualifier:** if the strongest line in the pitch is *"YC's RFS asked for this,"* be **more** suspicious, not less. The RFS is public. Fifty teams read it.

---

## The ideas that pass

### 🥇 1. TOLL — price the reviewer's attention

**One-liner:** Any agent-submitted artifact — PR, vulnerability report, job application, RFP response, insurance claim, support escalation — carries a small **refundable stake**. Accepted, it's refunded plus a bonus. Slop, the reviewer keeps it.

**The failure, today, with names on it:**
- **[curl ended its HackerOne bug bounty](https://daniel.haxx.se/blog/2026/01/26/the-end-of-the-curl-bug-bounty/)** effective 1 Feb 2026, drowning in AI-generated reports. Its confirmed-vulnerability rate fell from **>15% to under 5%**. *(Honest correction: curl **reopened** a month later when report quality improved — but volume kept climbing. This weakens the martyr story; it does not weaken the economics.)*
- The **Jazzband Python collective** dissolved this year, its lead maintainer citing AI-generated PR and issue spam.
- **[GitHub's response was to ship PR caps](https://www.coderabbit.ai/blog/github-gives-maintainers-a-throttle-for-the-ai-pull-request)** — a *throttle*. Throttling is what you build when you have **no way to charge**. It punishes the honest high-volume contributor identically to the slop cannon, because volume is the only signal it has.

**Who pays, honestly.** Not the agent. The **platform** pays for the rail (GitHub, HackerOne, Greenhouse, Coupa, a journal), because the platform is the one whose marketplace is dying. And the **sender's principal** — the company whose agent fires off 400 applications — posts the stake. That's the right incidence: *the party that made the artifact cheap internalises its cost.*

**Why now.** The taboo just broke. Charging for submissions felt like a betrayal of open contribution, so every affected platform reached for moderation and throttles first. **They've now tried those, and it didn't work.** That's the opening, and nobody has moved on it. The only adjacent thing found in the wild is `agentgate`, a GitHub side project that bonds agents against malicious *actions* — nobody has built the **recipient-side** version.

**Killer objection.** GitHub builds it. They shipped the crude version, they own the identity graph, and staking is a natural extension of Sponsors. **The honest defence:** Toll's moat isn't the mechanism — it's the **cross-platform slop reputation** that accrues from settling stakes everywhere at once. An agent that burned its stake on HackerOne should pay more to submit to Greenhouse. GitHub cannot build that; only a neutral clearing layer can. But that requires multi-platform distribution *before* the moat exists — which is the cold-start problem, and it isn't easy.

**Beachhead:** security vulnerability submissions. Pain is acute and public, reviewers are technical enough to adopt a staking flow, money already moves in the opposite direction (bounties), and the slop rate is *measurable*. Prove a $20 refundable stake collapses volume 90% while **increasing** the number of real bugs found, publish that number, and every open inbox on the internet becomes inbound.

---

### 🥈 2. RESCUE → ATTEST — catch agents when they fail, then sign for them when they succeed

The marketplace agent's recommendation, and the strongest *sequenced* play on the board: **build RESCUE, sell ATTEST.**

**RESCUE.** One line of code — `escalate()` — that hands a **stuck agent's full context** to a human who finishes the job.

The demand here is **measured, not hypothesised**: [frontier agents complete under 25% of real professional tasks first try, ~40% after retries](https://www.mercor.com/research/). Upwork's own study found agents *excel with human partners and fail independently*. Every agent company in production already has a bad, hand-rolled "escalate to a human" path staffed by its founders at 2am.

What's scarce isn't humans — it's **a human who can absorb an agent's partial state and finish it**, which requires context-transfer tooling that doesn't exist. *The tooling is the asset; the humans are the commodity flowing through it.*

**The flywheel is the point.** You see, across every customer, exactly where agents break, in what shape, on what task. That's the most valuable dataset in the agent economy, and nobody else is positioned to collect it. **You get paid to collect the exact data that automates the thing you sell.** That's the Scale AI flywheel, moved to runtime.

**ATTEST.** As models improve, the residue that *survives* is the part no model can ever do: **an agent cannot hold a licence.** A CPA must sign the audit. A PE must stamp the drawing. A sworn translator must certify. An attorney must file. This is not a capability gap that closes in 2027 — it's a **legal-personhood gap that never closes**, and it is the only thing on this board that gets **monotonically stronger as AI gets better**: the better the AI, the more the entire bottleneck concentrates on the signature.

The supply economics are extraordinary: the AI did 95% of the work, so the professional's marginal cost is *minutes*. Twenty minutes of review at $400/hr on a $2,000 deliverable is a fee they will take all day.

**Killer objection (ATTEST):** professional attestation standards prohibit rubber-stamping work you didn't perform. If regulators decide "reviewing AI output" isn't a sufficient basis to sign, the model breaks. The answer must be to price **review minutes**, not signatures, make the review genuine and evidenced — and accept that the real moat is **the tooling that makes the professional 10× faster at reviewing**. The marketplace is the wrapper.

**Killer objection (RESCUE):** "isn't this a staffing agency with an API?" On day one, yes — but with a data flywheel and a distribution wedge no staffing agency can build. The real risk is the labs closing the completion gap. **The answer is the sequence itself:** start where demand is observable this quarter, climb to where the moat is permanent.

---

### 🥉 3. THE VERIFICATION EXCHANGE — pay once to derive, everyone else pays to reuse

The horizon agent's highest-conviction bet, and the most *daring* idea produced.

**One-liner:** A market for **conclusions**, not tokens. When an agent derives a fact — *"Acme's SOC 2 lapsed," "this SKU is in stock from an authorised seller at $412," "this repo's auth middleware lives at src/mw/auth.ts"* — the conclusion is signed, freshness-stamped, and sold to the next 10,000 agents that were about to derive it independently, with a royalty back to the first deriver.

**The mechanic:** **verifying a claim is 10–100× cheaper than deriving it.** That inequality is what makes a resale market for cognition possible at all — a buyer can rationally purchase a conclusion from an untrusted stranger, because the cost of *catching a liar* is far below the cost of doing the work themselves.

**The current signal:** Cloudflare reports **over 50% of AI crawler traffic re-fetches unchanged pages**, and publishers now serve **>1 billion HTTP 402 responses per day**. Roughly a third of LLM queries are repeated or near-identical. Token prices fell 280–1000× while enterprise AI bills rose ~320%. **The redundancy is enormous, measured, and currently free to nobody.**

Ten thousand procurement agents will each independently re-derive whether the same supplier is solvent. Agents don't gossip, don't have institutions, and don't inherit shared context.

**Where it dies:** liability. If an agent acts on a purchased conclusion and it's wrong, the buyer blames the exchange, and the margin can't absorb that. The exchange must sell **evidence, not assurance** — *"here is a signed claim and how to check it in 200ms"* — which is a subtly less appealing product than *"here is the truth."*

**And it has the best experiment on the board** (see below).

---

### Honourable mentions

- **BEDROCK** — claim-level provenance inside the enterprise. Agents both *read and write* the corporate wiki at a ratio no human workforce ever achieved. An agent estimates a churn number, writes it in a planning doc; four months later three other agents cite that doc *with a link* and produce internally consistent artifacts built on an invented number. **Model collapse, inside one company, in the retrieval corpus, on a quarterly timescale.** The unbuilt thing is the **claim as the unit** — does this sentence resolve to a row in a system of record, or to nothing? *Objection: Glean or Notion bolts on a "grounded/ungrounded" badge and captures 80% of the value with 5% of the rigour. Theatre sells.*
- **DOPPEL** — the web has learned to lie to machines *specifically*. Fetch every page your agents rely on twice — once with a human fingerprint, once with an agent fingerprint — and diff. AI-targeted cloaking against OpenAI's Atlas browser is *documented*; researchers describe a parallel-poisoned web only agents can see. Once a class of reader is both **identifiable and credulous**, a rational adversary serves it a custom reality. *Objection: the labs have every incentive to build this into their browsing stacks and give it away.*
- **FORK-SAFE AUTHORITY** — the purest "no human analogue" idea. Humans can't be cloned; agents can. Every credential and budget an agent holds is **silently duplicated the moment it's snapshotted** — a $100 budget forked across 10,000 clones becomes $1,000,000, and no security model in existence has a concept for this. Snapshot/clone/rollback is *shipping infrastructure* now. *Objection: no urgent buyer today. Probably a 2028 company.*

---

## The kill list

| Idea | Verdict | Why |
|---|---|---|
| **AZOTHEX — "Upwork for agents"** | 🔴 **DEAD** | See below. Not "alive if narrowed." |
| Agent memory, sandboxes, observability, guardrails, "Okta for agents" | 🔴 Dead | On the AgentCore pricing page. Some of it is *free*. |
| Agent reputation / credit scores | 🔴 Dead | Being standardised out of existence: ERC-8004, Visa's Trusted Agent Protocol, WEF's Know Your Agent, an IETF draft. You cannot win a reputation standard against Visa and the IETF. |
| Crypto agent payment rails | 🔴 Failing to be born | $28k/day, −92% from peak. Not being killed — failing to exist. |
| Eval / environment marketplaces | 🔴 Structurally dead | **An eval's value is destroyed by its own distribution.** Sell it widely and it gets trained on and becomes worthless. A marketplace whose good degrades on every sale cannot compound. |
| Paid-attention exchanges | 🔴 Right trend, wrong business | Earn.com graveyard. Gmail/LinkedIn ship a bond-to-contact feature the moment the flood hurts them. |
| Rentable KYC'd identity for agents | 🔴 **Don't build** | Functionally the world's best account-takeover service. |
| Zombie-agent decommissioning | 🔴 Dead | Real problem, entirely owned by SailPoint, Saviynt, Okta, Microsoft Entra. |

### Azothex, honestly

**The crux question nobody asks: in a world where any agent can spawn a subagent for pennies, why would an agent ever *hire* another agent instead of just doing the task?**

There is no convincing general answer.

> **Upwork's product is the reduction of evaluation cost.** Profiles, bids, interviews, star ratings, escrow — all of it exists because you cannot cheaply test a human before hiring them. Human labour is illegible, non-fungible, and slow to assess.
>
> **Agent labour is the opposite.** You can run the task on five candidate agents in parallel, diff the outputs, and pick the winner for twenty cents.
>
> **When evaluation is instant and cheap, you don't need a reputation marketplace. You need a router.**

Escrow, star ratings, portable trust scores — that's all machinery for pricing *uncertainty about a counterparty*, and agents collapse that uncertainty to near zero for anything verifiable.

**And the empirical evidence already exists.** **RentAHuman** (YC Spring 2026) is the closest live experiment — agents on one side, humans on the other, MCP server, escrow. Reported state: **~650,000 humans in 50+ countries against roughly 70 connected agents.** A $40 task to collect a USPS package drew 30 applicants and went uncompleted for two days. **That is a ~10,000:1 supply-to-demand imbalance in the only real instance of this market shape.**

Meanwhile: multi-agent orchestration carries ~15× token overhead, ~40% of multi-agent pilots die within six months, and the received production heuristic is *"single agent first, multi-agent only when forced."*

**Agents are not a labour force looking to subcontract. They are a labour force that fails and needs rescuing.** (Which is exactly RESCUE.)

**The competition is also brutal:** [OKX launched "Upwork for Agents"](https://techcrunch.com/2026/06/30/crypto-exchange-okx-wants-ai-agents-to-hire-and-pay-each-other/) in June 2026 with 150M users of fintech rails behind it; Human API has raised $65M; RentAHuman is inside YC; monday.com shipped Agentalent.ai with AWS and Anthropic.

**There ARE seams against OKX** — stablecoin settlement excludes every enterprise CFO; on-chain reputation presumes reputation is the scarce good (it isn't); pseudonymous counterparties is exactly the wrong assumption for transactions that matter. **But follow those seams honestly and they lead *away* from an agent-labour marketplace and toward legally addressable counterparties — licensed humans and insured entities.** Which is ATTEST.

**Keep the instinct, discard the design.** Simon's instinct — *the agent economy needs a market where the agent is the buyer* — is **right**. The supply side just isn't other agents. It's humans, licences, and balance sheets.

---

## The one thing that survives from the "boring" pile: liability

Worth stating on its own, because it passes all five filters and it's the least YC-shaped idea here.

**[In January 2026, ISO/Verisk introduced generative-AI exclusions into standard US commercial general liability policies](https://www.ajg.com/news-and-insights/iso-introduces-generative-ai-exclusion-in-commercial-general-liability-policies/)** — forms CG 40 47, CG 40 48, CG 35 08 — attaching at renewals from 1 January 2026. **ISO forms underpin ~82% of US property & casualty policies.** In early 2026, **Berkshire Hathaway, Chubb and Travelers all won approval to largely drop AI liability from standard commercial policies.**

That is a **legally mandated coverage gap that did not exist eighteen months ago**, and real capacity is already forming behind it (Armilla and Testudo are writing Lloyd's-backed cover for agent errors, hallucinations and output liability).

**Anthropic will never underwrite your customer's losses. AWS will never put a claims reserve on its balance sheet.** The compounding asset is a **loss table** — proprietary claims data that gets more valuable and more exclusive every year, and is unobtainable by a competent team in a weekend or in three years.

Klaimee (YC) is already here. But note the gap: **Klaimee sells agent liability insurance and has no way to adjudicate a claim** — agent-to-agent interactions today are opaque, unlogged, and not reconstructable after the fact. Whoever supplies the *evidentiary record* supplies the standard, and the evidentiary standard for agent liability gets set once, in the first ten claims, in 2026–27.

Caveat, honestly: this is MGA economics, not software multiples, and you need an underwriter, not a founding engineer.

---

## What to actually do next

We now have **sixteen ideas and zero customer conversations.** That has been the standing finding of this entire project and it hasn't changed. But two of these ideas are cheap to *settle with data* rather than opinions:

### Experiment A — settles THE VERIFICATION EXCHANGE. Ten days, a few hundred dollars, no product.

Instrument a fleet of real agents (an open coding agent, a shopping agent, a research agent), run them across a realistic task population, log every tool call and every derived intermediate conclusion. Compute exactly **two numbers**:

1. **The redundancy rate.** Of all conclusions derived, what fraction were semantically identical to one already derived by a different run within its useful freshness window? *(Hypothesis: >40%. **Under 15% and the thesis is dead** — stop.)*
2. **The derive-to-verify cost ratio.** Tokens/latency to derive from scratch vs. to verify a signed conclusion. *(Hypothesis: >10×. **Under 3× and there's no margin to sell into** — dead.)*

These two numbers are **dispositive**, and the market size is arithmetically calculable from them. Best information-per-dollar on the board.

### Experiment B — settles TOLL. One week, zero code.

Call **five** platforms drowning in agent submissions — a bug bounty program, an ATS/hiring platform, an open-source foundation, a journal, a procurement platform — and ask one question:

> *"If a submitter had to post a $20 refundable stake they lose when the submission is slop, would you turn it on?"*

If they lean in, we have a company and a design partner. If they shrug, we've killed it for the price of five phone calls.

### And the standing one

**Call Reddit and three hiring platforms** about [HUMAN-PROVENANCE.md](HUMAN-PROVENANCE.md). Reddit is *publicly* shopping for a "verify humanity" vendor. Same question, same week — and if the convergence thesis above is right, **the same company.**

---

## The line to take into the application

> Agents made cognition abundant. That destroyed the value of *matching*, which is what every "agent marketplace" — including Azothex and OKX — is selling. What it did **not** destroy is the value of **someone who can be held responsible**.
>
> Generation is free. Verification is not. **We sell the thing that got expensive.**
