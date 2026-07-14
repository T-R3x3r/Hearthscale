# The YC batches, the themes, and the four ideas that survive

_2026-07-14. Output of four independent Opus agents (AI-native services / SaaS challengers / picks-and-shovels / contrarian), each required to WebSearch competitors for every idea and kill what's taken. Built on ~800 companies across W25→S26 plus the Summer 2026 RFS._

---

## THE RULE

Two agents, in completely different lanes, independently derived the same screening criterion and used the same word for it.

The SaaS-challenger agent, asking why SAP survives:

> **The code was never the moat.** Nobody stays on SAP because a general ledger is hard to write. They stay because **nobody can prove a new system does the same thing the old one does.** So the question isn't "did AI make software cheap?" It's: **does the domain have a cheap correctness oracle?**

The services agent, deriving which service businesses to attack:

> **★ An external oracle exists.** Not "checkable in principle" but: *a regulator, payer, or court issues a binding yes/no on every unit of work.* This is not just liability protection — **it is a free ground-truth label on every job you ever do.** No oracle → no corpus → you are a staffing agency with a chatbot.

**Put them together and you have the rule this whole document rests on:**

> ## Where an external oracle issues a binding written verdict on every unit of work, AI cracks the incumbent — and the accumulated corpus of past verdicts becomes a moat nobody else can assemble.
>
> Where correctness can only be established by a human expert, a regulator's judgment, or the passage of time, **AI does not crack the incumbent. It becomes a feature the incumbent ships for free.**

The test predicts the field with unsettling accuracy:

| Domain | Oracle? | What happened |
|---|---|---|
| Chip design | ✅ simulation, formal equivalence | **Cracking.** ChipAgents raised $74M |
| PCB layout | ✅ physics simulation | **Cracking.** Quilter |
| ERP *migration* | ✅ replay 24 months of transactions, diff the GL | **Cracks — and nobody has productised the oracle** |
| Medtech regulatory (MDR) | ✅ the notified body's itemised deficiency letter | **Wide open** |
| Clinical / EHR | ❌ | **Epic shipped native AI charting in Feb 2026** and vaporised the scribe wedge startups spent $550M+ building |
| Insurance core (Guidewire) | ⚠️ partial | **Every** funded AI insurance startup — Convr, Gradient, omni:us, Tractable — chose to *wrap* it, not replace it. When everyone with money and domain knowledge converges on "wrap, don't replace," believe them |
| Validated GxP (Veeva, LIMS) | ❌ the oracle is a regulator, and regulators are getting *more* AI-sceptical | **Graveyard** |
| Legal / scribing / sales AI | ❌ | **Saturated graveyard** |

This is the same finding as [`AGENT-ECONOMY.md`](AGENT-ECONOMY.md) — *generation collapsed in cost, verification did not* — but operationalised as a **screen you can run on any idea in ten seconds.**

---

## The themes (W25 → S26, ~800 companies)

1. **"Replace, don't assist."** The dominant thesis. *AI-Native Service Companies* — don't sell software that helps people do the work; **do the work.** Insurance brokerage, accounting, tax, audit, compliance, healthcare admin.
2. **Agent infrastructure** — saturated. See [`AGENT-ECONOMY.md`](AGENT-ECONOMY.md).
3. **~35 vertical AI agent companies per batch.**
4. **SaaS Challengers** — AI-native replacements for ERP, EDA, industrial systems.
5. **Company Brain / AI OS for companies** — two separate RFS categories.
6. **Training-data brokering** — ~5 per batch.
7. **AI into the physical world** — hardware, robotics, defence, space, agriculture. ~14% of W26 builds hardware.
8. **Dynamic Software Interfaces.**

**~88% of the batch is AI-native. >60% of S25 one-liners say "AI."**

---

## THE TRAP LIST — read this before getting excited

### 🔴 Trap 1: The RFS is a consensus trade

**YC has funded at least four AI-native commercial insurance brokerages** — Harper (W25, $47M Series A), Panta (W26), Casey, Hedge. Panta's launch copy is near-verbatim Harper's.

