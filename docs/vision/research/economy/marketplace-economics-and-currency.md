# Marketplace economics and a platform currency for local AI apps and models (state as of 2026-10-20)

Not legal advice. Every regulatory point below needs a payments/financial-regulatory lawyer (EU + Germany, and US state money-transmission counsel) before anything ships. Research note: the shared web-search budget ran out mid-research, so the second half relied on direct fetches of primary pages (company terms, regulator texts, SEC filing); a few topics stayed thin and are listed under Gaps.

## 1. Precedents: who pays creators, how, and what went wrong

### Takeaway

The working precedents (Roblox, Steam, Unity, Fab, itch.io) keep the purchased currency closed-loop and pay creators fiat only out of "earned" balances through a KYC'd payout rail. The AI-model precedents show that open-weight model makers are almost never paid (Hugging Face, Ollama, Replicate). The one AI hub that pays them, Civitai, does so only for on-site generation it can meter, and it lost every mainstream card rail over NSFW content.

### Cited Findings

**Civitai (Buzz, creator program, generation, payments)**

- Monthly "Creator Compensation Pool" funded "from a portion of our revenue based off of Buzz purchased"; creators "bank" Buzz to claim a share. To join you need a Creator Score ≥ 40,000 and a paid membership. Monthly banking caps are 100k Buzz for Bronze, 125% of peak month (max 1m) for Silver, and 150% of peak with no cap for Gold. You can withdraw once you hold ≥ $50 "Ready to Withdraw", paid through a "Payment Partner". — [Civitai Creator Program page](https://civitai.com/creator-program)
- First full cycle (March 2025, published 2025-04-02): a pool of $43,387.51 went to 254 creators who banked 58.3M Buzz, which works out to $0.81 per 1,000 Buzz. The top earner got $8,505.72, the average payout was $226 and the median $81. — [Civitai, "Creator Program Update: A Successful First Cycle"](https://civitai.com/articles/13199/civitai-creator-program-update-a-successful-first-cycle)
- Until mid-2026, creators earned "a flat 25% of the buzz that generation made" when someone generated with their model. — [Civitai, Creator Economy Update 2026 (2026-07-29, later superseded)](https://civitai.com/articles/32087/creator-economy-update-2026-you-set-the-price-now)
- On 2026-07-29 Civitai tried to replace the 25% with creator-set per-generation licensing fees and gate cash-out behind membership. After backlash, a 2026-07-30 follow-up said: "The base compensation ... is NOT going away", and the cutover was cancelled. — [Civitai, "Creator Compensation Stays"](https://civitai.com/articles/33278/creator-compensation-stays-updates-after-your-feedback)
- Licensing-fee mechanics as of today: fees are fractional (suggested ~1 Buzz/image for base models, ~0.1 for LoRAs; the earlier post gave a range of 0.01–100 Buzz/image). **Fees stack:** "If Anima charges 5 buzz per image and you set your fine-tune at 1, a generation with your fine-tune costs 6 buzz total - 5 to the Anima creator, 1 to you." Monthly limits on newly priced versions are Free 3, Bronze 10, Silver 25, Gold unlimited. Cosmetics sell 70% to the creator and 30% to the platform. Resellers split the creator's 70% with the original creator. — [Civitai, "The 2026 Creator Program: The Full Picture" (updated 2026-10-13)](https://civitai.com/articles/33294/the-2026-creator-program-the-full-picture); [earlier post](https://civitai.com/articles/32087/creator-economy-update-2026-you-set-the-price-now)
- From 2026-11-01, generation compensation "no longer counts toward what you can bank". Creators can still spend it on site, and licensing fees stay bankable. In effect, only creator-priced revenue converts to cash. — [Civitai Full Picture, Oct 13 update](https://civitai.com/articles/33294/the-2026-creator-program-the-full-picture); community reaction in [Civitai article 36254 (2026-10-07)](https://civitai.com/articles/36254/your-buzz-is-about-to-become-unbankable)
- Payments history:
  - Civitai's card processor terminated service on May 23 (2025), and Civitai moved Buzz sales to crypto via NowPayments (USDC, USDT, ETH, SOL and others; $1 flat fee). — [Decrypt](https://decrypt.co/322197/civitai-crypto-credit-card-processor-ban-ai-explicit-content)
  - In October 2025 it launched "Civitai Green": SFW-only, with a separate Green Buzz bought by card through Stripe. — [Civitai article 20211](https://civitai.com/articles/20211)
  - On 2026-04-09 civitai.com became the SFW, card-paid site and civitai.red the NSFW, crypto-paid one. Maier: "we've lost every mainstream payment rail except crypto"; processors objected to "the shape of the platform" (anyone uploads models, anyone generates, outputs can't be promised) "as long as mature content lives anywhere on it"; "crypto alone can't fund the team". Cards-bought and crypto-bought Buzz cannot be converted into each other. — [Civitai, "Two Front Doors" (2026-04-09)](https://civitai.com/articles/28369); [aiidelist explainer](https://aiidelist.com/blog/what-is-civitai-red.md)
- Financials: a $5.1M seed led by a16z (Nov 2023) is the only known round. — [Wikipedia: Civitai](https://en.wikipedia.org/wiki/Civitai). A data vendor estimates 19 staff, down 24% year on year (an estimate, not a company statement). — [Crustdata](https://crustdata.com/profiles/company/civitai)

**Hugging Face, Ollama, Replicate, OpenRouter, Poe, GPT Store**

- Hugging Face: Nvidia agreed to acquire it for ~$12.93B (reported 2026-09-03). Individuals who publish models "have not been paid". Dolphin creator Eric Hartford: "It's unfortunate [Hugging Face] never found a way for us to monetize our creations." — [Fortune, 2026-09-03](https://fortune.com/2026/09/03/hugging-face-goes-from-a-scrappy-startup-named-after-an-emoji-to-13-billion-nvidia-acquisition/)
- Ollama: local use is "free and unlimited". Paid plans are Pro $20/mo (with $60 of cloud usage credits), Max $100/mo, and Team $500/mo. The pricing page mentions no payments to model creators. — [Ollama pricing](https://ollama.com/pricing)
- Replicate: Cloudflare announced the acquisition on 2025-11-17 and is bringing "50,000+ models and fine-tunes" to Workers AI. Nothing is said about paying community model authors. — [Cloudflare blog](https://blog.cloudflare.com/replicate-joins-cloudflare/)
- OpenRouter: "there is no markup on inference pricing". Revenue comes from a fee on credit purchases. Unused credits may expire after one year, refunds are possible within 24h, platform fees are non-refundable, and crypto is never refundable. BYOK is free up to $25k a month, then 5%. — [OpenRouter FAQ](https://openrouter.ai/docs/faq). The fee is 5.5% (min $0.80) on cards and 5% on crypto, per a secondary source; the FAQ's rendered numbers were blank. — [Activepieces](https://www.activepieces.com/blog/understanding-openrouter-pricing-2026-and-fees). The FAQ does not say how providers are paid.
- Poe (Quora):
  - Oct 2023: Poe paid $10 per monthly and $20 per annual subscription to the creators whose bots drove the sign-up, via Stripe. — [TechCrunch 2023](https://techcrunch.com/2023/10/31/quoras-poe-introduces-an-ai-chatbot-creator-economy/)
  - Apr 2024: creators set a price per message. Users see points, creators are paid in dollars, and it was US-only at launch. — [TechCrunch 2024](https://techcrunch.com/2024/04/09/poe-introduces-a-price-per-message-revenue-model-for-ai-bot-creators)
  - No newer data was found.
- GPT Store: it launched in Jan 2024 with revenue sharing "still to come". — [VentureBeat](https://venturebeat.com/ai/openai-launches-gpt-store-but-revenue-sharing-is-still-to-come). Later sources describe an invite-only US pilot that is closed to new builders. — [Monaco CPA tax guide](https://www.monacocpa.cpa/post/openai-gpt-store-ai-agent-taxes); commentary that "zero developers got paid" is opinion. — [A. Gupta on X](https://x.com/aakashgupta/status/2038714642487533679)

**Asset stores and mods**

- Unity Asset Store: providers receive 70%. Payouts go monthly via PayPal, or quarterly by wire above USD 250. Providers carry VAT and tax responsibility. Unity may "conclude the sale ... on Provider's behalf". Auto-refunds are possible within 14 days, and refunds are deducted from future balances. — [Unity Asset Store Provider Agreement](https://unity.com/legal/as-provider)
- Fab (Epic): an 88/12 split, with 100% to publishers on Standard-licence sales until end of 2024. — [Unreal Engine blog](https://www.unrealengine.com/en-US/blog/fab-content-marketplace-launches-in-october-publishing-portal-opens-today)
- Steam Workshop paid mods (Skyrim, April 24–27, 2015): modders got 25%, Valve 30% and Bethesda 45%. The feature was pulled after four days and payments were refunded. The objections were the small modder cut and free Nexus mods being re-listed for money; Skyrim's Steam rating fell from 98% to 83%. — [UESP: Paid Mods](https://content2.uesp.net/wiki/Skyrim_Mod:Paid_Mods); [PCWorld](https://www.pcworld.com/article/427163/steam-kills-off-controversial-paid-mods-feature.html); [Game Informer (Bethesda statement)](https://gameinformer.com/b/news/archive/2015/04/27/besthesda-explains-why-it-39-s-allowing-paid-skyrim-mods)
- itch.io: the seller picks itch.io's share from 0–100%, default 10%. Processor fees come on top; a $10 sale nets ~$8.41. — [itch.io docs](https://itch.io/docs/creators/payments)

**Roblox (Robux, DevEx)**

- DevEx pays 0.0038 USD per Earned Robux (since 2025-09-05; it was 0.0035 before). There is a 0.0054 rate for spend by age-verified US 18+ players. Cash-out needs at least 30,000 Robux (~$114), age 13+, a W-9/W-8, payout via Tipalti, and is limited to once a month. **Only "Earned" Robux qualify.** Purchased Robux, transfers, trading/resale and gift cards are excluded. Exchanging Robux for real money outside DevEx is a rejection reason. — [Roblox DevEx docs](https://create.roblox.com/docs/production/monetization/developer-exchange)
- FY2025 10-K:
  - Robux "can only be used within our Platform" and "have no monetary value and no authorized market ... outside of our Platform".
  - Creators earned $1,503.1M in 2025, up from $922.8M in 2024. Over 23,500 creators were paid fiat via DevEx in 2025.
  - The average Robux selling price was $0.01. Users: ~127M DAU, ~1.8M daily paying users, $0.15 average bookings per DAU.
  - Bookings sit in deferred revenue and are recognised over a 27-month paying-user life.
  - Chargebacks and refunds were "approximately 2.5% of bookings".
  - 29% of revenue came through the Apple App Store and 15% through Google Play.
  - Risk factors name fraud, chargeback-rate fines from card networks, AML and sanctions.
    — [Roblox FY2025 Form 10-K](https://www.sec.gov/Archives/edgar/data/1315098/000131509826000024/rblx-20251231.htm)

**Steam Wallet and Community Market**

- The Steam Wallet "is neither a bank account nor any kind of payment instrument". Funds "have no cash value and are not exchangeable for cash" and are "non-refundable and non-transferable". There is a cap of US$2,000 stored or spent per 24 hours. In-game items bought in a "Subscription Marketplace" are licences; Valve transfers them "on its own behalf or as an agent or licensee of any third-party creator". The contract is always with Valve. — [Steam Subscriber Agreement](https://store.steampowered.com/subscriber_agreement/)
- The Market charges a 5% Steam fee plus a game fee (10% for CS2), 15% in total. Proceeds stay in the Wallet. — [SteamDB](https://steamdb.com/en/markets/steam); [csdb.gg](https://csdb.gg/trading-site/steam/) (secondary; Valve's FAQ text did not render)
- In Dec 2015, 77,000 Steam accounts were reported hijacked each month for their items. — [Rock Paper Shotgun](http://www.rockpapershotgun.com/2015/12/10/steam-account-hijacked-items/), cited in [Wikipedia: Steam](<https://en.wikipedia.org/wiki/Steam_(service)>)

### Inferences

- The pattern that survives has three parts: (1) users buy a closed-loop currency that can't be cashed out or transferred; (2) creators earn an internally separate "earned" balance; (3) fiat leaves only through a KYC'd, thresholded, monthly payout. Roblox and Civitai both separate "earned" from "purchased", and Civitai's Nov 2026 change narrows bankable value further to creator-priced fees.
- Civitai's fee stacking (base model fee + fine-tune fee per generation) is the closest live precedent for "the model maker earns when their model is used". It only works because generation happens on Civitai's servers, where use is metered and can't be faked by the client.
- Model makers whose weights run locally have no paying precedent. Every hub that distributes downloadable weights (Hugging Face, Ollama, Replicate's catalogue) pays nothing.
- The 2015 paid-mods failure was about the split (25% to creators) and about re-listing other people's free work. A model marketplace for fine-tunes faces the same provenance problem (a re-uploaded base model or LoRA).
- Payment-rail risk is existential for open UGC + generative content. Civitai's processors objected to the open-ended _shape_ of the platform, not to its moderation quality.

### Gaps

- Civitai revenue, profitability and pool size after March 2025: not published.
- fal: no data found on any creator or model-author revenue share.
- Poe's current (2026) creator terms and total payouts: the page returned 403 and no newer press was found.
- Valve's own Community Market FAQ text did not render. The fee split comes from secondary sites.

## 2. Take-rate benchmarks and rough revenue math

### Takeaway

Store take rates have converged downward: 12% (Epic/Fab, Microsoft PC games), 15–20% (small developers; Apple EU, Google after the Epic settlement), 30% legacy, and 0–10% for open stores (itch.io) and for infrastructure that passes cost through (OpenRouter ~5.5% on top-ups). Cosmetic and UGC economies keep far more: Roblox keeps ~62% of the purchase value of Robux that creators cash out, and Civitai keeps 30% of cosmetics.

### Cited Findings

- **Apple (EU, effective 2026-10-01):** IAP 26%, or 15% for most developers including the Small Business Program. Alternative payment processing is 20% (10% reduced). Link-out is 15% (10% reduced). There is a 5% "Core Technology Commission" on digital sales in apps distributed outside the App Store, replacing the per-install CTF; the store services and initial acquisition fees are eliminated. — [Apple Newsroom, Aug 2026](https://www.apple.com/newsroom/2026/08/apple-announces-changes-for-apps-in-the-european-union/)
- **Apple (US storefront):** the anti-steering prohibition "does not apply". Buttons and links to external purchase need no entitlement. — [App Review Guidelines 3.1.1/3.1.1(a)](https://developer.apple.com/app-store/review/guidelines/)
- **Google Play (after the March 2026 Epic settlement):** 20% on IAP from new installs and 10% on subscriptions, plus 5% if Play Billing is used. Rollout began 2026-06-30 in the US, UK and EEA. — [GIGAZINE](https://gigazine.net/gsc_news/en/20260305-google-epic-settlement/); [AlternativeTo](https://alternativeto.net/news/2026/3/google-and-epic-settlement-ends-30-play-store-fees-and-eases-third-party-app-store-rules) (secondary; exact tiers vary between sources)
- **Epic Games Store:** from June 2025, 0% on the first $1M per app per year, then 88/12. — [Epic Games Store news](https://store.epicgames.com/news/new-epic-games-store-webshops-and-revenue-share-update)
- **Microsoft Store:** 15% for non-game apps using Microsoft commerce and 0% with their own commerce; 12% for PC games (2021 terms). — [Windows Central](https://windowscentral.com/game-developers-wont-get-keep-100-revenue-some-app-makers). Policy 10.8.1 (v7.20, Sept 2026) still lets non-game PC apps use "a secure third-party purchase API". — [Microsoft Store Policies](https://learn.microsoft.com/en-us/windows/apps/publish/store-policies)
- **Steam:** 30%, falling to 25% above $10M and 20% above $50M per game (since late 2018). — [Wikipedia: Steam](<https://en.wikipedia.org/wiki/Steam_(service)>). Community Market 15% (above).
- **Unity Asset Store** 30%; **Fab** 12%; **itch.io** default 10% (0–100% chosen by the seller) (sources above).
- **Civitai:** 30% on cosmetics; 25% of generation Buzz to the model creator historically; creator-set licensing fees today (above).
- **Roblox:** average Robux price $0.01 vs a DevEx rate of $0.0038 per earned Robux. — [10-K](https://www.sec.gov/Archives/edgar/data/1315098/000131509826000024/rblx-20251231.htm); [DevEx](https://create.roblox.com/docs/production/monetization/developer-exchange)
- **OpenRouter:** no markup on inference; fee on credit top-ups (sources above).
- **Merchant-of-record fees:** Paddle 5% + 50¢, with "bespoke" pricing under $10. — [Paddle pricing](https://www.paddle.com/pricing). Lemon Squeezy 5% + 50¢. — [Lemon Squeezy pricing](https://www.lemonsqueezy.com/pricing)
- **Payout cost on Stripe Connect** (when the platform sets pricing): $2 per monthly active account, plus 0.25% + 25¢ per payout. Instant payouts 1%; cross-border from 0.25%. With "Stripe handles pricing", the platform pays no payout fees. — [Stripe Connect pricing](https://stripe.com/connect/pricing)

### Inferences

**Effective take by transaction type (from the figures above):**

| Type                             | Benchmark range                                                                             |
| -------------------------------- | ------------------------------------------------------------------------------------------- |
| App/software sales               | 10–15% (itch default 10%, Epic 12%, Apple small business 15%, Microsoft 15%)                |
| Assets / models-as-assets        | 12–30% (Fab 12, Unity 30)                                                                   |
| Compute / inference pass-through | ~5% on top-ups (OpenRouter)                                                                 |
| Cosmetics / UGC currency         | 30% (Civitai) up to ~60% of purchase value (Roblox spread, which also funds app-store fees) |

**Roblox spread:** a cashed-out Robux returns $0.0038 of the ~$0.01 a buyer paid, so creators net ~38% of purchase value. With 29% + 15% of revenue passing through Apple and Google, much of the spread pays store fees.

**Fixed fees punish small top-ups.** With a 5% + $0.50 merchant of record, the fee is:

| Top-up | Fee   | Share |
| ------ | ----- | ----- |
| $5     | $0.75 | 15%   |
| $10    | $1.00 | 10%   |
| $20    | $1.50 | 7.5%  |
| $50    | $3.00 | 6%    |

This is the main economic argument for credits: one larger top-up funds many sub-dollar purchases (per-generation fees, small model licences) that would be uneconomic as separate card charges. It is how OpenRouter and Civitai operate.

**Payout drag at small earnings (Stripe "you handle pricing"):**

| Payout                 | Cost                       | Share  |
| ---------------------- | -------------------------- | ------ |
| $81 (Civitai's median) | $2 + $0.20 + $0.25 = $2.45 | ≈3%    |
| $20                    | ≈$2.30                     | ≈11.5% |

This is why every precedent sets a threshold: Civitai $50, Roblox ~$114, Unity $250 by wire.

**Illustrative platform revenue** (assumption: average $10 a month of marketplace spend per paying user; these are not Hearthscale prices):

| Paying users | Annual GMV | 10% take | 15% take | 20% take |
| ------------ | ---------- | -------- | -------- | -------- |
| 1k           | $120k      | $12k     | $18k     | $24k     |
| 10k          | $1.2M      | $120k    | $180k    | $240k    |
| 100k         | $12M       | $1.2M    | $1.8M    | $2.4M    |
| 1M           | $120M      | $12M     | $18M     | $24M     |

For comparison, 10k Supporters at the decided $5/month gross $600k a year. So a marketplace take only rivals subscriptions at high paying-user counts or a high spend per user. Payment costs (5%+ when using a merchant of record) and the payout and fraud load (Roblox: 2.5% of bookings lost to chargebacks and refunds) come out of the platform's share.

**Scale reality check:** Roblox paid ~$64k on average to each of 23,500 cashing-out creators ($1,503.1M / 23,500). Civitai's first pool averaged $226 per creator. A new platform should expect Civitai-like distributions for years.

### Gaps

- Compute-marketplace take rates (Vast.ai host fee, Salad, io.net, Akash) were not retrieved; the Vast.ai billing FAQ covers only the renter side.
- Card processing fees (Stripe standard EU/US card pricing) were not retrieved.
- Google Play's final tier criteria (the 9% cosmetic rate in the Nov 2025 proposal vs the final deal) are not verified against Google's own documentation.

## 3. Paying model makers when weights run locally

### Takeaway

Once downloaded, open weights can't be technically protected on consumer hardware. Encryption gets broken (models were extracted from 66% of protected mobile apps), GPU TEEs exist only on data-centre parts, and fingerprinting only proves provenance after the fact. Enforcement has to be legal and catalogue-based, not technical. The practical schemes either pay the model maker out of something the platform already controls (the app sale, a subscription pool, or metered cloud/compute use), or rely on licence terms plus the platform's control over distribution, signing and updates.

### Cited Findings

- **Licences as enforcement:**
  - Gemma's terms pass use restrictions downstream "as an enforceable provision", require notices, define Model Derivatives to include distillation, and claim no rights in outputs. "Google reserves the right to restrict (remotely or otherwise) usage". Last modified 2026-04-01; Gemma 4 has a separate licence. — [Gemma Terms of Use](https://ai.google.dev/gemma/terms)
  - OpenRAIL (Aug 2022) allows "royalty free access and flexible downstream use and re-distribution", requires downstream adoption of use-based restrictions, and leaves enforcement to the licensor. — [Hugging Face: OpenRAIL](https://huggingface.co/blog/open_rail)
- **Weight protection on devices is weak:** a study of 46,753 apps found 1,468 ML apps. ~41% didn't protect their models at all, and the authors extracted models from 66% of the apps that did use protection, "using relatively simple dynamic analysis". — [Sun et al., "Mind Your Weight(s)", arXiv:2002.07687](https://arxiv.org/abs/2002.07687)
- **OS-level precedent:** Apple Core ML lets developers encrypt a bundled model at compile time with a key tied to the developer team, created in Xcode while signed in with an Apple ID. — [Apple: Encrypting a Model in Your App](https://developer.apple.com/documentation/coreml/encrypting-a-model-in-your-app); [Generating a Model Encryption Key](https://developer.apple.com/documentation/coreml/generating-a-model-encryption-key)
- **TEE-bound weights:** NVIDIA Confidential Computing claims "hardware-level protection ... safeguarding data, model weights, and inference at runtime" with remote attestation. It names only data-centre GPUs (Hopper, Blackwell, Rubin), not consumer RTX. — [NVIDIA Confidential Computing](https://www.nvidia.com/en-us/data-center/solutions/confidential-computing/)
- **Fingerprinting:** instructional fingerprinting implants a confidential key–response backdoor via light instruction tuning. It is robust to parameter-efficient fine-tuning, didn't harm behaviour across 11 LLMs, and supports "ownership authentication" and licence-compliance checks (NAACL 2024). — [Xu et al., arXiv:2401.12255](https://arxiv.org/abs/2401.12255)
- **Pay-per-use only where metered:** Civitai pays model makers per on-site generation and stacks base and fine-tune fees (Section 1).
- **Pro-rata royalty pools:** Spotify pays "based on their share of total streams" (2025 data). If your music is 1% of streams you get ~1% of the pool. — [Spotify Loud & Clear: Process](https://loudandclear.byspotify.com/process/)

### Inferences

**Four workable schemes, from most to least enforceable:**

1. **Model licence fee bundled into an app sale.** The app's manifest declares the model(s) it ships or downloads, and the platform splits each sale between the app maker, the model maker(s) and the platform. The weights may leak, but the _payment_ is enforced at the point the platform already controls (checkout and the entitlement). It mirrors Civitai's fee stacking and is the simplest to explain to non-technical buyers.
2. **Standalone model purchase or licence.** The user buys "the right to use model X" (like Fab or Unity assets). Distribution goes through signed downloads from the catalogue, and the licence terms forbid redistribution. Leakage is accepted, as in all asset stores; fingerprinting serves as evidence in disputes.
3. **Subscription pool split by use.** For example, a share of Supporter or organisation revenue is paid out by local usage telemetry. This needs local metering, which a modified client can spoof.
   - Pro-rata (Spotify style) lets heavy or fraudulent usage dilute everyone.
   - User-centric (each subscriber's money split only across what _they_ used) limits the damage of fake plays to the fraudster's own subscription. That makes it the safer design for a pool fed by unverifiable local telemetry.
4. **Metered pay-per-use** for inference served by a cloud or community compute provider. Use is measured server-side, so it is as enforceable as Civitai's on-site generation, and the provider is paid per token alongside a model royalty.

**Split mechanics:**

- Any split needs a declared, auditable dependency graph (app → model → base model) so the platform can pay the stack. Civitai shows additive per-unit fees are understood by creators.
- Percentage splits of an app price, as in the 2015 paid-mods split, provoked a backlash when the creator share looked small (25%).
- Additive fees set by each maker, shown transparently to the buyer, are easier to defend than a platform-set percentage. Civitai's own justification for licence fees was that the old 25% was "a number we set, that you couldn't see or change".

**Licence compatibility gate:** many open licences (OpenRAIL, Gemma) allow commercial redistribution and derivatives, so a fine-tune maker can charge. But the platform must check that each base licence allows paid redistribution, and must pass use restrictions through to buyers. The Marketplace scan could check licence metadata.

### Gaps

- The Llama licence text (700M MAU clause, naming and attribution rules) could not be fetched; the redirect chain ended in 404.
- No source was found for a commercial scheme that pays open-weight authors per local inference.
- Stock-media and sample royalty rates (Shutterstock, Adobe Stock, Splice credit model) and Deezer's artist-centric or user-centric model details were not retrieved; the Deezer page returned 404.
- No consumer-GPU TEE for weights was found.

## 4. Legal status of platform credits (EU incl. Germany, US, MiCA)

### Takeaway

In Germany, BaFin is explicit on four points:

- Value bought with money and accepted by parties other than the issuer is e-money.
- An internet-marketplace operator whose third-party sellers accept the instrument "cannot claim" the limited-network exclusion.
- A platform acting for both buyer and seller cannot use the commercial-agent exclusion.
- Holding and forwarding buyers' money to sellers is regulated money remittance (Finanztransfergeschäft) unless a licensed payment institution runs the flow and the platform has no control over it.

So "credits usable for third-party apps", with Hearthscale paying app makers out of the pooled balance, is very likely regulated. The legally safe pattern is Valve's and Unity's: the platform is the seller of record of everything credits can buy (credits are spent only with the issuer), purchased credits never cash out or transfer, and makers are paid as suppliers through a licensed payout provider. In the US the same design fits FinCEN's closed-loop prepaid-access exemption (≤ $2,000 per device per day), and payouts run through Stripe Connect. Put credits on a blockchain and MiCA applies.

### Cited Findings

**Germany / EU**

- BaFin's ZAG guidance notes (Merkblatt, updated 2023) set out:
  - **E-money requires prepayment and acceptance by third parties.** If monetary value can be bought with money, "sind auch die zuvor schenkweise ausgegebenen monetären Werte als E-Geld zu qualifizieren" (even value previously given away free, such as bonus points, becomes e-money).
  - **Marketplaces and the limited network:** the operator of an internet marketplace where other providers offer goods or services "kann die Bereichsausnahme allerdings weiterhin nicht in Anspruch nehmen" (§ 2(1) Nr. 10 ZAG).
  - **Indicators for the limited network:** the stored amount per instrument generally ≤ €250, and a monthly volume ≤ €250 for reloadable instruments. Notify BaFin when 12-month volume exceeds €1M.
  - **Commercial agents:** whoever "auf beiden Seiten eines Rechtsgeschäfts steht" (online trading platforms) cannot use the commercial-agent exclusion (§ 2(1) Nr. 2).
  - **Marketplace escrow:** trust or escrow services on online marketplaces count as Finanztransfergeschäft. The platform is not doing it when a licensed payment institution handles the flow, but "darf ... keine Einwirkungsmöglichkeit auf den Zahlungsfluss haben" (it may have no means of influencing the payment flow).
  - **Exceptions:** bonus points earned only through purchases may fall under Nr. 10. Free points are not e-money unless points are also sold.
    — [BaFin Merkblatt ZAG](https://www.bafin.de/SharedDocs/Veroeffentlichungen/DE/Merkblatt/mb_111222_zag.html); [Bird & Bird on the 2023 update](https://www.twobirds.com/en/insights/2023/germany/amendment-to-bafins-zag-guidance-notes)
- EBA Guidelines on the limited network exclusion apply from 2022-06-01. They require a "functional connection" for "very limited range" instruments and a notification once the 12-month volume exceeds €1M, aggregated per issuer. — [Loyens & Loeff](https://www.loyensloeff.com/insights/news--events/news/eba-guidelines-on-the-limited-network-exclusion-under-psd2/)
- **PSD3/PSR:**
  - Provisional political agreement was reached on 2025-11-27. PSD3 "integrates the regulatory treatment of payment and e-money services in a single supervisory framework", repealing PSD2 and EMD2. Entry into force is anticipated in 2027. — [DLA Piper, March 2026](https://www.dlapiper.com/en/insights/publications/2026/03/psd3-and-psr)
  - Final compromise texts were published by the Council on 2026-04-23. Formal adoption and Official Journal publication "are yet to occur" (as of 2026-04-29). — [Matheson](https://www.matheson.com/insights/psd3-and-psr-published-whats-changing-for-eu-payment-services/)
  - Other explainers expect adoption by about December 2026, with application ~21 months after entry into force. — [Dudkowiak](https://www.dudkowiak.com/blog/psd3-and-psr-final-texts-agreed-new-obligations-for-payment-institutions)
- **MiCA:** fully applicable since 2024-12-30. Categories are EMTs, ARTs and other crypto-assets. The grandfathering period for CASPs ends on 2026-07-01. — [ESMA: MiCA](https://www.esma.europa.eu/esmas-activities/digital-finance-and-innovation/markets-crypto-assets-regulation-mica)

**US**

- **Closed-loop prepaid exemption:** FinCEN excludes from "prepaid program" closed-loop prepaid access "limited to $2,000 or less that can be associated with a prepaid access device ... on any day" (31 CFR 1010.100(ff)(4)(iii)(A)). — [FinCEN prepaid access FAQ](https://www.fincen.gov/resources/statutes-regulations/guidance/frequently-asked-questions-regarding-prepaid-access)
- **Game currencies (WSGR):** a gaming company can use this by restricting currency to its own game(s) and capping balances at $2,000 a day. A seller of more than $10,000 to one person in a day becomes a "seller of prepaid access". — [WSGR](https://wsgr.com/en/insights/how-gaming-companies-can-become-inadvertent-money-services-businesses.html) (via search summary; page blocked to direct fetch)
- **Money transmission and the payment-processor exemption (FinCEN 2019):** persons who "accept and transmit ... anything of value that substitutes for currency, including virtual currency" are money transmitters. Exchangers and administrators of convertible virtual currency generally qualify. The payment-processor exemption needs all four conditions:
  - (a) facilitating the purchase of goods or services;
  - (b) through clearing and settlement systems admitting only BSA-regulated institutions;
  - (c) under a formal agreement;
  - (d) the agreement is with the seller that receives the funds.
    FinCEN "interprets these exemptions strictly". — [FinCEN FIN-2019-G001](https://www.fincen.gov/sites/default/files/2019-05/FinCEN%20Guidance%20CVC%20FINAL%20508.pdf)
- **State law:** state money transmitter laws can cover "any entity that receives money from a payor and disburses payments to a payee". California has an agent-of-payee exemption (finalised 2021). Its regulators indicated a marketplace's processor may qualify, but platform and intermediary cannot both rely on it. — [Cooley](https://www.cooley.com/news/insight/2021/2021-06-28-california-rulemaking-agent-of-a-payee-exemption-money-transmission-licensing). Vermont's consent order does not exempt payment processors or agents of payees. — [National Law Review](https://www.natlawreview.com/article/vermont-signals-broad-interpretation-money-transmitter-law)
- The Money Transmission Modernization Act has been enacted in full or in part by 31 states (as of Sept 2026). — [CSBS](https://www.csbs.org/csbs-money-transmission-modernization-act-mtma)

**How incumbents stay out**

- Steam: the Wallet is "neither a bank account nor any kind of payment instrument", has no cash value, can't be transferred, and is capped at $2,000 per 24h. The contract is always with Valve. — [Steam Subscriber Agreement](https://store.steampowered.com/subscriber_agreement/)
- Roblox: Robux have "no monetary value" outside the platform. Only Earned Robux cash out, via DevEx and Tipalti. — [10-K](https://www.sec.gov/Archives/edgar/data/1315098/000131509826000024/rblx-20251231.htm); [DevEx](https://create.roblox.com/docs/production/monetization/developer-exchange)
- Microsoft forbids IAP-bought currency from being "converted to, or exchangeable for, any legally valid currency" or traded on external marketplaces. — [Microsoft Store Policy 10.8.1](https://learn.microsoft.com/en-us/windows/apps/publish/store-policies)

### Inferences

- **The decisive design question is who the seller is.**
  - **Platform as seller of record:** the platform buys licences from app and model makers and resells them (commissionaire / "in own name"). Credits are then spent only with the issuer, a two-party prepaid relationship and arguably not e-money, because BaFin's definition needs acceptance by third parties.
  - **Makers as sellers who accept credits:** the platform issues an instrument accepted by third parties on a marketplace, which BaFin says can't use the limited-network exclusion, so it is e-money and needs an EMI licence or an EMI partner.
  - Steam ("contract is with Valve"), Unity ("conclude the sale ... on Provider's behalf") and Apple sit on the seller-of-record side. **This needs a German regulatory lawyer's opinion before launch.**
- **The VAT rule pushes the same way** (Section 5): a platform that authorises the charge or sets the terms is deemed the supplier of e-services anyway.
- **Treat cash-out of purchased credits and transfers between users as hard red lines.** They turn a closed-loop prepaid balance into money transmission or e-money in both jurisdictions. Paying makers is a separate supplier payment (royalties), best routed through Stripe Connect so that a licensed entity moves the funds and the platform has no "Einwirkungsmöglichkeit" (control over the payment flow).
- **Balance caps** (e.g., ≤ €250 per account, matching BaFin's indicator, and well under FinCEN's $2,000/day) are cheap insurance even under the seller-of-record model.
- **A community compute market where individuals earn for serving inference** is the riskiest piece. Earned value flows from users to many small individual providers, so it is a two-sided market with P2P-like value transfer. It should be structured as the platform buying compute from providers (supplier payouts via Connect), with the user paying the platform. It needs the same legal review.
- **On-chain credits:** if they are pegged to fiat they are likely EMTs, and other transferable tokens are crypto-assets that bring in CASP obligations. Keeping credits as off-chain ledger entries avoids MiCA. Stablecoins, if used at all, belong only at the payout edge through a licensed provider.

### Gaps

- The exact final PSD3/PSR wording on the limited-network exclusion is unverified. One explainer says it is narrowed to a "single limited network"; check Council documents ST-8221-2026 / ST-8222-2026.
- The EMD2 text itself (Art. 2(2)) was not fetched; BaFin's summary was used.
- No 2025–26 FinCEN or state guidance specific to AI-platform credits was found.
- Whether a platform that is the "seller of record" and pays makers a royalty still triggers the German Finanztransfergeschäft analysis is unresolved; it needs counsel.

## 5. Payment infrastructure, tax reporting and app-store rules

### Takeaway

Off-the-shelf merchants of record (Paddle, Lemon Squeezy, Stripe Managed Payments) handle VAT, fraud and disputes for 5% + 50¢, but **do not support multi-seller marketplaces**; Stripe Managed Payments explicitly excludes Connect. EU VAT law already makes an app marketplace the deemed supplier. So Hearthscale would likely be its own merchant of record for all sales, using Stripe (or similar) with tax software and the OSS, and pay makers through Stripe Connect, which brings KYC, 1099s and payouts. Stablecoin payouts exist but only for US platforms in private preview. Direct distribution or the Microsoft Store works; the Mac App Store's rules conflict with a code-downloading marketplace.

### Cited Findings

- **Stripe Connect:** risk-based KYC and ongoing monitoring are included. With "Stripe handles pricing", the platform pays no per-account or payout fees. With "you handle pricing", it pays $2 per monthly active account plus 0.25% + 25¢ per payout and $2.99 per 1099 e-filed. For direct charges, "Stripe covers loss liability for these connected accounts". — [Stripe Connect pricing](https://stripe.com/connect/pricing)
- **Stripe Managed Payments:** Stripe acts as merchant of record for digital products, handling VAT, GST and sales tax in 80+ countries plus fraud, disputes and customer support. It does not support "Stripe Connect (platform or marketplace integrations)". — [Stripe docs: Managed Payments](https://docs.stripe.com/payments/managed-payments)
- **Lemon Squeezy:** merchant of record at 5% + 50¢, paying out by wire or PayPal twice a month to 200+ countries. A 2026 banner reads "Lemon Squeezy + Stripe Managed Payments", and the seller entity is now "Link, LLC f/k/a Lemon Squeezy LLC". — [Lemon Squeezy pricing](https://www.lemonsqueezy.com/pricing)
- **Paddle:** merchant of record at 5% + 50¢, covering tax, chargebacks and fraud. The pricing page doesn't mention marketplaces. — [Paddle pricing](https://www.paddle.com/pricing)
- **EU VAT deemed supplier (Art. 9a, Reg. 282/2011):** a taxable person taking part in e-services supplied through a portal (e.g., an app marketplace) "shall be presumed to be acting in his own name but on behalf of the provider", i.e. it is the supplier. The presumption can be rebutted only if the provider is explicitly named on invoices and receipts. **It cannot be rebutted** if the platform "authorises the charge", "authorises delivery" or "sets the general terms and conditions". Pure payment processors are excluded. — [EUR-Lex, Reg. 1042/2013](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32013R1042)
- **OSS:** B2C "TBE" (electronic) services are taxed where the customer lives. There is a €10,000 EU-wide threshold for EU-established sellers, returns are quarterly, and the scheme has run since 2021-07-01. — [EC VAT One Stop Shop](https://vat-one-stop-shop.ec.europa.eu/one-stop-shop_en)
- **DAC7:**
  - Platforms report sellers for four activities: immovable-property rental, "Personal Service" ("time- or task-based work performed by one or more individuals"), sale of "Goods" ("any tangible property") and transport rental.
  - Sellers of goods with fewer than 30 sales and ≤ €2,000 are excluded.
  - Reports are due by 31 January, and the rules apply from 2023-01-01.
    — [Directive (EU) 2021/514](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32021L0514); [European Commission DAC7](https://taxation-customs.ec.europa.eu/taxation/tax-transparency-cooperation/administrative-co-operation-and-mutual-assistance/dac7_en)
- **US Form 1099-K:** third-party settlement organisations report when payments "exceed[] $20,000 in more than 200 transactions". — [IRS](https://www.irs.gov/businesses/understanding-your-form-1099-k)
- **Stablecoin payouts:**
  - Stripe Connect stablecoin payouts are in "private preview and only available to platforms based in the United States". Payouts start with USDC, go only to individuals or sole proprietors in ~70 countries (incl. most EU states; excl. New York and Hawaii), and require the Express Dashboard. The platform balance stays in fiat while Stripe converts. — [Stripe docs](https://docs.stripe.com/connect/stablecoin-payouts)
  - Tempo is a stablecoin payments chain. "Tempo is now Stripe's default blockchain for new features" (Patrick Collison); the site lists DoorDash and Deel payouts. — [tempo.xyz](https://tempo.xyz)
  - Civitai's crypto-only period: "crypto alone can't fund the team". — [Civitai](https://civitai.com/articles/28369)
- **Mac App Store:**
  - Unlocking features or "in-game currencies" requires IAP, and purchased credits "may not expire" (3.1.1).
  - Mac apps "may not download or install standalone apps ... additional code, or resources to add functionality" (2.4.5(iv)) and must update via the Mac App Store (2.4.5(vii)).
  - "Creating an interface for displaying third-party apps ... similar to the App Store" is unacceptable (3.2.2(i)).
  - Tips via IAP currency are allowed (3.1.1).
    — [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- **Microsoft Store:**
  - Non-game PC apps "may either use a secure third-party purchase API or the Microsoft Store in-product purchase API" (10.8.1).
  - Standalone storefronts are allowed with ≥ 20 distinct products (10.1.6) and must publish developer terms, offer reporting and moderation, and gate content by age (11.13).
  - On-device crypto mining is banned. Wallets and trading need a company account (10.2.6).
    — [Microsoft Store Policies v7.20](https://learn.microsoft.com/en-us/windows/apps/publish/store-policies)

### Inferences

- **Because of Art. 9a**, an EU-facing Hearthscale Marketplace that authorises charges and sets the terms is the VAT supplier of every app or model sale, whatever the contracts say. This lines up with the seller-of-record credit design in Section 4: one design satisfies both VAT and the e-money analysis. Makers then supply Hearthscale B2B (reverse charge or their own VAT), and consumer VAT goes through the OSS.
- **No turnkey marketplace merchant of record was confirmed.** The realistic stack is:
  - Stripe Payments + Stripe Tax for buyers (Hearthscale as merchant of record);
  - Stripe Connect (Express accounts) for maker and compute-provider payouts, with KYC, tax forms and 1099 handled by Stripe;
  - credits as an internal ledger.
- **Stripe Managed Payments** could serve _first-party_ sales (the Supporter plan, the organisation licence) while Connect serves the marketplace. Running two stacks adds complexity, so it is worth asking Stripe whether Connect and Managed Payments can coexist on one account.
- **DAC7 probably doesn't cover sales of software or model licences** (not "tangible" goods). A community compute market might be argued to be neither "personal service" nor "goods". Get a tax adviser's confirmation, since misclassification means penalties under the German PStTG.
- **Stablecoin payouts** help only for unbanked or high-fee payee countries, and only if the contracting entity is US-based. Downsides: private preview, individuals only, a crypto-wallet UX unsuitable for non-technical makers, reputational association with Civitai's crypto fallback, and MiCA/CASP questions if Hearthscale itself held or transferred tokens. They are not needed at launch.
- **Distribution:** keep direct downloads (the current model). A Microsoft Store listing is compatible if non-game commerce uses Stripe. A Mac App Store build cannot carry the Marketplace (downloadable apps and models plus a storefront UI) and would force credits through IAP; Hearthscale should not ship the Marketplace there.

### Gaps

- Whether Paddle or FastSpring accept multi-seller platforms (their acceptable-use terms were not retrieved).
- US state sales tax on digital goods and marketplace-facilitator laws for SaaS and digital products were not researched.
- Stripe's standard card fees and dispute fees were not retrieved.
- Tempo's mainnet status and fees are not stated on its site.

## 6. Risks: fraud, chargebacks, money laundering, sanctions, payment-rail loss

### Takeaway

A two-sided credit market is a classic laundering and carding path: a stolen card buys credits, the credits are spent on a colluding seller's listing, and the seller cashes out. The defences are structural:

- no cash-out of purchased credits;
- KYC'd sellers;
- payout holds longer than the chargeback window;
- thresholds and velocity caps;
- clawback of refunds from maker balances;
- sanctions screening by the payout provider.

The other existential risk is losing card rails over content (Civitai).

### Cited Findings

- Roblox: chargebacks and refunds were ~2.5% of bookings in FY2025. The company notes card networks may impose fines if fraud or chargeback rates rise, and lists AML and sanctions among applicable laws. Some users seek unauthorised third-party sites to swap Robux for fiat. — [Roblox FY2025 10-K](https://www.sec.gov/Archives/edgar/data/1315098/000131509826000024/rblx-20251231.htm)
- Roblox DevEx excludes purchased, transferred, traded and gift-card Robux, requires tax forms and legal name, and reviews each request for 5–10 business days. — [DevEx](https://create.roblox.com/docs/production/monetization/developer-exchange)
- Steam: 77,000 accounts were hijacked monthly for items (2015), and the Wallet is capped at $2,000 per 24h. — [Rock Paper Shotgun](http://www.rockpapershotgun.com/2015/12/10/steam-account-hijacked-items/); [Steam Subscriber Agreement](https://store.steampowered.com/subscriber_agreement/)
- Unity deducts refunds from current or future provider balances. For disputes under $50 it may refund and charge the provider plus processor fees. — [Unity Provider Agreement](https://unity.com/legal/as-provider)
- OFAC: "All U.S. persons must comply with OFAC sanctions"; non-US persons can violate by causing US persons to. — [OFAC FAQ 11](https://ofac.treasury.gov/faqs/11)
- Stripe Connect includes "risk-based KYC and ongoing risk monitoring". — [Stripe Connect pricing](https://stripe.com/connect/pricing)
- Civitai's card processors cut it off over the platform's content shape. It was forced into gift cards, Coinbase and NowPayments, and finally split its domains. — [Civitai](https://civitai.com/articles/28369)
- Valve pulled paid mods within four days over creator and community backlash; Civitai reversed its July 2026 compensation change within a day. — [UESP](https://content2.uesp.net/wiki/Skyrim_Mod:Paid_Mods); [Civitai](https://civitai.com/articles/33278/creator-compensation-stays-updates-after-your-feedback)

### Inferences

- **Self-dealing:** with app makers, model makers and compute providers all able to earn, a user can be both buyer and seller. Without seller KYC and a hold period, credits bought with stolen cards cash out before the chargeback lands.
- **Minimum controls:**
  - payouts only from an "earned" ledger;
  - hold earned funds ~60–120 days, or until the refund window closes (a design choice, not sourced);
  - deduct refunds and chargebacks from makers;
  - payout thresholds;
  - per-account balance and top-up caps;
  - no user-to-user transfers or gifting of credits;
  - Stripe-side KYC and sanctions screening;
  - fraud scoring at top-up.
- **Content policy is a payments decision.** If Hearthscale apps or models can produce adult content, card acquirers may treat the whole Marketplace as high-risk. Keep the Marketplace's content rules compatible with mainstream acquirers from day one.
- **Creator-trust risk:** changing splits after launch triggers revolts (Steam 2015, Civitai 2026). Publish the split rules before launch and change them only prospectively.

### Gaps

- Visa and Mastercard dispute-monitoring thresholds (VAMP) were not retrieved.
- Valve's 2019 CS:GO key-trading restriction over laundering was not verified; the page was empty on fetch.
- No published data was found on fraud rates specific to AI marketplaces.

## 7. Implications for Hearthscale

### Takeaway

Hearthscale can do most of what the founder wants without becoming a regulated financial institution if it:

- is the seller of record of everything sold in the Marketplace;
- keeps credits a closed-loop, non-refundable, non-transferable, never-cash-out prepaid balance spent only with Hearthscale;
- pays makers and compute providers as suppliers through Stripe Connect from an "earned" ledger, never from user balances.

Paying model makers works best when tied to the app sale (a declared model dependency with additive fees) and to server-metered compute. Telemetry pools and DRM are weak. Everything here is an open product decision under the repo's rules and needs a lawyer before launch.

### Cited Findings

- Current repo state:
  - Paid apps exist only as "a listing fact (`payment`); no purchase or entitlement check is written". Paid plans, entitlements, seats and billing are unbuilt; "the plan button leads nowhere". — `docs/BACKLOG.md` ("Accounts and payments") in the repository root
  - The manifest's payment kinds are `'free' | 'optional' | 'paid'`. — `packages/contract/src/manifest.ts` (`PAYMENT_KINDS`)
- Decided pricing: Hearthscale and first-party apps free; Supporter $5/month; organisation licence $20/user/month or $200/user/year. "Cloud models and every other paid service are undecided, and nothing invents a price for them". — `CLAUDE.md`, "What is decided" §6
- The precedents and rules behind these options are cited in Sections 1–6: Steam/Unity seller-of-record, the BaFin marketplace and e-money statements, VAT Art. 9a, the Stripe Connect and Managed Payments scope, and Civitai fee stacking.

### Inferences

**Concrete, legally safer options. Each is a founder decision; prices and percentages are deliberately not set here.**

1. **Phase 1: paid apps, Hearthscale as merchant of record, no credits.**
   - Sell each paid app (and later a model licence) as a direct card purchase through Stripe, with Hearthscale the named seller.
   - Calculate and remit VAT via the OSS (Art. 9a makes Hearthscale the supplier anyway).
   - Write the entitlement check the backlog lists as missing.
   - Pay makers monthly via Stripe Connect Express (KYC, 1099s and sanctions screening by Stripe) above a payout threshold, after a refund-window hold, with refunds clawed back.
   - The take rate is a decision; benchmarks are 10–15% for software (itch.io 10%, Epic 12%, Apple small business and Microsoft 15%).
   - Lowest legal risk: no stored value at all.
2. **Model makers paid via the app sale.**
   - Extend the app manifest so an app declares the Marketplace model(s) it depends on. Each model listing carries a maker-set licence fee or share.
   - At checkout, show the buyer the stack (app + model fee(s) + platform), as Civitai stacks base and fine-tune fees. Split at settlement.
   - Standalone model sales work the same way.
   - Enforce through the licence and terms, signed catalogue downloads and verified builds (the existing api pipeline), and the licence-compatibility check in the Marketplace scan. Optionally use fingerprinting as evidence.
   - Do not invest in local weight encryption: it gets broken (66% extraction) and conflicts with "local and open".
3. **Phase 2: Hearthscale Credits, only after counsel signs off.**
   - Spendable only on Hearthscale-sold items: apps, model licences, cloud and community compute.
   - Hearthscale is the seller of record of each item, so credits are accepted only by their issuer.
   - Non-refundable except where law requires, non-transferable, never cashable, no gifting between users, and a modest balance cap. BaFin's €250 indicator and FinCEN's $2,000/day are reference points.
   - Do not let credits expire if a Mac App Store build ever sells them.
   - Top-ups in larger increments reduce fixed-fee drag (Section 2).
   - Keep "earned" balances (makers and providers) in a separate ledger that is paid out in fiat via Connect and can never be spent as user credits. This stays closest to the Roblox and Steam model.
   - If counsel concludes third-party acceptance can't be avoided, the alternative is partnering with a licensed EMI and treating credits as its e-money, which costs more and is slower.
4. **Community compute market.**
   - Hearthscale sells metered inference to users (priced in credits or cash) and buys it from providers (supplier payouts via Connect, with provider KYC).
   - No direct user-to-provider payments; metering is done by the platform. This is the one place pay-per-use for model makers is enforceable, so a per-token model royalty can be added.
   - Architecturally it fits the existing iroh device links and "inference and action are separate" (decided §3): a provider only serves inference.
   - Needs separate review of whether providers are "personal services" under DAC7 and of consumer-protection obligations.
5. **What not to do:**
   - on-chain or crypto credits (MiCA/EMT/CASP exposure; Civitai shows crypto is a fallback rail, not a business);
   - cash-out of purchased credits;
   - transfers between users or a secondary market (Steam Market-style);
   - a Mac App Store build carrying the Marketplace (2.4.5(iv), 3.2.2(i));
   - pools that pay makers by unverifiable local telemetry (prefer user-centric if ever done);
   - changing creator splits after launch.
6. **Supporter plan as a creator pool (optional).** A share of Supporter revenue could be distributed user-centrically by each supporter's verified use. This reuses an already-decided price without inventing a new one. It is lower priority because local telemetry can be gamed.

**Questions for a lawyer before launch:**

1. Does the seller-of-record plus royalty structure avoid e-money and Finanztransfergeschäft under ZAG once PSD3/PSR apply (expected application ~2028)?
2. Are there US state money-transmitter exposures when Connect pays providers in all 50 states?
3. What are the consumer-law limits on non-refundable credits (EU withdrawal right for digital content)?
4. What VAT and DAC7 treatment applies to compute providers?
5. How do the licence-chain obligations of open-weight base models apply to paid fine-tunes?

### Gaps

- Hearthscale's legal entity, its country and whether it has a US entity are unknown. This determines Stripe stablecoin eligibility (US-only) and which regulator leads.
- No source confirms that a merchant of record exists that supports marketplaces for digital goods, so build vs buy is unresolved.
- No benchmark take rate for a community inference market was found.
