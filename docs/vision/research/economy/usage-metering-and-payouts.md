# Usage metering on users' own devices and usage-based payouts (state as of 2026-10-20)

Scope note: laws, privacy regulation, tax and compliance are out of scope by the founder's rule and are not discussed. Search budget: 33 web searches plus direct fetches of primary pages. Material already covered in `docs/vision/research/economy/marketplace-economics-and-currency.md` (Civitai's Buzz program and fee stacking, OpenRouter's fee, Roblox DevEx, take rates) is cited here only where needed, with the original sources. The verification of community compute (TOPLOC, LOGIC, Proof of Sampling) is in `docs/vision/research/compute/distributed-inference-and-compute-market.md`, section 5, and is cross-referenced rather than repeated.

## 1. Required-telemetry precedents: how products make online checks or telemetry a condition of features

### Takeaway

Every mature precedent splits data into two tiers: a small **required** tier, which is collected at 100%, cannot be switched off and is tied to licensing, updates or a free licence; and a larger **optional** tier, which can be sampled. Each also gives the person a viewer of what is sent. Licence checks tolerate offline use for a fixed grace period (Adobe: about 30 days between checks, up to 99 days of grace on annual plans). JetBrains is the closest analogue to "telemetry is the price of using it": its free non-commercial licences carry a "non-configurable mandatory data-sharing consent", and paying removes it.

### Cited Findings

**Windows (doc updated 2025-11)**

