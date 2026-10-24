# Compute sharing for a little money plus status: rewards, earnings, participation, status design and growth (state as of 2026-10-20)

Research notes. Web sources were read on 2026-10-20. Live figures come from public APIs read the same day: AI Horde, Folding@home and Salad's demand monitor. This file builds on two earlier notes and does not repeat them: `docs/vision/research/market/social-and-gamification.md` covers Steam, Discord Orbs, Duolingo, the gamification meta-analyses and Hearthscale's privacy model. `docs/vision/research/compute/distributed-inference-and-compute-market.md` covers market sizes, io.net, Akash, Chutes, Vast.ai, electricity costs and the TOPLOC and LOGIC verification schemes. Where a fact from those notes is needed here, it is restated in one line with its original source. Laws, tax and compliance are out of scope by the founder's rule and are not discussed. I used 36 web searches; the Gaps sections list what is still missing.

## 1. AI compute-sharing projects: how they reward contributors, and how many take part

### Takeaway

The AI projects split into three reward models:

- **Non-cash credit that buys priority.** AI Horde's kudos is the only long-running example (four years) of credit that cannot be bought or sold.
- **Fiat or gift-card pay with light gamification.** Salad has XP, purely cosmetic achievements and a "Star Chef" status that earns first claim on the best jobs. Darkbloom pays cash with no fee and runs a public earnings leaderboard.
- **Points-then-token or token emissions.** Gensyn, Kuzco/Inference.net, io.net, Bittensor, Nosana and Render use this model.

Community AI training and data runs (Prime Intellect, Nous Psyche) fill up quickly, but their only thanks is a public shout-out. AI Horde shows how small a volunteer AI network becomes once the novelty passes. On 2026-10-20 it had 58 workers online and still served about 90,000 images and 186,000 text requests a day.

### Cited Findings

**AI Horde: kudos, leaderboards, workers, history**

