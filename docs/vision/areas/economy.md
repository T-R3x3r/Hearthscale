# Economy

Status: exploratory design, October 2026. Nothing here is implemented unless "What exists today" says so. All amounts and percentages that are not decided prices are examples or founder choices.

## Goal

Makers sell apps and models, contributors sell compute, and people pay with one platform currency. Hearthscale earns from its plans and from a small cut of each transaction. Usage metering pays makers by measured use (goals d and e).

## End state

- **Store with paid apps.** "Steam for local AI apps". Anyone builds, distributes and sells apps, and the developer keeps the customer.
- **Model hub.** Makers share fine-tunes and small specialised models. Fees stack along the chain from base model to fine-tune to app.
- **Credits.** One currency for apps, model fees, compute and cosmetics. Paid credits and bonus credits stay apart. Makers get paid only from credits that other people spent.
- **Metering.** Signed hourly counts of use, required only for paid items. The money of each paying account goes only to what that account used.
- **Trust of makers.** Published rules, signed statements, a dispute window, and no change that acts on the past.

## What exists today

- **Free store.** The registry polls GitHub releases, scans each package, verifies builds and serves a public catalogue. The client installs with consent and updates ([registry.ts](../../../apps/api/src/market/registry.ts), [scan.ts](../../../apps/api/src/market/scan.ts), [verify.ts](../../../apps/api/src/market/verify.ts)).
- **No purchase.** `payment` is only a disclosure flag: free, optional or paid. No purchase, entitlement or payout exists ([BACKLOG.md](../../BACKLOG.md), "Accounts and payments"). The site already says that "a purchase pays that developer" ([App.tsx](../../../apps/landing/src/App.tsx)).
- **Models.** A 4-model catalogue, Hugging Face Explore with pinned digests, GGUF import and weekly performance reports. Marketplace kinds exclude models ([schema.ts](../../../packages/db/src/schema.ts)).
- **Counts.** `hearthd` measures tokens per request and units per media job ([measurements.rs](../../../apps/inference/hearthd/src/measurements.rs)). The hourly `model_usage` event goes to PostHog only while an optional switch is on, and it has no signature ([telemetry.ts](../../../packages/contract/src/telemetry.ts)). Each Server holds an ed25519 key that an account links ([link.rs](../../../apps/inference/hearthd/src/link.rs)).
- **No currency.** No payment provider, ledger or credits exist.

## Design

### Store and paid apps

- Extend the current Marketplace. Do not build a second store.
- Add purchase, refunds, ratings, download counts and payouts.
- Packages come from public GitHub releases today. A paid package needs a gated download host or an entitlement check in the Platform.
- Hearthscale sells to the person, and makers get payouts.

### Model hub

- Models become a Marketplace kind with a dependency graph.
- The app manifest declares the models that the app uses, so the Marketplace can show and settle the fee stack.
- Models earn in two ways. Metered remote use, such as community compute, pays per use with stacked fees. Local use pays through an unlock price, a share of the app sale or the plan pool.
- "Run on metered compute only" listings keep private weights off buyer devices.
- Adapters (LoRA and similar) must load in the runtimes.

### Credits, copied from Civitai's Buzz

| Civitai mechanism                                      | Hearthscale version                                                                                                    | Verdict        |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | -------------- |
| One integer unit at a round price (1,000 Buzz = 1 USD) | One credit for apps, model fees, compute and cosmetics. The ratio is a founder choice.                                 | Copy           |
| Colours by payment rail and content                    | One visible currency                                                                                                   | Skip           |
| Bought Buzz and free Blue Buzz                         | Paid credits and bonus credits. Bonus credits are spent first, and a maker paid with bonus credits gets bonus credits. | Copy           |
| Bundles with a size bonus                              | Top-up packs with a size bonus and a Supporter bonus                                                                   | Copy           |
| Append-only typed ledger with idempotent ids           | One ledger in `apps/api` with a type for every leg: hold, release, fee, refund                                         | Copy           |
| Small capped rewards and a membership multiplier       | Bonus credits for verified acts only                                                                                   | Copy with care |
| Referral paid on the spend of the new user, one level  | The same                                                                                                               | Copy           |
| Created compensation (25% of each generation)          | Nothing. Every credit that turns into money traces to a purchase.                                                      | Skip           |
| Maker-set fees per use that stack                      | Fees along base model, fine-tune and app, shown before the spend                                                       | Copy           |
| An app budget with a daily limit and an author fee     | A lasting grant "spend up to N credits a day" per app, a "spent today" chip and an author fee per action               | Copy           |
| A pool with a changing value; membership to cash out   | A fixed, published rate per paid credit, paid monthly above a threshold after a hold. No plan controls who can earn.   | Change         |
| Bounties with escrow; a creator shop                   | Bounties for apps, fine-tunes and fixes; a cosmetics shop apart from earned items                                      | Copy           |
| Change by proposal with a feedback window              | Rule changes by proposal, never acting on the past                                                                     | Copy           |