The RFS is a *public document* read by every ambitious team on earth. If your idea is legible from the RFS, your differentiation can't be the idea (everyone has it) or the model (everyone has the same one). It has to be **execution and distribution** — which is exactly the axis where two people lose to a 400-broker incumbent with 30-year relationships.

**Following the RFS is negative alpha for the median team.** A consensus trade prices in the consensus.

### 🔴 Trap 2: Bench is the gravestone nobody in this cohort has visited

**Bench** — bookkeeping, "tech + service" hybrid, **$113M raised** (Shopify, Bain Capital Ventures), **35,000 US customers**, ~650 staff. **Shut down abruptly on 27 December 2024.** Customers were told to file IRS extensions. Fire-saled three days later. Every post-mortem lands on the same cause: it never achieved the efficiency of the hybrid model.

**That is precisely the business model of the 2025–26 AI-native services cohort, one AI generation earlier.** Alongside it: Zenefits ($4.5B → $2B, ~50% layoffs), Katerra ($2B+, bankrupt), Zume (~$500M, insolvent). David Sacks wrote *The Gross Margin Problem: Lessons for Tech-Enabled Startups* about exactly this cohort.

And today's evidence is **claims, not audited results.** Crete has ~$300M revenue across 20+ acquired firms — but that revenue was **bought, not earned by AI.** The famous "10% → 40% gross margin" is a *stated goal*. The investors funding AI roll-ups list **"overhyped AI value-creation" as their top risk at 68%.**

### 🔴 Trap 3: Commoditisation — and it mostly holds

*If AI does 80% of the work, why doesn't the incumbent just buy the same models?* **They already are:**

- **EY** is rolling out up to **150 agents to 80,000 tax professionals.** **KPMG**: $2B over five years. **Deloitte**: Zora. **PwC**: GL.ai. The Big Four now hire more AI specialists than accountants.
- And the knife-twist: **Basis raised $100M at a $1.15B valuation selling AI agents *to* accounting firms.** The picks-and-shovels layer is **arming your competitor.** Every capability you have is available to the incumbent as a purchase order — and they have the client relationship, the licence, the E&O cover, the data, and no venture-return obligation.

> ### The only answer that survives: win where the incumbent is **structurally blocked**, not merely slow.
>
> Two blockages are real:
> 1. **Partner-comp economics.** A billable-hour partnership *physically cannot* cut price 60% without destroying its own compensation model.
> 2. **Sub-scale fragmentation.** Incumbents too small to buy or run AI at all.
>
> **Pick markets by incumbent structural blockage — never by "AI can do this task."**

### 🔴 Trap 4: The offshoring floor (the criterion that killed the most ideas)

In pharmacovigilance, medical coding, AML alert review and title abstracting, **the real incumbent is not a $150/hr Westerner — it's an Infosys/Cognizant/WNS delivery centre at $10–20/hr.** Your "90% cost reduction" is really a 40% cost reduction against the true competitive floor, and the buyer already lived through one offshoring transition and is bored of the pitch.

**Categories where the labour is still expensive, Western, licensed and un-offshorable are worth 3× more.**

---

## THE FOUR SURVIVORS

Each was the top pick of one agent. All four pass the oracle rule.

---

### 🥇 PARITY — cutover assurance for SAP ECC → S/4HANA

> **You don't sell the migration. You sell the proof that the migration didn't break anything.**

Shadow-run the new S/4HANA instance against live ECC on **24 months of real historical transactions**. Diff every line item across GL, pricing, inventory valuation and tax. Ship the auditor-ready evidence pack.

**Why it's the strongest thing in the SaaS-challenger category:**

