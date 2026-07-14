# YC Application Draft — [Company name TBD]

_Near-paste-ready answers to the YC application questions. Thesis-first. Replace [FILL IN] with your details before submitting._

---

## The one-sentence thesis (the spine of everything below)

**Compute is decentralizing, and the winner is the grid for it: route every task to the cheapest capable source, and let hardware owners feed their idle capacity back in, like selling solar to the grid. Every other routing company is building for a world that stays centralized on three APIs. We're building the grid for the world that's actually coming.**

---

## 1. Describe what your company does in 50 characters or less.

> **The grid for AI compute: route it or sell it back**

(49 characters.) It says the whole thing at once: buy compute *or* feed your idle hardware back in, which is the grid in one line.

Fallbacks if a shorter line is ever needed: `A power grid for AI compute` (27) or `A power grid for AI: route it or sell it back` (45).

---

## 2. What is your company going to make?

We're building **the power grid for AI compute.**

**Why a grid.** AI is turning into infrastructure, and it's about to look like electricity. Companies are starting to sink real capital into local AI hardware, NVIDIA DGX Sparks, big-memory Macs, on-prem GPU boxes, the way a business installs solar panels. And like solar, almost the entire cost is the upfront investment, not the power to run it. That hardware then sits idle most of the time: overnight, weekends, and nowhere near full even during the workday. **Underused capex is what makes local AI expensive**, not electricity. Meanwhile everyone else overpays frontier prices for routine work their own, or a neighbor's, hardware could do. The pieces to fix this already exist, but only in separate boxes: routing companies decide where a request goes, distributed-compute companies let you rent out hardware. Nobody has joined them, and that split is pure inefficiency, a cut taken at every hop between them. Routing and selling compute were never really two things, any more than a power grid and the solar panels feeding it are two things. They're one system. Integrating them is what we do.

**What we make.** One line of code (an OpenAI-compatible endpoint) puts us in front of a company's AI traffic, and we route every task to the cheapest source that's provably good enough: a cheap open model, their own local hardware, or a frontier model only when it's genuinely needed. That alone cuts their bill, with no code change and no quality risk, and we take a share of what we save. **Routing is the interesting part and the way in.**

Because we then sit in front of everyone's traffic *and* everyone's hardware, the grid forms. Owners **feed their idle capacity back in**, exactly like selling solar back to the grid, so their hardware finally earns against its capex, buyers get compute below any frontier API, and the routing layer becomes a live market clearing supply against demand. This is not a second product bolted on later. It is the goal, and it is what the router inevitably becomes once it's inside enough companies: routing gets us in, the grid is the destination, one integrated system. The router is how the grid gets its demand; the feed-in supply is how it gets cheap. Sensitive workloads run in attested GPU enclaves (TEEs) so the host never sees the data.

---

## 3. Why now? (our view of the future — the part that makes us not-a-router)

We're making a specific, forward-looking bet: **AI compute is decentralizing, and demand for intelligence will outrun the supply of compute.**

For a decade, "using AI" meant shipping your data to one of three hyperscalers. That's reversing. NVIDIA's DGX Spark puts a 128GB AI machine on a desk for a few thousand dollars. Apple ships Macs with up to 512GB of unified memory that run large models locally. OpenClaw-style frameworks make local models usable for real work. Capable inference hardware is moving down-market into every enterprise and prosumer, and NVIDIA is spending billions to accelerate exactly this.

In 3-5 years, far more of the world's AI runs on hardware companies own, not on rented frontier APIs. Frontier data-center intelligence stays essential for the hardest tasks. But the median task moves local, because it's cheaper, private, and now good enough.

And here's what makes the grid urgent, not just clever: **demand for AI intelligence will far outrun the supply of compute.** Every company is racing agents into production, and each agent burns orders of magnitude more compute than a human user does. Chips, power, and data-center buildout can't keep pace. In a supply-crunched market, the compute that already exists but sits idle becomes the most valuable unlock there is. A grid that turns the world's underused local hardware into usable supply isn't just cheaper, it's how the market clears at all when demand outstrips what the data centers can build.

Two consequences follow, and they are the entire company:

1. In a fragmented world of local + frontier compute, someone must **route each task to the cheapest source that clears the quality bar.** That's the router.
2. All that local hardware is expensive capex sitting underutilized. Owners will **offset it by selling idle capacity.** That's the marketplace.