- There are four settings: Diagnostic data off, Required (Basic), Enhanced (legacy) and Optional (Full). "Diagnostic data off" is "only available on Windows Server, Windows Enterprise, and Windows Education editions". Required is "the default setting for Windows 10, version 1903 and later". — [Microsoft Learn: Configure Windows diagnostic data](https://learn.microsoft.com/en-us/windows/privacy/configure-windows-diagnostic-data-in-your-organization)
- Required data is the "minimum data required to keep the device secure, up to date, and performing as expected". It covers:
  - device, battery, network, CPU/memory and storage attributes;
  - telemetry-pipeline quality metrics ("% of uploaded events, dropped events, blocked events, and the last upload time");
  - crashes and hangs, and app state ("how much processor time and memory were used, and the total uptime for an app");
  - installed-app compatibility, drivers;
  - Microsoft Store downloads, installs and "obtaining licenses".
    — [same](https://learn.microsoft.com/en-us/windows/privacy/configure-windows-diagnostic-data-in-your-organization)
- Collection rate is "100%" for Required, while "Sampling applies" to Enhanced and Optional. — [same](https://learn.microsoft.com/en-us/windows/privacy/configure-windows-diagnostic-data-in-your-organization)
- Features depend on the required tier: "If your organization relies on Windows Update, the minimum recommended setting is **Required diagnostic data**. Because no Windows Update information is collected when diagnostic data is off, important information about update failures isn't sent." — [same](https://learn.microsoft.com/en-us/windows/privacy/configure-windows-diagnostic-data-in-your-organization)
- Transport and control:
  - "All diagnostic data is encrypted using Transport Layer Security (TLS) and uses certificate pinning".
  - A settings endpoint lets Microsoft "remotely block an event from being sent back".
    — [same](https://learn.microsoft.com/en-us/windows/privacy/configure-windows-diagnostic-data-in-your-organization)

**Microsoft 365 Apps (doc 2026-04-30)**

- Diagnostic data has three levels: Required, Optional and Neither. "Even if you choose Neither, required service data will be sent." — [Microsoft Learn: Overview of privacy controls for Microsoft 365 Apps](https://learn.microsoft.com/en-us/microsoft-365-apps/privacy/overview-privacy-controls)
- "Essential services" "can't be disabled", for example "the licensing service that confirms that you're properly licensed". Their required service data is sent "regardless of any other policy settings". — [same](https://learn.microsoft.com/en-us/microsoft-365-apps/privacy/overview-privacy-controls)
- A unique ID lets Microsoft tell "a single user who crashed 100 times" from "100 different users who each crashed once". The free Diagnostic Data Viewer shows what is sent. — [same](https://learn.microsoft.com/en-us/microsoft-365-apps/privacy/overview-privacy-controls)

**JetBrains (2024–2026)**

- Free non-commercial licences (WebStorm and Rider from Oct 2024; RustRover, CLion and RubyMine by Sept 2025) "come with a non-configurable mandatory data-sharing consent" that "cannot be disabled in the product settings". — [WebStorm 2026.2 Help: Usage statistics](https://www.jetbrains.com/help/webstorm/2026.2/settings-usage-statistics.html); [JetBrains RubyMine blog, Sept 2025](https://blog.jetbrains.com/ruby/2025/09/rubymine-is-now-free-for-non-commercial-use/)
- The data covers time spent in the IDE, event sequences, common plugins, file extensions, project size, settings, OS and startup durations. The help page states "We do not collect any information related to your code or custom input". — [WebStorm 2026.2 Help](https://www.jetbrains.com/help/webstorm/2026.2/settings-usage-statistics.html)
- Paid users keep control: "When using a commercial subscription, you have full control". — [heise](https://heise.de/-10630309) (search summary)
- "Detailed code-related data" (for AI training) is default-on only for individual non-commercial users. It was announced 2025-09-30 and postponed to IDE version 2025.3.1. Organisations are opted out unless they sign a contract. — [JetBrains blog 2025-09-30](https://blog.jetbrains.com/blog/2025/09/30/detailed-data-sharing-for-better-ai/); [The Register](https://theregister.com/2025/10/01/jetbrains_wants_your_code_to_train_ai) (search summary; exact current default not re-verified)

**Adobe Creative Cloud**

- Apps validate the licence about every 30 days. Annual members get a 99-day offline grace period and month-to-month members 30 days. "After 30 days + 99 days, one final offline product launch is available." Enterprise users get a warning 7 days before the end. The page also says grace "may vary from 5 days to 30 days" by plan and billing status. — [Adobe Help: Internet connectivity, offline grace period, and reminders](https://helpx.adobe.com/creative-cloud/kb/internet-connection-creative-cloud-apps.html) (via search summary; the page's own wording is internally inconsistent, as community threads note: [Adobe Community](https://community.adobe.com/questions-675/what-is-the-actual-policy-for-offline-use-the-help-pages-are-confusing-and-inconsistent-965616))

**Steam (playtime as a measured local quantity with money attached)**

- Refunds are given "within two weeks of purchase and with less than two hours of playtime". Bundles count "the combined usage time for all items"; DLC counts playtime "since the DLC was purchased"; Early Access "playtime will count". Valve may stop offering refunds to users who abuse them. — [Steam Refunds](https://store.steampowered.com/steam_refunds/)

**Unity (licence tier gated by self-declared revenue)**

- After the 2024 cancellation of the Runtime Fee, Unity Personal stays free up to $200,000 of annual revenue and funding. Pro ($2,200 per seat per year from 2025-01-01) is required above that; Enterprise above $25M. The Made with Unity splash became optional in Unity 6 Personal. — [Unity blog, 2024-09-12](https://unity.com/blog/news/plan-pricing-and-packaging-updates)

### Inferences

- A two-tier contract is the established way to present required telemetry. The required tier is small, closed in schema, 100% collected, and justified by a function the person wants (updates, licence, payment). The optional tier is sampled and switchable. Hearthscale's existing "Share usage data" switch is the optional tier. Usage metering for payouts would be a new required tier, and it should be exactly as narrow as the payout needs.
- JetBrains shows the bargain explicitly: free tier means mandatory telemetry, paid means control. For Hearthscale the bargain runs the other way round. Measured use is what routes a payer's money to makers, so metering is required for _paying_ users of paid or pool-funded items, and nothing forces it on free use of free items.
- Adobe's cadence (validate about every 30 days, then a fixed grace) fits the existing telemetry queue, which already drops events older than 30 days (`TELEMETRY_QUEUE_DAYS = 30` in [packages/contract/src/telemetry.ts](../../../../packages/contract/src/telemetry.ts)).
- A viewer of what is sent is standard (Windows and Office Diagnostic Data Viewer). Hearthscale already keeps the last 200 sent events for the person to read (`TELEMETRY_SENT_KEPT`).

### Gaps

- Xbox Game Pass's licence or offline-check requirements and its telemetry were not researched; only its payment model was (section 2).
- What other game launchers (EA app, Ubisoft Connect, Battle.net) require online was not researched.
- The exact Adobe check interval per plan is inconsistent across Adobe's own pages.

## 2. Usage-based payouts: how pools are formed and split

### Takeaway

There are three families.

1. **Pro-rata pools:** Spotify streams, Kindle Unlimited pages, YouTube Shorts engaged views, Fortnite engagement. Everyone's money is pooled and split by share of total use. This is simple, but one actor's fake use dilutes everyone.
2. **User-centric splits:** SoundCloud fan-powered royalties. Each payer's money is split only among what that payer used.
3. **Fixed per-unit rewards gated to paying users:** Roblox Creator Rewards (5 Robux per qualifying Active Spender per day), Civitai per-generation fees, Poe per-message prices.

Since 2023 the industry has added minimum thresholds (Spotify 1,000 streams a year, Deezer 500 unique listeners, YouTube 10M Shorts views), counted only paying or engaged users (Roblox, Fortnite), and moved away from opaque metrics after creator backlash (Apple Arcade, Unity).

### Cited Findings

**Spotify (pro-rata)**

- Payouts are made "based on their share of total streams". — [Spotify Loud & Clear](https://loudandclear.byspotify.com/process/) (cited in earlier notes)
- **1,000-stream minimum:** "tracks must have reached at least 1,000 streams in the previous 12 months in order to generate recorded royalties". It has been live since 2024-04-01. Spotify says the pool size stays the same: tens of millions of dollars a year that previously went to tiny, often unpaid balances (about $40M) now raise payments to eligible tracks. — [Spotify for Artists, "Modernizing our royalty system" (2023-11-21)](https://artists.spotify.com/en/blog/modernizing-our-royalty-system)
- **Noise:** the minimum length of functional noise tracks rose to two minutes, so "two minutes of noise listening yields one royalty-bearing stream instead of four". — [same](https://artists.spotify.com/en/blog/modernizing-our-royalty-system)
- **Fraud charges:** labels and distributors are charged per track "when flagrant artificial streaming is detected". — [same](https://artists.spotify.com/en/blog/modernizing-our-royalty-system)
  - Distributors put the charge at €10 per track per month when more than 90% of a track's streams are artificial; Spotify publishes no amount. — [TuneCore support](https://support.tunecore.com/hc/en-us/articles/22901710894356); [AIR Music](https://air.io/en/air-music/spotify-artificial-streaming-penalty-labels) (secondary; one distributor says $10)
- Total payouts grew from $1B (2014) to $10B (2024). — [Spotify Newsroom 2025-09-25](https://newsroom.spotify.com/2025-09-25/spotify-strengthens-ai-protections/)

**Deezer (artist-centric, since Q4 2023 in France)**

- "Professional artists" (≥1,000 monthly streams from ≥500 unique listeners) get a "double boost". Streams a listener actively searched for also get a double boost. Noise is demonetised. Deezer flagged about 7% of streams as fraudulent in 2022, and only 2% of uploaders had more than 1,000 monthly unique listeners. — [Deezer newsroom 2023-09](https://newsroom-deezer.com/2023/09/universal-music-group-and-deezer-to-launch-the-first-comprehensive-artist-centric-music-streaming-model/); [Variety](https://variety.com/2023/music/news/universal-music-deezer-launch-artist-centric-streaming-payment-model-1235714873) (exact multiplier mechanics unpublished)

**SoundCloud (user-centric "fan-powered royalties", since 2021-04-01)**

- Each listener's subscription or ad revenue is split among the artists that listener played, by the artist's share of that listener's monthly listening time.
- Eligibility was a Pro/Pro Unlimited plan and ≥500 eligible monthly streams.
- SoundCloud's retained share was disputed in coverage.
- [Hypebot 2021](https://www.hypebot.com/hypebot/2021/03/soundcloud-shifts-to-fan-powered-royalties-but-artists-must-pay-to-get-paid.html); [Sonosuite](https://sonosuite.com/blog/why-is-soundclouds-new-fan-powered-payout-model-so-revolutionary) (2021 data; current terms not verified)

**YouTube**

- **Shorts:**
  - Monthly Shorts ad revenue forms a Creator Pool "based on engaged views and music usage".
  - For Shorts with music, revenue is split with music partners "based on the number of tracks used": one track gives half to the Creator Pool, two tracks give one third.
  - Each creator's allocation is "based on their share of total engaged views" per country. "Monetizing creators will keep 45% of their allocated revenue."
  - "Artificial or fake views of Shorts, such as from automated click or scroll bots" are ineligible, and their revenue is excluded from the pool.
  - Eligibility requires 10M qualified Shorts views in the last 90 days.
    — [YouTube Help: Shorts monetization](https://support.google.com/youtube/answer/12504220)
- **Premium (new terms published 2026-08-10, effective 2027-02-01):**
  - The pool is "30% of the net subscription revenue for Premium" and "60% for Premium Lite", "distributed to creators based on member watch time and views".
  - Creators then keep "55% for long-form videos" and "45% for Shorts".
    — [YouTube Official Blog](https://blog.youtube/news-and-events/youtube-partner-program-updates-2027-new-opportunities-earn/)

**Kindle Unlimited / KDP Select (pro-rata on pages)**

- "Author earnings are then determined by their share of total pages read."
- Counting rules:
  - credit is capped at 3,000 KENP per title per customer;
  - pages are paid only "the first time the customer reads them";
  - KENPC normalises page counts by standard formatting.
- Incentivising reads (payment, gift certificates, bonus content, contests) is forbidden, and Amazon has "systems in place to monitor for potential manipulation".
- The fund is reviewed monthly at Amazon's discretion. Total KDP Select author earnings were $69.3M for September 2026.
- [KDP Help: KDP Select Global Fund](https://kdp.amazon.com/en_US/help/topic/G201541130)

**Fortnite (Creator Economy 2.0, since 2023-03-01)**

- "Forty percent of the eligible net revenue" from Item Shop and related real-money purchases goes into the Engagement Pool. Epic keeps 60% for operations.
- The metrics are:
  - Active Playtime;
  - Island Retention;
  - Playtime Surrounding Item Shop Spend (a week either side of a purchase);
  - User Acquisition: 75% of a new or returning player's pool contribution for six months.
- Weights are undisclosed; payouts are "proportional".
- Only engagement from players who made real-money purchases counts.
- Discover arrivals are split across islands by first-day playtime.
- Payouts are calculated per calendar month and paid 30 days after it ends.
- Sponsored Row revenue: 50% goes to the pool, 100% through the end of 2026.
- [Epic Developer Docs: Engagement Payout](https://dev.epicgames.com/documentation/fortnite/engagement-payout-in-fortnite-creative)

**Roblox Creator Rewards (since 2025-07-24; replaced Engagement-Based Payouts and the Creator Affiliate program)**

- "Creators earn 5 Robux each day if their experience is one of the first three an Active Spender plays for 10+ minutes."
- An Active Spender has made at least $9.99 of qualifying purchases in the past 60 days.
- Audience Expansion pays 35% of a new or reactivated user's first $100 of purchases within 60 days. It requires 10+ minute sessions and an experience averaging 100+ DAU.
- Rewards are "Earned Robux" with a 60-day hold.
- The page's own worked examples contradict the "first three" rule, so the exact counting is unclear.
- [Roblox Creator Rewards docs (updated 2026-10-20)](https://create.roblox.com/docs/en-us/creator-rewards.md); [Roblox DevForum launch post](https://devforum.roblox.com/t/introducing-creator-rewards-earn-more-by-growing-the-community/3777628)

**Subscription game services (bespoke or opaque)**

- Xbox Game Pass (late 2020): Spencer said "When we started, we had a model that was all based on usage", but most partners "didn't believe it" and asked for money upfront. Deals are "all over the place". — [PC Games Insider](https://www.pcgamesinsider.biz/news/71723/heres-how-xbox-game-pass-developers-are-compensated); [MCV/Develop](https://www.mcvuk.com/business-news/xbox-is-exploring-various-payment-models-for-studios-on-game-pass-as-they-dont-think-we-have-it-figured-out/)
- Apple Arcade (reported Feb 2024): developers get an upfront fee plus a bonus pool paid on "qualifying sessions", described by developers as "an opaque metric" and "a black box". Pool payments have reportedly declined since about October 2020. — [mobilegamer.biz](https://mobilegamer.biz/inside-apple-arcade-axed-games-declining-payouts-disillusioned-studios-and-an-uncertain-future/) (mostly anonymous sources)

**AI-specific per-use creator pay**

- Civitai paid creators "a flat 25% of the buzz that generation made" until mid-2026.
  - Creator-set licensing fees **stack**: "If Anima charges 5 buzz per image and you set your fine-tune at 1, a generation with your fine-tune costs 6 buzz total – 5 to the Anima creator, 1 to you."
  - From 2026-11-01, generation compensation no longer counts toward bankable (cash-out) Buzz; licensing fees stay bankable.
    — [Civitai, The 2026 Creator Program: The Full Picture (updated 2026-10-13)](https://civitai.com/articles/33294/the-2026-creator-program-the-full-picture); [Civitai 2026-07-29](https://civitai.com/articles/32087/creator-economy-update-2026-you-set-the-price-now) (from earlier notes)
- Poe:
  - Oct 2023: Poe paid $10 per monthly and $20 per annual subscription a creator's bot drove.
  - Apr 2024: creators set a per-message price; users see points and creators are paid in dollars (US-only at launch).
  - No 2026 terms were found.
    — [TechCrunch 2024-04-09](https://techcrunch.com/2024/04/09/poe-introduces-a-price-per-message-revenue-model-for-ai-bot-creators); [TechCrunch 2023-10-31](https://techcrunch.com/2023/10/31/quoras-poe-introduces-an-ai-chatbot-creator-economy/)
- LiblibAI and Shakker: no primary source on per-use creator payouts was found.
  - LiblibAI sells subscriptions with compute points (Basic VIP 35 yuan a month for 15,000 points).
  - It hosts more than 100,000 free models.
  - A 2025 user review complains that verified "original creator" status brought no benefits beyond more daily points.
    — [36kr.jp](https://36kr.jp/449340/); [moge.ai](https://moge.ai/zh/product/liblibai) (search summaries; unverified)

**Engine royalties (self-reported revenue, not usage)**

- Unreal Engine: 5% royalty above $1M lifetime gross per product. Royalty Reports are self-reported quarterly in the Developer Portal; Epic Games Store revenue is excluded. "Launch Everywhere with Epic" cuts the rate to 3.5% from 2025-01-01 for games that launch on EGS at or before other stores. — [Unreal Engine news: improved royalty reporting](https://www.unrealengine.com/en-US/news/unreal-engines-improved-royalty-reporting-system); [MediaPost](https://www.mediapost.com/publications/article/399903/epic-games-gives-unreal-engine-developers-a-bigger.html)

**Unity Runtime Fee (2023–2024): why install counting collapsed**

- **Announced 2023-09-12 for 2024-01-01:** a fee "based on game installs" above a gross-revenue and install threshold, "measured every month on a rolling 12-month basis". Unity said:
  - it would count installs with "our own proprietary data model", a "composite model ... from numerous sources";
  - "We are not going to charge a fee for reinstalls" (an earlier FAQ version reportedly said the opposite);
  - "we treat different devices as different installs";
  - "We won't count fraudulent installs or 'install bombing'";
  - charity bundles, WebGL and streaming were excluded, and on subscription services "the game dev isn't responsible".
    — [Unity Discussions, official FAQ thread (Sept 2023)](https://discussions.unity.com/t/unity-plan-pricing-and-packaging-updates/927079); [GamingOnLinux](https://www.gamingonlinux.com/2023/09/unity-introduces-new-fees-for-game-devs-based-on-revenue-and-game-installs/comment_id=249687)
- Reported rates ranged from $0.01 to $0.20 per install, with lower emerging-market rates. Reporters noted it was unclear how developers could verify Unity's counts. — [devclass 2023-09-13](https://www.devclass.com/development/2023/09/13/unity-disunity-community-up-in-arms-after-announcement-of-runtime-fee-from-january-2024/1622358); [Thurrott](https://www.thurrott.com/?p=289043)
- **Revision 2023-09-22:**
  - Personal was exempted and its cap raised to $200k.
  - Pro and Enterprise studios above $1M choose either a 2.5% revenue share or the install-based amount, and are billed the lesser.
  - "Both of these numbers are self-reported from data you already have available", and Unity would not track installs with its own tools.
  - The fee would apply only from the next LTS version (2024).
    — [Unity open letter](https://unity.com/blog/an-open-letter-to-our-community); [TechSpot](https://www.techspot.com/news/100271-unity-caves-community-blowback-revises-controversial-runtime-fee.html); [Game World Observer](https://gameworldobserver.com/2023/09/22/unity-runtime-fee-changes-revenue-share-self-reported-installs)
- **Reaction:** over 1,000 indie developers signed a protest letter, and Re-Logic donated $100,000 to Godot. — [CG Channel](https://www.cgchannel.com/2023/09/faqs-unitys-new-pricing-and-the-unity-runtime-fee/)
- **Cancellation:** "cancel the Runtime Fee for our games customers, effective immediately" (2024-09-12), returning to seat pricing. — [Unity blog](https://unity.com/blog/news/plan-pricing-and-packaging-updates)

**Academic and analytic work on pool rules**

- Hao Yu, "On click-fraud under pro-rata revenue sharing rule" (Economic Theory Bulletin 14, 8, 2026; arXiv Jan/Feb 2026):
  - "Click-fraud is commonly seen as a key vulnerability of pro-rata".
  - Yet "when fraud technology is weak, honesty is a strictly dominant strategy", and with strong fraud technology "aggregate fake streams remain bounded".
  - It proposes a weighted rule between pro-rata and user-centric that restores a fraud-free equilibrium.
    — [arXiv 2601.09573](https://arxiv.org/abs/2601.09573)
- The conventional axioms (Bergantiños & Moreno-Ternero; Ghosh et al.) are satisfied by user-centric and not by pro-rata. — [same](https://arxiv.org/html/2601.09573v2) (via search summary)
- CNM/Deloitte (2021) found that a move to user-centric would not cause "massive shifts in revenues". — [Hypebot](https://www.hypebot.com/user-centric-royalties-will-not-lead-to-a-significant-shift-in-streaming-payouts-new-study/)

### Inferences

- **Formula-based pools beat discretionary ones for creator trust.** Fortnite's 40% and YouTube's 30%/60% are published percentages of net revenue. Kindle's fund is set monthly at Amazon's discretion, and Apple Arcade's metric is opaque and drew sustained complaints.
- **Every 2023–2026 redesign counts only economically real users.** Roblox counts only Active Spenders, Fortnite only paying players, YouTube only "engaged" and "qualified" views. Each also adds per-user caps (KU's 3,000 pages per title per customer, Roblox's one reward per user per experience per day) and minimum creator thresholds.
- **The Unity collapse had four separable causes,** each a design rule for Hearthscale:
  1. A fee charged _to the maker_ on counts the maker could not verify.
  2. A per-unit charge decoupled from the revenue that funds it (installs from charity bundles, subscriptions or reinstalls).
  3. Retroactive application to shipped games.
  4. Changing terms abruptly.

  Unity's fix moved toward self-reported numbers and a revenue cap.

- **Game Pass partners rejected pure usage-based pay in 2020 and asked for upfront money.** A new ecosystem may need minimum guarantees for early makers until the pool is large.

### Gaps

- Netflix and Twitch payout mechanics were not researched beyond Twitch's viewbot crackdown (section 3). Netflix pays licence fees rather than usage pools (general knowledge, unsourced here).
- Fortnite's metric weights are undisclosed.
- LiblibAI and Shakker creator payout terms: no primary source found in English or Chinese searches.
- Poe's 2026 creator terms were not found.
- Spotify's per-track fine amount is only in distributor and secondary sources.

## 3. Measuring local use and resisting tampering

### Takeaway

No platform trusts client-side counts by themselves. Defences come in layers:

1. **Cryptographic origin.** Hardware-bound keys (Apple App Attest, Android Play Integrity, TPM key attestation) prove _which device and app_ signed a report, not that the use was genuine. All three vendors say so explicitly.
2. **Structural limits that make fraud unprofitable:** count only paying users, cap per user per day, apply minimum thresholds, hold earnings.
3. **Server-side analytics that find unnatural patterns:** hyperactivity, many keys or accounts per device, wide-and-thin spreading across many tracks, logged-out or VPN traffic, spikes.
4. **Penalties that make the uploader bear the cost:** withholding, per-track fines, account termination.

The costliest cases show the main attack. Michael Smith ran $10M through bots on _paid_ family plans, spreading streams thinly across hundreds of thousands of AI tracks; 85% of Deezer's AI-track streams were fraudulent. Both exploit pro-rata pools where one paid account can draw far more than it pays.

### Cited Findings

**Device and app attestation**

- **Apple App Attest:**
  - **Why server-side:** "You can't rely on your app's logic to perform security checks on itself because a compromised app can falsify the results."
  - **Key and attestation:** the app creates a hardware key in the Secure Enclave ("no process can ever directly read or modify it") per user account per device. Apple attests it, and the attestation embeds a one-time server challenge of at least 16 bytes.
  - **Assertions:** later requests are signed with the key over a new challenge.
  - **Key lifetime:** keys "don't survive app reinstallation, device migration, or restoration".
  - **Key reuse:** "Don't reuse a key among multiple users on a device", because it makes it hard to detect "a single compromised device to serve multiple remote users".
    — [Apple: Establishing your app's integrity](https://developer.apple.com/documentation/devicecheck/establishing-your-app-s-integrity)
- **Apple fraud metric:**
  - **Admitted limit:** "an attacker that modifies the device's operating system might bypass restrictions", and "it isn't possible to detect fraudulent activity with absolute certainty".
  - **The metric:** Apple's receipt service returns a risk metric, "the number of attested keys associated with a given device over the past 30 days".
  - **Receipt checks:** a receipt older than five minutes is rejected, to thwart replay.
    — [Apple: Assessing fraud risk](https://developer.apple.com/documentation/devicecheck/assessing-fraud-risk)
- **Google Play Integrity:**
  - **Verdicts:** `appIntegrity` (unmodified binary), `deviceIntegrity` (tiers from BASIC to STRONG, "requiring hardware-backed security signals") and `accountDetails` (licensed).
  - **Abuse signals:** `recentDeviceActivity` "determine[s] whether a device has made an anomalously high volume of requests recently". `deviceRecall` recognises a previously flagged device "even if your app was reinstalled or the device was reset".
  - **Replay protection:** `requestHash` and `nonce` bind a verdict to a request and stop replay.
  - **Quota:** 10,000 requests a day by default.
  - **Admitted limits:** "works best when used alongside other signals ... and not as your sole anti-abuse mechanism". "Caching integrity verdicts increases the risk of proxying".
    — [Android Developers: Play Integrity API overview](https://developer.android.com/google/play/integrity/overview)
- **TPM key attestation (Windows):**
  - Every TPM ships with a manufacturer-burned Endorsement Key. A CA can verify that a key is TPM-protected and non-exportable.
  - The three trust levels are, from high to low: an EKpub allow-list, an EK certificate chain per manufacturer, or "user credentials".
  - Background: without attestation "someone can easily spoof a software KSP as a TPM KSP with local administrator credentials". Not all TPMs carry an EK certificate.
    — [Microsoft Learn: TPM Key Attestation (2025-05)](https://learn.microsoft.com/en-us/windows-server/identity/ad-ds/manage/component-updates/tpm-key-attestation)

**Signed, delayed, de-duplicated reports (ad attribution)**

- Apple AdAttributionKit:
  - Postbacks are JWS signed by Apple (NIST P-256 keys).
  - "Count only unique postbacks with signatures you verify". If the signature fails, "consider the postback message invalid. Don't use it to count a conversion."
  - Postbacks arrive at least 24–48 hours after the conversion.
  - Each ad network gets at most one postback per conversion.
    — [Apple: Verifying a postback](https://developer.apple.com/documentation/adattributionkit/verifying-a-postback); [Apple: Receiving ad attributions and postbacks](https://developer.apple.com/documentation/adattributionkit/receiving-ad-attributions-and-postbacks)
- SDK spoofing:
  - Fraudsters forge install and in-app events to claim attribution. "Once fraudsters identify a working request structure, they can replicate it indefinitely."
  - Defences are per-install signatures with a shared secret embedded in the SDK. Forgers respond by reverse-engineering the SDK to extract salts, so vendors rotate them. Installs from an SDK version you never shipped are a flag.
    — [Adjust glossary](https://adjust.com/glossary/sdk-spoofing/); [AppsFlyer glossary](https://www.appsflyer.com/glossary/sdk-spoofing/); [Adsafee](https://adsafee.com/blog/en/sdk-spoofing-detection/) (vendor sources)

**Streaming and content fraud cases**

- Spotify's measures:
  - An artificial stream is one that "doesn't reflect genuine user listening intent".
  - Spotify runs "daily cleaning" of public counts.
  - It may withhold royalties, correct counts and charts, and remove songs from playlists. It sends monthly reports of confirmed artificial streaming to labels and distributors.
    — [Spotify for Artists: artificial streaming](https://support.spotify.com/us/artists/article/third-party-services-that-guarantee-streams/)
- Spotify's spam filter (2025-09-25) targets "mass uploads, duplicates, SEO hacks, artificially short tracks". Spotify removed over 75M spammy tracks in the prior 12 months. — [Spotify Newsroom](https://newsroom.spotify.com/2025-09-25/spotify-strengthens-ai-protections/)
- In June 2026 Spotify culled over 500,000 artificial streams from one chart song after a surge that coincided with prediction-market bets. — [Kavout](https://www.kavout.com/market-lens/spotify-s-100-billion-battle-how-prediction-markets-are-stress-testing-streaming-fraud-detection) (secondary)
- Deezer (2026-01-29):
  - 13.4M AI tracks were detected in 2025, and more than 60,000 a day are uploaded (about 39% of intake).
  - AI tracks are up to 3% of streams, but "up to 85% of these streams were fraudulent in 2025".
  - Fraud across the whole catalogue was 8% of all streams in 2025.
  - Fraudulent streams are "demonetized and removed from the royalty pool", and fully AI songs are excluded from algorithmic recommendations.
    — [Deezer newsroom](https://newsroom-deezer.com/2026/01/deezer-confirms-demonetization-of-ai-music/)
- Michael Smith:
  - He used more than 1,000 bot accounts (52 cloud accounts × 20 bots), about 661,440 streams a day by his 2017 estimate, and VPNs to evade detection.
  - He wrote: "we need to get a TON of songs fast to make this work around the anti fraud policies" and "a TON of content with small amounts of Streams".
  - In April 2023 his bots on family plans streamed his tracks 80.9M times in one month.
  - Outcome: sentenced to 18 months and forfeiture of $8.09M (report dated 2026-10-07; only one source for the sentence).
    — [BleepingComputer](https://www.bleepingcomputer.com/news/security/musician-gets-18-months-in-prison-for-10-million-streaming-fraud-using-ai-bots/); [Music Business Worldwide](https://musicbusinessworldwide.com/this-us-musician-allegedly-generated-10m-using-bots-to-rack-up-fake-streams-of-ai-songs-he-could-face-decades-in-prison-for-wire-fraud-and-money-laundering)
- Kindle Unlimited (2016–2018 reports):
  - Scammers uploaded padded fake books and paid click farms to "read" them, draining the shared pool.
  - Amazon pursued arbitration against five individuals selling page-read manipulation.
  - Some legitimate authors reported terminations with "a negative adjustment to any outstanding royalty payments", later reversed, which shows false positives happen.
    — [Publishers Weekly](https://www.publishersweekly.com/pw/by-topic/digital/content-and-e-books/article/74721-amazon-alleges-violations-by-kdp-authors-publishers.html); [David Gaughran 2017](https://davidgaughran.com/2017/07/15/scammers-break-the-kindle-store/); [Goodreads author post](https://www.goodreads.com/author_blog_posts/14587191-if-people-read-your-book-your-kdp-account-will-be-terminated)
- Twitch:
  - The CEO announced anti-viewbot measures in late July 2025.
  - Streams Charts flagged channels with a high share of logged-out viewers and "steady, regimented traffic". By its count, in Q2 2025 at least 10% of Twitch channels averaging 50+ viewers showed persistent viewbotting signs, against 16% on Kick.
  - In 2026 Twitch began capping the concurrent viewership of offenders.
    — [Tubefilter 2025-09-26](https://www.tubefilter.com/2025/09/26/twitch-kick-viewbot-data-trends-streams-charts/amp/); [Tubefilter (caps)](https://www.tubefilter.com/?p=192206); [CBC Kids News](https://www.cbc.ca/kidsnews/post/watch-what-is-a-viewbot-and-why-is-twitch-cracking-down-on-them) (figures from a commissioned third-party analysis)

**Platform-side gates and penalties**

- Roblox:
  - It "actively monitor[s] for and discount[s] inauthentic user activity".
  - It bans bots, automated tools, alt-account farming (detected via "device ID, IP, and payment data") and fraudulent transactions.
  - It withholds rewards for accounts with "a disproportionately high chargeback rate".
  - Penalties are "forfeit of illegitimate rewards, removal ... and/or account termination".
    — [Roblox Creator Rewards](https://create.roblox.com/docs/en-us/creator-rewards.md)
- Steam:
  - Developers handed thousands of keys to bot accounts that idled to farm trading cards.
  - Valve stopped card drops for a new game "until it reaches a confidence metric that makes it clear it's actually being bought and played by genuine users". Cards then drop retroactively.
  - Games below the metric get "Steam is learning about this game", are limited to 100 achievements and don't count toward profile totals. The criteria are unpublished.
    — [PC Gamer](https://www.pcgamer.com/uk/big-changes-are-coming-to-steam-trading-cards); [PCGamesN](https://www.pcgamesn.com/steam-fake-games)
- io.net (compute): in April 2024, 1.8M fake GPUs tried to join by spoofing metadata. The responses were a proof-of-work benchmark, a "Proof of Time-Lock", a 12-hour stress test and a minimum of 5 hours of uptime a day. — [ownyourmind io.net review](https://ownyourmind.ai/projects/io-net/) (from the compute notes)
- Verification of claimed inference work by a third party (TOPLOC, LOGIC, Proof of Sampling, redundancy for media) is covered in `docs/vision/research/compute/distributed-inference-and-compute-market.md`, section 5:
  - LOGIC re-scores about 10 decode positions in about 1 s per 10,000 tokens.
  - TOPLOC proofs take 258 bytes per 32 tokens.
  - No cheap check exists for diffusion or video.

### Inferences

- **Attestation proves origin, not honesty.** It stops forging reports _for other people's devices_ and Sybil farms of cloned device identities. It does not stop the device's owner from running a modified build on a rooted machine. Apple, Google and Microsoft each say it must be combined with other signals.
- **The decisive defence is economic.** Fraud pays only when one account can draw more from the pool than it pays in. Smith's 80.9M streams in one month on family plans are the textbook case: under pro-rata, a few paid accounts' streams took money from everyone's subscriptions. Counting only paying users and splitting each user's own money (user-centric) bounds a fraudster's take at their own payment times the creator share. That is below 100%, so fraud loses money unless the subscriptions are bought with stolen cards, which payout holds longer than the chargeback window address.
- **Fraudsters adapt to per-item thresholds by going wide and thin** (Smith's "TON of content with small amounts of Streams"). Detection therefore has to look at the uploader or maker level and the account cluster, not just per item. Deezer's AI-track numbers show that newly flooded, low-effort catalogues carry most of the fraud.
- **Presence metrics (viewers, installs) are easy to inflate.** Engagement metrics bounded by human time (Roblox's 10 minutes, Fortnite's active playtime, YouTube's engaged views) are harder.
- **A confidence gate for new items** (Steam) and a hold period (Roblox 60 days, Fortnite +30 days) let earnings accrue but delay payment until the signal is trustworthy.

### Gaps

- Whether Apple's App Attest is available to macOS desktop apps (DeviceCheck availability on macOS) was not verified. No macOS-native attestation for a non-App-Store Electron app was confirmed.
- No published per-platform fraud rates for AI model or app marketplaces were found.
- The DOJ's own press release on the Smith case did not render; details come from BleepingComputer and MBW.
- Ad networks' invalid-traffic taxonomies (MRC GIVT/SIVT) were not fetched.

## 4. How AI platforms meter models

### Takeaway

Hosted inference is metered on the server in four units: tokens (input, cached input, output, reasoning), hardware seconds, output units (per image, per second of video) and sometimes GPU-time × hardware price. Usage records are returned with every response and can be fetched again for audit by generation ID. Aggregators pass provider prices through at "no markup" and earn on credit top-ups.

None of these platforms (OpenRouter, Hugging Face, Replicate, Fireworks, Together, Ollama) pays the authors of open-weight models anything. No 2026 scheme paying open-model authors per token of _local_ use was found. Ollama states that local use is "always unlimited" and unmetered. Civitai remains the only live per-use payment to model makers, and it applies only to on-site generation.

### Cited Findings

- **OpenRouter:**
  - Usage comes back on every response with no extra parameters, counted "using the model's native tokenizer": `prompt_tokens`, `completion_tokens`, `reasoning_tokens`, `cached_tokens`, `cache_write_tokens`, `audio_tokens`.
  - `cost` is in credits; `cost_details.upstream_inference_cost` gives the provider's charge for BYOK requests.
  - A `/generation` endpoint returns a request's usage later "for auditing".
    — [OpenRouter docs: Usage accounting](https://openrouter.ai/docs/use-cases/usage-accounting)
  - "There is no markup on inference pricing"; revenue comes from a fee on credit purchases. — [OpenRouter FAQ](https://openrouter.ai/docs/faq) (from earlier notes)
- **Hugging Face Inference Providers:**
  - Pricing is "no markup from Hugging Face ... We just pass through the provider costs directly".
  - PRO users and Team/Enterprise seats get $2.00 of monthly compute credits.
  - Routed requests are billed by HF; with a custom provider key, the provider bills.
  - `hf-inference` charges "compute time x price of the underlying hardware" (e.g. 10 s at $0.00012/s = $0.0012).
  - An Enterprise usage API returns daily usage "broken down by member, model, and provider" with requests, cost, and input, output and cached tokens. Requests appear up to 2 hours later.
    — [HF docs: Pricing and Billing](https://huggingface.co/docs/inference-providers/pricing)
- **Replicate:**
  - Most public models are billed by run time: "The price-per-second varies according to the hardware in use" (e.g. H100 $0.001525/s).
  - Some are billed per output: flux-1.1-pro $0.04 per image; wan-2.1 i2v at $0.09 (480p) and $0.25 (720p) per second of output video; deepseek-r1 per token.
  - Private deployments bill all online time, including idle.
  - The page says nothing about paying model authors.
    — [Replicate pricing](https://replicate.com/pricing)
  - One 2026 aggregator dataset claims Replicate offers a "revenue share for model owners". This is unverified and not supported by Replicate's pricing page. — [tensorfeed dataset](https://huggingface.co/datasets/tensorfeed/ai-ecosystem-daily/blame/6b0be652e6b69dedef125066da4b92de109614d4/2026-06-18/marketplaces.jsonl)
- **Fireworks:**
  - Serverless "Usage is billed on output, input, and cached tokens".
  - On-demand deployments are billed per GPU time (H100 $8.00/h).
  - "Serve fine-tuned models for the same price as base models", so no separate base-model or fine-tune royalty is visible.
    — [Fireworks pricing](https://fireworks.ai/pricing)
- **Ollama (2026):**
  - Cloud usage "is measured in tokens at each model's rates", with input, cached input and output rates and off-peak rates.
  - Pro is $20/mo with $60 of monthly usage credits, Max $100/mo with $300, Team $500/mo with $1,000.
  - "Running models on your own hardware is always unlimited."
  - The page says nothing about paying model creators.
    — [Ollama pricing](https://ollama.com/pricing)
- **Open-weight licences in 2026** are commonly royalty-free (MIT or Apache 2.0). Some carry scale thresholds for large hosting operators instead of per-token fees (e.g. a Kimi licence condition above $20M a year). — [layer3labs](https://www.layer3labs.io/open-weights/open-weights-models-cost); [fastino](https://fastino.ai/blog/how-to-use-open-weight-models) (blog sources; licence texts not checked)
- **A targeted search for 2026 per-inference payouts to model creators** found no major provider doing it. The GPT Store pays custom-GPT builders under opaque, US-engagement-tied terms, and Hugging Face pays nothing per query. — [search summary over Substack/Medium/market sources](https://sreekanti.substack.com/p/inference-economy-what-is-the-real) (weak sources)
- **Hugging Face publishers** "have not been paid" (Fortune, 2026-09-03, at Nvidia's agreed ~$12.93B acquisition). — [Fortune](https://fortune.com/2026/09/03/hugging-face-goes-from-a-scrappy-startup-named-after-an-emoji-to-13-billion-nvidia-acquisition/) (from earlier notes)
- **What Hearthscale counts today:**
  - **Server:** `model_usage` is sent "Every hour, per model and origin" with `requests`, `prompt_tokens`, `answer_tokens` and median `prompt_per_second` / `answer_per_second`. Origin is `this_computer` or `another_computer`. It is counted only "while the switch is on" (`state.telemetry.sharing()`), queued on disk, batched to the api's `POST /api/telemetry` and forwarded to PostHog. — [packages/contract/src/telemetry.ts](../../../../packages/contract/src/telemetry.ts) (L360–371, L1–37); [apps/inference/hearthd/src/telemetry.rs](../../../../apps/inference/hearthd/src/telemetry.rs) (L762–815)
  - **Server, per request:** each completion records `prompt_tokens`, `cached_tokens`, `answer_tokens`, speeds and `first_token_ms`. Media jobs record `job` (image, music, speech or transcription), `model`, `build` and `units` ("an image's pixels, the seconds of audio or of a clip, the characters of text to speak"). Media jobs feed the weekly performance reports, not `model_usage`. There is no video job kind. — [apps/inference/hearthd/src/measurements.rs](../../../../apps/inference/hearthd/src/measurements.rs) (L19–64); [apps/inference/hearthd/src/render.rs](../../../../apps/inference/hearthd/src/render.rs) (L24–29)
  - **Desktop:** `message_sent` carries `app_id`, `model_location` and `server_id`, and excludes messages an agent sends. `app_usage` carries hourly foreground and running seconds for the whole client, not per app. `conversation_started` carries `app_id`. — [packages/contract/src/telemetry.ts](../../../../packages/contract/src/telemetry.ts) (L242–290)
  - **Platform:** the harness reads each model response's `usage` and keeps `SpentTokens { tokens, rounds }` per conversation. — [apps/platform/harness/src/turn.rs](../../../../apps/platform/harness/src/turn.rs); [apps/platform/contract/src/harness.rs](../../../../apps/platform/contract/src/harness.rs) (L181–186)
  - **Model naming:** models are named `catalogue:<id>`, `huggingface:<repo>`, `github:<repo>/<release>` or `custom`. Packages not listed in the Marketplace report as `dev` or `unlisted`. — [packages/contract/src/telemetry.ts](../../../../packages/contract/src/telemetry.ts) (L56–72)
  - **Identity:** `hearthd` holds an iroh ed25519 secret key whose public key is its endpoint ID. The device link sends that endpoint ID to the api and is approved by a signed-in account. The directory distinguishes a machine's `platform` and `inference` identities. `hearthd` requests carry no app ID. — [apps/inference/hearthd/src/iroh_srv.rs](../../../../apps/inference/hearthd/src/iroh_srv.rs) (L13–42); [apps/inference/hearthd/src/link.rs](../../../../apps/inference/hearthd/src/link.rs) (L60–110)

### Inferences

- **Per-unit vocabulary.** The industry's unit set (input, cached input, output and reasoning tokens; images; seconds of audio or video output; hardware-seconds) is the right vocabulary for Hearthscale. Replicate's per-second-of-video and per-image prices and HF's compute-seconds × hardware price show both output-based and time-based units in use.
- **The two-record pattern.** Every response carries usage, and an ID allows re-fetching it later for audit (OpenRouter's generation endpoint, HF's usage API). This is how a provider and a consumer can reconcile.
- **What Hearthscale's counting lacks for payouts:**
  - It depends on the optional switch.
  - It goes to PostHog, an analytics store, not a ledger.
  - It is unsigned and unchained.
  - It has no app dimension on the Server side and no media or video units in `model_usage`.
  - It does not identify the paying account.

  The raw per-request measurements already exist in `hearthd` and the harness.

- **Hearthscale would be first.** Paying model makers by local use has no precedent, and every pay-per-use precedent (Civitai, Poe, Replicate) meters on its own servers.

### Gaps

- Together AI's pricing page was not fetched; Fireworks serves as the per-token/per-GPU-second example.
- The provider share of OpenRouter's flows was not stated in the docs read.
- Ollama's cloud model hosting partners' terms with model authors are unknown.

## 5. Splitting one payment across several contributors, and disputes

### Takeaway

Three working split mechanisms exist.

- **Additive per-unit fees** that each contributor sets and the buyer sees: Civitai's base model fee plus fine-tune fee; Poe's message price.
- **Fixed rules that divide a unit's revenue by contributor count:** YouTube Shorts gives one track half of the revenue and two tracks one third.
- **Royalty graphs** where each ancestor sets a percentage that flows up a bounded tree: Story Protocol's LAP and LRP, limited to 14 ancestors.

Compute is priced separately per second or per token and passed through (HF, OpenRouter). Disputes are handled less by arbitration than by transparency: monthly statements broken down by model and provider, re-fetchable usage records, monthly fraud reports to labels, and rules published before they apply. Changing splits retroactively provoked the biggest revolts (Unity 2023, Steam paid mods 2015, Civitai July 2026).

### Cited Findings

- **Civitai stacking:** a generation with a fine-tune costs the base creator's fee plus the fine-tune creator's fee ("6 buzz total – 5 to the Anima creator, 1 to you"). Cosmetics split 70/30 creator/platform, and resellers split the creator's 70% with the original creator. — [Civitai Full Picture (2026-10-13)](https://civitai.com/articles/33294/the-2026-creator-program-the-full-picture) (from earlier notes)
- **Civitai backlash:** its reason for creator-set fees was that the old 25% was "a number we set, that you couldn't see or change". The July 2026 attempt to remove base compensation was reversed within a day after backlash. — [Civitai 2026-07-29](https://civitai.com/articles/32087/creator-economy-update-2026-you-set-the-price-now); [Civitai 2026-07-30](https://civitai.com/articles/33278/creator-compensation-stays-updates-after-your-feedback)
- **YouTube Shorts:** revenue tied to music is split between the Creator Pool and music partners "based on the number of tracks used". Each creator is still "allocated 100% of the total number of engaged views on their Shorts" and keeps 45%. — [YouTube Help](https://support.google.com/youtube/answer/12504220)
- **Story Protocol (on-chain royalty graph):**
  - In LAP, "each parent IP Asset sets a minimum royalty percentage that all downstream IP Assets in the derivative chain must share".
  - LRP tracks relative percentages per ancestor.
  - Revenue sits in per-asset royalty vaults that token holders claim from by snapshot.
  - The derivative tree "is limited to 14 ancestors, which represents 3 levels of a binary tree".
  - Royalty policies apply only when commercial use is allowed.
    — [Story docs: RoyaltyPolicyLAP](https://docs.story.foundation/smart-contract-reference/royalty/royaltypolicylap); [Story docs: LAP](https://docs.story.foundation/docs/liquid-absolute-percentage); [Chainflow overview](https://chainflow.io/royalty-revenue-in-story-protocol/) (the main concept page returned 503; details from contract references and a third party)
- **Fortnite acquisition credit** splits a Discover-arriving player's contribution "across the islands they play on their first day, based on playtime". A user-acquisition bonus gives 75% of a new player's pool contribution to the attracting island for six months. — [Epic docs](https://dev.epicgames.com/documentation/fortnite/engagement-payout-in-fortnite-creative)
- **Roblox Audience Expansion** attributes a new user to a creator through share links, direct links or name search, each with a 10-minute first session. — [Roblox Creator Rewards](https://create.roblox.com/docs/en-us/creator-rewards.md)
- **Pass-through compute:**
  - HF charges "the same rates as the provider, with no additional fees". — [HF pricing](https://huggingface.co/docs/inference-providers/pricing)
  - OpenRouter: no markup, with a fee on top-ups. — [OpenRouter FAQ](https://openrouter.ai/docs/faq) (earlier notes)
  - Fireworks serves fine-tunes at base-model prices, so the stack is collapsed. — [Fireworks](https://fireworks.ai/pricing)
- **Statements and audit trails:**
  - HF gives a usage breakdown "by model and provider" and an API for daily rows. — [HF](https://huggingface.co/docs/inference-providers/pricing)
  - OpenRouter's `/generation` endpoint supports auditing. — [OpenRouter](https://openrouter.ai/docs/use-cases/usage-accounting)
  - Spotify sends monthly reports of confirmed artificial streaming to labels and distributors. — [Spotify](https://support.spotify.com/us/artists/article/third-party-services-that-guarantee-streams/)
  - Roblox's Creator Dashboard shows estimated earnings "before adjustments". — [Roblox](https://create.roblox.com/docs/en-us/creator-rewards.md)
- **Self-reporting with audit:** Unreal Engine royalties are self-reported quarterly through a portal. Unity's revised Runtime Fee used self-reported numbers and billed the lesser of two amounts. — [Unreal](https://www.unrealengine.com/en-US/news/unreal-engines-improved-royalty-reporting-system); [TechSpot](https://www.techspot.com/news/100271-unity-caves-community-blowback-revises-controversial-runtime-fee.html)
- **Revolts over splits:**
  - Steam paid mods (2015) gave modders 25%, Valve 30% and Bethesda 45%, and were pulled after four days. — [UESP](https://content2.uesp.net/wiki/Skyrim_Mod:Paid_Mods) (earlier notes)
  - Unity's fee would have applied to existing games, then was narrowed and finally cancelled. — sources above

### Inferences

- **For a stack of contributors** (app, fine-tune, base model, compute, platform), the cleanest rules are:
  1. **Compute** is paid per unit at its own price (pass-through), never from a pool.
  2. **Model lineage** uses a declared, bounded royalty tree. Each model listing declares its parent(s) and the percentage it passes up, as in Story's LAP, with a depth cap.
  3. **App versus model** within a payer's share uses a fixed, published rule (like YouTube's per-track rule), not a negotiated one.
- **Prices that makers set and buyers see (Civitai)** are easier to defend than a platform-set percentage. They fit metered credits. A subscription pool still needs a platform rule for how the pool divides; publishing it and changing it only prospectively is the only proven way to keep trust.
- **Disputes are mostly about counts.** Giving makers re-fetchable, signed records and itemised monthly statements (HF, OpenRouter) pre-empts the Unity "how can we verify?" objection.

### Gaps

- No documented dispute-resolution process (deadlines, arbitration) of Spotify, YouTube, Fortnite or Civitai payouts was retrieved.
- Story Protocol's main royalty-module concept page did not load; the 14-ancestor limit is from the LAP reference.

## 6. Implications for Hearthscale: a concrete metering and payout design

### Takeaway

- **Meter only what pays someone,** in a separate required "metering" contract next to the optional analytics switch.
- **Count on both sides:**
  - `hearthd` counts work per model;
  - `hearthp` counts work and engagement per app;
  - every record is signed by the device keys the account has already linked, and hash-chained.
- **Send to a ledger,** not PostHog.
- **Pay from user-centric pools** (each paying account's own money is split only across what that account used), counting only paying accounts, with daily caps, minimum maker thresholds, a confidence gate and a hold.
- **Pay compute providers per unit as pass-through,** confirmed by both parties' receipts.

Under these rules a tampered client can only re-route its owner's own money, and only at a loss. That makes local measurement acceptable even though nothing on a person's machine can be made tamper-proof. Every number below that is not a decided Hearthscale price is a founder decision, shown as a parameter with its benchmark.

### Cited Findings

The inferences below rest on sources cited in sections 1–5 and on these repository facts:

- **Decided prices:** Supporter at 5 USD a month; organisation licence at 20 USD per user a month or 200 USD a year. Cloud models and other paid services are undecided, and "nothing invents a price for them". — [CLAUDE.md](../../../../CLAUDE.md) ("What is decided" §6)
- **Separation of concerns:** "Inference and action are separate concerns". The harness is "the one path of every tool call". The level of a call is "the level of the conversation's app". — [CLAUDE.md](../../../../CLAUDE.md) (§3, §5, §11)
- **Telemetry transport today:** a disk queue with 30-day expiry, 10,000 events, sends every 300 s with backoff, batches of 100, and the api refusing events older than 30 days or more than 1 h in the future. — [packages/contract/src/telemetry.ts](../../../../packages/contract/src/telemetry.ts) (L21–37)
- **Telemetry policy:** "One Privacy switch for usage telemetry ... on by default". Events are explicit and validated, and the person is shown "exactly what is recorded and sent". — [docs/TELEMETRY.md](../../../../docs/TELEMETRY.md)
- **Identity:** the ed25519 endpoint identity of each `hearthd`, linked to an account through the device link. — [apps/inference/hearthd/src/link.rs](../../../../apps/inference/hearthd/src/link.rs)

### Inferences

#### 6.1 Two tiers, presented the way Windows, Office and JetBrains do

- **"Usage metering" (required).**
  - It is on whenever the person runs a paid app, a pool-funded app or model, or community compute. It cannot be switched off while such an item is in use.
  - It is a small, closed schema of counts only: no text, prompts, file names or outputs, exactly like the existing telemetry rule.
  - It is collected at 100%, like Windows' Required tier, and never sampled, because money depends on it.
  - In Settings → Privacy it shows as one row with a "See what is sent" action (Windows and Office Diagnostic Data Viewer; Hearthscale already keeps the last 200 sent events). The reason goes in a tooltip, per decision §12 ("a reason goes in a tooltip").
- **"Share usage data" (optional, existing).** Product analytics to PostHog, unchanged and still switchable.
- **Offline (Adobe pattern).** Paid and pool items keep working offline while metering records queue. They need one successful upload within a grace period, after which only those items pause. Free items and free models never need metering.
  - **Founder decision:** the grace length. Benchmarks are Adobe's 30-day check plus 30–99 days of grace and the existing 30-day queue limit.
- **What metering never does.** It never charges makers fees based on counts (the Unity lesson). Money flows from payers to makers only.

#### 6.2 What each program counts

All records are hourly, the existing cadence, and per item.

**`hearthd` (the Server) counts the work done for each model.** The key is `(model, model content digest, client endpoint ID, app ID as declared by the client, origin)`:

| Field                                                        | Unit                                  | Note                                                          |
| ------------------------------------------------------------ | ------------------------------------- | ------------------------------------------------------------- |
| `requests`                                                   | count                                 | exists                                                        |
| `prompt_tokens` (uncached), `cached_tokens`, `answer_tokens` | tokens                                | already measured per completion; reasoning included in answer |
| `busy_ms`                                                    | milliseconds the model was generating | for compute pay and the plausibility check                    |
| `images`, `image_megapixels`                                 | count, MP                             | from the existing `units` (pixels) of image jobs              |
| `audio_out_seconds`                                          | s                                     | music and speech (existing `units`)                           |
| `audio_in_seconds`                                           | s                                     | transcription                                                 |
| `speech_characters`                                          | chars                                 | existing `units` for speech                                   |
| `video_out_seconds`, `video_megapixel_frames`                | s, MP × frames                        | for a future video job kind (none exists today)               |
| `embedding_tokens`                                           | tokens                                | for vector models                                             |

- **Model identity:** the catalogue ID _plus a content digest of the weights file_. A re-upload or renamed copy then cannot collect a maker's credit, which is the provenance problem behind Spotify's duplicate filter and the 2015 mod re-listing.

**`hearthp` (the platform) counts the work and engagement of each app.** The key is `(app ID, app version, model, Server endpoint ID)`:

- The same token and media units, taken from each response's `usage`, which the harness already reads per turn. This is the app dimension that `hearthd` cannot see.
- `engaged_day` per app: a flag per day per app. It is set when the person spent at least _N_ foreground minutes in the app's surface, or sent at least _k_ messages to its conversation themselves. Agent-sent messages are excluded, as `message_sent` already excludes them.
  - **Founder decision:** _N_ and _k_. Roblox's benchmark is 10 minutes.
- `tool_calls` per app for headless apps (connectors, MCP-only packages), counted at the harness, the one path of every tool call. A headless app earns an `engaged_day` when one of its tools runs in a conversation the person started that day.
- `foreground_seconds` per app. Today `app_usage` is client-wide; this makes it per app.

**Why both sides count.**

- On one machine, the counts reconcile per model per hour.
- For remote or community compute, the consumer's `hearthp` and the provider's `hearthd` are owned by different accounts. Their records cross-check the way two parties' receipts do: AdAttributionKit counts only unique signed postbacks, and OpenRouter returns usage plus a generation ID.

#### 6.3 How counts are signed and sent

- **Signing key.** Each program signs with the ed25519 identity the account has already linked:
  - the `hearthd` endpoint key (inference identity);
  - the platform identity for `hearthp`.

  Optionally, on Windows, the key is TPM-backed and attested through the EK certificate chain. That stops one machine's identity being cloned into a farm, which is the io.net "1.8M fake GPUs" problem. It does not stop a modified binary, and the design does not depend on it.

- **Record shape** (one per program per hour), all signed together:
  - `record_id` (UUID), `device_endpoint_id`, `account_ref`;
  - `period_start`, `seq` (monotonic, like an App Attest assertion counter), `prev_hash` (hash of the previous record);
  - `program_version`;
  - `lines[]` holding the counts above.
- **Per-call receipts (remote calls only).**
  - The consumer's platform sends a nonce with each call.
  - The provider's `hearthd` returns, with the response, a signed receipt `{nonce, model digest, units, busy_ms}`, the Play Integrity `requestHash` and App Attest challenge pattern.
  - The consumer's hourly record carries a hash of those receipts.
  - The provider is paid only for units present in both records.
- **Transport.** It reuses the proven telemetry transport: disk queue, 30-day expiry, 300 s sends, backoff and batches. The destination is a new `POST /api/meter`, and the data goes into Postgres ledger tables in `packages/db`, not PostHog. Analytics stores may drop, sample or expire data; Windows samples Optional but collects Required at 100%. The api:
  - verifies the signature against the device directory;
  - refuses duplicates by `record_id` and `seq`;
  - flags chain breaks and rollbacks;
  - keeps raw signed records so a maker or user dispute can be answered from evidence.
- **Contract.** The record types belong in the platform `contract` crate, generated into `packages/contract`. `hearthd` mirrors them by hand, as it does the telemetry events today (repo convention).

#### 6.4 How fraud is detected

**Structural rules**, which make fraud unprofitable rather than merely detectable:

| Rule                                                                                                                                                             | Precedent                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Only usage by _paying_ accounts (Supporter, organisation seat, credit spenders) counts toward payouts                                                            | Roblox Active Spender; Fortnite paying players only                                                             |
| User-centric split: an account's pool money is divided only among what that account used                                                                         | SoundCloud; the fraud-proof axioms cited by Yu 2026                                                             |
| Daily caps per account per item (e.g. one `engaged_day` per app per day; a cap on countable model units per day)                                                 | Roblox one reward per user per experience per day; KU 3,000 KENP per title per customer, first read only        |
| Minimum thresholds before a maker is payable: at least _U_ distinct paying accounts in the trailing 90 days (founder decision)                                   | Deezer ≥500 unique listeners; Spotify 1,000 streams/12 months; SoundCloud 500 streams; YouTube 10M Shorts views |
| Confidence gate: new listings accrue but do not pay out until enough genuine paying use is seen, then pay retroactively                                          | Steam's trading-card "confidence metric"                                                                        |
| Monthly close, hold and clawback: pay 30 days after month end; hold new makers' first earnings longer; claw back usage tied to refunded or charged-back payments | Fortnite (+30 days); Roblox (60-day hold, chargeback-rate withholding)                                          |
| Penalties charged to the maker: forfeiture, a per-listing penalty when most of its usage is judged artificial, delisting, termination                            | Spotify per-track charge (€10 per track over 90% artificial, per distributors); Roblox forfeiture/termination   |

**Signals the api computes** each day per account, device, maker and listing:

1. **Physical plausibility.** Claimed tokens per hour must fit `busy_ms` × the device's measured speed. The api already receives median tok/s per model in `model_usage` and GPU/VRAM in `server_started`. `busy_ms` must be ≤ 3,600,000 per hour per device, multiplied only by the runtime's slots. A laptop claiming 70B-model throughput beyond its measured median is rejected.
2. **Two-sided reconciliation.** `hearthp` totals per model must match `hearthd` totals per model for the same machine. For remote calls, units count only if they appear in both parties' signed records.
3. **Identity churn.** Count device keys per account and accounts per payment instrument, IP range or hardware profile, like Apple's "attested keys per device over 30 days", Roblox's "device ID, IP, and payment data", and Play Integrity's `deviceRecall`. Chain resets (`seq` restarting) count as new keys.
4. **Hyperactivity.** Usage beyond human-plausible bounds (engaged days with 24 h foreground, message rates) maps to Play Integrity's `recentDeviceActivity`.
5. **Concentration and wide-and-thin.** Look for a maker whose paying users are mostly new accounts, share payment instruments, or use only that maker's items, and for many small listings each just above a threshold. These patterns map to Smith's "TON of content with small amounts of Streams" and to Deezer's finding that AI-flooded catalogues carried 85% fraudulent streams.
6. **Spikes.** Sudden surges on one listing (Spotify's June 2026 cull) trigger a hold pending review.
7. **Unknown builds.** Records from a `program_version` Hearthscale never shipped are a flag (AppsFlyer's "SDK version you haven't utilized"). The release pipeline already stamps versions.

**Community compute work** is verified as in `docs/vision/research/compute/distributed-inference-and-compute-market.md`, section 5: LOGIC or TOPLOC re-scoring on a sampled fraction of text jobs, honeypot and duplicate jobs for media, and the provider's held earnings as the stake.

**Transparency.** Each maker gets a monthly statement of counted usage, removed usage with reason categories (Spotify's monthly reports), and estimated earnings "before adjustments" (Roblox).

#### 6.5 How a pool is split

**Sources of money:**

- **Subscription pools.** A published share _p_ of the _net_ revenue (after payment costs, refunds and chargebacks) from each Supporter and organisation seat. **Founder decision on _p_;** benchmarks are Fortnite 40% of net and YouTube Premium 30% of net from 2027 (60% for Lite).
- **Paid apps bought outright.** These are paid as sales (price minus the platform cut, as in the earlier notes), with no usage involved. Metering is used only for the entitlement check.
- **Credits spent on metered use** (when credits exist). These are stacked per-unit fees, below.

**Per paying account _u_, per month:**

1. `Pool_u = p × NetRevenue_u`.
2. Split `Pool_u` into an **app part** `a × Pool_u` and a **model part** `(1 − a) × Pool_u` by a published constant _a_.
   - **Founder decision on _a_.** YouTube Shorts uses a fixed per-contributor rule (one music track gives half to creators), which suggests a simple 50/50 as a starting point.
3. **App part.** Allocate in proportion to the account's `engaged_days` per app in the month (at most 31 per app). Engagement is bounded by human time, so it cannot be inflated by agent loops, and it does not reward apps that waste tokens.
4. **Model part.** Allocate in proportion to the account's _weighted units_ per model.
   - Weighted units = Σ over modalities of units × a published modality weight. For example, a weight per 1,000 answer tokens, per 1,000 uncached prompt tokens, per image megapixel, or per second of audio or video.
   - Weights are a published table, like Spotify valuing noise at a fraction and Deezer's ×2 boosts. **Founder decision on the values.**
   - Units are capped per account per day.
5. **Lineage.** Each model's share flows up its declared royalty tree, with each parent's percentage set by the parent maker (Story LAP), depth-capped (Story: 14 ancestors). The fine-tune maker keeps the remainder.
6. **Items below threshold or not yet trusted.** These redistribute _within the same account's share_ to that account's other eligible items (Spotify redirected ~$40M a year the same way).
7. **Accounts that used nothing.** **Founder decision:** either retain the money, or distribute pro-rata across all eligible items. Yu's 2026 hybrid rule is the reference; a pro-rata remainder reintroduces some fraud exposure, so it should be capped.

**Worked example, using only the decided Supporter price; _p_ and _a_ are illustrative.** A Supporter pays 5 USD. Assume, for illustration only, net revenue of 4.50 USD, _p_ = 40% and _a_ = 50%:

| Step       | Amount   |
| ---------- | -------- |
| Pool_u     | 1.80 USD |
| App part   | 0.90 USD |
| Model part | 0.90 USD |

- **Apps:** the person had 20 engaged days in app A and 10 in app B. A gets 0.60 USD and B gets 0.30 USD.
- **Models:** 75% of weighted units went to fine-tune X and 25% to model Z. X gets 0.675 USD and Z 0.225 USD.
  - X's base model declares 30% (LAP), so the base maker gets 0.2025 USD and X's maker 0.4725 USD.
- **Fraud bound:** a fraudster who buys Supporter plans to steer money to their own listing recovers at most 1.80 of each 5 USD.

**Metered credits** (when the founder introduces the platform currency):

- **The price per unit is a visible stack:**
  - each model in the lineage sets its own fee (Civitai stacking);
  - the app sets a fee per use or per message (Poe);
  - the compute provider sets a price per token or per busy-second (Replicate, OpenRouter, HF pass-through);
  - the platform takes its cut on the top-up or per line.

  The person sees the stack before running, as Civitai shows.

- **Remote compute** is fully enforceable, because the provider is paid only on two-party receipts.
- **Locally run paid models** are soft-enforced:
  - the Server holds a signed allowance of units fetched online (Adobe-style licence check with offline grace) and reports consumption against it;
  - a modified client can under-report, as leaked weights can be copied (earlier notes: weight protection is weak);
  - this risk is accepted, as every asset store accepts it.
  - **Founder decision:** whether paid local models use metered fees at all, or flat licences plus the subscription pool.

**Compute providers** are never paid from the subscription pool. They are paid per confirmed unit from the credit stack or the organisation's licence. Earnings are held through the verification window (compute notes).

#### 6.6 Rules that keep makers' trust (lessons from the collapses)

1. Publish the counting rules, thresholds, _p_, _a_ and the weight table before launch, and change them only prospectively with notice. Lessons: Unity 2023, Steam 2015, Civitai July 2026, Apple Arcade's "black box".
2. Never bill makers on platform counts. Usage only moves payers' money to makers. This is the Unity lesson; Unreal's self-reported revenue royalty is the accepted alternative where a maker owes the platform.
3. Count engagement and work, never presence or installs. Twitch's logged-out viewers and Unity's installs were the inflatable metrics.
4. Count only paying accounts, and split user-centrically. That removes the Smith and Deezer pro-rata exploit.
5. Give makers signed, itemised, re-fetchable statements and a dispute window (HF and OpenRouter audit records).
6. Consider minimum guarantees for launch partners while pools are small. Game Pass partners asked for upfront money because usage-only pay felt unbankable.

#### 6.7 What this changes in the codebase (scope only; nothing is implemented)

- **`hearthd`:**
  - a metering counter beside the existing `count()` that is _not_ gated by the share switch while a paid or pool item is in use;
  - media and busy-time fields;
  - a weights digest in model identity;
  - signed hourly records;
  - per-call signed receipts on the iroh path;
  - acceptance of a client-declared app ID.
- **`hearthp`:**
  - per-app unit counters at the harness;
  - `engaged_day`, foreground time and tool-call counters per app;
  - signed hourly records;
  - an allowance check for paid items.
- **api and db:** `POST /api/meter`, signature verification against the device directory, ledger tables (raw records, verified lines, monthly statements, holds, payouts), the daily anomaly jobs, and maker statements on the site's account page.
- **Contract:** new metering types in the platform contract crate, regenerated into `packages/contract`, and mirrored in `hearthd`.
- **Backlog:** each of these is "not built" and would go into `docs/BACKLOG.md` only on the founder's instruction.

### Gaps

- No precedent exists for paying open-weight model authors by measured _local_ use. The design above is an extrapolation from hosted per-use pay (Civitai, Poe) and subscription pools (SoundCloud, Fortnite, Roblox, YouTube).
- Hardware attestation for a desktop Electron and Rust app on macOS and Linux was not verified. TPM key attestation exists on Windows but needs an EK certificate, which not all TPMs carry.
- The modality weight table, _p_, _a_, thresholds, caps, hold lengths and grace period are founder decisions with no AI-specific benchmark.
- Cheap verification for remote image and video generation does not exist (compute notes). Media payouts to compute providers will rely on reputation, honeypots and duplicates.
- How users react to "required metering" in a product for non-technical people was not researched; the JetBrains and Windows precedents target developers and IT admins.