- **A hard deadline you don't have to manufacture.** SAP ECC mainstream maintenance ends **31 December 2027**. Roughly two-thirds of ~35,000 customers haven't migrated. Migrations take 18–36 months. **The queue is already impossible and everyone in it is frightened.** Fear is the best-funded emotion in enterprise software.
- **The mechanism is genuinely new.** Cutover assurance was never a product because building the test corpus — enumerating what 20 years of accreted config and custom ABAP *actually does* — was a manual, multi-year, impossible job. **That is exactly the job LLMs just became good at.**
- **Everyone else sells the wrong thing.** Tessera ($60M, a16z) and Nova ($40M+) modernise the *code*. SNP and Syniti move the *data*. The SIs run the *programme*. **Nobody sells the diff.** They all compete on speed; the buyer's actual emotion is fear.
- **The incumbents' conflict protects you.** An SI **cannot credibly audit its own migration.** The player with the most capability (Accenture) is the least able to sell this. That conflict is structural and permanent.
- **Geography is an advantage for once.** German Mittelstand manufacturers on ECC are the densest concentration of this buyer on Earth.

**Killer objection:** it smells like a services business, and the 2027 deadline gives it a shelf life. **The week-one test:** does the assertion library generalise? The read is yes — SAP config isn't infinitely varied; pricing procedures, tax determination and valuation classes are the same ~200 failure modes at every customer. The data plumbing doesn't generalise. Test that before anything else.

---

### 🥈 MDR — the AI-native EU regulatory department for medtech

A German company that, for a fixed annual fee, **is** a medical-device manufacturer's regulatory function. It holds the **EU Authorised Representative** mandate (MDR Art. 11 — mandatory for every non-EU manufacturer). It supplies the **PRRC** (Art. 15 — a named, credentialed human every manufacturer must have). It writes the technical documentation, the Clinical Evaluation Report, the PMS plan and the PSURs, answers the notified body's deficiency letters, and registers everything in EUDAMED.

**Why it wins on the criteria that actually decide a seed-stage company:**

- **The arbitrage is Western.** You're replacing **€150–250/hr Europeans**, not $15/hr offshore teams. That's the difference between a 40% and a 75% gross-margin ceiling. (Notified bodies themselves bill ~**€317/hr** for technical-file review, and raised fees ~15% in 2026 on the deadline crunch.)
- **The oracle is the best in any category screened.** A notified body doesn't just say no — **it sends a numbered, itemised list of exactly why, in writing, per file.** Every job produces expert-labelled training data, free, forever.
- **The deadline sells for you.** Recertification cliffs in **Dec 2027 / Dec 2028**, plus **AI Act high-risk obligations from Aug 2026** — when AI-enabled devices must satisfy the AI Act *and* MDR simultaneously, notified bodies are barely designated for it, and nobody holds institutional expertise. That's a brand-new regulatory skill with no incumbent.
- **The licence gate is *delegable*.** This is the subtlety most people miss: a licence is only a moat if **one holder can supervise a fleet of agents.** A notary or land surveyor must *personally perform* — that's a headcount treadmill. A **PRRC** supervises unbounded machine output. An OpenAI agent can never hold the AR mandate. Neither can a hyperscaler.
- **Geography is a moat.** **Tuttlingen** — 400+ device makers, mostly family-owned, many *actively discontinuing products* because MDR cost exceeds product revenue — plus TÜV SÜD, TÜV Rheinland and DEKRA, all within driving distance. **An SF startup cannot sell to Tuttlingen.**

**Competition (checked):** the incumbents (Obelis, Emergo by UL, MDSS, Johner) are **people-businesses with a portal**. The AI entrants (Panacea, Ritivel) are **US/FDA-focused**. Cruxi is a *directory*. **Nobody is an AI-native EU MDR regulatory department that holds the mandate and sells the outcome.**

**The compounding asset (the answer to "is this venture-scale?"):** by doing the work for a few hundred manufacturers across TÜV SÜD, TÜV Rheinland, BSI and DEKRA, you accumulate **the only cross-notified-body dataset of what gets rejected and why.** No consultancy has more than its own handful. **No notified body has a cross-NB view either** — they see their own applicants, not each other's. That answers the most valuable question in medtech: *"will this pass, and what will they ask me?"* Act 3 is selling AI pre-review **to the notified bodies**, who have a structural reviewer shortage and rising fees because they cannot hire.

