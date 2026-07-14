# The accountable authorship layer

_A second, separate company idea — not a variant of the router. Written 2026-07-14. Status: **promising, unvalidated.** Read [`IDEA-INVENTORY.md`](IDEA-INVENTORY.md) for how it sits against the other ideas._

---

## The one-liner

> **A verified human signs their work as they create it, staking a persistent reputation. Platforms drowning in AI slop pay to verify that signal. Over time each human accumulates a portable, provable body of authentic work — which they can *choose* to license to the AI labs that are running out of exactly this, and get paid for it.**

Not "AI detection." Not "a human-only internet." **An accountable authorship layer.**

---

## Why now — and this one has a date, not a vibe

| Signal | Evidence |
|---|---|
| **Labs are already paying enormous sums for human data** | Deals run **$25M–$250M**; [News Corp ≈ $50M/yr, Amazon–NYT $20–25M/yr](https://qz.com/ai-training-data-pricing-licensing-deals-market-052126). The term of art in these deals is *"uncontaminated human data."* |
| **The market shifted from buying to renting** | Licensing moved from static dumps to **continuously refreshed supply** — ~30 live-access deals by 2026, up from 2 in 2023. A provenance network produces exactly this. |
| **The supply is running out** | Epoch AI: the stock of public human-generated data is fully utilised **between 2026 and 2032**. |
| **Synthetic data poisons the well** | Model collapse begins within **5–10 generations** of training on synthetic output. The tails go first — the rare, important cases — then everything converges to the average. |
| **Platforms are actively shopping for a vendor** | [Reddit went into "panic mode" over AI slop and is exploring third-party "verify humanity" services.](https://www.biometricupdate.com/202505/proof-of-personhood-protocols-jockey-to-establish-networks-of-verified-humans) That is a named buyer with a budget, looking now. |
| **Regulation lands in three weeks** | [EU AI Act Article 50 makes machine-readable marking of AI-generated content mandatory from **2 August 2026**](https://www.rightsdocket.com/insights/what-is-c2pa), with C2PA as the recommended metadata layer. |

**The scarcity deepens every day *because of AI's own success*.** That's the engine.

---

## The two traps — and why the obvious version of this idea fails

### ❌ Trap 1: "A watermark that proves a human wrote this"

**You cannot cryptographically prove a human authored a text.** Any process signal — keystrokes, timing, pauses, edit history — **can be replayed by a script**. A human-typing simulator that plays back AI text with realistic keystroke dynamics is a weekend GitHub project, and it only has to work *once* to destroy trust in the watermark permanently. Detection is an arms race against the models themselves, and you lose it by construction.

**✅ The fix: build accountability, not proof.**

You can't prove Simon wrote it. You *can* prove that **a verified, persistent, reputationally-staked human signed it and claimed it as their own** — and make lying costly, auditable, and permanent. That's **notarisation, not detection**. It's how signatures on contracts have always worked: a signature isn't proof you drafted the document, it's an accountable commitment that you stand behind it.

### ❌ Trap 2: "Sell the human-created data to labs" (as originally conceived)

The product says *"we protect human authenticity."* The revenue says *"we harvest human output and sell it to AI labs."* **Those are at war**, and users will smell it instantly. *"The human-authenticity company sold your writing to OpenAI"* is a company-ending headline, and it's the predictable one.

It's also a bad business on the merits: **you don't own the content**, and random writing is near-worthless as training data. Labs pay $50M/yr for the *WSJ archive*, not for "can we move the 3pm to 4pm."

**✅ The fix — the design principle the whole company rests on:**

> ## The human must be the beneficiary, not the product.

Which yields two clean revenue models instead of one dirty one (see *Business model* below).

### ❌ Trap 3: Email is the wrong wedge

Nobody is in acute pain about AI-written email — a colleague drafting a note with Claude harms no one, and it's already socially normal. Email is also a federated 40-year-old protocol where a watermark is worthless unless the *recipient's client* renders and trusts it. Brutal two-sided cold start, for a problem nobody is bleeding from.

**✅ Go where people are actually bleeding:** **hiring** (employers drowning in thousands of AI applications — urgent, budget-holding), **UGC platforms** (Reddit, literally shopping), **marketplaces** (fake reviews), **publishers/journals** (who need to prove human authorship *and* are already licensing data to labs — a beautiful overlap).

Email can come later, once the signature already means something.

---

## The mechanism: can a verified human just post AI content?

**Yes — and that is the design, not a hole.**

Banning AI is unenforceable *and* wrong (spellcheck, translation, research and editing are legitimate; nearly all good work in 2026 involves some AI). A badge that just means "a human pressed publish" is **worse than useless — it's a laundering service for AI slop with a checkmark on it.**

> ### Using AI is not the offence. **Lying about using AI is the offence.**

### The label — a nutrition label, not a purity test

At publish time the human declares AI's role and **signs the declaration**:

| Label | Meaning |
|---|---|
| **Human-authored** | The thinking and the words are mine. |
| **Human-authored, AI-assisted** | I wrote it; AI edited, checked, or translated. |
| **AI-drafted, human-verified** | AI wrote it; I reviewed it and I stand behind it. |
| **AI-generated** | Machine output; I'm just publishing it. |

Nobody is banned from any tier. You are accountable for the **accuracy of your label**. Exactly like "organic" or "handmade": nobody bans machinery — they require truthful disclosure and punish false claims.

---

## What it looks like in practice (the hiring case)

**Once, ever.** Simon proves personhood (government ID, biometric, or piggyback on World ID). He gets a persistent keypair bound to one real, accountable human. Pseudonymous in public, unmaskable for fraud — like a company director.

**As he writes.** He drafts in a surface that observes the *process* — a browser extension, an editor plugin, or an SDK the platform embeds. It records a **process attestation**: revisions, pauses, backspaces, paste events — the shape of how the thing came to be. It signs a **hash of the trail, not the content**, so it's evidence, not surveillance.

**At submit.** He picks the label and signs. The signature bundles *the claim* + *the evidence* + *his identity*.

**What the employer sees:**

```
✅ Verified human · Human-authored, AI-assisted
   Simon K. · verified identity · 4 years of signed work · no disputes
   Drafted over 40 min, 3 substantial revisions. AI used for grammar.
```

And the employer can finally do the thing they cannot do today: **discard the 4,000 unverified AI submissions and read the 60 real ones.** *That* is the product they'd pay for.

---

## What actually stops someone pasting ChatGPT and claiming "human-authored"

Four things, stacked. None is a wall — together they're an economic deterrent.

1. **Identity is scarce and expensive.** Personhood verification means you get *one*, and it costs real effort. You can't spin up 10,000.
2. **The process trail makes lying auditable.** Claim "human-authored" but the trail shows a single 2,000-character paste? Not proof of fraud — but permanent *evidence*, sitting there, ready to be examined.
3. **The signature is a bond, not a claim.** You stake a persistent reputation accumulated across everything you've ever signed.
4. **Getting caught taints your entire back catalogue** — it's all signed by the same key. **The incentive to cheat shrinks as your identity becomes more valuable.** Someone with four years of verified work has everything to lose; someone with nothing to lose also has nothing worth selling.

Plus a **challenge mechanism**: anyone can dispute a label; the author must produce the evidence. You audit what's contested, not everything. (This is how academic misconduct and patent claims work, and it scales.)

### The honest security model — say this out loud

**A determined, sophisticated liar can beat this.** They can script a fake keystroke trail that replays AI text. Do not pretend otherwise — a YC partner will ask, and a hand-wave is fatal.

But: **you don't need to stop the liar. You need to stop the flood.**

The platforms' problem is not the one clever fraudster — it's the *ten thousand* AI applications and the *million* slop posts. That volume only works because identities are free and lying is costless. **Make identities scarce and lying destructive, and spam at scale becomes uneconomic**, even if a single determined adversary still gets through. Every trust system in the world makes this bargain. Passports get forged. Audits get fooled. They work anyway, because they change the *economics*.

---

## Business model — three acts, and each one earns the next

**Act 1 — Sell the verification, not the data.** Buyers are the platforms drowning in slop: hiring/ATS, Reddit-class UGC, marketplaces, publishers, journals. Per-verification pricing. **Your incentive is purely to be trusted, and trust is the product.** Perfectly aligned. There is a buyer shopping *today*.

**Act 2 — An opt-in, revenue-shared data marketplace.** Verified humans **choose** to license their authenticated work to labs, and **get paid**. You take a cut; your provenance certificate is what makes the data command a premium over a scraped dump. This is a **rights marketplace where the human is the seller, not the inventory.**

> **Unlike the grid's broken bridge, this one is aligned.** Enterprise GPU owners will *never* sell idle capacity to strangers (compliance forbids it). But humans *want* to be paid for their data. Act 1 doesn't poison Act 2 — it **supplies** it. The verified-human network accumulates for free while you sell verification.

**Act 3 — Human-only spaces.** Once you have verified humans, gated spaces fall out naturally. This is the thing Simon originally wanted, and it's the *third* act, not the first.

### The loop that makes it elegant

The labs pay a **premium for the top label** — genuinely human-authored text is the scarcest input in the world. So the data marketplace prices the labels differently:

> Human-authored → highest price. AI-assisted → less. AI-generated → worthless (they already have infinite).

Which means **the human who genuinely writes it themselves earns more.** The economics don't merely *permit* honest labelling — they **pay for real human authorship.** You've built a market that pays people to keep being human, funded by the very industry making humanity scarce.

And the labs become your **enforcement partner**: anyone signing AI text as human is poisoning the exact dataset they're paying a premium for.

---

## Competition — not zero, but the seam is real

- **World / Tools for Humanity** (Sam Altman's) — the big threat. Proof-of-personhood via iris; [now pivoting to enterprise proof-of-humanity with fees](https://www.biometricupdate.com/202606/world-shifts-from-crypto-identity-experiment-to-enterprise-proof-of-humanity). Also Humanity Protocol, Civic, HumanCode, Holonym, Privado.
- **C2PA** — owns media provenance; EU-endorsed; Adobe/Microsoft behind it; spec v2.3 (Feb 2026).

**The seam:** they prove *"you are a unique human."* C2PA proves *"this media was AI-generated."* **Nobody proves "a human authored this text, and is accountable for it."** Personhood ≠ authorship.

**Strategy: build *on* them, not against them.** Take World ID's personhood layer and C2PA's manifest format; add the **authorship-and-accountability layer for text** on top.

---

## Why this beats the router

- **It gets stronger if AGI arrives**, not weaker. (Every AI-cost-optimisation idea dies on abundant intelligence; every *human* idea gets more valuable.)
- The scarcity **deepens automatically** with AI's success — no market timing required.
- **A dated regulatory tailwind** (2 Aug 2026), which the grid never had.
- The buyer is **in acute pain today** and publicly shopping.

---

## Top risks (attack these before committing)

1. **The spoofing arms race.** Can the process attestation survive a serious adversary? (Mitigation: accountability + stake, not detection. But this needs a red-team.)
2. **Do platforms actually pay, or do they just eat the slop?** The whole Act-1 revenue rests on this.
3. **Altman's World simply extends up into authorship.** They own the layer below us and have vastly more capital.
4. **Two-sided adoption.** A signature is worthless until enough platforms render and trust it.
5. **Privacy blowback on process capture.** Recording *how* someone writes is intimate. The "hash the trail, not the content" design is load-bearing and must be airtight.

---

## The one experiment (do this before writing any code)

**Reddit is publicly shopping for this. Hiring platforms are bleeding.** Call three of them this week and ask a single question:

> *"What would you pay to know a submission came from an accountable human?"*

If they shrug, this dies cheap. If they lean in, there's a company — and unlike the grid, you'll have learned that **before** building anything.