**Why routing and compute are one company, not two.** Today the market is split in half. Routing companies (Not Diamond, Martian) aggregate *demand* but own no supply, so they can only shuffle traffic among expensive public APIs at whatever price the labs set. Distributed-compute companies (io.net, Vast, Akash) aggregate *supply* but have no demand intelligence, so they list raw GPUs and leave the buyer to work out what runs where. Each is one half of a market with no middle. But routing and market-matching are literally the same operation: send a unit of work to whoever clears it best on price, quality, and latency. Splitting them is an accident of an immature market, not a natural boundary, and the halves only function joined: a router with no cheap distributed supply can't actually make anything cheaper, and a compute market with no quality-proving router can't be trusted for real work. The router is the missing trust layer that makes distributed compute usable for inference; the marketplace is the missing supply that makes the router genuinely cheap. They complete each other. **No one is fusing them. The routers are building one half, the compute markets are building the other, and we are the only ones treating them as a single integrated product.** Whoever owns the matching function owns the market.

A pure router is a bet that the world stays centralized on a few public APIs. We think it decentralizes, and that only an integrated router-plus-marketplace wins that world. That is what we understand that the other routers don't.

---

## 4. Why did you pick this? Domain expertise? How do you know people need it?

**How we know people need it:** [Cofounder]'s own startup runs 100% cloud/ChatGPT today, despite being able to run local models. That is the exact waste we fix, sitting inside one real company. The market signal is loud: Uber has capped token budgets because costs exploded; enterprise leaders name AI spend as a top-line worry; "token-maxing is over." We will attach the hard number from our own invoice: **[X]% of our spend is frontier models doing mundane or agent tasks a cheaper model handles fine.** _(Pull this before submitting — it's the single most persuasive line in the whole application.)_