**The KPI that decides it, from week one: revenue per human.** A typical RA consultancy runs €150–200k/head. **If this isn't clearing €400k/head by month 18 and heading to €800k+, the thesis is wrong and it's just a consultancy — kill it on that number rather than defend it.**

**Killer objection:** you cannot make the notified body go faster. Your customer's real pain — 12–18 month review queues — is only partly yours to fix, and they know it.

---

### 🥉 ATTESTABLE — the evidence layer that keeps a professional firm insurable

**Carriers are now excluding AI from ordinary professional liability.** Hamilton and Berkley introduced AI exclusions in professional-liability forms; regulators approved **80%+** of the GL exclusion filings from Chubb, Travelers and Berkshire. "Silent AI cover" is vanishing at renewal. **Over 60% of legal professional-liability carriers now ask AI questions at intake** — *do you use AI, do you police it, do you have protocols?* The AI endorsement runs **5–15% over base premium, priced on governance maturity.**

So every professional firm — the 100-year-old accounting practice *and* the AI-native startup trying to replace it — must now produce **evidence of AI controls to stay insurable**, annually, on a date they don't choose. A firm with $50k of malpractice premium faces **$2.5k–$7.5k of AI loading that is explicitly discretionary on documentation.** That's a price anchor that already exists, in a budget line already funded.

**The product:** per-deliverable telemetry an underwriter can actually price. *This return was AI-drafted, reviewed by CPA #4412, took 9 minutes, here's the diff.* **Not a policy PDF** — that market is taken and worthless.

**Act 2:** you accumulate the only real **loss-and-control dataset** in AI-delivered professional work — the raw material to become the MGA and take the premium yourself.

**The buyer is a 60-partner accounting firm in Ohio, not a venture-funded AI startup.** If every AI startup vanished tomorrow, this market grows anyway, because the pressure comes from the **carriers**.

**The 90-day test:** sign one **broker**, not one firm. If a broker will co-market it because it demonstrably improves renewal terms, there's a business. If no broker cares, kill it in a week.

**Killer objection:** firms buy the *cheapest* thing that gets them past the questionnaire, which today is a Word document and a promise. **AIUC** (a published agent standard with 60+ Fortune 500 CISOs, Schellman as accredited auditor, UiPath certified) is one product-strategy meeting away from this — though they aim at AI *vendors* facing a CISO, not professional firms facing a malpractice underwriter.

---

### 🎲 RESIDUAL — become the independent price of used AI compute

**The non-consensus bet. It isn't an AI company at all.**

The AI build-out is being financed with **debt against an asset nobody can price.** Hyperscaler capex passes **$600B in 2026**; financing has shifted from cash flow to bonds; GPU-backed corporate issuance hit ~**$121B in 2025**, 4.3× the 2020–24 average. And the collateral's value is *openly disputed*: **Meta extended server life to 5.5 years** (cutting depreciation ~$2.9B in one year) while **Amazon shortened it to five** and took ~$920M of accelerated depreciation. Burry put the industry's understated depreciation at ~**$176B for 2026–28**. Lenders cannot agree whether a three-year-old GPU server is worth 10% or 60% of cost.

**There is no independent, transaction-based residual index.** CME and Silicon Data are launching compute *futures* — but those index **rental** prices, a different asset. The ITAD firms know the real clearing prices and have every incentive not to publish them.

It pays in **both directions**: in the boom, every lender, lessor, auditor and insurer needs a mark; in the correction, someone runs the liquidations — and the largest concentrated AI-hardware retirement wave in history (H100s displaced by B200s) is already underway. **This is the "who services the wreckage" play, and it doesn't require the wreckage to happen.**

**The assumption:** that at least one lender, auditor, lessor or insurer will pay for an **independent** residual mark rather than accept the borrower's or the OEM's number.

**The experiment (one month, ~€0):** assemble 25–40 *real* secondary transaction prices for A100/H100/H200 from ITAD brokers, liquidation auctions and neocloud fleet sales. Publish a free monthly **"AI Compute Residual Index."** Take it to ten named counterparties — Grenke, Deutsche Leasing, two banks with neocloud exposure, two audit firms, two GPU-backed-debt funds, two insurers. **Does any one of them pay €10–25k for a single fleet appraisal within six weeks?** One paid appraisal proves the buyer exists. Zero — with a live $176B pricing dispute on the table — kills it for a month of phone calls.