Civitai sells compute that it owns. Hearthscale owns no GPUs, so most spend passes through to contributors and makers.

### Metering

**Principle:** a changed client can only move its owner's own money, and only at a loss.

- **Two tiers.** "Usage metering" is required while the person uses a paid app, a pool-funded item or community compute. The existing "Share usage data" switch stays optional. Free apps and free models never need metering.
- **Closed schema.** Counts only: no text, prompts, file names, outputs or memory. A viewer shows what is sent. Paid items work offline for a grace period.
- **What is counted.** `hearthd` counts tokens, busy time, images, audio and video per model, keyed by the digest of the weights. `hearthp` counts the same units per app, plus "engaged days" and foreground time.
- **Signing.** Each program signs its hourly record with its linked key and chains it to the record before it. For remote jobs, both sides sign a receipt, and only units that appear in both records count.
- **Transport.** The existing telemetry queue, sent to a new `POST /api/meter` and into ledger tables, not to PostHog.

### Payouts

- **Per-user split.** A published share p of the net revenue of each paying account forms that account's pool. A published constant a splits it into an app part (by engaged days) and a model part (by weighted units). Each model passes a share up its declared parent chain.
- **Compute providers** get paid per confirmed unit from the credit stack, never from the plan pool.
- **Fraud rules:**
  - Count only paying accounts, and cap counts per day.
  - Require a minimum number of paying accounts per maker.
  - Hold payouts until the month closes.
  - Compare tokens per hour with the measured speed of the device.
  - Flag records from unknown builds.

| Step (example values)              | Value                                                                    |
| ---------------------------------- | ------------------------------------------------------------------------ |
| Net revenue of one 5 USD Supporter | 4.50 USD                                                                 |
| Pool share p = 40%                 | 1.80 USD                                                                 |
| App part with a = 50%              | 0.90 USD: app A gets 0.60 USD for 20 engaged days, app B 0.30 USD for 10 |
| Model part                         | 0.90 USD: fine-tune X gets 0.675 USD, model Z gets 0.225 USD             |
| Parent share of X = 30%            | The base maker gets 0.2025 USD                                           |
| Most that a fraudster can redirect | 1.80 USD of each 5 USD that the fraudster pays                           |

### Rules that keep the trust of makers

Publish the rules, thresholds, p, a and the weights before launch. Change them only for the future. Never bill makers on platform counts. Count engagement, never installs. Give signed statements with a dispute window. Unity's install fee failed because it broke most of these rules.

### Revenue

10,000 Supporters at 5 USD a month give 600,000 USD a year. At an example cut of 10%, transactions must reach 6 million USD a year to give the same. Only 2% of 44 top AI-native web products charge transaction fees. Thus the plans carry revenue until the flywheel turns fast.

## What to build, by phase

| Phase | Work                                                                                                                                                                                              |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Nothing that moves money. A local stats page uses the existing counts.                                                                                                                            |
| 3     | Two-party signed receipts                                                                                                                                                                         |
| 4     | A payment provider, entitlements, the ledger, credits and top-ups. Paid apps and models as a Marketplace kind. Required metering, the per-user pool, payouts, maker statements and fraud signals. |
| 5     | Contributor payouts and the earnings monitor                                                                                                                                                      |

## Open decisions

Decisions 1–6, 13 and 39 in [build-plan.md](../build-plan.md): the credit unit, the platform cut, cash-out, pool parameters, Supporter contents, maker fee rules, items and the cosmetics shop, and plan enforcement.

## Risks

- No data shows yet that consumers pay for local AI apps.
- No platform pays model makers for local use yet. This design is new.
- Fraud attacks pooled payouts. The per-user split limits it.
- Non-technical people may reject required metering.

## Research

- [research/economy/civitai-currency-model.md](../research/economy/civitai-currency-model.md)
- [research/economy/usage-metering-and-payouts.md](../research/economy/usage-metering-and-payouts.md)
- [research/economy/marketplace-economics-and-currency.md](../research/economy/marketplace-economics-and-currency.md)
- [research/market/apps-and-central-agent.md](../research/market/apps-and-central-agent.md)
