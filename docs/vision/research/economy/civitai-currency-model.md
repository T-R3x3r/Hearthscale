# Civitai's Buzz economy and the currencies of similar model-sharing platforms (state as of 2026-10-20)

Scope and method:

- This note describes how the economies work as mechanisms. Laws, payments regulation, tax and compliance are out of scope by the founder's rule and are not discussed.
- Primary sources:
  - Civitai's own pages and announcements, fetched directly.
  - **Civitai's open-source code**, a shallow clone of `github.com/civitai/civitai` at commit `675eda0`, committed 2026-10-20. The code shows the real constants and rules, not the marketing copy.
  - The sites and help pages of the other platforms.
- This note does not repeat the earlier `docs/vision/research/economy/marketplace-economics-and-currency.md`. It deepens its Civitai section and corrects it where newer facts exist.
- Searches used: 32 web searches.
- Code links point to `main`. The values quoted were read at commit `675eda0`.

---

## 1. Buzz: every colour, how it is bought, earned and spent

### Takeaway

Buzz is one unit with a fixed purchase price: 1,000 Buzz = 1 USD. It is held in several separate "colour" accounts.

- What separates the colours is **how the Buzz was obtained**: card purchase, crypto purchase or free reward.
- That decides **what it may buy** (SFW only or also NSFW) and **whether it can ever become cash** (bankable or not).

The colours today:

- **Yellow** is bought with crypto. It is NSFW-capable, bankable, and lives on civitai.red.
- **Green** is bought by card. It is SFW-only, bankable, and lives on civitai.com.
- **Blue** is free and earned. It cannot be bought or banked, and it is SFW-only unless the holder is a member on civitai.red.
- **Red** is a purchasable NSFW colour that exists in code but is switched off.

Free Blue comes from a long list of small, capped engagement rewards that membership multiplies. Paid Buzz is spent mainly on on-site generation and training, and then on a growing list of social and creator goods.

### Cited Findings

**The colours and the ledger accounts**