**Domain expertise:** [FILL IN — your and your cofounder's real backgrounds. What's already true: you live the token-cost problem daily building an AI product at a startup. Add any of: ML/infra/systems experience, prior things you've built and shipped, why you two specifically are the ones to build this. Be concrete, name real things.]

**Why we picked it:** We kept paying frontier prices for work a cheaper model could do, knew it was wasteful, and didn't fix it because we couldn't trust the swap. If we have that problem, every company running agents has it, and it compounds as agents get more autonomous.

---

## 5. Who are your competitors? What do you understand that they don't?

**Competitors come in two halves, and nobody occupies the middle:**
- **Demand side (routers):** Not Diamond, Martian, Unify, OpenRouter, LiteLLM, Portkey / Cloudflare AI Gateway. They aggregate demand and own no supply, so they can only route among expensive public APIs.
- **Supply side (compute markets):** io.net, Vast.ai, Akash, SF Compute. They aggregate supply and have no routing intelligence, so they list raw capacity and can't prove quality.

The two halves have never been joined, and the split is pure inefficiency: a cut taken at every hop between a router and the compute it can't sell directly. That empty middle, an intelligent router *over a live marketplace of supply*, is the whole opportunity. It's the same relationship as a power grid and the solar panels feeding it, one system, not two companies. The AI-compute version just hasn't been built, and it's ours to take because everyone else has committed to one side.

**What we understand that they don't:**
- **Routing and a compute market are the same operation, artificially split.** Matching a task to the best supplier on price, quality, and latency *is* routing. The market split them by accident; we fuse them, and the fused thing is the only version that's both cheap and trustworthy.
- **The world decentralizes.** When a company's own GPU is the cheapest option, and the neighbor's idle GPU is cheaper still, a public-API router has no answer. We do, because we're a market, not a switch.
- **Routing's real job is trust, not price.** Anyone can send traffic to a cheap model. The unsolved problem is *proving* it was safe, on the customer's own data, which is why companies still overpay. That proof, accumulated across all traffic, is a data asset nobody can clone.
- **Neutrality is structural.** No single lab will ever route your cheap steps to a competitor's model or to your own local box. Only an independent layer can coordinate all supply. The incumbents' business models forbid the thing we're built to do.

One line: **they're optimizing a query; we're positioning for a shift in where compute lives.**

---

## 6. How will you make money, and how much?

**How we charge:**
- **Now (routing):** a share of the savings we prove and deliver. "We cut your bill by $100k, we keep $20k." Pure upside for the customer, trivial to approve.
- **At scale (the grid):** a take-rate on every compute transaction that clears through us, buyers paying, idle-hardware owners earning. Marketplaces monetize far better than proxies, and by then we own both sides.

Either way our revenue is a cut of the compute spend that flows through the grid. So the sizing question is: how big is that flow, and what slice do we take?

**Market anchor (sourced).**
- **IDC:** AI infrastructure spend reaches **~$1 trillion by 2029** (full AI stack, incl. software/services/agentic, ~$1.3T).
- **MarketsandMarkets / Grand View:** the narrower AI *inference* market is **~$250B by 2030**.
- **McKinsey:** **~$5.2 trillion of AI data-center capex by 2030** (out of $6.7T total). This is cumulative build-out capex, not annual spend, it's the backdrop proving the supply crunch, not the flow we tax.

We anchor the addressable flow on enterprise inference/compute **consumption** including self-hosted: **~$500B/yr by 2030**, the conservative midpoint between the narrow inference market ($250B) and the broad infrastructure number ($1T).

**Top-down, 2030 (assumptions stated so they're easy to flex):**

| Assumption | Base case |
|---|---|
| Enterprise AI inference / compute consumption (anchor above) | $500B / year |
| Share routable through a neutral grid (not locked to one hyperscaler's stack) | 30% → **$150B addressable flow** |
| Our share of that flow, as one of a few winners | 5% → **$7.5B/yr running through us** |
| Blended take (savings share on routing + marketplace fee on feed-in) | 10% |
| **→ ARR** | **~$750M** |

**Sensitivity:**
- **Conservative:** $400B spend, 25% routable ($100B), 3% share ($3B flow), 8% take → **~$240M ARR.**
- **Ambitious:** $500B spend, 30% routable ($150B), 10% share ($15B flow), 12% take → **~$1.8B ARR.**

Even the conservative case is a $200M+ ARR business. And the supply crunch (Q3) pushes every one of these numbers up, not down: when compute is scarce, the layer that unlocks idle supply captures more of the value, because it's adding effective supply to a starved market. The bet is that "AI compute" becomes a payroll-sized budget line, and the grid that routes and clears it becomes a category the way card spend became Ramp and Brex.

_(Market size is sourced (IDC / MarketsandMarkets / McKinsey, below); the share and take-rate are our assumptions. The point is the shape: a credibly huge, sourced market, a modest share, a real take-rate, and you're already at hundreds of millions in ARR.)_

**Sources:**
- McKinsey, [The cost of compute: a $7 trillion race to scale data centers](https://www.mckinsey.com/industries/technology-media-and-telecommunications/our-insights/the-cost-of-compute-a-7-trillion-dollar-race-to-scale-data-centers) (~$5.2T AI data-center capex by 2030)
- IDC, [Worldwide AI and Generative AI Spending Guide](https://my.idc.com/getdoc.jsp?containerId=prUS53894425) (~$1T AI infrastructure by 2029; ~$1.3T full stack)
- MarketsandMarkets, [AI Inference Market](https://www.marketsandmarkets.com/Market-Reports/ai-inference-market-189921964.html) & Grand View Research, [AI Inference Market](https://www.grandviewresearch.com/industry-analysis/artificial-intelligence-ai-inference-market-report) (~$250B inference market by 2030)

---

---

## Backing notes (not for the application — for you two to argue over)

**The one execution rule:** never build the supply side before you have the demand. The application leads with the marketplace thesis because that's what makes it fundable and unique. Execution still starts with the router wedge, which is what gives the marketplace its demand and avoids the two-sided cold start that kills marketplaces.

**Riskiest premise to validate:** will a company let a neutral layer route production traffic after it proves savings read-only? One conversation with one eng lead (start with your own) settles it. Worth more than another month of design.

**Other live risks:** frontier prices keep falling (mitigant: aggregate bills still rise, and the privacy/compliance angle doesn't depend on price); the eval/proof layer is genuinely hard to build (it's also the moat); added latency in the critical path (the read-only land motion sidesteps it early); labs/gateways may absorb routing (neutrality is the defense).

**Fill-in checklist before you submit:**
- [ ] Pick the 50-char line
- [ ] Pull the invoice, get the real % number
- [ ] Write the domain-expertise / team paragraph with concrete facts
- [ ] Lock the name + buy the .com
- [ ] Have one eng lead confirm they'd let you route after read-only proof