- **How kudos is earned.** A worker that completes a job receives the kudos the requester's job was assigned. Workers also earn "a nominal amount" for being online, in 10-minute increments. A new user's uptime kudos is held in escrow until the account is "trusted", which happens automatically after "a certain amount of uptime and jobs successfully submitted". Kudos can also be earned by rating images, through Discord bounties and as gifts — [Haidra assets: kudos.md](https://github.com/Haidra-Org/haidra-assets/blob/main/docs/kudos.md)
- **How kudos is spent.** More kudos means higher queue priority, and some large jobs require the requester to hold at least the job's kudos cost. Users may gift kudos "for any reason other than for currency". Registered users start with at least 25 kudos and anonymous users with 0. Selling or buying kudos is against the Terms of Service, by design to "prevent commodification" — [kudos.md](https://github.com/Haidra-Org/haidra-assets/blob/main/docs/kudos.md)
- **Changes to the economy (May 2023).** A neural network trained by a contributor estimates each job's generation time and so its kudos cost. A flat 1-kudos "tax" per request was added to stop people splitting one prompt into many requests. Patreon supporters receive "monthly priority" rather than kudos for sale. About 400K images were rated in a month for kudos — [db0, "State of the AI Horde – May 2023"](https://dbzer0.com/?p=22502)
- **History.** The project began as the KoboldAI Horde for text, which "had very little traction". The image fork, Stable Horde, took off, and the two were merged as AI Horde. A year-one retrospective counts about 84M images and about 30M texts — [dbzer0.com blog index](https://dbzer0.com/blog/category/undefined_remainder/ai/page/6/); [dbzer0.com](https://dbzer0.com/?p=22825)
- **Live state, 2026-10-20.** 13 image workers and 30 text workers (plus 11 interrogators). The workers list returns 58 online workers: 32 text, 14 image and 12 interrogation. Their median uptime is about 33 days and 42 are trusted — [AI Horde API /v2/status/performance](https://aihorde.net/api/v2/status/performance); [/v2/workers](https://aihorde.net/api/v2/workers)
- **Throughput.** In the past day: 90,716 images and 185,955 text requests (66.9M tokens). In the past month: 2.6M images and 7.05M text requests (2.6B tokens). All time: 189.6M images and 305.8M text requests (72.5B tokens) — [/v2/stats/img/totals](https://aihorde.net/api/v2/stats/img/totals); [/v2/stats/text/totals](https://aihorde.net/api/v2/stats/text/totals)
- **Leaderboard and teams.** The API ranks users by kudos, which works as a public leaderboard. The top three accounts hold about 2.60B, 2.30B and 2.05B kudos; one of them has contributed 7.49B text tokens. The founder's account (db0#1) is 10th with 343M. There are 39 teams. The largest, "Room Heaters United", has 16 workers and 3.4M requests fulfilled; most workers belong to no team — [/v2/users?sort=kudos](https://aihorde.net/api/v2/users?page=1&sort=kudos); [/v2/teams](https://aihorde.net/api/v2/teams)
- **Abuse countermeasures (May 2023).** Text workers ("Scribes") cannot connect through a VPN unless trusted. An untrusted user can run at most 3 workers. Workers are limited per IP. Some users tried to poison the rating dataset by rating automatically — [db0, May 2023](https://dbzer0.com/?p=22502)
- **Most-served models.** Among the image models offered by online workers, NSFW anime and "Pony" SDXL checkpoints lead (e.g. WAI-NSFW-illustrious-SDXL on 10 workers) — [/v2/workers](https://aihorde.net/api/v2/workers)

**Salad (gift cards and cash, XP, achievements, Star Chef)**

- **Earning and spending.** Owners earn a Salad Balance by running GPU, CPU and bandwidth jobs. They spend it in a Store on "PayPal, gift cards, games, subscriptions, and more", and redeemed rewards land in a "Reward Vault" — [Salad support: Quickstart](https://support.salad.com/article/171-what-is-salad-chef-xp)
- **XP.** "Chefs earn 1 XP per active minute of chopping eligible workloads"; bandwidth did not earn XP when that article was written. XP "simply denotes how much you've used Salad". In Seasons, a separate "Season XP" unlocks bonus rewards. These details come from search snippets of Salad support pages that now redirect, so I could not read them directly — [Salad support: How do I earn XP?](https://support.salad.com/article/65-how-do-i-earn-xp); [What is XP?](https://support.salad.com/article/75-what-is-xp)
- **Achievements (28 Mar 2025).** Three families: Chopping Milestones (total hours), Redemption Goals (amount redeemed) and Star Chef Streaks. They are "purely cosmetic", drawn as vegetable badges (Golden Eggplant, Winged Blue Cheese and others), and a community art contest for badge designs was planned — [Salad community: "Show Your Chops with New Salad Achievements"](https://community.salad.com/new-achievements-unlockable-in-salad/)
- **Star Chef.** Earned with about 3,000 chopping minutes (about 50 hours) a week. It gives first claim on the most profitable or container jobs, if the hardware fits. It is shown as a badge on the Earn tab and refreshed weekly — [Salad support: Star Chef](https://support.salad.com/article/337-star-chef-qualifications-and-benefits)
- **Network Monitor.** For each GPU it shows the average hourly earnings of all Chefs, the top 25%'s average, and a Low/Moderate/High demand rating, so owners can see what to expect — [Salad support: Network Monitor](https://support.salad.com/article/613-network-monitor)
- **Size.** "Over 494,000 chefs joined" by the end of 2022 (republished Aug 2023), "450,000+ compute providers" (Sept 2024) and "10k+ active nodes at any time" (Aug 2023) — [Salad blog](https://blog.salad.com/?p=1534). In April 2026 Salad became a Render Network subnet of about 60,000 GPUs, paid in RENDER — [BlockEden on RenderCon 2026](https://blockeden.xyz/blog/2026/04/30/rendercon-2026-render-network-dispersed-ai-subnet-blackwell-b200-depin-gpu/) (earlier note)

**Darkbloom (cash to Mac owners)**

- **Pay and payout.** There is "no platform fee deducted from provider earnings". Owners are paid per token, credited after each request, and withdraw through Stripe Connect. Prices per M tokens (in / out): Gemma 4 26B $0.065 / $0.20, Qwen3.5 122B MoE $0.13 / $1.04, MiniMax M2.5 $0.06 / $0.50. `GET /v1/leaderboard` "returns providers ranked by total earnings" and needs no login — [Darkbloom docs: earnings](https://docs.darkbloom.dev/provider/earnings.md)
- **Leaderboard today.** The public leaderboard endpoint answered "leaderboard is temporarily unavailable" on 2026-10-20 — [api.darkbloom.dev/v1/leaderboard](https://api.darkbloom.dev/v1/leaderboard)
- **Earnings and requirements (28 Aug 2026).** Darkbloom's own calculator projected "roughly $37 a month" for an M5 Ultra Mac Studio with 96 GB. Enrolment needs at least 48 GB after a demand surge, plus a tok/s benchmark. The network served 4.5B tokens in about a week through OpenRouter — [MindStudio](https://www.mindstudio.ai/blog/dark-bloom-earnings-requirements/)
- **Conflicting estimate.** Another writer's calculator run gave $280–600 a month, while the top earner on the 30-day leaderboard had about $6. This is a search-engine summary of Bankless/Stork/HTX coverage that I could not open (the Bankless page was behind a bot check) — [Bankless](https://www.bankless.com/read/eigen-labs-is-turning-idle-macs-into-a-private-ai-network); [Stork](https://www.stork.ai/en/darkbloom)
- **Self-reported size.** 1,231 Macs — [earlier note's sources](https://www.stork.ai/en/darkbloom)

**Prime Intellect (SYNTHETIC-2, INTELLECT-1)**

- **SYNTHETIC-2 (10 July 2025).** "Over 1,250 GPUs joined in 3 days — from 4090s to H200s"; 1,253 GPUs in total, including 49 nodes of 8×H200 and 43 of 8×H100, plus "numerous consumer 3090 and 4090 GPUs". The run produced four million verified reasoning traces. TOPLOC v2 checked the work: 37 slashes, a false-positive rate of 0.000925%, and verification about 25× cheaper than redoing the inference. Contributors got only a "big shoutout"; the post mentions no leaderboard, points or credits — [Prime Intellect: SYNTHETIC-2 release](https://www.primeintellect.ai/blog/synthetic-2-release)
- **INTELLECT-1 (late 2024).** 30 independent compute contributors — [Prime Intellect](https://primeintellect.ai/blog/intellect-1-release) (earlier note)

**Nous Psyche**

- **Contribution forum.** A Psyche Network category includes a "Mining Pool Contributions" thread (last active 26 May 2025) — [Nous forum](https://forum.nousresearch.com/c/psyche-network/17)
- **Pool and token status.** An unofficial airdrop tracker says the mining pool is full, the testnet is closed to new nodes and clients need datacentre GPUs. It says no token or points programme has been announced — [airdrops.io (via search; page returned 403)](https://airdrops.io/?p=2019742)
- **Hermes 4.3.** Trained across 24 nodes — [Nous](https://nousresearch.com/?p=5073) (earlier note)

**Gensyn testnet**

- **Status.** The public testnet launched in March 2025. RL Swarm "is paused" along with all Gensyn-hosted nodes. BlockAssist and CodeAssist "have been sunset", and their history stays on chain. Delphi, a prediction market, is live and trades with "valueless tokens". The docs speak of tracking participation and persistent identity but describe no points, badges or leaderboard — [Gensyn docs: Testnet](https://docs.gensyn.ai/testnet)
- **Token.** Token sale in Dec 2025 (3% of supply). Token generation on 29 Apr 2026, followed by a 17% fall to a $46.7M market cap — [yellow.com](https://yellow.com/news/gensyn-ai-token-falls-17-percent-selling-pressure-may-2026) (earlier note). A third-party tracker lists a "retrodrop" window from 31 Mar 2025 to 1 Mar 2026 with distribution "TBA" — [coinlaunch](https://coinlaunch.space/events-contests/gensyn-retrodrop/)

**Inference.net / Kuzco**

- **Size and points.** About 8,500 active nodes, "18x in online GPUs since March 2024". Daily points payouts doubled from 2.3B to 4.3B in summer 2024 (aggregator, undated) — [Solana Compass: Kuzco](https://solanacompass.com/projects/kuzco)
- **What happened to the points.** KZO points were never converted into a token, and the company moved on to its own models — [Solana Compass: Inference](https://solanacompass.com/projects/inference); [Inference.net blog](https://inference.net/blog/schematron/) (earlier note)

**io.net, Nosana, Render, Bittensor, Petals, exo (in brief; details in the earlier note)**

- **io.net.** 327,000 GPUs registered against about 6,720 verified active (Q1 2025). In June 2026 client purchases were about 2.6% of supplier payouts — [ownyourmind io.net](https://ownyourmind.ai/projects/io-net/)
- **Bittensor (Chutes).** Emissions run at 22–40× customer revenue — [ownyourmind Chutes](https://ownyourmind.ai/tokenomics/chutes-bittensor-revenue-machine/)
- **Petals.** The swarm health page was unreachable on 2026-10-20: HTTP 503 in the earlier session and a connection reset in this one — [health.petals.dev](https://health.petals.dev/)

### Inferences

- **AI Horde is the closest working model of "credit plus status, no money".** Kudos is earned by serving, spent on priority, giftable, never sold, and escrowed until an account is trusted. Supply is very concentrated: a handful of accounts hold billions of kudos and 58 workers carry the network. That suits a hobbyist core, not a mass market. Teams exist but are barely used, because the product does nothing to bring them forward.
- **Salad pairs money with three status layers:** XP (time served), cosmetic achievements (milestones, redemptions, streaks) and Star Chef. Star Chef is a status that also pays, because it gives first claim on better jobs. It is the clearest example of making status valuable without minting a currency.
- **Community AI runs fill fast with nothing but a cause and an acknowledgement.** SYNTHETIC-2 drew 1,253 GPUs in three days, INTELLECT-1 drew 30 contributors, and Psyche's pool is full. Most of that capacity is datacentre GPUs, so these runs show demand from people who already own capacity, not from households.

### Gaps

- No official AI Horde worker-count history (peak and trend) was found; only today's figures are known.
- Gensyn testnet participant counts and its scoring (the RL Swarm "votes/wins" dashboard) could not be retrieved, and the docs page no longer shows them.
- Darkbloom's actual earnings distribution is unknown while its leaderboard endpoint is down.
- Psyche's mining-pool terms are known only from an unofficial tracker.
- No Bittensor-wide miner count or per-miner earnings were found.
- exo has no contributor reward layer that I could find; it is cluster software for one's own devices. This is an absence of evidence, not a confirmed fact.

## 2. Bandwidth and resource sharing with points; what happened to retention after points became tokens

### Takeaway

Bandwidth-sharing "points" programs grew to millions of sign-ups through referral cascades and airdrop speculation. When value arrived it was small. Grass's second season paid about $3M in USDC for about 20 months of points, and users reported single-digit-dollar payouts. Grass had 2.8M eligible wallets but only about 325K token holders. Across crypto, 88% of airdropped tokens lose value within three months (DappRadar), and activity falls back within weeks. Helium is the long-run case: hotspots went from about 1M (Q1 2023) to under 400K (Mar 2024) as rewards fell to cents a day. Fiat programs like Honeygain pay $1–3 a month per device and keep going on referrals and small daily surprises.

### Cited Findings

**Grass (Wynd Labs; Solana)**

- **Season 1 (Oct 2024).** "Upwards of 2.8 million wallets" were eligible and nearly 1.5M claimed within days, a Solana record. The drop was 100M GRASS (10% of supply), of which 9% went to users with more than 500 Grass Points. Critics said the airdrop was easy to farm with bots. The CEO cited "the best sybil filtering", based on IP addresses and device fingerprints. Several prominent users received "a couple hundred dollars" — [The Block (30 Oct 2024)](https://www.theblock.co/post/323805/grass-becomes-most-distributed-solana-airdrop-as-nearly-1-5-million-addresses-claim-tokens); [Blockworks](https://blockworks.co/news/solana-wallets-grass-airdrop)
- **Season 2.** Covers Epoch 1 (14 Oct 2024) to Epoch 19 (8 Jun 2026). Claims opened 22 Jul 2026 and close 22 Jan 2027. The pool was about $3M in USDC "funded by network-generated revenue", not new tokens. Allocation depends on Network Points, Uptime Points, device multipliers and referrals — [Hokanews (21 Jul 2026)](https://www.hokanews.com/2026/07/grass-airdrop-season-2-3m-usdc-claims.html); [CoinGabbar (31 Jul 2026, updated 22 Sep 2026)](https://www.coingabbar.com/en/crypto-currency-news/grass-airdrop-season-2-claim-deadline-withdrawal-user-rewards)
- **How Season 2 was received.** Users reported "single-digit dollar allocations". One creator said 86M Grass points brought 6.6 USDC and that they might uninstall. Sporadic uptime, few referrals or a late sign-up reportedly meant smaller payouts — [CoinGabbar](https://www.coingabbar.com/en/crypto-currency-news/grass-airdrop-season-2-claim-deadline-withdrawal-user-rewards); [DiCloak video summary](https://dicloak.com/fr/video-insights-detail/grass-airdrop-season-2-claim-update-price-perle-airdrop)
- **Token and holders.** About 325–328K on-chain GRASS holders. Price $0.31–0.37 in late July 2026 (market cap $75–90M), down from a July peak near $0.60. About 170M more GRASS is expected later in 2026 — [CoinGabbar](https://www.coingabbar.com/en/crypto-currency-news/grass-airdrop-season-2-claim-deadline-withdrawal-user-rewards); [Hokanews](https://www.hokanews.com/2026/07/grass-airdrop-season-2-3m-usdc-claims.html)
- **Points mechanics (unverified).** From Epoch 11 (Oct 2025), points were split into Uptime Points (for keeping the app open) and Network Points (only when bandwidth is used). Network Points come from a fixed daily pool of 1M, shared by actual use. Grass reportedly earned about $33M in annualised USDC revenue in 2025. All of this comes from Binance Square posts and could not be confirmed — [Binance Square](https://www.binance.com/si-LK/square/profile/exagentcypher)
- **Users.** "Over 3m active nodes across 190 countries" (Nansen, about early 2025) and "over 2 million users in 190 countries" (Sept 2025). These counts are inconsistent with each other — [Nansen](https://research.nansen.ai/articles/1871); [search summary of funding coverage](https://dlnews.com/articles/defi/vcs-fund-company-behind-ai-training-network-grass/)
- **Referral cascade.** 20% of a direct referral's points in perpetuity, 10% of second-level and 5% of third-level. A direct referral who reaches 100 hours of uptime brings a 2,500-point bonus. In January 2024, ranks were reached by points or invites (e.g. "Titan Rank Cutoff: 49,616,939.00 Points or 221 invites"; other ranks Vanguard, Conqueror, Diamond, Emerald). Sources are third-party, and the ranks are from 2024 — [DePINHub: Grass Referral Program](https://depinhub.io/blog/grass-referral-program/); [resourify](https://resourify.com/resources/grass-io); [DePINHub mirror of Grass post](https://9o1hbtdj3x-stg.depinhub.io/blog/improvements-to-the-grass-points-system)

**Honeygain (fiat)**

- **Earnings.** Typical earnings are $1–3 a month for a casual single device and $5–10 for three devices, at about $0.10 per GB. Payout needs $20 (lower in JumpTask's JMPT token), and it can take months to reach in low-demand regions. Claimed user counts conflict (1M against 15M) — [Frugal for Less (2026)](https://www.frugalforless.com/honeygain-review/); [Bright Coding (Jul 2026)](https://blog.brightcoding.dev/2026/07/09/make-money-with-honeygain-the-complete-2026-guide-to-passive-income-from-your-internet)
- **Loops.** Referrers reportedly get 10% of a referred user's earnings for life (unofficial source). The "Lucky Pot" is a once-a-day prize opened after a video ad, worth $0.01 to $10 and requiring 15 MB shared that day. "Achievements" exist, but no details were found — [TechJury](https://techjury.net/guides/how-does-honeygain-work/); [vocus.cc](https://vocus.cc/article/63c44efdfd897800013ec93a)

**Helium**

- **Hotspot count.** Hotspots grew "from 14k to over 450k" in 2021 and peaked at "nearly 1 million" in Q1 2023. By March 2024 there were "less than 400k" (−60%). The decline is attributed mostly to voluntary shutdown over "exceedingly low rewards", plus deactivations for "misconduct and network corruption". Earnings fell "as low as 20 cents per day" against early promises of "hundreds of dollars daily". IoT data burn was "not even worth $100 a day", and HNT fell up to 98% from its high — [ByteTree (28 Mar 2024)](https://bytetree.com/research/2024/03/helium-wirelessly-connecting-the-world)
- **Emissions.** Halved on 1 Aug 2025, from 15M to 7.5M HNT a year. One operator reports about 0.5–1 HNT a day for nearby hotspots in 2026 (an anecdote) — [MillionMiner (May 2026)](https://millionminer.com/news/helium-mining-2026-complete-operator-guide)

**Nodepay, Mysterium, Filecoin Station, Theta, Dawn**

- **Nodepay.** Points from bandwidth, AI-training tasks and referrals converted into NC tokens. The claim ran from 20 Nov 2024 to 14 Jan 2025. Eligibility required a "Proof of Humanhood" medal built from verified email, Discord and X accounts — [KuCoin airdrop page](https://www.kucoin.com/airdrop/nodecoin); [ChainCatcher](https://www.chaincatcher.com/en/article/2162065)
- **Mysterium.** No reliable residential earnings figure was found. One model, which calls itself stale and low-confidence, estimates −$0.0068/day net for an existing-device node (31 Aug 2026) — [GamCryp](https://gamefi-roi-web.onrender.com/strategies/mysterium-b2b-existing-device)
- **Filecoin Station.** Paid by the number of job completions. In January 2025 it was folded into the "Checker Network" together with Spark — [Filecoin News 102](https://filecoin.io/blog/filecoin-news-102); [fil.org](https://fil.org/ecosystem-explorer/filecoin-station)
- **Theta.** Edge nodes earn TFUEL for relaying video, and staking needs at least 1,000 THETA (third-party, undated) — [Mudrex](https://mudrex.com/blog/theta-network/)
- **Dawn Internet.** Nothing was found.

**Airdrops in general**

- DappRadar finds that 88% of airdropped tokens lose value within three months. Activity "drops back to pre-airdrop levels within weeks", and most recipients cash out. The sample covers DeFi, NFT and gaming airdrops, not DePIN specifically, and the DappRadar page returned 403 — [The Defiant on DappRadar](https://thedefiant.io/news/research-and-opinion/vast-majority-of-airdrops-lose-value-in-three-months-dappradar); [DappRadar (title)](https://dappradar.com/blog/88-of-airdropped-tokens-lose-value-within-3-months)

### Inferences

- **Points-then-token is a loan against the future that comes due all at once.** Grass turned about 20 months of a multi-million-user network into about $3M, about one dollar per eligible wallet on average (my arithmetic: $3M ÷ 2.8M wallets). The mismatch between "86M points" and "$6.60" is what drives people away: the points looked huge, so the payout felt like a broken promise. A unit whose value is known from day one (Salad's balance, Darkbloom's dollars, AI Horde's priority) cannot disappoint in this way.
- **Helium's −60% shows the half-life of mercenary supply:** when the reward per device fell to cents, most devices switched off.
- **Referral cascades raise sign-ups and farming together.** Grass's 20/10/5% multi-level referrals and invite-based ranks rewarded recruitment more than contribution, and its airdrop was then criticised as bot-farmed.

### Gaps

- No primary retention curve (DAU or active nodes before and after the token) was found for Grass, Nodepay or any DePIN points program.
- Grass's official 2026 node count, the Season 2 claimant count and its Epoch 11 points rules are unconfirmed.
- Honeygain's achievement mechanics and official referral terms were not retrieved.

## 3. Volunteer computing: credits, badges, teams, the 2020 surge, prizes, and what surveys say motivates people

### Takeaway

Volunteer computing has the longest record of status without money. The tools are BOINC's credit, its percentile medals, World Community Grid's runtime badges, Folding@home's teams and leaderboards, and GIMPS's discovery award and fame. Folding@home grew from about 30K to over 4M devices in March 2020. What remains in 2026 is about 2.4K GPUs and about 6.5K weekly-active users, roughly 0.5% of the 2020 GPU count. SETI@home hibernated in March 2020 with 91K active users. In the one study linking survey answers to logged contribution, reputation was the motive people rated highest but had no link to how much they contributed. Team membership did, and it slowed the decline over time.

### Cited Findings

**BOINC**

- **Three credit systems.** (1) Benchmark × CPU time, abandoned because a host's claim depended on its benchmark and on which host it was paired with ("arbitrary and unfair to users"). (2) Credit for the FLOPs actually performed (SETI@home), which "doesn't prevent credit cheating when single replication is used". (3) "CreditNew", built for device neutrality, rough project neutrality and "cheat-resistance" — [BOINC wiki: CreditNew](https://github.com/BOINC/boinc/wiki/CreditNew)
- **Default badges.** BOINC servers ship "badges for the top 1%, 5%, and 25% of recent average credit (RAC)" as gold, silver and bronze medals, for users and for teams. They are recomputed daily and shown in forums, top lists and profile pages. Projects can add badges for total credit, length of participation or forum posts — [BOINC wiki: Badges](https://github.com/BOINC/boinc/wiki/Badges)
- **Seasonal team event.** The BOINC Pentathlon 2026 (17th edition, organised by SETI.Germany) ran from 5 to 19 May 2026 with five "disciplines" (Marathon, Steeplechase, Javelin, Sprint, City Run) on different projects. 21 teams were signed up at the start — [SETI.Germany: BOINC Pentathlon](https://www.seti-germany.de/boinc_pentathlon); [BOINC forum](https://boinc.berkeley.edu/forum_thread.php?id=15729)
- **Motives.** About three quarters of 2006–07 survey respondents joined because "the science is important"; scientists and engineers credit the credit system for staying — [Jones & Darch 2010](https://www.dhi.ac.uk/san/waysofbeing/data/health-jones-darch-2010.pdf). A study of Russian BOINC users found practically no effect of credits on activity — [JINR](https://indico.jinr.ru/event/447/contributions/4245/contribution.pdf) (earlier notes)

**SETI@home**

- **Scale and end.** Launched 17 May 1999, with more than 5.2M participants over its life. In March 2020 it had 91,454 active users (1.8M total) and 144,779 active hosts. It hibernated on 31 March 2020, citing "diminishing returns" — [Wikipedia: SETI@home](https://en.wikipedia.org/wiki/SETI@home)
- **Competition and anti-cheating.** Users "quickly began competing", and teams formed. Each work unit goes to at least 2 computers, credit needs an agreeing quorum, and the credit granted is "the lowest value claimed" among correct results. Some people ran the client on workplace machines ("Borging"), and at least two were reportedly fired — [Wikipedia](https://en.wikipedia.org/wiki/SETI@home)

**SETI@home survey linked to activity logs (Nov, Anderson & Arazy, WWW 2010)**

- **Sample.** 274 responses (18.3% of 1,500 invited), joined with each person's logged credit, tenure and team membership. Contribution followed a power law (mean 286,829 credits, median 37,859) — [Nov, Anderson & Arazy 2010](https://archives.iw3c2.org/www2010/_onov/Nov%20Anderson%20Arazy%20Volunteer%20Computing%20pdf.pdf)
- **Results.** Reputation got "the highest average score" of the motives, yet reputation and enjoyment "were not related to actual contribution" (β = 0.03 and 0.09, not significant). "Enhancement" (the project motive rated lowest) was significant (β = 0.18). Team affiliation was significant (β = 0.16), and tenure was negative (β = −0.27). In a larger sample of 8,257 users' logs, team members' contribution declined "only" slightly with tenure, while non-members' declined "much steeper". The authors explain the reputation gap by visibility: the client runs in the background, so the reputation information on the website "is not visible to the contributor as part of the day-to-day contribution" — [same](https://archives.iw3c2.org/www2010/_onov/Nov%20Anderson%20Arazy%20Volunteer%20Computing%20pdf.pdf)

**Folding@home**

- **The 2020 surge.** About 30K devices before COVID-19, about 400K new volunteers in two weeks, past 1 exaflop on 25 Mar 2020, and later about 1.5 EFLOPS with 4.63M CPU cores and about 430K GPUs — [WashU Source](https://source.washu.edu/2021/03/foldinghome-quickly-pivots-to-fight-covid-19/); [TechSpot](https://www.techspot.com/community/topics/folding-home-exceeds-1-5-exaflops-in-the-battle-against-covid-19.261524/) (earlier note)
- **Live, 2026-10-20.** Active clients by operating system add up to 2,357 GPUs (2,068 NVIDIA, 289 AMD), 13,134 CPUs with 92,425 cores, 5,065 native TFLOPS and 9,362 x86 TFLOPS. The API does not state the time window for "active" — [Folding@home API /os](https://api.foldingathome.org/os)
- **Registered totals.** 3,021,483 registered users and 231,288 teams — [F@H API /user/count](https://api.foldingathome.org/user/count); [/team/count](https://api.foldingathome.org/team/count)
- **Active users.** A site moderator estimated "something around 6500 active users" (5 Aug 2025), citing Extreme Overclocking stats, where "anyone that has folded one work unit in a week is considered active" — [Folding@home forum](https://forum.foldingathome.org/viewtopic.php?p=370846)
- **One team's decline.** TeAm AnandTech peaked at 1,481 daily active members on 19 Apr 2020 and had 64 active members in Jan 2025 — [AnandTech forums](https://forums.anandtech.com/threads/weekly-dc-stats-12jan2025.2624855); [AnandTech, January 2026 record run](https://forums.anandtech.com/threads/folding-home-january-team-record-run-2026.2633435/post-41554554)
- **All-time team ranking.** 2nd www.banano.cc (4.73T points), 3rd LinusTechTips_Team (4.07T), 4th Curecoin (3.16T), 5th folding@evga, 6th overclockers.com, 7th Alliance Francophone, 8th Hardware.no, 9th PC Games Hardware, 11th [H]ardOCP, 18th PC Master Race (r/pcmasterrace). "Default (no team)" is 1st with 8.39T — [F@H API /team](https://api.foldingathome.org/team?limit=10); [/team/225605](https://api.foldingathome.org/team/225605)
- **Crypto faucet teams.** BANANO pays its cryptocurrency to people who fold under its team, "depending on the size of your computational contribution" (posts from 2019–21; current status unconfirmed) — [publish0x/BANANO](https://www.publish0x.com/banano/the-new-banano-miner-earn-banano-by-contributing-to-medical-xwxwr)
- **Who stays.** A subgroup of overclockers uses Folding@home to benchmark modified PCs and competes on points — [Curtis 2018](https://account.theoryandpractice.citizenscienceassociation.org/index.php/up-j-cstp/article/view/cstp.109) (earlier note). A forum user: a COVID increase and "a subsequent sharp decrease as new folders' motivations wane" — [F@H forum](https://forum.foldingathome.org/viewtopic.php?p=370846)

**World Community Grid**

- **Badges.** Earned per project by runtime: Bronze 14 days, Silver 45, Gold 90, Ruby 180, Emerald 1 year, Sapphire 2 years, then Diamond levels at 5, 10, 20, 50 and 100 years of computing time (11 levels). The badge's background colour shows the level. These are forum posts from 2013 and 2020 — [WCG forum](https://discover.worldcommunitygrid.org/forums/wcg/viewthread_thread,29846)
- **Ownership and size.** IBM transferred WCG to the Krembil Research Institute (Toronto) in Sept 2021. As of 8 Jan 2023 it had over 23,000 active users and 57,000 active devices, against 5.5M total hosts ever — [Wikipedia: World Community Grid](https://en.wikipedia.org/wiki/World_Community_Grid)

**GIMPS (prize money plus fame)**

- **The 2024 record.** Luke Durant found M136279841 (41,024,320 digits) on 12 Oct 2024 with a "cloud supercomputer" of "thousands of server GPUs, spanning 24 datacenter regions over 17 countries". GIMPS pays a $3,000 Research Discovery Award, which Durant plans to donate to a school. A $150,000 award is offered for a 100-million-digit prime. Members join for "the thrill of possibly discovering a record-setting" prime — [GIMPS press release](https://www.mersenne.org/primes/press/M136279841.html)
- **What it cost him.** Durant reportedly spent about $2M of his own money renting GPUs for about a year (press estimate, not confirmed by GIMPS) — [Popular Science](https://www.popsci.com/science/largest-prime-number/)

### Inferences

- **A cause brings the surge, and teams and status keep the remainder, which is small.** Folding@home kept roughly 0.5% of its 2020 GPUs, and one big team went from 1,481 to 64 actives. What remains is hardware-community teams (LTT, EVGA, overclockers.com, PCGH, [H]ardOCP) and teams that pay crypto (Banano, Curecoin). Two of the top four all-time teams pay money: a little money plus status is already the shape of the most productive volunteer groups.
- **The status layer only works if contributors see it in their daily use.** In Nov et al., reputation was wanted but did not drive contribution because the client is invisible; team membership did. For Hearthscale this means status belongs inside the app, on the hearth itself, rather than on a website.
- **GIMPS shows fame and a record can outweigh money.** Durant spent about $2M for a $3,000 award he gave away. A rare, verifiable "first" is a powerful status good.

### Gaps

- The current BOINC-wide count of active volunteers was not retrieved: BOINC's pages show no totals, and BOINCstats blocked the request.
- No time series of Folding@home activity after 2020 from an official source was found.
- No survey of 2020 Folding@home joiners about why they left was found.
- The current terms of the Curecoin and Gridcoin rewards were not checked.

## 4. Status design: what contributors show off, and evidence on which status rewards keep them

### Takeaway

Contributors show off five things:

- **Rank on a public leaderboard:** BOINC RAC medals, the AI Horde kudos ranking, the Darkbloom earnings leaderboard.
- **Team standing:** Folding@home and BOINC teams, the Pentathlon.
- **Tenure and milestone badges:** WCG Bronze to Diamond, Salad achievements.
- **Status that unlocks better work or priority:** Salad Star Chef, AI Horde trusted and kudos priority.
- **Hardware:** Folding@home overclocker teams; benchmarks as bragging rights.

Peer-given recognition has the strongest causal evidence: Wikipedia barnstars raised editors' productivity by about 60% over 90 days. Badges change what people do, but most users ignore them.

### Cited Findings

- **Peer awards.** A randomised experiment gave barnstars to 100 of the top 1% of Wikipedia editors who had never received one, with 100 as controls. Recipients were about 60% more productive, the gap held for 90 days, and they were six times more likely to receive further barnstars from others — [Restivo & van de Rijt, PLoS ONE 2012](https://pmc.ncbi.nlm.nih.gov/articles/PMC3315525); [ScienceDaily](https://sciencedaily.com/releases/2012/03/120329225056.htm)
- **Badges steer behaviour, but most users ignore them.** On Stack Overflow, badges raise participation and shift which activities people do, as a formal model predicts — [Anderson, Huttenlocher, Kleinberg & Leskovec, WWW 2013](https://archives.iw3c2.org/www2013/proceedings/p95.pdf). Later work finds steering "is not as widely applicable as was previously understood": most users "remain apathetic toward badges", and effects differ by user type — [Hoernle et al., "The Phantom Steering Effect"](https://ar5iv.labs.arxiv.org/html/2002.06160)
- **Team affiliation.** Team affiliation predicted logged contribution, while self-reported reputation motives did not, because reputation was not visible in daily use (§3) — [Nov, Anderson & Arazy 2010](https://archives.iw3c2.org/www2010/_onov/Nov%20Anderson%20Arazy%20Volunteer%20Computing%20pdf.pdf)
- **Percentile medals.** BOINC's top 1%, 5% and 25% medals are based on recent average credit, so they must be kept up, and they are shown on forum posts — [BOINC wiki: Badges](https://github.com/BOINC/boinc/wiki/Badges)
- **Runtime tenure badges.** WCG levels run from 14 days to 100 years per project — [WCG forum](https://discover.worldcommunitygrid.org/forums/wcg/viewthread_thread,29846)
- **Cosmetic achievements plus status that pays.** Salad's achievements are "purely cosmetic", and Star Chef gives first claim on better jobs — [Salad community](https://community.salad.com/new-achievements-unlockable-in-salad/); [Salad support](https://support.salad.com/article/337-star-chef-qualifications-and-benefits)
- **Referral ranks.** Grass ranked users (Titan, Vanguard and others) by points or by number of invites — [DePINHub mirror (Jan 2024)](https://9o1hbtdj3x-stg.depinhub.io/blog/improvements-to-the-grass-points-system)
- **Identity badges against sybils.** Nodepay's "Proof of Humanhood" medal combines verified email, Discord and X — [KuCoin](https://www.kucoin.com/airdrop/nodecoin)
- **Leaderboards of earnings and kudos.** Darkbloom publishes providers ranked by total earnings, and AI Horde ranks users by kudos — [Darkbloom docs](https://docs.darkbloom.dev/provider/earnings.md); [AI Horde API](https://aihorde.net/api/v2/users?page=1&sort=kudos)
- **Soul-bound and NFT badges.** The one large-platform data point is that Reddit wound down its blockchain collectible avatars in 2025–26 — [earlier note §2, Coin Edition](https://coinedition.com/reddit-sunsets-digital-collectibles-users-must-export-keys/)
- **Mandatory competition can backfire.** Mandatory badges and leaderboards lowered motivation and exam scores in one classroom study — [Hanus & Fox 2015 via UCLA](https://www.smhp.psych.ucla.edu/pdfdocs/gamil.pdf) (earlier note)

### Inferences

- **The status rewards with evidence behind them are teams, peer-given recognition and visible tenure.** Private points and invisible web leaderboards have the weakest link to behaviour.
- **Percentile medals on recent activity keep veterans active and let newcomers earn a top medal.** Lifetime totals freeze the leaderboard at the top: AI Horde's top accounts hold billions of kudos.
- **Status that unlocks better work turns status into a reason to stay reliable.** Star Chef's first claim is the model, and it fits a compute market where reliability matters.

### Gaps

- No study isolates the retention effect of team leaderboards or seasonal events in compute sharing.
- No usage data on Salad achievements or Discord roles in DePIN projects was found.
- Nothing was found on whether NFT or soul-bound contribution badges (e.g. Galxe OATs) keep contributors.

## 5. Earnings and costs reported by contributors; how projects handle cheating and fake nodes

### Takeaway

Realistic 2026 earnings:

- **A high-end consumer GPU on Salad:** about $0.30/h while working (4090 or 5090). At full use that is at most about $215–230 a month gross, before electricity of roughly €120 a month for a 4090 rig in Germany.
- **Mid-range cards:** $0.04–0.15/h.
- **Macs on Darkbloom:** a calculator figure of about $37 a month for an M5 Ultra; observed figures look lower.
- **Bandwidth:** $1–3 a month per device on Honeygain, and single-digit dollars over 20 months on Grass.
- **Helium hotspots:** cents a day by 2024.

Cheating is constant wherever value exists: BOINC's optimised clients, io.net's 1.8M fake GPUs, Grass bot farms and Helium "misconduct". The defences that work are replication or sampled verification of results, escrow until trusted, limits per IP and per account, and proof of personhood or hardware.

### Cited Findings

**Salad live earning rates (demand monitor, 2026-10-20; average rate per hour while running a job; all tiers "High" demand)**

| GPU      | Average /h | Range /h    | Utilisation |
| -------- | ---------- | ----------- | ----------- |
| RTX 5090 | $0.320     | $0.175–0.32 | 98%         |
| RTX 4090 | $0.300     | $0.112–0.30 | 104%        |
| RTX 5080 | $0.156     |             |             |
| RTX 4080 | $0.138     |             |             |
| RTX 4070 | $0.090     |             |             |
| RTX 3090 | $0.094     |             |             |
| RTX 3080 | $0.084     |             |             |
| RTX 4060 | $0.046     |             |             |
| RTX 3060 | $0.038     |             |             |

- Laptop RTX 5090: $0.114/h. 43 GPU classes are listed. Source: [Salad demand-monitor API](https://app-api.salad.com/api/v2/demand-monitor/gpu). Salad said 4090 and 5090 rates would rise on 12 Sept 2026 because demand outran supply — [Salad blog](https://blog.salad.com/?p=1534)

**Other earnings**

- **Vast.ai.** A 5090 host earns $0.30–0.60 per GPU-hour — [Vast.ai](https://vast.ai/article/how-much-money-can-you-earn-renting-out-your-gpu-on-vast-ai) (earlier note)
- **Text tokens.** On a 5090 running single-stream at market prices, about $0.05–0.13/h — earlier note's arithmetic ([docs/vision/research/compute/distributed-inference-and-compute-market.md §4](https://www.morphllm.com/together-ai-pricing))
- **Electricity.** German households paid about 37 ct/kWh in 2026, and the US average was 18.83 ¢/kWh (Apr 2026) — [monsterdealz/BDEW](https://www.monsterdealz.de/magazin/strompreis); [Electricity Choice/EIA](https://www.electricchoice.com/electricity-rates-by-state/) (earlier note)
- **Darkbloom.** The calculator gives about $37 a month for an M5 Ultra with 96 GB — [MindStudio, 28 Aug 2026](https://www.mindstudio.ai/blog/dark-bloom-earnings-requirements/). A search-engine summary of secondary coverage puts the top 30-day earner at about $6; I could not tell which outlet reported it or open the page — [Stork](https://www.stork.ai/en/darkbloom)
- **Honeygain.** $1–3 a month per device and about $0.10/GB — [Frugal for Less](https://www.frugalforless.com/honeygain-review/)
- **Grass Season 2.** About $3M in USDC for all users over Epochs 1–19 — [Hokanews](https://www.hokanews.com/2026/07/grass-airdrop-season-2-3m-usdc-claims.html)
- **Helium.** "As low as 20 cents per day" (2024) — [ByteTree](https://bytetree.com/research/2024/03/helium-wirelessly-connecting-the-world)

**Cheating and fake nodes**

- **BOINC and SETI@home.** Optimised clients inflated benchmark-based claims; one user reported "close to same cpu time but 2.47 times the credit". The responses were quorums that drop the highest and lowest claims, credit counted from the operations a job actually performed, CreditNew's normalisation, and admins zeroing credits or banning cheaters — [SETI@home forum](https://setiathome.berkeley.edu/forum_thread.php?id=24976); [Rosetta forum](https://boinc.bakerlab.org/forum_thread.php?id=1926); [BOINC wiki: CreditNew](https://github.com/BOINC/boinc/wiki/CreditNew). SETI@home grants "the lowest value claimed" by the agreeing replicas — [Wikipedia](https://en.wikipedia.org/wiki/SETI@home)
- **AI Horde.** Uptime kudos is held in escrow until the account is trusted. Untrusted users are capped at 3 workers, workers are limited per IP, untrusted text workers cannot use a VPN, and each request pays a 1-kudos tax — [kudos.md](https://github.com/Haidra-Org/haidra-assets/blob/main/docs/kudos.md); [db0 May 2023](https://dbzer0.com/?p=22502)
- **Prime Intellect.** TOPLOC v2 slashed 37 nodes during SYNTHETIC-2, with a false-positive rate of 0.000925% — [Prime Intellect](https://www.primeintellect.ai/blog/synthetic-2-release)
- **io.net.** In April 2024 about 1.8M fake GPUs tried to join. The responses were a proof-of-work hardware benchmark, a time-lock, a 12-hour stress test and at least 5 hours of uptime a day — [ownyourmind](https://ownyourmind.ai/projects/io-net/) (earlier note)
- **Grass.** Sybils are filtered by IP and device fingerprint, yet the airdrop was still criticised as bot-farmed — [The Block](https://www.theblock.co/post/323805/grass-becomes-most-distributed-solana-airdrop-as-nearly-1-5-million-addresses-claim-tokens)
- **Nodepay.** Proof of Humanhood — [KuCoin](https://www.kucoin.com/airdrop/nodecoin)
- **Helium.** Hotspots were deactivated for "misconduct and network corruption" — [ByteTree](https://bytetree.com/research/2024/03/helium-wirelessly-connecting-the-world)

### Inferences (my arithmetic; the power draws are assumptions)

- **4090 owner in Germany.** At 24/7 and 100% utilisation, Salad pays about 720 h × $0.30 = $216 a month. A 0.45 kW rig uses about 324 kWh a month, about €120 at 37 ct. Net is about $80–90 a month at best, and less with idle hours. In the US (about $61 of power) net is about $150. A 3060 grosses about $27 a month. **"Some money" means pocket money: a game or a subscription a month for a high-end card, and nothing for bandwidth or Macs today.**
- **Cheating follows value.** Kudos and Salad Balance hold value through use or redemption, and both projects needed escrow, per-IP caps and trust tiers. Any credit that buys compute will be farmed the same way, so verification has to come before the credit is granted.

### Gaps

- No measured household wall power under inference load was found, so electricity costs are assumptions.
- No production fraud rate was found outside SYNTHETIC-2's 37 slashes.
- Salad's demand monitor reports the rate while a job is running, not hours of idle time per day; real monthly income per GPU was not found.

## 6. Growth loops: referrals, team recruitment, streamers and hardware communities, seasonal events

### Takeaway

Four loops recur:

1. **Referral payouts.** Honeygain's 10% for life, and Grass's multi-level 20/10/5%, which included rank by invite count.
2. **Teams that adopt a community's identity.** Folding@home's top teams are Linus Tech Tips, EVGA, PCGH, overclockers.com and r/pcmasterrace, so the loop runs through hardware media and streamers.
3. **Cause or launch surges.** Folding@home's COVID pivot; SYNTHETIC-2 filling 1,253 GPUs in three days.
4. **Seasons.** The BOINC Pentathlon, Salad Seasons with Season XP, and Grass epochs and seasons.

The referral loops that paid in speculative points attracted farming. Team and cause loops attracted real hardware but faded after the cause.

### Cited Findings

- **Referrals.** Grass pays 20/10/5% across three levels, a 2,500-point bonus when a referral reaches 100 hours of uptime, and ranks by invite count. Referrals also weighted Season 2 payouts — [DePINHub](https://depinhub.io/blog/grass-referral-program/); [CoinGabbar](https://www.coingabbar.com/en/crypto-currency-news/grass-airdrop-season-2-claim-deadline-withdrawal-user-rewards). Honeygain reportedly pays 10% of a referral's earnings for life — [TechJury](https://techjury.net/guides/how-does-honeygain-work/). Nodepay counted referrals toward points — [KuCoin](https://www.kucoin.com/airdrop/nodecoin)
- **Hardware communities as teams.** LinusTechTips_Team (#3 all-time, 4.07T points, 50.9M work units), folding@evga (#5), overclockers.com (#6), Hardware.no (#8), PC Games Hardware (#9), [H]ardOCP and PC Master Race (#18) — [F@H API](https://api.foldingathome.org/team?limit=10)
- **Cause surge.** Folding@home grew from 30K to more than 4M devices in 2020 — [WashU](https://source.washu.edu/2021/03/foldinghome-quickly-pivots-to-fight-covid-19/). SYNTHETIC-2 drew 1,253 GPUs in 3 days — [Prime Intellect](https://www.primeintellect.ai/blog/synthetic-2-release)
- **Seasons.** The BOINC Pentathlon's two-week, five-discipline team event (17th edition, May 2026) — [SETI.Germany](https://www.seti-germany.de/boinc_pentathlon). Salad's Season XP — [Salad support snippet](https://support.salad.com/article/65-how-do-i-earn-xp). TeAm AnandTech ran a "January TeAm record run 2026" — [AnandTech forums](https://forums.anandtech.com/threads/folding-home-january-team-record-run-2026.2633435/post-41554554)
- **Records as a loop.** A record prime draws worldwide press and recruits members through "the thrill" — [GIMPS](https://www.mersenne.org/primes/press/M136279841.html)
- **Shareable recaps** (Spotify Wrapped: 500M shares) and **zero-friction invite links** (Discord) — [earlier note §2 and §7, TechCrunch](https://techcrunch.com/2025/12/04/spotify-says-wrapped-2025-is-its-biggest-yet-with-200m-users-in-its-first-day)

### Inferences

- **The best recruiter is an existing community that adopts the team as its identity.** For Folding@home that was a hardware outlet, a forum or a subreddit. Hearthscale's equivalents are AI hobbyist Discords and YouTube or Twitch hardware channels. A team needs a public page, a banner and a season to compete in.
- **Referral rewards should pay for verified contribution by the referred person, at one level only.** Multi-level cascades reward recruiting over serving and draw farms.

### Gaps

- No referral conversion data was found for any project.
- No data on how Salad Seasons or Grass epochs affected retention was found.

## Implications for Hearthscale

### Takeaway

The evidence supports the founder's framing: money from compute will be pocket money, so status has to carry the weight. The design that fits the evidence has three parts:

- **Credits with a known value**, earned only for verified work that someone else accepted and spendable at once on compute (AI Horde's kudos, Salad's balance). Never points that promise a later token (Grass, Helium).
- **Status that is seen every day on the hearth itself**, because Nov et al. found reputation that stays out of sight does nothing.
- **Teams and seasons**, with exclusive cosmetic items for the hearth as event trophies.

The growth loop runs through households and friend groups first, then through hardware and AI communities as teams.

### Cited Findings (the facts each part of the design rests on)

- **Earnings ceiling.** A 4090 earns about $0.30/h of work on Salad. A Mac calculator gives about $37 a month. Bandwidth earns $1–3 a month (§5).
- **Points then token.** Grass paid about $3M for 20 months, 88% of airdropped tokens lose value within three months, and Helium lost 60% of its hotspots (§2).
- **Priority credit that cannot be sold.** AI Horde's kudos: escrow until trusted, giftable but not for currency, priority as the benefit, and a small-but-loyal core (§1).
- **Visibility and teams.** Reputation not visible in daily use had no effect; team affiliation (β = 0.16) slowed the decline over tenure (§3).
- **Peer recognition.** Barnstars raised productivity by about 60% (§4).
- **Badge formats.** Percentile medals (BOINC), runtime tenure badges (WCG), cosmetic achievements and status that pays (Salad Star Chef) (§3–4).
- **Recruitment.** Hardware-community teams lead Folding@home's all-time ranking, and two crypto-paying teams sit in its top four (§3, §6).
- **Repository state.** Servers already send weekly per-model performance reports to `/api/reports` — `apps/api/README.md` lines 20–21. Adding a Server by endpoint id, remote surfaces and two-machine pairing are not built, and the remote engine over iroh is "verified only by dialling this machine's own Server" — `docs/BACKLOG.md` lines 324–336 and 535–538. Pricing beyond the Supporter plan is undecided and "nothing invents a price" — `CLAUDE.md` (What is decided, 6). Every icon comes from Remix Icon through two role tables, and new UI starts in `packages/ui` — `CLAUDE.md` (What is decided, 2 and 12).

### Inferences: a concrete reward design (every choice is the founder's decision)

**A. Three ledgers, kept apart**

1. **Credits (spendable).** Earned only when a job is served, accepted by the requester and passes sampled verification. Spent on running jobs on other people's hearths, or on priority, as with AI Horde. Their value is fixed and known in advance, in "jobs" or "tokens of model class X", so a payout can never be a disappointment like Grass's. Whether credits can also be bought or cashed out, and at what price, is the founder's decision (CLAUDE.md rule 6).
2. **Warmth (contribution XP, never spent).** A lifetime score from verified work. It weights tokens and media jobs served by the model's size, plus a small uptime tick in fixed intervals (AI Horde's 10-minute nominal amount), escrowed until the account is "trusted". Warmth sets the rank.
3. **Items (cosmetics for the hearth).** Never sold, never random and never transferable, so there is nothing to farm or resell. They are unlocked by achievements, ranks, seasons and teams.

**B. Profile stats (Hearth card; private by default, each stat can be published)**

- Tokens and images served to others; jobs completed; distinct people helped. "People helped" ties status to usefulness, the motive that keeps volunteers (§3).
- Weeks lit, a gentle streak counted in weeks with freezes; reliability (share of accepted jobs); median response time.
- **Hardware showcase:** the verified tok/s for a reference model, taken from the Server's own weekly performance reports (`/api/reports`), so the overclocker's bragging right is real and hard to fake.
- Team and season placements; the date the person joined the founding cohort.

**C. Ranks**

- Named ranks on a log scale of Warmth, e.g. Spark → Ember → Flame → Blaze → Hearthkeeper → Beacon. Each rank changes the hearth's flame, so it is visible every day.
- **Monthly percentile medals** (top 1, 5 and 25% of the last 30 days, BOINC-style), recomputed so newcomers can win them and veterans must stay active.

**D. Badges (achievements)**

- **Firsts:** First Light (first job served to someone else), Open Door (first friend who used your hearth), Two Hearths (first own second device).
- **Milestones in levels I–V:** 1K, 10K, 100K, 1M and 10M jobs or tokens served, the Steam five-level pattern.
- **Tenure, WCG-style:** lent for 14 days, 45 days, 90 days, 6 months, 1 year, 2 years and 5 years.
- **Reliability:** "Steady Hearth", four weeks above an uptime and acceptance bar. Like Salad's Star Chef, it gives first claim on jobs and a higher credit rate, so the status also pays.
- **Peer awards ("Thanks"):** after a job, the requester can send a thank-you that appears on the provider's card. A monthly "Hearth of the Month" is chosen by the people a provider helped. These are the barnstar mechanic, which has the strongest causal evidence.
- **Firsts and records, GIMPS-style:** the first hearth to serve a newly released model in the network; the largest model served on consumer hardware.

**E. Teams and seasons**

- **Teams** of a household, friends, a company or a community, with a team page, banner, roster and team stats.
- **Two-week seasonal "Hearth Games"** modelled on the BOINC Pentathlon, with disciplines:
  - Marathon: most verified work in 14 days.
  - Sprint: most in 24 hours.
  - Relay: most distinct members active.
  - Open Door: most new people served.
  - Steady: best reliability.

  Team placements give team banners and member items that are exclusive to that season.

- **Cause events** in the style of SYNTHETIC-2 and Folding@home's 2020 pivot: a community model fine-tune, or the generation of an open dataset. They have a public progress bar and an event item for every contributor. These bring the surge; teams and ranks keep part of it.

**F. Exclusive hearth cosmetics tied to lending**

- **Rank flames:** colour, height and particle style.
- **Earned objects on the mantel:** Lantern (first 1M tokens served), Bellows (served during a cause event), Anvil (verified hardware record), Kettle ("people helped" milestones), Guest Book (thanks received, filling up visibly).
- **Team banner and season trophies;** "foil" variants for a perfect season.
- **Founding Hearth** for the first cohort.

All of these are unlocked by deeds and never bought or traded. That keeps "exclusive" meaningful and removes the incentive to farm. Whether the Supporter plan carries its own cosmetic is the founder's call. Award art must follow the decided rules: Remix Icon for interface marks, and the components in `packages/ui`. A new class of illustrated assets would need a person's decision.

**G. Cheating rules (decided before credits exist)**

- **Credit only for verified work.** Credit is granted on accepted, verified work: LOGIC- or TOPLOC-style re-scoring of a sampled fraction of text jobs, honeypot jobs for media. Like SETI@home's "lowest claimed", credit is computed by the network from the job, never claimed by the node.
- **Escrow until trusted.** Uptime credit and Warmth stay in escrow until the account is trusted. Untrusted accounts are capped at a few devices and limited per IP (AI Horde).
- **No self-dealing.** Work between devices of the same account, or the same household team, earns stats but not credits.
- **Penalties.** A failed check costs the provider's held credits and reputation, in place of a stake.
- **Non-transferable status.** No status item can be transferred, so there is no market to farm for.

**H. Honest earnings display**

- A monitor in Salad's style shows, for each GPU and Mac class, the demand level and the credits per hour that a typical and a top-25% provider earn. That sets expectations at "pocket money plus status" from day one and avoids the Grass shock.

**The growth loop this creates**

1. **Household first.** A person with a strong PC lights a hearth, and family members' weak laptops use it. This is the atomic network from the earlier note: 2–5 people, no money, stats and badges only. It needs pairing with others' devices, which is backlog (BACKLOG l. 324–336, 535–538).
2. **Status shows up daily.** The hearth's flame, its mantel objects and the "people helped" counter change in the app every day, and a weekly or seasonal recap image (the Wrapped pattern) is shareable.
3. **Sharing recruits users.** The Hearth card posted in Discord, on streams or in forums brings friends who either borrow compute (an invite-to-borrow link) or join the team.
4. **Teams recruit communities.** Hardware and AI communities found teams for the seasonal Hearth Games, as LTT, EVGA and PCGH did for Folding@home. Team leaders recruit members to place, and a one-level referral credit is paid when the referred person's first verified jobs are served.
5. **More supply serves weak PCs.** Apps on the Marketplace can rely on community compute for heavy jobs (media first, per the earlier note), which brings more users with weak PCs, the demand side.
6. **Demand gives credits meaning.** Contributors spend credits on jobs bigger than their own hardware can run, which closes the loop.
7. **Cause events cause surges.** Events with exclusive items bring surges; ranks, teams and percentile medals hold part of them. Planning for Folding@home's roughly 0.5% after-surge retention, not for the peak, keeps expectations honest.

**What to avoid, from the evidence:** points that promise a future token, multi-level referral cascades, leaderboards of lifetime totals only, status shown only on a website, cosmetics that can be bought or traded, and uptime-only rewards.

### Gaps

- No user research exists on whether Hearthscale's non-technical audience wants public status at all; the default should be private, with opt-in.
- The conversion of credits to money, their price and whether they can be bought are open founder decisions (rule 6).
- How "verified hardware showcase" values would be signed and published from `/api/reports` without leaking telemetry needs design.
- No evidence was found on how seasonal team events in compute sharing affect retention beyond the event itself.