---

## The graveyard (checked, do not enter)

| Target | Why it's dead |
|---|---|
| **Mid-market AI-native ERP / GL** | You're 18 months and $200M late. Rillet ($70M Series B, a16z/ICONIQ, >$100M ARR in under a year), Campfire (~$100M, Accel), DualEntry ($90M, $415M val), Nominal, Keel, Basis. |
| **Dynamic Software Interfaces** (an RFS category!) | **Google is open-sourcing the protocol (A2UI).** CopilotKit is free. Superblocks/Retool own the enterprise wedge. The value sits in the primitives — owned by Microsoft, SAP, Salesforce, ServiceNow, all of whom ship generative UI **free** to defend them. |
| **Epic / EHR** | Epic **shipped native AI charting in Feb 2026**, commoditising the scribe wedge startups spent $550M+ building. The template for what happens to every "AI layer on a system of record." |
| **Guidewire / insurance core replacement** | Convr, Altrus, Gradient ($123M), omni:us ($58M), Tractable ($185M) — **all chose to wrap, not replace.** |
| **Veeva / validated GxP** | The compliance moat hasn't moved. Validation cost is regulatory, not technical, and regulators are getting *more* AI-sceptical. Veeva ships its own agents. |
| **Chip design as a platform** | Point tools crack. The platform doesn't — the moat is foundry PDK certification. Synopsys absorbed Ansys ($35B); Cadence took Hexagon D&E ($3.16B). Not a two-person fight. |
| **Medical billing / denials / credentialing** | Slaughterhouse. Aegis (YC), LunaBill (YC), Taiga, RapidClaims, Waystar; Medallion ($130M), Verifiable, Certify, Axuall. |
| **Property tax appeals, duty drawback, debt collection, AML ops, title** | All taken. Ownwell ($54M, 500k customers); Zollback/Caspian/Pax/Charter; Altur (YC), AgentCollect (YC); Greenlite (~$90M); Titl ($2.5M). |
| **Agent certification / agent liability insurance** | Taken and real. **AIUC-1** (published standard, 60+ Fortune 500 CISOs, Schellman accredited auditor, UiPath certified). Insurance: Corgi, Armilla, Testudo, Klaimee, Mount AI, Vouch, **Munich Re**. |
| **Pharmacovigilance** | Biggest market ($7.9B→$16.5B), **worst first company.** True cost floor is a Cognizant delivery centre, not a €200/hr consultant. Buyer is pharma procurement, which won't sign a two-person vendor. Graph AI already raised from Bessemer with an enterprise-veteran team. **Take it only with a co-founder who has sold to Big Pharma.** |
| **US customs brokerage** | Best legal moat found (CBP guidance says AI *cannot* replace a licensed broker) — but 7+ funded teams already there: Zollback, Caspian, Pax AI, Tarifflo, Amari, KlearNow, Charter. |

---

## The recommendation

**PARITY and MDR are the same company shape**, and it's the shape this entire project has been converging on for two days:

> **An external oracle issues written verdicts. You do the work, accumulate the corpus of past verdicts, and sell the ability to predict them. The corpus is the moat, and it is the one asset the labs, the hyperscalers, and the incumbents structurally cannot assemble.**

PARITY: the *auditor* judges the migration. MDR: the *notified body* judges the technical file. Both are German, both have a hard deadline doing the selling, both replace expensive Western labour, and in both cases **the verdicts nobody else can collect are the thing that turns a services business into a company.**

**Pick one and make five phone calls this week.** For PARITY: any Mittelstand manufacturer mid-migration — *"what are you most afraid of on cutover weekend?"* For MDR: any Tuttlingen device maker — *"what did your last notified-body deficiency letter cost you?"*

That is still, after eighteen ideas and four documents, the only thing that has never been done.