- The code has nine account types:
  - spend accounts `blue` (API name `Generation`), `green` (`Green`), `yellow` (`User`) and `red` (`FakeRed`);
  - bank accounts `creatorProgramBank` and `creatorProgramBankGreen`;
  - cash accounts `cashPending` and `cashSettled`;
  - a legacy `club` account.
    — [civitai `packages/civitai-buzz/src/account-types.ts`](https://github.com/civitai/civitai/blob/main/packages/civitai-buzz/src/account-types.ts)
- The per-colour flags in the code:

  | Colour | Purchasable | Bankable | NSFW | Disabled |
  | ------ | ----------- | -------- | ---- | -------- |
  | blue   | no          | no       | –    | –        |
  | green  | yes         | yes      | –    | –        |
  | yellow | yes         | yes      | yes  | –        |
  | red    | yes         | –        | yes  | yes      |

  Code comment on the purchasable types: "The currencies a real-money purchase can be credited in. Notably excludes `blue`, which is free." — [civitai `src/shared/constants/buzz.constants.ts`](https://github.com/civitai/civitai/blob/main/src/shared/constants/buzz.constants.ts)

- The colour credited by a purchase is derived on the server from the domain: `green` on the green/.com domain, otherwise `yellow`. The server re-derives it "so a modified client can't pick a colour it didn't pay for". — [buzz.constants.ts](https://github.com/civitai/civitai/blob/main/src/shared/constants/buzz.constants.ts)
- Red Buzz "has been temporarily disabled in production. All references have been updated to use Yellow Buzz while keeping the infrastructure in place". — [civitai `docs/feature/red-buzz-restoration-guide.md`](https://github.com/civitai/civitai/blob/main/docs/feature/red-buzz-restoration-guide.md)
- How the colours were introduced (Oct 13, 2025):
  - Civitai Green became "a fully standalone platform with its own Buzz economy, creator program, and credit card payments".
  - "Blue Buzz on both Civitai.com and Civitai Green is now SFW-only. NSFW generations on Civitai.com will require Yellow Buzz."
  - The official explainer: "Blue Buzz = Universal SFW currency … Green Buzz = Civitai Green exclusive … Yellow Buzz = Civitai.com exclusive (the wild west currency)".
  - Creators "are compensated in the Buzz type used to generate content".
  - Training with Blue stays allowed.
    — [Civitai, "Civitai Green Gets an Upgrade (+ Important Changes to Blue Buzz)", 2025-10-13](https://civitai.com/articles/20211)
- After the Apr 2026 domain split (civitai.com is SFW and card-paid, civitai.red is NSFW and crypto-paid):
  - "You can't convert between Green Buzz and Yellow Buzz: Green is bought with cards and has to stay tied to SFW, Yellow is bought with crypto and lives on Red."
  - "Blue Buzz (the earned rewards currency) works on both: SFW gen on either site, and NSFW gen on Red if you have a Membership."
  - The reason: "card processors don't want any path, direct or indirect, where a card purchase funds NSFW generation."
    — [Civitai, "Two Front Doors", 2026-04-09](https://civitai.com/articles/28369)
- Rewards were moved from Yellow to Blue in Feb 2025. The stated purpose was "ensuring that creator compensation is tied to actual Buzz spending rather than simple engagement metrics. This helps prevent potential gaming of the system". — [Civitai, "Evolving Our Creators Program: The Next Chapter", 2025-02-01](https://civitai.com/articles/11163)
- **The colour is preserved on payment, to stop a free-to-cash loop.** A design note for letting creators accept Blue for paid access warns that the default destination is Yellow "regardless of what the buyer spent". Wiring Blue in without changing that "you have built a free-credit-to-cash conversion: farm blue from rewards, spend it on a cooperating creator's version, creator withdraws yellow." The rule adopted: "when the buyer pays blue, the creator receives blue." The note is marked "proposal, nothing implemented". — [civitai `docs/blue-buzz-paid-access-plan.md`](https://github.com/civitai/civitai/blob/main/docs/blue-buzz-paid-access-plan.md)

**Buying Buzz: price, bundles, bonuses, rails**

- The rate and the purchase limits:
  - `buzzDollarRatio: 1000` (1,000 Buzz = $1).
  - The purchase limit is a minimum of $5 per charge (`minChargeAmount: 500` in the app's constants; $1 minimum and $5 minimum on Stripe in the shared constants) and a maximum of $5,000 per charge (app constants).
    — [civitai `src/server/common/constants.ts`](https://github.com/civitai/civitai/blob/main/src/server/common/constants.ts); [buzz.constants.ts](https://github.com/civitai/civitai/blob/main/src/shared/constants/buzz.constants.ts) (the two files' limits differ; the shared one lists a maximum of $999,999.99)
- Bulk bonuses by purchase size:

  | Purchase              | Bonus |
  | --------------------- | ----- |
  | ≥ 250,000 Buzz ($250) | +10%  |
  | ≥ 300,000             | +15%  |
  | ≥ 400,000             | +20%  |

  — [constants.ts `buzzBulkBonusMultipliers`](https://github.com/civitai/civitai/blob/main/src/server/common/constants.ts)

- Membership purchase bonuses are 5% (Bronze), 10% (Silver) and 20% (Gold). The purchase UI says the membership bonus "takes priority over bulk bonuses" (the larger multiplier applies). — [civitai.com/pricing](https://civitai.com/pricing); [civitai `src/components/Buzz/BuzzPurchase/BuzzPurchaseImproved.tsx`](https://github.com/civitai/civitai/blob/main/src/components/Buzz/BuzzPurchase/BuzzPurchaseImproved.tsx)
- The package list itself is read from the payment provider's product catalogue, not from code. — [civitai `src/server/services/stripe.service.ts` `getBuzzPackages`](https://github.com/civitai/civitai/blob/main/src/server/services/stripe.service.ts)
- Payment rails:
  - Fixed fees: NowPayments $1.00 fixed fee; Coinbase $0. — [constants.ts](https://github.com/civitai/civitai/blob/main/src/server/common/constants.ts)
  - Redeemable gift codes prefixed `SH-` and `KG-` (the KG codes are Kinguin retail gift cards) count as purchase revenue for the creator pool. — [civitai `src/server/services/creator-program.service.ts` `getPoolValue`](https://github.com/civitai/civitai/blob/main/src/server/services/creator-program.service.ts)
  - Civitai describes "Gift cards through retail partners like Kinguin. A new Wholesale Program." — [Civitai, "Three Years of Building in the Storm", 2025-11-11](https://civitai.com/articles/22350)
- Rail history:
  - January 2025: an ultimatum from processors to remove NSFW.
  - From May 2025: "survival mode without traditional payment processing. Gift cards. Crypto experiments. ZKP2P."
  - "Buzz purchases drop[ped] from 29.5K users in April to 13.8K last month" (i.e. September 2025).
    — [Civitai article 20211](https://civitai.com/articles/20211)

**Earning free Blue Buzz (all rewards credit `blue`)**

Amounts are per event, before the membership multiplier. — [civitai `src/server/rewards/active/*`, `passive/*`](https://github.com/civitai/civitai/tree/main/src/server/rewards)

| Reward                                                                  | Award                                      | Cap                           |
| ----------------------------------------------------------------------- | ------------------------------------------ | ----------------------------- |
| Daily boost (claim)                                                     | 25                                         | 25/day                        |
| First post of the day                                                   | 25                                         | 25/day                        |
| First 3 follows a day                                                   | 10                                         | 30/day                        |
| Encouragement (reacting to others' content)                             | 2                                          | 100/day                       |
| Good content (each user who reacts to your content of the last 30 days) | 2                                          | 100/day                       |
| Content collected by someone                                            | 2                                          | 100/day                       |
| Image posted to a model you own                                         | 50                                         | 50,000/month; 5,000 per model |
| Accepted report                                                         | 50                                         | 1,500/month                   |
| Generator feedback                                                      | 4                                          | 40                            |
| Ad watched                                                              | 1                                          | 100                           |
| Remix accepted into your gallery                                        | 20                                         | 100/day                       |
| Sticker placed on your content                                          | 10                                         | 100/day                       |
| Referral (legacy, signup-based)                                         | 500 to the referrer and 500 to the referee | –                             |
| Onboarding bonus                                                        | 100                                        | –                             |

- Sources for the last two rows: referral rewards — [`userReferred.reward.ts`, `refereeCreated.reward.ts`](https://github.com/civitai/civitai/tree/main/src/server/rewards/active); onboarding bonus — [buzz.constants.ts](https://github.com/civitai/civitai/blob/main/src/shared/constants/buzz.constants.ts).
- **The membership multiplier on rewards:** "1.5x Bonus Blue Buzz on daily rewards" (Bronze), 2.5x (Silver) and 4x (Gold). — [civitai.com/pricing](https://civitai.com/pricing)
- **Bonus events on top of the membership multiplier:** temporary bonus events multiply rewards further. The code mentions "a legitimate 20x bonus event (gold's 4 times MAX_GLOBAL_BONUS of 5)". — [civitai `src/server/rewards/multiplier.ts`](https://github.com/civitai/civitai/blob/main/src/server/rewards/multiplier.ts)
- **Operator controls:** operators can switch any reward off or change its amount and cap through a live config, without a deploy. — [civitai `src/server/rewards/reward-config.ts`](https://github.com/civitai/civitai/blob/main/src/server/rewards/reward-config.ts)
- **The current referral program is spend-triggered:**
  - The referee gets "25% of tier's monthlyBuzz as Blue Buzz (one-time)" on their first paid membership.
  - The referrer gets 1–3 Referral Tokens per paid month (Bronze 1, Silver 2, Gold 3), up to month 3, plus "10% of purchase amount as Blue Buzz" on the referee's Buzz purchases.
  - There is a 7-day settlement. Tokens are redeemed for temporary membership perks.
  - Explicit non-goals: "Multi-tier / MLM-style cascading rewards" and "Cash payouts to referrers (rewards stay in-platform: tokens, blue buzz)".
    — [civitai `docs/features/referral-program.md`](https://github.com/civitai/civitai/blob/main/docs/features/referral-program.md)

**Earning paid-colour (Yellow/Green) Buzz, i.e. money other users spent on your work**

- **Generation compensation:** "Civitai creates Buzz equal to 25% of what the person paid, and splits it between the creators of the models they used. Nobody pays for that Buzz: Civitai creates it." — [civitai `src/shared/constants/banking-change-notice.constants.ts` (approved email copy for the Nov 1, 2026 change)](https://github.com/civitai/civitai/blob/main/src/shared/constants/banking-change-notice.constants.ts)
- **Generator tips:**
  - The generator form adds an opt-out creator tip computed as a percentage of the base cost. The default is `creatorTip: 0.25`, i.e. 25%, and the user can edit it.
  - A separate `civitaiTip` (to the platform) defaults to 0.
    — [constants.ts](https://github.com/civitai/civitai/blob/main/src/server/common/constants.ts); [civitai `src/components/ImageGeneration/GenerationForm/GenerationCostPopover.tsx`](https://github.com/civitai/civitai/blob/main/src/components/ImageGeneration/GenerationForm/GenerationCostPopover.tsx)
- **Direct tips:** the minimum is 50 Buzz (`minTipAmount: 50`), and `maxEntityTip: 2000` is the per-item limit. — [buzz.constants.ts](https://github.com/civitai/civitai/blob/main/src/shared/constants/buzz.constants.ts)
- **The ledger's transaction types show every earning and spending path.** They include:
  - Tip, Dues, Generation, Boost, Incentive, Reward, Purchase, Refund;
  - Bounty, BountyEntry, Training, ChargeBack, Donation;
  - ClubMembership, ClubWithdrawal, Withdrawal, Redeemable, Sell;
  - Compensation, Appeal, Bank, Extract, Fee, Bid;
  - LicenseFee, AppAuthorFee and ServiceEscrow.

  — [buzz.constants.ts `TransactionType`](https://github.com/civitai/civitai/blob/main/src/shared/constants/buzz.constants.ts)

**Spending Buzz**

_Generation and training_

- Generation prices:
  - A plain SDXL-family image costs 4 Buzz.
  - "Stack a few extra LoRAs in and the charge lands around 6".
  - Krea 2 Turbo costs ~15 Buzz and Krea 2 Raw ~42.
  - Batches get a bulk discount on the base cost.
    — [Civitai, "Proposal: Fixing Creator Compensation and Leveling Up Licensing Fees", 2026-08-10](https://civitai.com/articles/33749)
- The extra-resource fee (from Feb 2025) per image is `0.5636713 − 0.01146222x + 0.07849689x²` for x extra resources: 1–3 resources cost +1 Buzz, rising to +12 Buzz for 12 resources. Resources under 10 MB and featured models are exempt. — [Civitai, "New Pricing Model for Additional Resource Usage", 2025-02-01](https://civitai.com/articles/7929)
- Generation was charged in Buzz from `generationBuzzChargingStartDate: 2024-04-04`. — [buzz.constants.ts](https://github.com/civitai/civitai/blob/main/src/shared/constants/buzz.constants.ts)
- LoRA training is paid in Buzz, and it brought $300.6K of revenue in 2024. — [Civitai 2024 Transparency Report](https://civitai.com/articles/10372)

_Boosts, auctions, featuring and promotions_

- **Download-priority boost:** generating with a model that is not loaded is free but waits in a queue. "Paying buys priority, not access: a boost moves that workflow's pending downloads into the fastest download lane." There are three lanes: boosted, members, and everyone else. — [civitai `docs/features/paid-model-loading.md`](https://github.com/civitai/civitai/blob/main/docs/features/paid-model-loading.md)
- **Auctions:** "a bidding system that allows users to compete for featured placement spots … Users place bids using Buzz". Each auction has a minimum bid, a number of winner slots and a run length, and winners are featured for a set number of days. — [civitai `docs/features/auction-service.md`](https://github.com/civitai/civitai/blob/main/docs/features/auction-service.md)
  - Creators also used auctions to keep a checkpoint available in the generator: "Today you keep a checkpoint available in the generator by winning buzz auctions". — [Civitai article 32087, 2026-07-29](https://civitai.com/articles/32087)
- **Featured content and gallery promotions:**
  - Paid homepage featuring earned $3.9K in 2024. — [Transparency Report](https://civitai.com/articles/10372)
  - Promotions let a buyer pay Buzz to promote a post in another creator's gallery. The host accepts or declines, and a decline fee applies. — [civitai `src/server/services/promotion.service.ts`](https://github.com/civitai/civitai/blob/main/src/server/services/promotion.service.ts); [`placement.service.ts`](https://github.com/civitai/civitai/blob/main/src/server/services/placement.service.ts)

_Competitions, commissions, donations and access_

- **Bounties:** a minimum of 500 Buzz to create one (`minCreateAmount: 500`). Bounties can be for model or LoRA creation. — [constants.ts](https://github.com/civitai/civitai/blob/main/src/server/common/constants.ts)
- **Crucibles (judged competitions):** entry fees of 10–1,000 Buzz. — [civitai `src/shared/constants/crucible.constants.ts`](https://github.com/civitai/civitai/blob/main/src/shared/constants/crucible.constants.ts)
- **Creator Services (commissions with escrow):**
  - The buyer's Buzz is held.
  - The seller must accept within 48h.
  - A delivery auto-completes after 72h.
  - A 48h dispute window runs before payout.
  - There is a fee leg.
    — [civitai `src/shared/constants/creator-services.constants.ts`](https://github.com/civitai/civitai/blob/main/src/shared/constants/creator-services.constants.ts)
- **Donation goals:** a community target that, "when met, ends a timed gate early". — [civitai `docs/features/monetization-rules.md`](https://github.com/civitai/civitai/blob/main/docs/features/monetization-rules.md)
- **Early or paid access** to models (Section 2).

_Memberships and cosmetics_

- **Memberships bought with Buzz** (perks only, at a premium; Section 3).
- **Cosmetics** from the official shop and creator shops, and **mystery boxes** of cosmetics, which are not shown or sold in a configurable list of countries. — [civitai `src/server/services/mystery-box.service.ts`](https://github.com/civitai/civitai/blob/main/src/server/services/mystery-box.service.ts)

_Civitai Apps_

- Third-party apps spend the viewer's Buzz on generations within a per-app budget, plus an author fee (Section 2).

_Revenue mix_

- **2024 revenue by Buzz spend** (Yellow Buzz spent):

  | Source           | 2024 revenue | Share  |
  | ---------------- | ------------ | ------ |
  | Generation       | $1.7M        | 80.31% |
  | Training         | $300.6K      | 14.52% |
  | Cosmetics        | $78.5K       | 3.79%  |
  | Ads              | $24.6K       | 1.19%  |
  | Featured content | $3.9K        | 0.19%  |

  — [Civitai 2024 Transparency Report, 2025-02-01](https://civitai.com/articles/10372)

### Inferences

- Civitai's colours are not a design ideal. They grew out of payment-rail constraints: card money must never fund NSFW. Underneath they still encode two distinctions any credit system needs:
  - **bought vs given**: purchasable vs Blue;
  - **can become cash vs spend-only**: bankable vs not.

  A platform without the NSFW constraint could have one visible currency and keep the second distinction as an internal ledger property.

- The reward table is the "daily habit" engine. Every reward is small (2–50 Buzz, i.e. $0.002–$0.05), capped per day or month, and multiplied by membership tier. The multiplier makes membership feel valuable without costing cash, because the extra Buzz is free and non-bankable.
- Civitai's own design notes show its main abuse fear: free credit turning into cash through colluding accounts. Its answers are to pay the creator in the colour the buyer used, and to keep rewards in a non-bankable colour.
- Generation is ~80% of revenue, and the currency monetises compute. Cosmetics, ads and featuring were small (~5% combined in 2024).

### Gaps

- The current Buzz package list (exact bundle sizes and prices) is stored in the payment provider's catalogue, and the buy page renders client-side. Only the rate ($1 = 1,000), the minimum and maximum charge and the bulk-bonus tiers were confirmed.
- Whether the Yellow price on civitai.red differs from the Green price on .com was not confirmed. Both colours use the same `buzzDollarRatio` in code.
- No official figure was found for the current share of revenue from each spend type after 2024.

---

## 2. Creators: the Creator Program, fees, stacking, early access, licences, shops and apps

### Takeaway

Civitai pays creators in two layers.

**Layer 1: everyone earns Buzz on site.**

- Minted generation compensation: 25% of the generation charge, split between the resources used.
- Generator tips.
- Optional creator-set licensing fees, which stack between a base model and a fine-tune.
- Early access and paid access sales.
- Shop and app fees.

**Layer 2: only members can turn Buzz into cash.**

- Members with a Creator Score ≥ 40,000 can "bank" Buzz into a monthly pool.
- The pool is a share of the previous month's Buzz purchases. It pays pro rata, capped at $1 per 1,000 Buzz, and has paid ~$0.69–0.81 per 1,000.

**2026 sequence:**

- Jul 29: a plan to replace the flat 25% with fees, which was reversed within a day.
- Aug 10–24: a proposal, then a shipped revamp. Fee caps were removed, a monthly allowance of new prices per tier was added, and a 10k score floor for any new price.
- Oct 13: an announced rule that from **Nov 1, 2026** minted generation compensation can no longer be banked. Only Buzz that other people paid (fees, sales, tips and so on) converts to cash.

### Cited Findings

**History of creator cash-out**

- **2024 Beta:** "creators could exchange 1,000 Buzz for $1 (with a 30% platform fee, making it effectively $0.70 per 1,000 Buzz) … about 50 in total" creators. — [Civitai article 11163, 2025-02-01](https://civitai.com/articles/11163)
  - In code this is the legacy withdrawal path: `platformFeeRate: 3000 // 30.00%` and `minBuzzWithdrawal: 100000`. — [buzz.constants.ts](https://github.com/civitai/civitai/blob/main/src/shared/constants/buzz.constants.ts)
  - The 2024 Creator Program spend was $115.0K, 2.20% of costs. — [Transparency Report](https://civitai.com/articles/10372)
- **Feb 1, 2025:** a pool "allocated as a portion of our previous month's revenue", described as "directly ties creator earnings to platform growth". Example given: "If the pool is $35,000 and your banked Buzz represents 2% of the total, you'd receive $700". — [Civitai article 11163](https://civitai.com/articles/11163)
- **First cycle (March 2025):**
  - Pool: $43,387.51.
  - Banking: 254 creators banked 58,303,374 Buzz. 62 extracted 5.3M Buzz.
  - Rate: $0.81 per 1,000 Buzz.
  - Payouts: top $8,505.72 (from 10.5M Buzz), average $226, median $81.
  - The April pool was $46,471.66.
    — [Civitai, "Creator Program Update: A Successful First Cycle!", 2025-04-02](https://civitai.com/articles/13199)
- **Nov 2025:** "We expanded the program from a small alpha to over 35,000 creators. Since March, we've paid out $330,000 to people making models the community actually uses." — [Civitai article 22350, 2025-11-11](https://civitai.com/articles/22350)
- **June 2026 pool:**
  - $26,903 for 38,991,211 Buzz banked, ≈ $0.69 per 1,000. That is a 31.1% haircut against the $1 purchase price; the author puts the typical haircut at "roughly 30% to 50%".
  - Source: a creator critique published 2026-07-30 and updated 2026-08-05. — [CivArchive mirror of Civitai article 33267](https://civarchive.com/articles/33267/crucial-changes-needed-for-the-2026-creator-program)
  - Civitai's own words: "Creators have told us the effective value's been running low, in the 0.4 to 0.6 range." — [Civitai article 33749, 2026-08-10](https://civitai.com/articles/33749)

**How the pool and banking work (current code and page)**

- **Pool value:**
  - The input is the previous month's purchases into bankable colours: card and crypto purchases plus SH/KG gift-code redemptions, excluding membership renewal bonuses.
  - The formula is `(gross − gross × CREATOR_POOL_TAXES%) × CREATOR_POOL_PORTION%`.
  - It falls back to $35,000 if unset. The percentages are environment variables and not public.
    — [creator-program.service.ts `getPoolValue`](https://github.com/civitai/civitai/blob/main/src/server/services/creator-program.service.ts)
- **Hard cap on value:** a creator's payout is "capped at $1 per 1000 buzz". — [civitai `packages/civitai-buzz/src/creator-program.ts`](https://github.com/civitai/civitai/blob/main/packages/civitai-buzz/src/creator-program.ts)
- **Phases:**
  - Banking runs through the month.
  - The Extraction Phase is "the last three days of each month". Extraction is all-or-nothing.
  - Extraction fees:

    | Buzz extracted | Fee |
    | -------------- | --- |
    | First 100k     | 0%  |
    | Next 900k      | 5%  |
    | Next 4M        | 10% |
    | Above 5M       | 15% |

  — [Civitai Creator Program page](https://civitai.com/creator-program); [civitai `src/shared/constants/creator-program.constants.ts`](https://github.com/civitai/civitai/blob/main/src/shared/constants/creator-program.constants.ts)

- **Limits:**
  - Minimum bank: 10,000 Buzz.
  - Monthly caps:

    | Tier        | Cap                                                           |
    | ----------- | ------------------------------------------------------------- |
    | Bronze      | 100,000                                                       |
    | Silver      | 125% of the peak earning month, between 100,000 and 1,000,000 |
    | Gold        | 150% of the peak, no ceiling                                  |
    | All members | minimum 100,000                                               |

  - The peak month is the best of the last 12 _completed_ months of "licensing fees and Buzz other people spent on your work". From Nov 1, 2026 it excludes generation compensation, "including for earlier months".
    — [creator-program.constants.ts](https://github.com/civitai/civitai/blob/main/src/shared/constants/creator-program.constants.ts); [Creator Program page](https://civitai.com/creator-program)
- **Eligibility:**
  - Creator Score ≥ 40,000 and an active paid membership. The page wording is "Be a Civitai Green Member".
  - A Buzz-bought membership gives "no Creator Program eligibility".
    — [Creator Program page](https://civitai.com/creator-program); [civitai `src/server/schema/subscriptions.schema.ts`](https://github.com/civitai/civitai/blob/main/src/server/schema/subscriptions.schema.ts)
- **Cash-out:**
  - "When you have at least $50 in Ready to Withdraw status, you'll be invited to set up your account with our Payment Partner". Funds may accumulate.
  - Fees in code: ACH $2.00 fixed, PayPal 5%, Check $4.00. The code itself carries the comment "Revise withdrawal fees here. They might make no sense."
    — [Creator Program page](https://civitai.com/creator-program); [creator-program.constants.ts](https://github.com/civitai/civitai/blob/main/src/shared/constants/creator-program.constants.ts)
- **One pool for both colours:** "There is a single unified Compensation Pool. You can bank either Yellow or Green Buzz (or both)". — [Creator Program page](https://civitai.com/creator-program)

**The November 1, 2026 rule (announced Oct 13, 2026)**

- "Starting November 1, 2026, generation compensation no longer counts toward what you can bank … You still earn it on every generation, member or not, and can spend it anywhere on the site. Licensing fees remain bankable." — [Civitai, "The 2026 Creator Program: The Full Picture", Oct 13 update](https://civitai.com/articles/33294)
- **Bankable after Nov 1:**
  - the balance held on Nov 1;
  - licensing fees;
  - paid and early access sales;
  - tips from other users, including tips added in the generator;
  - donations;
  - shop sales;
  - bounties;
  - App author fees;
  - sticker, remix and promotion fees.
- **Not bankable after Nov 1:** new generation compensation, and Buzz bought or received with a membership after Nov 1.
- Source: [article 33294](https://civitai.com/articles/33294); [banking-change-notice.constants.ts](https://github.com/civitai/civitai/blob/main/src/shared/constants/banking-change-notice.constants.ts)
- **Civitai's stated reason, a worked example:** "Say someone spends 1,000 Buzz generating images with your models. Civitai then creates another 250 Buzz … nobody paid for those 250 Buzz … When created Buzz is banked alongside Buzz people paid for, there's more Buzz splitting the same pool, so the Buzz you bank from your work earns less."
- **Transition offer:** "you can add licensing fees to up to 100 models through the end of October, on top of your usual monthly allowance."
- **Expected effect:** "Over the following two to three months … we expect the Buzz you bank from your work to earn more."
- Source for the last three items: [banking-change-notice.constants.ts](https://github.com/civitai/civitai/blob/main/src/shared/constants/banking-change-notice.constants.ts)

**The July 2026 pay change and its reversal**

- **2026-07-29, "Creator Economy Update 2026: You Set the Price Now":**
  - Licensing fees "replace the old flat 25% generation compensation - a number we set, that you couldn't see or change".
  - "the old creator compensation and tips system retires at the end of the day on August 31".
  - Fee setting and permanent paid access were for Creator Program members only, with permanent paid access limited to Bronze 10 models, Silver 25 and Gold unlimited. Fees could range from 1 Buzz per 100 images to 100 Buzz per image.
  - "After the cutover, a model with no fee set earns nothing on generation".
  - FAQ: "we're making this change because we're still working to become a sustainable business".
    — [Civitai article 32087](https://civitai.com/articles/32087)
- **2026-07-30, "Creator Compensation Stays":**
  - "The base compensation you earn when people generate with your models is NOT going away … the August 31 cutover we announced last night is cancelled."
  - Fees became opt-in for every creator and fully reversible. Membership became "the way to earn more, not the gate on earning at all".
    — [Civitai article 33278](https://civitai.com/articles/33278)
- **2026-08-01 update:** the tools "went live yesterday (July 31)". — [article 33294](https://civitai.com/articles/33294)
- **Creator critique (2026-07-30):**
  - Creators objected to models staying "available in the generator" uncompensated, to total-catalogue sales caps, and to paid models becoming free if a membership lapses: "Sold models should never become free unless the creator chooses to release them for free."
  - Proposed fixes included a per-month (not total) cap on new paid listings and 3 free new listings a month. Civitai later adopted both.
    — [CivArchive mirror of article 33267](https://civarchive.com/articles/33267/crucial-changes-needed-for-the-2026-creator-program)
- **2026-08-10 proposal**, with feedback open through Aug 13:
  - Compensation "is meant to be 25% of what a generation costs, but it's been coming off our add-on fees too (the extra-resource fee, priority, tips)". The fix proposed was 25% "of the base cost".
  - "For a typical checkpoint that's around 1 buzz per generation today, and for a typical LoRA about 0.4 buzz".
  - "Everyone gets the top-tier price cap"; tier controls "how many new models you can put a fee on each month" (Free 3, Bronze 10, Silver 25, Gold unlimited).
  - Memberships become buyable with Buzz.
  - Why pace fees at all: "we also don't want the whole site to turn into a wall of paywalls overnight."
    — [Civitai article 33749](https://civitai.com/articles/33749)
- **Decisions recorded in the code repo** (decided 2026-08-20, migration applied 2026-08-24):
  - "membership stops governing _how much_ a creator may charge and starts governing _how often_ they may put a new price on something."
  - A new floor: "Who may monetize at all … Creator score ≥ 10,000". Existing prices are grandfathered.
  - The allowance counts per model version, resets each calendar month, and "Setting and then removing paid access does not return the allowance".
  - The paid-access price is "uncapped".
  - The video fee ceiling stays at ×5 (500 per generation).
  - On the hard monthly reset, the developer's answer: "It encourages users who want to monetize to purchase subscriptions."
  - A planned "dormancy suspension" for inactive creators was abandoned.
    — [civitai `docs/licensing-fee-revamp-checklist.md`](https://github.com/civitai/civitai/blob/main/docs/licensing-fee-revamp-checklist.md); [`docs/licensing-fee-revamp-questions.md`](https://github.com/civitai/civitai/blob/main/docs/licensing-fee-revamp-questions.md)
- **Whether the "25% of base cost only" fix shipped is unclear.** The Nov 1 email copy still says "25% of what the person paid" (see Gaps).

**Licensing fees: mechanics, and how fees stack**

- **Opt-in and reversible:**
  - "Set a fee and you earn that fee instead of your share of base compensation and tips on that model".
  - "Remove the fee anytime and the model goes right back to earning base compensation and tips."
    — [article 33294](https://civitai.com/articles/33294)
- **Stacking:** "A fine-tune's fee adds on top of the base model's fee. If Anima charges 5 buzz per image and you set your fine-tune at 1, a generation with your fine-tune costs 6 buzz total - 5 to the Anima creator, 1 to you." — [article 33294](https://civitai.com/articles/33294)
- **Units:**
  - Fees are set as a whole-number ratio "N ⚡ per M images" with M ∈ {1, 10, 20, 50, 100}, stored per image at 0.01 Buzz precision. The UI calls the unit "per generation".
  - Suggested defaults: 1 Buzz per image for checkpoints, 0.1 for everything else.
  - Ceiling: `MAX_LICENSING_FEE = 100`, with a ×5 `VIDEO_CAP_MULTIPLIER`.
    — [civitai `packages/civitai-buzz/src/licensing-fee.ts`](https://github.com/civitai/civitai/blob/main/packages/civitai-buzz/src/licensing-fee.ts)
  - The public page: "up to 100 ⚡ per generation as a licensing fee (500 ⚡ for video models), and any price you like for paid access." — [Creator Program page](https://civitai.com/creator-program)
- **Monthly allowance of newly priced versions:** Free 3, Bronze 10, Silver 25, Gold unlimited. "Changing a price you've already set doesn't count, and neither does timed early access." — [article 33294](https://civitai.com/articles/33294); [civitai.com/pricing](https://civitai.com/pricing)
- **Free previews:** "Set a free preview generation count and someone can try your model a few times without paying for access. Note that a licensing fee always applies, even on those free previews". — [article 32087](https://civitai.com/articles/32087)
- **Rights affirmation:** "The affirmation a creator must accept before a model version can be monetized (paid access or a licensing fee)" is stored verbatim with a version number and asked again when the wording changes. — [civitai `packages/civitai-buzz/src/rights-affirmation.ts`](https://github.com/civitai/civitai/blob/main/packages/civitai-buzz/src/rights-affirmation.ts)
- **What a typical model earns:** "the typical resource earns roughly half a buzz per generation it's used in. A checkpoint … around 1 buzz." "Uncapped Creators already using licensing fees are landing right in that range on their own." — [article 33749](https://civitai.com/articles/33749)

**Early access, paid access, usage control and donation goals**

- **Timed early access** ("Early Access") ends on its own and the version becomes free. **Permanent paid access** never ends.
- **Usage control:**
  - `Download` means download plus on-site generation.
  - `Generation` means on-site only.
  - "A gate always prices the surviving tier".
- Source for both items: [monetization-rules.md](https://github.com/civitai/civitai/blob/main/docs/features/monetization-rules.md)
- **Early-access length and slots by Creator Score:**

  | Creator Score                        | Max days | Concurrent models |
  | ------------------------------------ | -------- | ----------------- |
  | 10,000                               | 3        | 1                 |
  | 65,000                               | 5        | 2                 |
  | 90,000                               | 7        | 4                 |
  | 125,000                              | 9        | 6                 |
  | 200,000                              | 12       | 8                 |
  | 250,000                              | 15       | 20                |
  | special `thirtyDayEarlyAccess` grant | 30       | 30                |

  The day options are 3, 5, 7, 9, 12, 15 and 30. — [constants.ts `EARLY_ACCESS_CONFIG`](https://github.com/civitai/civitai/blob/main/src/server/common/constants.ts)

- **Membership lapse:** after the August revamp, "Every model you've already set a fee on stays exactly as it was … nothing gets unlocked." — [article 33749](https://civitai.com/articles/33749)

**Model licence options for commercial use**

- Each model carries:
  - `allowCommercialUse`, any subset of `None, Image, RentCivit, Rent, Sell, SellMerge` (default: all except None);
  - `allowDerivatives`, `allowDifferentLicense` and `allowNoCredit`, all defaulting to true.
    — [civitai `packages/civitai-db-schema/prisma/schema.full.prisma`](https://github.com/civitai/civitai/blob/main/packages/civitai-db-schema/prisma/schema.full.prisma)
- Base-model licences can restrict NSFW. Civitai filters R/X/XXX images linked to models on SDXL Turbo, SVD, Stable Cascade and SD 3.x licences. — [civitai `docs/nsfw-license-restrictions.md`](https://github.com/civitai/civitai/blob/main/docs/nsfw-license-restrictions.md)
- Of 22,959 new Civitai LoRAs published 7 Sep–7 Oct 2026, "10,004 (43.6%) do not allow selling generated images". — [Creative AI News, 2026-10-07](https://www.creativeainews.com/articles/best-open-source-ai-image-models-2026/)

**Creator Shop (cosmetics), resale, merch**

- **Splits:** creators sell "badges, content decorations, profile backgrounds, and avatar frames. You set the price in buzz, and on each sale you keep 70% (the platform takes 30%)". — [article 32087](https://civitai.com/articles/32087)
- **Submission:** "Submitting an item costs a buzz fee up front … every submission goes through a quick auto-validation and moderator review". — [article 32087](https://civitai.com/articles/32087)
- **Resale:** a creator marks an item resellable with `sellerShare` 0–70, i.e. the reseller's cut of the creator's 70%. Listings keep the terms they were created with. — [civitai `docs/features/creator-shop.md`](https://github.com/civitai/civitai/blob/main/docs/features/creator-shop.md)
- **Re-review rules:** submission fees are set per cosmetic type in a database config, and changing a price by more than ±25% triggers re-review. — [creator-shop.md](https://github.com/civitai/civitai/blob/main/docs/features/creator-shop.md)
- **Packs, models and merch:** creators can sell "mystery packs" of their cosmetics. Models appear in the shop with a toggle, and print-on-demand merch is "coming as a fast-follow". — [creator-shop.md](https://github.com/civitai/civitai/blob/main/docs/features/creator-shop.md); [article 33294](https://civitai.com/articles/33294)
- **Image detection:** submissions are checked against existing cosmetics with 256-bit perceptual hashes, to catch re-uploads and imitations of official badges. — [civitai `src/shared/constants/cosmetic-shop.constants.ts`](https://github.com/civitai/civitai/blob/main/src/shared/constants/cosmetic-shop.constants.ts)

**Civitai Apps ("App Blocks"): an app store paid in Buzz**

- Third-party apps are iframes served from `https://<slug>.civit.ai/`, with scoped short-lived tokens. — [civitai `docs/features/app-blocks.md`](https://github.com/civitai/civitai/blob/main/docs/features/app-blocks.md)
- **Spending the viewer's Buzz inside an app:**
  - The app holds an `ai:write:budgeted` scope with a per-call `buzzBudget`. The default is 1,000 Buzz, the cap is 5,000 per call, and a workflow is limited to 8,000 per call.
  - "The viewer consents to the scope, not to this number, and is not asked again per call."
  - The viewer may set "a daily Buzz limit for that one app".
    — [app-blocks.md](https://github.com/civitai/civitai/blob/main/docs/features/app-blocks.md)
- **App author fee:**
  - "The additive, author-set, viewer-paid per-generation author fee … charges viewers and settles to app owners daily … It went live 2026-09-25."
  - Defaults: 1 Buzz flat + 5% of base cost.
  - Maximums: 100 Buzz flat and 100% of base.
  - Zero for chat completion and training: "Training charges no author fee."
    — [civitai `docs/features/app-blocks-ga-handoff.md`](https://github.com/civitai/civitai/blob/main/docs/features/app-blocks-ga-handoff.md); [civitai `src/server/services/blocks/author-fee.ts`](https://github.com/civitai/civitai/blob/main/src/server/services/blocks/author-fee.ts)
- **Selling apps outright:** "the PURCHASE rev-share still pays nobody, and do NOT wire it until rate-card sign-off". — [app-blocks-ga-handoff.md](https://github.com/civitai/civitai/blob/main/docs/features/app-blocks-ga-handoff.md)
- **Banking:** App author fees are bankable. — [Creator Program page](https://civitai.com/creator-program)

**Clubs (creator subscriptions)**

- `club` survives only as a "legacy" account type (`LegacyBuzzType = 'club'`) next to the ClubMembership transaction types. The current earning list on the Creator Program page does not name Clubs. — [account-types.ts](https://github.com/civitai/civitai/blob/main/packages/civitai-buzz/src/account-types.ts); [Creator Program page](https://civitai.com/creator-program)

**Creator tiers and badges**

- **Creator Score milestones:**

  | Score       | Name                                                            |
  | ----------- | --------------------------------------------------------------- |
  | 500         | Spark                                                           |
  | 1,000       | Kindle                                                          |
  | 5,000       | Flame                                                           |
  | 10,000      | Blaze (the monetisation floor)                                  |
  | 40,000      | Beacon (the Creator Program floor)                              |
  | 100,000     | Nova                                                            |
  | 250,000     | Star                                                            |
  | 1,000,000   | Supernova                                                       |
  | 10,000,000  | Legend                                                          |
  | 100,000,000 | Mythic (migration dated 2026-10-27, not yet live on 2026-10-20) |

  — [civitai migration `20261005120000_creator_milestone`](https://github.com/civitai/civitai/blob/main/packages/civitai-db-schema/prisma/migrations/20261005120000_creator_milestone/migration.sql); [`20261027150000_creator_milestone_mythic`](https://github.com/civitai/civitai/blob/main/packages/civitai-db-schema/prisma/migrations/20261027150000_creator_milestone_mythic/migration.sql)

- **What raises the score:** it "grows when people use, react to, and follow your work, and it updates once a day". — [Creator Program page](https://civitai.com/creator-program)
- **Activity ladders:**
  - Five "metals" from wood to diamond on several tracks.
  - Models published: 1 / 5 / 25 / 100 / 500.
  - Downloads of one model: 100 up to 1M.
  - Followers, reactions and competition wins.
  - Staff are alerted when a creator crosses Legend or Mythic "so one of them can send a personal note".
    — [migration `20261014130000_creator_milestone_five_metals`](https://github.com/civitai/civitai/blob/main/packages/civitai-db-schema/prisma/migrations/20261014130000_creator_milestone_five_metals/migration.sql); [civitai `src/server/services/creator-legend-alert.service.ts`](https://github.com/civitai/civitai/blob/main/src/server/services/creator-legend-alert.service.ts)
- **Creator Studio:** "open to every creator". It shows earnings by source (generation compensation, tips, access sales, cosmetic sales) and analytics (generations, downloads, followers), and allows bulk fee editing. — [article 33294](https://civitai.com/articles/33294)

### Inferences

- **The pool is a budget control.** Civitai mints compensation freely, but caps the cash it pays to (a share of) last month's purchases. Value per Buzz therefore floats: $0.81 in March 2025, $0.69 in June 2026, and 0.4–0.6 by Civitai's own August 2026 account.
- **The Nov 1 rule moves the cash layer from "minted" to "paid by another user".** It is the same idea as Roblox's "earned Robux": only value a third party paid out of purchased currency becomes cash. It also pushes creators to price their models explicitly.
- **Stacking is the model for "model makers earn when their model is used".** It is additive, set per model, and visible to the buyer. It is enforceable only because generation runs on Civitai's GPUs.
- **Membership gates are now about pace and cash-out, not the right to earn.** This was the community's demand, and Civitai conceded it twice in three weeks.
- **Civitai Apps is the closest precedent to a Hearthscale app with paid use.**
  - The app spends the viewer's credits under a consented scope with a per-app daily limit.
  - The author earns an additive per-generation fee.
  - Outright app sales are the piece Civitai has not built.

### Gaps

- Whether the "25% of base cost only" correction (proposed 2026-08-10) was implemented. The Nov 1 email copy still describes "25% of what the person paid".
- The actual `CREATOR_POOL_PORTION` and `CREATOR_POOL_TAXES` percentages; monthly pool values after June 2026; total payouts in 2026.
- Who the payment partner is, the payout methods per country, and the payout cadence after "Ready to Withdraw". The code lists Tipalti-style method names (ACH, PayPal, Check, Payoneer, Wire) but no partner name is stated publicly.
- The Creator Shop submission fee amounts (stored in a database config, `creatorShopFees`).
- When Clubs were retired; no announcement was found.

---

## 3. Memberships: tiers, prices, perks, monthly Buzz

### Takeaway

Paid memberships have three tiers: Bronze $10, Silver $25 and Gold $50 a month. Each refunds roughly its price as monthly Buzz (10k, 25k, 50k), adds purchase bonuses and multipliers on free rewards, and adds perks:

- generation throughput;
- private models;
- badges;
- no ads;
- local sync via Civitai Link;
- Creator Program access and more monetisation slots.

Since Aug 2026 a perks-only membership can be bought with Buzz at a 25% premium. It gives no monthly Buzz and no cash-out.

### Cited Findings

- **Tiers on civitai.com/pricing, as of 2026-10-20:**

  | Perk                             | Bronze $10/mo | Silver $25/mo | Gold $50/mo     |
  | -------------------------------- | ------------- | ------------- | --------------- |
  | Green Buzz per month             | 10,000        | 25,000        | 50,000          |
  | Bonus Buzz on purchases          | 5%            | 10%           | 20%             |
  | Bonus Blue Buzz on daily rewards | 1.5x          | 2.5x          | 4x              |
  | Private models                   | 3             | 10            | 100             |
  | Images per job / queued jobs     | 8 / 8         | 10 / 10       | 12 / 10         |
  | Support                          | Priority      | Premium       | VIP             |
  | Monthly badge                    | unique        | unique        | unique animated |
  | Monetise model versions a month  | 10            | 25            | unlimited       |

  All tiers include:
  - free high-priority generation;
  - ad-free browsing;
  - "Civitai Link: sync resources to your machine";
  - exclusive Discord channels;
  - early access to new features;
  - "Creator Program: earn from your Buzz";
  - "Enhanced Model Creator controls";
  - a "Gift this tier" button.

  — [civitai.com/pricing](https://civitai.com/pricing)

- **Product metadata in code:**
  - `civitai-bronze` `unitAmount: 1000`, `monthlyBuzz: "10000"`, `rewardsMultiplier: "1.5"`, `purchasesMultiplier: "1.05"`.
  - Silver: 2500 / 25000 / 2.5 / 1.10.
  - Gold: 5000 / 50000 / 4 / 1.20, `badgeType: animated`.
  - Other fields: `vaultSizeKb`, `generationLimit`, `queueLimit`, `maxPrivateModels` and `supportLevel`.
  - A legacy `founder` tier exists.
    — [civitai `docs/features/buzz-memberships.md`](https://github.com/civitai/civitai/blob/main/docs/features/buzz-memberships.md); [subscriptions.schema.ts](https://github.com/civitai/civitai/blob/main/src/server/schema/subscriptions.schema.ts)
- **Buzz-bought (perks-only) memberships:**
  - "Lets a user spend Buzz on one month of membership perks". They give no monthly Buzz, no purchase bonus, no reward bonus, no "monthly badge / cosmetics", and nothing from the Creator Program.
  - Price: `BUZZ_MEMBERSHIP_PREMIUM_MULTIPLIER = 1.25`. A $10 Bronze month costs 12,500 Buzz, unless an override is set. "the premium is what keeps the cash membership the better deal".
  - The currency is the domain's (Green on .com, Yellow on .red), and Blue cannot buy one.
    — [buzz-memberships.md](https://github.com/civitai/civitai/blob/main/docs/features/buzz-memberships.md); [civitai `src/shared/utils/buzz-membership.ts`](https://github.com/civitai/civitai/blob/main/src/shared/utils/buzz-membership.ts)
- **Why sell membership for Buzz:** "a way in that routes around payment barriers. (This unlocks the perks, not the monthly buzz a paid membership includes.)" — [article 33294](https://civitai.com/articles/33294)
- **Across the two domains:** memberships are bought only on civitai.com. "Membership perks carry over to Red even though Green Buzz doesn't." Crypto memberships "were a support nightmare (fixed-price crypto charges don't work reliably, people send the wrong amount, price swings break the math)". — [article 28369](https://civitai.com/articles/28369)
- **Annual plans and gifts:**
  - Annual subscribers get special cosmetics, e.g. a gold annual badge and annual content frames. — [constants.ts `specialCosmeticRewards`](https://github.com/civitai/civitai/blob/main/src/server/common/constants.ts)
  - A "prepaid token" scheme tracks monthly Buzz for annual or prepaid memberships as locked, then unlocked, then claimed. — [subscriptions.schema.ts](https://github.com/civitai/civitai/blob/main/src/server/schema/subscriptions.schema.ts)
  - Gift memberships exist ("Gift this tier"). — [civitai.com/pricing](https://civitai.com/pricing)

### Inferences

- Each tier's monthly Buzz roughly equals its price ($10 → 10,000 Buzz = $10 of generation). The real upsell is throughput, status (badges), rights (private models, monetisation slots, cash-out) and multipliers on free rewards.
- Selling perks for earned Buzz at a 25% premium is a cheap way to let active free creators "level up" without cash. Excluding monthly Buzz and cash-out stops it from becoming a loop.

### Gaps

- Annual prices and discounts were not on the rendered pricing page.
- Separate membership pricing for civitai.red does not exist; memberships are .com only.

---

## 4. Cosmetics and status: decorations, badges, shop, leaderboards, ranks

### Takeaway

Status on Civitai is a layered set of collectibles:

- cosmetics bought with Buzz (badges, avatar frames, profile backgrounds, content decorations);
- monthly, annual and event membership badges;
- creator milestones (Spark → Legend/Mythic, plus wood-to-diamond activity ladders);
- daily leaderboards;
- event-driven collectibles (birthday teams, sticker books, mystery boxes).

Since 2026, creators can design and sell cosmetics themselves (70/30). Cosmetics were a small revenue line in 2024 ($78.5K, 3.79%).

### Cited Findings

- **Cosmetic types sold in creator shops:** "badges, content decorations, profile backgrounds, and avatar frames"; the Cosmetic Studio is a design tool. A "hub to browse the whole community's cosmetics is on the way". — [article 32087](https://civitai.com/articles/32087); [article 33294](https://civitai.com/articles/33294)
- **Cosmetic revenue in 2024:** $78.5K, 3.79% of revenue. — [Transparency Report](https://civitai.com/articles/10372)
- **Membership badges:** "Unique monthly badge", animated for Gold. — [civitai.com/pricing](https://civitai.com/pricing)
- **Events and teams:** the "Birthday 2026" event runs through all of November 2026 with four teams (Yellow, Blue, Pink, Green), team cosmetics and Discord roles. — [civitai `src/shared/constants/birthday2026.constants.ts`](https://github.com/civitai/civitai/blob/main/src/shared/constants/birthday2026.constants.ts)
  - The 2025 birthday post ends: "Claim your Birthday Badge & Check out the time-limited Birthday Cosmetics!" — [article 22350](https://civitai.com/articles/22350)
- **Mystery boxes:** these sell random cosmetics, are hidden in a configurable list of countries, and publish an odds page. — [mystery-box.service.ts](https://github.com/civitai/civitai/blob/main/src/server/services/mystery-box.service.ts); [civitai `src/server/services/mystery-box-odds-page.service.ts`](https://github.com/civitai/civitai/blob/main/src/server/services/mystery-box-odds-page.service.ts)
- **Stickers and sticker books:** stickers are placed on other people's content. The owner earns 10 Blue per accepted sticker (≤100/day), and sticker fees are bankable. — [`stickerPlacementAccepted.reward.ts`](https://github.com/civitai/civitai/blob/main/src/server/rewards/active/stickerPlacementAccepted.reward.ts); [Creator Program page](https://civitai.com/creator-program)
- **Leaderboards:** boards are computed daily and scoped by domain colour. — [civitai `src/server/services/leaderboard.service.ts`](https://github.com/civitai/civitai/blob/main/src/server/services/leaderboard.service.ts)
- **Creator ranks:** the milestones and metal ladders (Section 2), whose badges compare "by metal". — [civitai `src/server/services/creator-milestone-registry.ts`](https://github.com/civitai/civitai/blob/main/src/server/services/creator-milestone-registry.ts)
- **Paid featuring:** homepage featuring via auction (Section 1). The Buzz Dashboard offers "Get Showcased". — [article 7929](https://civitai.com/articles/7929)

### Inferences

- Collectibles do two jobs at once:
  - a Buzz sink: purchases, mystery boxes, auctions;
  - an engagement loop: free badges for milestones and events.
- The creator-made cosmetic marketplace turns artists who do not make models into earners, with the platform taking 30%. It is the closest Civitai mechanism to "profiles with collectibles" that pay their makers.

### Gaps

- Official cosmetic shop prices and sales volume for 2025–26 were not found.
- Leaderboard categories and prizes were not enumerated.

---

## 5. Scale and finances, and the 2026 split into civitai.com and civitai.red

### Takeaway

Civitai is a small company running a large site.

- **2024:** ~22 staff, about $2.1M revenue against about $5.3M costs, 600M on-site generations, 320K resources published and 3.2M new users.
- **2025:** losing card processing collapsed paying users by more than half (29.5K → 13.8K purchasers a month) and shrank the team.
- **The 2026 split:** clean SFW on civitai.com with cards, memberships and the Creator Program; NSFW on civitai.red with crypto. One database and one account for both.

The only disclosed funding is a 2023 a16z-led seed. No 2025–26 revenue figure is public.

### Cited Findings

- **2024 finances**, from the Transparency Report dated 2025-02-01 (all figures are 2024):
  - Team: 22 people in 5 countries, as of December 2024.
  - Costs:

    | Cost                                | 2024    | Share  |
    | ----------------------------------- | ------- | ------ |
    | Salaries                            | $2.6M   | 49.19% |
    | GPUs                                | $1.2M   | 22.40% |
    | Hosting                             | $488.0K |        |
    | Risk management (safety, legal, PR) | $379.5K |        |
    | Service fees                        | $267.5K |        |
    | Operational investments             | $234.9K |        |
    | Creator Program                     | $115.0K |        |
    | Office space                        | none    |        |

  - Revenue: generation $1.7M (80.31%) and training $300.6K, plus cosmetics, ads and featuring.
  - "we're still operating at a loss".
  - Community metrics:
    - 291.4M resource downloads (194 PB);
    - 320.3K resources published;
    - 599.6M generations;
    - 445.6K LoRAs trained;
    - 3.2M new users;
    - 39.9M images published;
    - 203.7M reactions.
  - Moderation: 730K images removed (1.8%), 4.5K models removed (1.4%), 17.5K users banned.
    — [Civitai 2024 Transparency Report](https://civitai.com/articles/10372)
- **Generation and training volume:**
  - "About 50 million image generations per month" on Civitai.
  - "Last month alone, we trained 868,069 unique LoRAs" on RunPod, with 500+ concurrent GPUs. The article was published 2025-05-08.
    — [RunPod case study](https://www.runpod.io/case-studies/civitai-runpod-case-study)
- **Infrastructure:** "In February [2025], we moved to a dedicated datacenter and cut average generation time by 70% … Average generation time of 6 seconds." — [article 22350](https://civitai.com/articles/22350)
- **2025 hardship:** "The team got smaller … we didn't backfill positions. We killed programs we loved: no more live streams, fewer contests". "despite removing even SFW real-person likeness content, the answer was always no." — [article 22350](https://civitai.com/articles/22350)
- **Users:**
  - 100,000 registered (Jan 2023); 3 million (Nov 2023); 23.2 million monthly accesses (Apr 2024).
  - Founded 2022 by Justin Maier, Boise, Idaho. Funded by Andreessen Horowitz in Nov 2023.
    — [Wikipedia: Civitai](https://en.wikipedia.org/wiki/Civitai)
  - The seed amount, $5.1M, is from the earlier note, which cites Wikipedia. The current Wikipedia text gives no amount.
- **Model supply in Sep–Oct 2026:** 22,959 new LoRAs in one month (7 Sep–7 Oct 2026).
  - By base model: Anima 9,239 (40.2%), Illustrious XL 7,695 (33.5%), Krea 2 3,813 (16.6%), all FLUX 325 (1.4%).
    — [Creative AI News, 2026-10-07](https://www.creativeainews.com/articles/best-open-source-ai-image-models-2026/)
- **The split (announced 2026-04-09, effective the following Wednesday):**
  - "civitai.com becomes the SFW front door (what civitai.green is today). Credit cards, memberships, Creator Program".
  - "civitai.red becomes the freedom-first front door … All NSFW content, crypto payments."
  - "The two domains are filtered views on the same database". The REST API is unchanged.
  - Geo-blocks are kept "due to compliance requirements around social features and identity verification (e.g., the UK's Online Safety Act)". This is mentioned only as a fact of reach.
  - Maier: "crypto alone can't fund the team, and it can't carry the platform where we want to take it."
    — [article 28369](https://civitai.com/articles/28369)
- **The deCivitai vision (Oct 2025):** "technology that allows anyone to run their own Civitai community, with their own rules … connected through open protocols". — [article 20211](https://civitai.com/articles/20211)

### Inferences

- In 2024 the platform spent about $2.50 for every $1 of revenue: about $2.1M revenue against $5.3M costs, derived from the published shares.
- Creator payouts were ~2% of costs. The pool design is sized to what the business can carry, not to creator expectations.
- The 2025–26 changes all respond to the loss of payment rails. That loss halved paying users, so creator money (a share of purchases) shrank with it. The extension of earning tools (fees, paid access, shops, apps, services) is a push to raise spend per paying user.

### Gaps

- No public 2025 or 2026 revenue, staff count, total registered users, or total model count from Civitai was found.
- Third-party estimates (e.g. "5M users", "300K models") are unsourced and were left out.
- Civitai's GPU cost per generation is not published. Only the Buzz prices are (4 Buzz = $0.004 for an SDXL image).

---

## 6. Similar platforms: currencies and creator payouts

### Takeaway

Four variants exist:

1. **Pooled bank with membership-gated cash-out** (Civitai).
2. **Daily per-run cash funds paid from subscription revenue** (Tensor.art's TenStar Fund):
   - narrowed in July 2026 to Pro-subscriber usage and to new base models only;
   - plus "Pro-only" models that free users can try three times.
3. **Ratio-of-consumption cash incentives** (SeaArt):
   - creators get an undisclosed share of the Stamina and Credits others spend on their content;
   - fan subscriptions pay creators 70%.
4. **Platforms that pay modelers little or nothing per use**:
   - LiblibAI pays incentives (>¥10M over two years) and allows paid LoRAs.
   - Shakker, its international sister site, **closed on 2026-09-30**.
   - PixAI, OpenArt and Yodayo/Moescape pay mostly in credits or campaigns.
   - Hugging Face and Replicate pay modelers nothing.

The largest creator supply sits on LiblibAI (500K original models, China) and Civitai (~320K resources a year). Both grew it on **free on-site training plus free hosting and generation**, before or without large cash payouts.

### Cited Findings

**Tensor.art (TensorArt)**

- **TenStar Fund:**
  - "TenStar Fund (TSF) offers a stable cash reward program for high-quality model creators. You can earn daily rewards based on your model's usage. Cash rewards are paid T+1."
  - Other routes: "Subscribe plan", "Buffet, where you can earn money by providing local download access", AI Tools and events.
    — Seen through search excerpts of [TensorArt, "Monetize on TensorArt - Overall Guide"](https://tensor.art/articles/906855286524909365) and [TenStar Fund page](https://tensor.art/event/TenStarFund) (the pages are behind a Cloudflare check and could not be fetched directly).
- **Leaderboard weights:** creator score = Model 0.4 + AI Tool 0.4 + Post 0.2. Within the model score, Pro-user runs weigh 0.4, standard runs 0.1, unique post authors 0.2, downloads 0.2 and stars 0.1. — same excerpts, [Monetize guide](https://tensor.art/articles/906855286524909365)
- **July 22, 2026 restructuring:**
  - Daily earnings = TenStar Fund + Pro Model incentives + Pro Tools incentives.
  - "Standard TenStar Fund incentives now only apply to New Base Models, and revenue is counted only from Pro user usage." The eligible bases are Anima and Krea2.
  - Approved Pro Models keep member incentives and "$3 per referral" bonuses.
  - "Standard Tools without Pro segment enabled will no longer receive incentives."
    — search excerpts of [TensorArt announcement](https://tensor.art/articles/1021600128873589993)
  - A creator post says feedback did not change the decision, and that creators are moving models to Pro-only. — [TensorArt, "Some Models Are Going Pro Only"](https://tensor.art/articles/1024453878017479780) (search excerpt)
- **Pro models:** "only Pro members can continuously utilize this model, while standard users have only three opportunities to experience", and "you can not revert your pro model to a non-pro". This comes from an older, undated page. — [TensorArt Pro Segment](https://tensor.art/event/vipmodels-learn-more) (search excerpt)
- **TensorHub:** "ZERO Threshold, No need to Apply". Earnings depend on runs, unique users and base-model multipliers, paid weekly. — [TensorHub Creator Incentive Program](https://tensor.art/articles/963636376601904080) (search excerpt)
- **Prices (third-party):** Pro from ~$9.90 a month with 300 daily credits; the free tier has 50–100 daily credits. The figures vary by source. — [10web listing](https://10web.io/ai-tools/tensor-art); [toolsforhumans](https://www.toolsforhumans.ai/ai-tools/tensor-art)

**SeaArt**

- **Creator incentive program** (page updated 2026-01-15):
  - "No participation threshold."
  - "When other users create works with your posted original content, their consumed Stamina and Credits will be calculated at a certain ratio to provide you with corresponding cash profits."
  - Profits settle "twice a month, at mid-month and month-end"; the ratio is undisclosed.
  - Originality and "differentiation" rules apply.
    — [SeaArt blog: Creator Incentive Program](https://www.seaart.ai/blog/creator-incentive-program)
- **Other-language pages:**
  - A real-user threshold applies before cash starts.
  - Viral awards of $1,000 and $2,000.
  - Monthly settlement; the timing conflicts with the English page.
    — [SeaArt PT creator incentive](https://www.seaart.ai/pt/creatorCenter/creator-incentive) (search excerpt)
- **Creator Subscription:**
  - "70% of fan subscription fees go directly to creators".
  - Withdrawal opens above $50 (subscription and incentive combined).
  - Activation needs >500 followers and >30 published works.
    — [SeaArt Creator Subscription](https://www.seaart.ai/creatorCenter/creator-subscription) (search excerpt)
- **Scale (company-reported, Jan 2026):** >30M MAU, >50M registered users, ARR "approaching $50 million". — [SeaArt press release via Business Wire](https://secure.businesswire.com/news/home/20260128471698/en/SeaVerse-Launches-as-SeaArt-Doubles-Down-on-AI-Native-Creative-Community)

**LiblibAI (China) and Shakker (its international site)**

- **Scale and funding:**
  - 30 million users and "500,000 original LoRA fine-tuned models".
  - ARR $300M as of May 2026 (group revenue).
  - A $300M Series B extension at a $2B valuation (announced June 2026).
  - It "does not build its own models … adds service fees and premium features".
    — [Dealroom, 2026-08-03](https://dealroom.co/news/142733-liblib-ai-hits-2b-valuation-with-300m-series-b-extension-as-arr-reaches/)
  - Earlier: a $130M Series B, ~25M registered users, ~4M DAU, still loss-making; creators can sell their LoRAs for a fee. — [36Kr Japan, 2025-12-18](https://36kr.jp/449340/)
- **Creator incentives:** "过去两年间，LiblibAI累计发放超过千万元创作者激励" (more than ¥10M of creator incentives in two years). The platform claims >20M creators. — [AIbase, 2025-10-13](https://news.aibase.com/zh/news/21879)
- **Shakker closure:**
  - "Shakker.ai ceased operations on 30 September 2026 at 00:00 (UTC)."
  - Creators were told to "withdraw any available balance … the minimum withdrawal threshold is waived". Withdrawals ≥ USD 200 need an extra verification step.
  - Unused purchased credits are refunded. Free credits ("promotional gifts and task rewards") are not.
  - The homepage now redirects users to Lovart, another of the group's products.
    — [Shakker.ai closure notice, 2026-08-24](https://flawless-perch-e3e.notion.site/Shakker-ai-Closure-Notice-3c173c23abd680c1b791db43d110b388); [shakker.ai homepage](https://www.shakker.ai/)

**PixAI**

- Credits are earned by daily logins, events and competitions, and memberships add credits; this is the official app listing. — [PixAI on the App Store](https://apps.apple.com/us/app/-/id6474528911)
- Creators reportedly earn credits when their LoRAs are used. "some users have reported accumulating millions of credits". Rewards for popular art reportedly reach "up to 2,000 credits" a day. These claims come from a low-quality guide and are unverified. — [studentbridge guide](https://slbubble.studentbridge.com/celebnews007/the-ultimate-guide-to-maximize-pixai-credits-on-pc-is-unlimited-possible-in-2024-s0x07.html)

**OpenArt**

- Credit subscriptions: Essential $7/month for 4,000 credits, Advanced $14.50, Infinite $28. Estimated ~$70M ARR in 2025 (a third-party estimate). — [Sacra](https://sacra.com/research/openart)
- The Creative Partner Program gives free credits, early access, featured placement, sponsored work and affiliate pre-approval. No per-use model payout was found. — [OpenArt CPP](https://openart.ai/programs/cpp)

**Yodayo / Moescape**

- The currency is YoBeans, reportedly rebranded Mochi. New users get 400 and 150 more daily. They can be bought or earned.
- A public Tavern character with more than 4,000 interactions in 30 days earns its creator 10% of the Mochi spent on it, capped at 10,000 Mochi a month. This comes from a single secondary source.
  — [autogpt.net](https://autogpt.net/?p=29585)
- Moescape is the company (founded 2023, 14 employees). — [a16z speedrun](https://speedrun.a16z.com/companies/moescape)
- The rebrand was planned for late 2024, with both sites still live in Jan 2026. — [aitoolsexplorer](https://aitoolsexplorer.com/ai-tools/moescape-anime-characters-ai/)

**Hugging Face and Replicate (no currency, no modeler pay)**

- Hugging Face:
  - PRO costs "$9 /month", with "$2 of included inference credits monthly" and "Show your support with a PRO badge". Team is $20 per user a month; Enterprise from $50 per user a month.
  - Nothing on the page pays model authors. — [Hugging Face pricing](https://huggingface.co/pricing)
  - Individuals who publish models "have not been paid" (the Nvidia acquisition coverage). — [Fortune, 2026-09-03](https://fortune.com/2026/09/03/hugging-face-goes-from-a-scrappy-startup-named-after-an-emoji-to-13-billion-nvidia-acquisition/), cited in the earlier note
- Replicate: acquired by Cloudflare (announced 2025-11-17). "50,000+ models and fine-tunes" move to Workers AI, with no community author payout stated. — [Cloudflare blog](https://blog.cloudflare.com/replicate-joins-cloudflare/), cited in the earlier note

### Inferences

- **Which variant grew the most creator supply.**
  - The two largest catalogues, LiblibAI (500K original models) and Civitai (320K resources published in 2024 alone), both grew while cash pay was small. Civitai paid ~50 beta creators in 2024. LiblibAI paid >¥10M (≈ $1.4M) over two years across a claimed 20M creators.
  - What they share is **free hosting, cheap one-click training on site (Civitai: 445.6K LoRAs trained in 2024; 868K in one month by May 2025), and a big generator audience that uses the models**.
  - Cash per use seems to keep top creators rather than create supply.
  - Tensor.art's daily per-run cash is the most direct pay-per-use. Even so, it was cut back in July 2026 to Pro usage and new bases. That suggests uncapped per-run cash drains a budget faster than subscriptions refill it.
- **Payment from metered on-site use is the only working pattern.** Every platform that pays per use (Civitai, Tensor.art, SeaArt, Yodayo) meters it on its own GPUs. None pays for local use of downloaded weights. Tensor.art's "Buffet" pays for local _download access_, not use.
- **Platform risk is real for creators' balances.** Shakker shut down with creator balances outstanding and handled it by waiving the withdrawal threshold. Civitai lost rails twice. Creators remember these events.

### Gaps

- Tensor.art's per-run rates, fund size and total payouts. Its pages are behind a Cloudflare check; the details come from search excerpts only.
- LiblibAI's exact incentive formula (per-use or not) and its 2026 creator payouts. Shakker's pre-closure creator terms.
- PixAI's official creator-reward rules; Yodayo/Moescape's current terms (single secondary source).
- No platform publishes a clean time series of creator count against payout policy, so "which variant grew supply most" rests on catalogue sizes and timing, not on a controlled comparison.

---

## 7. What worked, and what users and creators complained about

### Takeaway

**What worked:**

- a currency that turns many tiny payments (fractions of a cent per image or per fee) into one top-up;
- capped daily rewards that build habit;
- transparent per-model fees that stack;
- a pool that limits cash outflow to a share of revenue;
- publishing numbers (the transparency report, cycle reports);
- reversing a bad change within a day.

**What drew anger:**

- unilateral pay cuts presented as upgrades (the July 2026 cutover, the Nov 1 unbankable rule, Tensor.art's July 2026 TenStar cut);
- membership gates on earning or cash-out;
- a floating Buzz-to-dollar value well below the $1 purchase price;
- free Blue Buzz losing NSFW use;
- price rises for power users (the extra-resource fee).

### Cited Findings

- **Blue Buzz SFW-only (Oct 2025):** Civitai's own FAQ, asked whether NSFW-only creators with Blue Buzz are hurt: "Honestly? Yeah, this change impacts you the most." — [article 20211](https://civitai.com/articles/20211)
  - Later: "I know this hurt some of you. We saw the outcry. But … abuse of the generation system plummeted". — [article 22350](https://civitai.com/articles/22350)
- **Jul 29, 2026 cutover plan:** it was reversed the next day: "You gave us a lot of feedback, fast and direct, and we read all of it." — [article 32087](https://civitai.com/articles/32087); [article 33278](https://civitai.com/articles/33278)
- **The Nov 1 unbankable rule:**
  - A community post: "the statement about generation compensation staying from the license fee update was a lie if it cant be banked. One more reason to be happy I don't plan to renew my membership". It was corrected to say only compensation earned from Nov 1 is affected. — [Civitai article 36254 by IcebergMM, 2026-10-07](https://civitai.com/articles/36254)
- **Floating value:** creators reported 0.4–0.6 of face value. The June 2026 pool paid $0.69 per 1,000, a 31% haircut. — [article 33749](https://civitai.com/articles/33749); [CivArchive 33267](https://civarchive.com/articles/33267/crucial-changes-needed-for-the-2026-creator-program)
- **Membership gating and catalogue caps:** see the creator critique in Section 2 (generator use without pay, lapse-to-free, total caps). Civitai later moved to monthly allowances and no change on lapse. — [CivArchive 33267](https://civarchive.com/articles/33267/crucial-changes-needed-for-the-2026-creator-program); [revamp checklist](https://github.com/civitai/civitai/blob/main/docs/licensing-fee-revamp-checklist.md)
- **Pay-to-stay in the generator:** "you keep a checkpoint available in the generator by winning buzz auctions … we're working to retire the need for auctions". The successor is the free download queue with paid boosts. — [article 32087](https://civitai.com/articles/32087); [paid-model-loading.md](https://github.com/civitai/civitai/blob/main/docs/features/paid-model-loading.md)
- **Extra-resource fee (Feb 2025):** it was justified with the 2024 loss. "more than half of users will only see a 1 Buzz Increase." — [article 7929](https://civitai.com/articles/7929)
- **The 2025 beta-to-pool change:** the median first-cycle payout was $81, which Civitai defended in its own FAQ ("Is the median payout too low? …"). — [article 11163](https://civitai.com/articles/11163); [article 13199](https://civitai.com/articles/13199)
- **Tensor.art (July 2026):** creators say the TenStar cut for older architectures ignored their feedback. — [TensorArt article](https://tensor.art/articles/1024453878017479780) (search excerpt)
- **Moderation and content policy (2024):**
  - 730K images and 4.5K models were removed.
  - Real-person likeness content was removed in 2025 under processor pressure.
  - 2023: the "Bounties" feature was used to commission deepfakes, per 404 Media.
    — [Transparency Report](https://civitai.com/articles/10372); [article 22350](https://civitai.com/articles/22350); [Wikipedia](https://en.wikipedia.org/wiki/Civitai)

### Inferences

- **The pattern of backlash:** cuts announced as a done deal with a hard cutover provoke revolt. Cuts published as a proposal with numbers, a feedback window and grandfathering (Aug 10 → Aug 20) were accepted with far less noise. This is a judgement from the posts' content and the speed of the reversal, not from measured sentiment.
- **Creators separate "my right to earn" from "my tools to earn more".** Gating the first behind a subscription was the trigger. Gating the second (more slots, cash-out caps) was tolerated.
- **Mint-and-pool designs dilute themselves.** Minting compensation and then paying it from a fixed pool made every creator's Buzz worth less. Civitai had to un-mint (the Nov 1 rule) and took a second round of anger for it.

### Gaps

- Reddit (r/civitai) and Discord threads were not retrieved directly. Reaction counts on Civitai's posts render as animated counters in the page source and could not be read reliably, so no sentiment numbers are given.
- No data was found on churn of creators or members after the 2025–26 changes.

---

## 8. Implications for Hearthscale

### Takeaway

Copy Civitai's **plumbing**:

- one integer credit unit at a round price;
- an append-only, typed ledger;
- a hard internal split between bought or earned credits and promotional credits;
- additive per-use fees that each maker sets and that stack along the dependency chain (base model → fine-tune → app);
- per-app spend scopes with a user-set daily limit;
- capped daily rewards;
- 70/30 creator cosmetics;
- milestones and badges;
- perks-only membership bought with credits.

Change its **money layer**:

- pay makers only out of credits another user actually spent, at a published fixed rate, not from a floating pool fed by minted compensation;
- never gate the right to earn behind a subscription.

Skip:

- colour-splitting by content;
- auctions to stay listed;
- mystery boxes;
- minted "compensation";
- extraction fees and banking phases.

The big difference is local inference. Civitai can charge per generation because it owns the GPU. Hearthscale can meter per use only where it or a community provider runs the compute. For local runs, pay makers at the point Hearthscale controls: the licence, the app purchase, or an app's metered remote calls.

### Cited Findings

- **The decided Hearthscale facts this mapping must respect:**
  - Supporter is $5 a month, and organisations pay $20 per user a month or $200 per user a year.
  - First-party apps are free.
  - "Cloud models and every other paid service are undecided, and nothing invents a price for them."
  - Permission levels: "Permission levels never ask at Auto or Full access … What needs a yes is the same at every level".
    — [CLAUDE.md, "What is decided" §5–§6](file://CLAUDE.md)
- **Paid apps today** exist only as a manifest `payment` kind (`free | optional | paid`). "Paid plans, entitlements, seats and billing" and "Paid apps" are backlog items. — docs/BACKLOG.md ("Site, documentation and Marketplace"); prior note `docs/vision/research/economy/marketplace-economics-and-currency.md` §7
- **Civitai mechanisms** referenced below are cited in Sections 1–7.

### Inferences

**Mapping: Civitai mechanism → Hearthscale equivalent → copy / change / skip**

All amounts, rates and percentages are founder decisions. Civitai's numbers are shown as reference points only.

_The currency itself_

| Civitai mechanism                                                                                | Hearthscale equivalent                                                                                                                 | Verdict                    | Notes                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **One unit, round price** (1,000 Buzz = $1)                                                      | One platform credit for apps, model licences, compute and cosmetics                                                                    | **Copy**                   | A sub-cent unit lets per-call fees (0.01 Buzz per image) and tiny rewards exist; integers simplify the ledger. Pick a round ratio.                                                                                                             |
| **Colours by purchase rail and content** (Yellow / Green / Red)                                  | None                                                                                                                                   | **Skip**                   | Civitai's colours exist only because card money must not fund NSFW. Keep one visible currency and keep Marketplace content within what mainstream rails accept.                                                                                |
| **Bought vs free credits** (Yellow/Green vs Blue)                                                | Two internal balances: _credits_ (bought, or earned from another user's spend) and _bonus credits_ (rewards, promos, Supporter grants) | **Copy, mostly invisible** | Spend bonus first. Bonus credits never turn into maker cash. When a buyer pays with bonus credits, the maker receives bonus credits, not cashable ones (Civitai's anti-laundering rule). Shakker also refunded only bought credits on closure. |
| **Bundles and bulk bonus** (≥$250 → +10…20%; members +5/10/20%)                                  | Top-up packs with a bonus for size and for Supporters                                                                                  | **Copy (shape)**           | Larger top-ups cut fixed card-fee drag (prior note §2). The bonus sizes are a decision. Civitai lets only the larger of the two bonuses apply.                                                                                                 |
| **Append-only typed ledger** (≈30 transaction types; idempotent external IDs; refunds by prefix) | The credit ledger in `apps/api`                                                                                                        | **Copy**                   | Civitai's code shows the costly bugs: transaction types hard-coded as numbers, non-idempotent rewards, a NaN multiplier paying out. Type every leg (hold, release, fee, refund) as Civitai does for escrow and app fees.                       |

_Earning credits_

| Civitai mechanism                                                                                                                                             | Hearthscale equivalent                                                                                                                                                  | Verdict            | Notes                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Daily rewards** (daily boost 25; first post 25; reactions 2 each to 100/day; …)                                                                             | Bonus credits for daily use and community acts: first agent task of the day, a rating or review, a bug report accepted, an app or model used by others, an accepted fix | **Copy with care** | Keep every award tiny and capped per day or month. Make amounts and caps live operator config, as Civitai does. Pay only in bonus credits. Avoid rewarding raw reactions for apps, which invites rating rings; reward _accepted_ or _verified_ acts (Civitai's report-accepted 50, cap 1,500 a month). |
| **Membership multiplier on rewards** (1.5x / 2.5x / 4x)                                                                                                       | Supporter multiplier on bonus credits                                                                                                                                   | **Copy**           | Cheap: it multiplies non-cashable credits only.                                                                                                                                                                                                                                                        |
| **Referral, spend-triggered** (referee gets a one-time 25% of tier Buzz; referrer gets 10% of referee purchases as Blue, 7-day hold, no cash, no multi-level) | A referral that pays bonus credits when a referred user first buys or subscribes                                                                                        | **Copy**           | Copy the hold and the non-goals (no cash to referrers, no cascading tiers).                                                                                                                                                                                                                            |

_Paying makers: models_

| Civitai mechanism                                                                                                               | Hearthscale equivalent                                                                                                                                                                                                                                                                                                | Verdict                                              | Notes                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Minted generation compensation** (25% created out of nothing)                                                                 | —                                                                                                                                                                                                                                                                                                                     | **Skip**                                             | It diluted Civitai's pool to 0.4–0.6 of face value and had to be made unbankable (Nov 1, 2026). Pay makers only from credits that someone spent.                                                                                              |
| **Creator-set licensing fee per use, stacking base → fine-tune**                                                                | (a) Model makers set a **per-use fee** charged when their model runs on metered compute: Hearthscale cloud, a community provider, or an app's remote call. (b) A **licence or unlock price** for local use, paid once at download or install. (c) Fees stack along the declared chain _base model → fine-tune → app_. | **Copy (the core of "model makers earn when used")** | Local inference cannot be metered reliably, so per-use fees apply only where compute is metered. A local run is paid through the licence or the app's price. Show the stack to the buyer before spending, as Civitai's generation panel does. |
| **Fee units** ("N per M uses", 0.01 precision; suggested 1 per image for base models, 0.1 for LoRAs; ceiling 100, ×5 for video) | Per-1k-tokens or per-task units for language models; per-image for image models                                                                                                                                                                                                                                       | **Copy the shape**                                   | Ship suggested defaults and one global ceiling per media type. Civitai found that tier-based price caps angered creators and dropped them.                                                                                                    |
| **Opt-in, reversible fee; free preview count**                                                                                  | A maker may price a model or leave it free; "try N times free"                                                                                                                                                                                                                                                        | **Copy**                                             | Unlike Civitai, previews should be really free (Civitai still charges the fee on previews).                                                                                                                                                   |
| **Monthly allowance of newly priced items by tier** (Free 3 / Bronze 10 / Silver 25 / Gold unlimited)                           | Possibly a cap on new paid listings per month, to stop a wall of paywalls                                                                                                                                                                                                                                             | **Change**                                           | Civitai's stated goal is fine, but tying it to paid tiers ("encourages users … to purchase subscriptions") is a lever creators resent. Prefer a reputation-based pace (below), or the same allowance for everyone.                            |
| **Score floor for monetising** (≥10k to price anything; ≥40k for cash-out)                                                      | A maker reputation floor before listing paid items: verified builds passed, installs, ratings, account age                                                                                                                                                                                                            | **Copy**                                             | The Marketplace already has a scan and verified builds. Make "verified maker" the floor for paid listings and payouts instead of a subscription.                                                                                              |
| **Early access** (timed paywall that frees itself; length by score) **and donation goals** (community target ends it early)     | Early access for new apps and model versions; a "fund it free" goal                                                                                                                                                                                                                                                   | **Copy**                                             | Good for model makers with weights that become open later. The goal mechanic is a community-friendly bridge between paid and open.                                                                                                            |
| **Permanent paid access with usage control** (Download vs Generation-only)                                                      | Model listings priced for "run locally" vs "run on metered compute only"                                                                                                                                                                                                                                              | **Copy**                                             | "Run on compute only" lets a maker keep weights private and still earn per use, through the community compute market.                                                                                                                         |
| **Model licence flags** (commercial use: None / Image / Rent / Sell / SellMerge; derivatives; credit)                           | Licence fields on every model listing, inherited from the base model and checked by the Marketplace scan                                                                                                                                                                                                              | **Copy**                                             | 43.6% of new Civitai LoRAs forbid selling outputs. Show this to non-technical users in plain words. Require a stored rights affirmation, versioned, before a model can be priced, as Civitai does.                                            |

_Paying makers: apps_

| Civitai mechanism                                                                                                                             | Hearthscale equivalent                                                                                                                     | Verdict    | Notes                                                                                                                                                                                                                                                                                                                                                              |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Civitai Apps: author fee per generation** (default 1 flat + 5% of base; max 100 flat / 100% base; 0 on chat and training; daily settlement) | An app maker's **per-action fee** when the app spends the user's credits on metered compute or a paid model, plus normal **app purchases** | **Copy**   | The per-app spend scope with a user-set daily limit maps onto Hearthscale's permission levels. Granting "may spend up to X credits a day" is a lasting grant the person makes once; at Auto or Full access nothing asks again, as decided. Civitai never shipped outright app-sale revenue share; Hearthscale should, since "Steam for local AI apps" is the core. |
| **Generator tips** (opt-out 25% default)                                                                                                      | Optional "thank the maker" tip after a task, and direct tips on profiles                                                                   | **Change** | Keep tips **opt-in** with no pre-ticked percentage. A default-on tip is a hidden price rise for non-technical users. Direct tips (Civitai minimum 50 Buzz) are good.                                                                                                                                                                                               |

_Paying makers: cash-out_

| Civitai mechanism                                                  | Hearthscale equivalent                                                                             | Verdict                                   | Notes                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Pool, banking phases, extraction fees, peak-month caps**         | A maker earnings balance paid at a **published fixed rate** per credit, monthly, above a threshold | **Change**                                | Civitai's pool exists because its revenue could not back a fixed rate. Its floating value ($0.81 → $0.69 → "0.4–0.6") is the top complaint. If makers earn only from spent credits, a fixed rate minus the platform cut is always funded. Skip extraction fees and banking windows. Keep a minimum payout (Civitai and SeaArt $50) and a hold before payout (Civitai referral 7 days; Creator Services 48h dispute window). |
| **Membership required to cash out**                                | —                                                                                                  | **Skip**                                  | It is the most resented Civitai rule. A Supporter plan can add perks, but never be the key to a maker's own earnings.                                                                                                                                                                                                                                                                                                       |
| **Platform cut** (30% on cosmetics; 30% on the 2024 beta cash-out) | "One small platform cut on every transaction"                                                      | **Copy the principle, choose the number** | Civitai's 30% sits at the legacy end. Compare 10–15% for software in the prior note §2. Show the cut on every receipt.                                                                                                                                                                                                                                                                                                      |

_Compute, the personal agent, and other earning paths_

| Civitai mechanism                                                                                 | Hearthscale equivalent                                                                                                                                                                           | Verdict                               | Notes                                                                                                                                              |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Paid generation and training on site; boosts for priority**                                     | The **community compute market**: users spend credits on remote inference or fine-tuning by Hearthscale or community providers; providers earn credits per metered unit; model fees stack on top | **Copy (structure)**                  | This is where per-use model fees are enforceable. A "priority lane" boost (pay for speed, not access) is a clean upsell. Keep free local use free. |
| **Auctions to stay in the generator / featured slots**                                            | —                                                                                                                                                                                                | **Skip** (featured slots maybe later) | Paying to remain usable was resented, and Civitai is retiring it. Featuring earned $3.9K in 2024, so it is not worth the noise at launch.          |
| **Bounties** (≥500 Buzz; model or LoRA requests)                                                  | Bounties for an app, a connector, a fine-tune or a fix, escrowed in credits                                                                                                                      | **Copy**                              | A good way to direct maker supply to what non-technical users want. Bounties need moderation; Civitai's were misused for deepfakes in 2023.        |
| **Creator Services escrow** (48h accept, 72h auto-complete, 48h dispute)                          | Paid setup or customisation services from makers                                                                                                                                                 | **Later**                             | Useful for organisations, but not core.                                                                                                            |
| **Crucibles / challenges with entry fees**                                                        | —                                                                                                                                                                                                | **Skip at launch**                    | —                                                                                                                                                  |
| **The personal agent as a spender** (no direct analogue; Civitai Apps' budgeted token is closest) | The central agent spends credits on the user's behalf (paid tools, metered compute, app actions) within a per-app and per-day budget                                                             | **Copy (the budget model)**           | Treat each paid action as a charge within a standing grant. Show a running "spent today" chip. Settle fees to makers daily as Civitai does.        |

_Membership and profiles_

| Civitai mechanism                                                                                                                                | Hearthscale equivalent                                                                                                          | Verdict            | Notes                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Membership with monthly currency ≈ price**, plus throughput, badges, private items, local sync                                                 | **Supporter ($5, decided)**: whether it includes monthly credits, a reward multiplier and a monthly badge is a founder decision | **Copy the shape** | Civitai's tiers give back roughly their price in currency and sell status and throughput on top. Do not put the right to earn or to cash out in the plan.                                                                                            |
| **Perks-only membership bought with earned currency** (×1.25 premium; no monthly currency, no cash-out)                                          | Supporter perks payable with earned credits, at a premium                                                                       | **Copy**           | It lets active community makers support the platform without cash. The premium and the exclusions prevent loops.                                                                                                                                     |
| **Cosmetics shop** (badges, avatar frames, profile backgrounds, content decorations)                                                             | **Profile collectibles**: badges, frames, profile themes, app-tile decorations                                                  | **Copy**           | Cosmetics were only 3.8% of Civitai revenue, so build them for engagement and maker income, not platform revenue. Themes already act only through tokens and `hs-*` classes (decided §12), so cosmetic profile themes fit the existing theme system. |
| **Creator-made cosmetics, 70/30, with resale share and moderation review; perceptual-hash duplicate check**                                      | Makers and artists sell profile collectibles                                                                                    | **Copy**           | Copy the review queue, the re-review on price change, and the duplicate detection.                                                                                                                                                                   |
| **Mystery boxes**                                                                                                                                | —                                                                                                                               | **Skip**           | Random-reward purchases do not fit a product for non-technical people. Civitai itself hides them in some countries.                                                                                                                                  |
| **Milestones and ranks** (score tiers Spark→Legend→Mythic; metal ladders for models published, downloads, followers, wins; staff note at Legend) | Profile **achievements**: apps published, installs, models used, verified builds, helpful reviews; a public maker level         | **Copy**           | Free, high-engagement, no money. The "staff personal note at the top tier" is a cheap, human touch worth copying.                                                                                                                                    |
| **Leaderboards** (daily, scoped)                                                                                                                 | Marketplace charts (top apps, rising models, top providers)                                                                     | **Copy (later)**   | Ratings and download counts are already a backlog item.                                                                                                                                                                                              |
| **Events with teams and limited cosmetics** (Birthday 2026)                                                                                      | Seasonal events with limited badges                                                                                             | **Later**          | —                                                                                                                                                                                                                                                    |

_Operations and change management_

| Civitai mechanism                                                                                                                         | Hearthscale equivalent                                                                                                     | Verdict                                         | Notes                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| **Creator Studio** (earnings by source, usage analytics, bulk pricing; open to all)                                                       | Maker dashboard: installs, runs and token counts per model (telemetry already counts tokens per model), earnings by source | **Copy**                                        | Civitai opened analytics to everyone after creators demanded it. Usage stats must not depend on whether a maker earns. |
| **Transparency report** (revenue and cost split, creator spend, moderation numbers)                                                       | A yearly or quarterly economy report                                                                                       | **Copy**                                        | It bought Civitai goodwill and justified price changes.                                                                |
| **Change process** (proposal with numbers → feedback window → decision → grandfathering → transition allowance, e.g. 100 extra fee slots) | Rules for changing any split, fee or reward                                                                                | **Copy the August process, avoid the July one** | Publish rules before launch, change them only going forward, grandfather existing listings, give a transition window.  |

**Three design consequences specific to Hearthscale**

1. **Dependency graph as a first-class contract field.** Fee stacking needs every app and model to declare what it is built on: base model → fine-tune → app. Civitai already records base models per LoRA and splits compensation "checkpoint takes the larger share". This belongs in the app manifest and the model listing so the Marketplace can show and settle the stack.
2. **Two earning paths for models, because inference is local.**
   - _Metered_: compute market, cloud, or an app's remote calls. It pays per use with stacking, like Civitai.
   - _Unmetered_: local runs. They pay through a licence or unlock price, or a share of the app sale that bundles the model.
   - Do not invent local per-use metering. Tensor.art's "Buffet" pays for download access for the same reason.
3. **Never mint maker income.** Every credit a maker can cash must trace to a credit another user bought. Then the cash side is always funded and no pool is needed. That avoids the dilution, haircut and "unbankable" episodes that drove Civitai's 2025–26 creator anger.

### Gaps

- Hearthscale prices for credits, the platform cut, reward amounts, payout thresholds and maker tiers are undecided by rule. They are left as founder decisions.
- Whether the Supporter plan should carry monthly credits needs a founder decision. Civitai's ≈1:1 credit-to-price pattern is the reference.
- There is no precedent for paying model makers per _local_ use. Every pay-per-use platform found meters on its own servers.
