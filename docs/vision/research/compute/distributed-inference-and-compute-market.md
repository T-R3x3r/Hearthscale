# Distributed inference, request routing and community compute markets (state as of 2026-10-20)

Research notes. All web sources were read between 2026-10-19 and 2026-10-20. Many numbers come from secondary blogs or from projects' own claims; the source-quality caveat is stated next to each one. The web-search budget ran out before some planned queries could run; the Gaps sections list what is missing.

## 1. Pooling a person's or an organisation's own devices for inference (sharding one model across machines)

### Takeaway

Sharding one model across several home machines helps only when the model does not fit on any one of them, and it never makes a single stream much faster except on Apple's Thunderbolt 5 RDMA (Mac Studios wired in a mesh). Over ordinary Ethernet or Wi-Fi, splitting a model that already fits on one machine makes generation slower. Over the WAN (Petals), the ceiling is a few tokens per second. Pipeline parallelism is the only layout that tolerates normal networks, and it adds capacity, not decode speed.

### Cited Findings

**Apple MLX distributed (primary source, Apple, 15 Oct 2026)**

- macOS 26.2 added a low-latency RDMA driver over Thunderbolt 5, and MLX (v0.30.1 and later) uses it through the `jaccl` backend. Tensor parallelism "needs many small communications per token and layer", so low-latency RDMA is "critical" for any speedup. Pipeline parallelism leaves decode speed roughly unchanged because layers still run in sequence — [Apple ML Research](https://machinelearning.apple.com/research/mlx-distributed-inference)
- Decode tok/s, M5 Ultra Mac Studios (Apple's Table 3): Qwen 3.8 27B dense BF16: 1×M5 Ultra 19.69 → 2× pipeline 19.44 → 2× tensor 33.27 → 4× tensor 50.89. Mistral Medium 3.5 128B dense FP8: 7.70 → 7.70 → 13.69 → 23.37. Muse Spark Open (816B MoE, 42B active, NVFP4, about 493 GB, does not fit on one 512 GB machine): 2× pipeline 15.74, 2× tensor 24.99, 4× tensor 36.73 — [Apple ML Research](https://machinelearning.apple.com/research/mlx-distributed-inference)
- Time to first token falls with tensor parallelism (Mistral Medium 3.5: 24.6 s on one M5 Ultra, 7.5 s on four). Each link uses two Thunderbolt 5 cables. Peak power is about 200 W for an M3 Ultra and about 300 W for an M5 Ultra. "Dense models scale better" than MoE models. With two machines at 65,536 context, communication overhead can cancel the prefill gains — [Apple ML Research](https://machinelearning.apple.com/research/mlx-distributed-inference)

**exo (exo labs)**

- EXO 1.0 is open source (Apache 2.0) at github.com/exo-explore/exo — [exo labs on X (mirror)](https://nitter.kareem.one/exolabs). It launched with RDMA over Thunderbolt 5 in December 2025 — [Macfax, secondary](https://macfax.com/blog/at-home-mac-inference-cluster-the-complete-2026-guide)
- Four M3 Ultra Mac Studios with RDMA reached about 25 tok/s on Kimi K2 Thinking, 32.5 tok/s on DeepSeek V3.1 671B and 31.9 tok/s on Qwen3 235B-A22B. On the same hardware, exo with RDMA went from 19.5 tok/s on one node to 31.9 tok/s on four, while llama.cpp RPC fell from 20.4 to 15.2 — [Macfax, secondary, unaudited](https://macfax.com/blog/at-home-mac-inference-cluster-the-complete-2026-guide)
- An older cluster of eight M4 Pro Mac minis ran DeepSeek V3 671B at 5.37 tok/s with a 2.91 s time to first token — [Miraheze AI wiki, secondary](https://ai.miraheze.org/wiki/Exo)
- Throughput rises with batched requests, single-stream speed does not: 1 device 49.3 tok/s; 2 devices 44.4 single-request and 95.7 multi-request; 3 devices 39.7 single-request and 108.8 multi-request — [Lobster Pack, secondary](https://www.lobsterpack.com/blog/exo-distributed-ai-cluster-macs/)
- Disaggregated prefill and decode: two DGX Sparks did the prefill and an M3 Ultra Mac Studio did the decode, with the KV cache streamed over 10GbE. This was 2.8× faster end to end on Llama 3.1 8B FP16 with an 8,192-token prompt. The blog's title says "4x". exo 1.0 profiles the devices and assigns the phases automatically — [exo labs blog](https://blog.exolabs.net/nvidia-dgx-spark/); [allthings.how summary](https://allthings.how/dgx-spark-mac-studio-disaggregated-llm-inference-with-exo/)
- A third-party guide says clustering suits "one or a few users" rather than serving many — [runaihome](https://runaihome.com/blog/mac-studio-cluster-rdma-thunderbolt5-trillion-parameter-2026/)

**llama.cpp RPC backend**

- The official README calls it a proof of concept, "fragile and insecure", and warns never to expose the RPC server to an open network — [llama.cpp tools/rpc README (docs.rs mirror)](https://docs.rs/crate/llama-cpp-sys-4/0.4.4/source/llama.cpp/tools/rpc/README.md)
- It pools memory, not compute. If the model already fits on one node, adding RPC workers "will likely slow things down" — [Discoverer HPC write-up](https://hpcwithus.discoverer.bg/?p=439)
- Measured on a Mac Studio (Metal) plus a DGX Spark (CUDA) over a 10 Gbps direct link (9.41 Gbps in iperf3). On a 7B Q4_K_M model, prefill rose from 76.1 to 317.7 tok/s but generation fell from 91.8 to 52.7 tok/s. On a 72B model, generation fell from 11.1 to 5.9 tok/s — [kjaiswal/llama-cpp-distributed-benchmarks](https://github.com/kjaiswal/llama-cpp-distributed-benchmarks)
- A 2026 guide says 1GbE bottlenecks and recommends 10GbE as a minimum. It estimates 2–5 tok/s for a 70B model on CPUs only (unverified) — [fungies.io](https://fungies.io/multi-node-local-llm-inference-guide-2026)

**prima.cpp (ICLR 2026)**

- A fork of llama.cpp that uses "pipelined-ring parallelism" to overlap disk I/O with compute, plus a scheduler (Halda) that places layers across heterogeneous devices. On four consumer home devices, a 70B model ran at 674 ms per token (about 1.5 tok/s) with under 6% memory pressure, and a 32B model with speculative decoding reached 26 tok/s. Time per output token is 5–17× lower than llama.cpp, exo and dllama — [arXiv 2504.08791 v2](https://arxiv.org/html/2504.08791v2); [ICLR 2026 proceedings](https://proceedings.iclr.cc/paper_files/paper/2026/hash/e991e5587c1daa49bbf9a818b3f02f9a-Abstract-Conference.html)
- In the v1 table, Llama 3 70B on a homogeneous testbed took 17,590 ms/token on llama.cpp and 1,128 ms on prima.cpp; exo and dllama ran out of memory — [arXiv 2504.08791 v1](https://arxiv.org/html/2504.08791v1)

**distributed-llama (tensor parallelism over Ethernet)**

- Raspberry Pi 5 8GB, v0.3.1 (older): Llama 3 8B at about 1.77, 2.25 and 3.01 tok/s on 1, 2 and 4 Pis. Llama 2 7B at 2.26, 2.92 and 4.56 tok/s — [README mirror](https://cdn.jsdelivr.net/gh/b4rtaz/distributed-llama@main/README.md)
- A self-published preprint claims 8.32 tok/s for DeepSeek-R1-Distill-Llama-8B Q4_0 on four Pi 5s, falling to about 5 tok/s at 5,000 tokens of context. Not peer reviewed — [Zenodo](https://zenodo.org/records/20411979)

**Petals (over the WAN)**

- Single-batch inference reaches up to about 6 tok/s for Llama 2 70B and about 4 tok/s for Falcon 180B, and it supports Llama 3.1 up to 405B. Batched parallel inference reaches "hundreds of tokens/sec". The project warns against sending sensitive data to the public swarm — [Petals GitHub](https://github.com/bigscience-workshop/petals)
- The NeurIPS 2023 paper measured a real setup spread over two continents. Its algorithms generate autoregressively at least 10× faster than local offloading — [arXiv 2312.08361](https://arxiv.org/pdf/2312.08361). The 2022 paper reported about 1 token/s for BLOOM-176B on consumer GPUs, against at least 5.5 s per token for the fastest RAM offloading — [arXiv 2209.01188](https://ar5iv.labs.arxiv.org/html/2209.01188)
- The swarm health monitor returned HTTP 503 when fetched on 2026-10-20, and the repository shows no published releases — [health.petals.dev](https://health.petals.dev/); [Petals GitHub](https://github.com/bigscience-workshop/petals)

**vLLM and Ray**

- vLLM recommends tensor parallelism inside a node and pipeline parallelism across nodes without fast interconnects (pipeline stages exchange only point-to-point activations). Multi-node runs need Ray or the multiprocessing backend — [vLLM docs, parallelism scaling](https://docs.vllm.ai/en/latest/serving/parallelism_scaling/)

### Inferences

- The rule of thumb from all of these: **pipeline-split a model only when it does not fit; tensor-split only over RDMA-class links.** On typical home networks (Wi-Fi or 1GbE), sharding a model that fits on one machine makes it slower: llama.cpp RPC lost about 40–50% of generation speed even over 10GbE.
- WAN ceiling, as my own arithmetic: in a pipeline, every decoded token crosses every stage boundary in sequence. With k stages and a one-way latency L per hop, the network alone costs at least k·L per token. Four home nodes at 20–40 ms per hop give 80–160 ms per token, or at most about 6–12 tok/s, which matches the 6 tok/s Petals reports for a 70B model. Tensor parallelism over the WAN is not viable.
- Modern models are mostly MoE and large-memory machines are common (a 512 GB Mac Studio, a 128 GB DGX Spark or Strix Halo). So for a person or an organisation, the most valuable form of "pooling" is usually to **route each whole request to the device that can best run it**, not to shard. exo's disaggregation (prefill on a compute-heavy box, decode on a bandwidth-heavy box) is the one cross-device split that gives a real speedup on 10GbE, and only for long prompts.
- Batch throughput across a pool (exo: 108.8 tok/s aggregate on 3 devices against 39.7 single-stream) is the gain an organisation actually sees: several people served at once, not one person served faster.

### Gaps

- No independent benchmark of vLLM or Ray pipeline parallelism over a real WAN or on consumer GPUs was found.
- No measurement of Wi-Fi (rather than wired) sharding was found.
- exo's own current benchmark page was not read. The four-node numbers come from secondary blogs.
- The Petals swarm's current size could not be read, because the health page returned 503.
- exo labs' commercial plans (a hosted or community network) could not be researched: the search budget was exhausted.

## 2. Routing whole requests to one remote node (for example, a video job sent to a community member who has the model)

### Takeaway

Sending a whole request to one capable node is how every working decentralised inference service operates (Chutes, Darkbloom, io.net's and Akash's inference products). It avoids per-token network round trips. The hard parts are model availability (multi-GB weights must already be on the node), cold starts, preemption on consumer machines, privacy (the provider sees the plaintext), and latency on consumer GPUs for heavy media jobs.

### Cited Findings

- **Darkbloom** (public alpha; linked to Eigen Labs / the Layr-Labs GitHub organisation): a private inference network on idle Apple Silicon Macs behind an OpenAI-compatible API — [darkbloom.ai](https://www.darkbloom.ai/); [Wavect review](https://wavect.io/blog/darkbloom-ai-private-inference-mac/). A coordinator in a confidential VM decrypts each request for routing and billing, then re-encrypts it to the provider's attested key over WebSocket; the provider process is hardened against debuggers and memory reading — [Darkbloom docs](https://docs.darkbloom.dev/introduction); [darkbloom.ai](https://www.darkbloom.ai/). It is therefore not end-to-end encrypted between consumer and provider: the provider's process sees the plaintext — [darkbloom.ai](https://www.darkbloom.ai/)
- Darkbloom's model list sets each model's minimum memory: Gemma 4 26B 8-bit 36 GB, Qwen3.5 122B MoE 8-bit 128 GB, MiniMax M2.5 (239B MoE) 8-bit 256 GB — [Darkbloom docs](https://docs.darkbloom.dev/introduction). It reports 1,231 Macs, 287 billion tokens and 72 million requests (self-reported). It claims about 50% lower cost than centralised providers and that Mac owners keep 100% of inference revenue. A reviewer notes provider earnings can be small because supply is plentiful — [search summary of darkbloom.ai, Stork, Wavect](https://www.stork.ai/en/darkbloom)
- **Video on a consumer GPU:** Wan 2.2 TI2V-5B makes a 5-second 720p clip in about 9 minutes on an RTX 4090 with 24 GB. A September 2026 hands-on test found that the documented command ran out of memory at the final decode. 24 GB cards could not produce 720p with the older Wan 2.1 14B — [Evetech](https://evezone.evetech.co.za/daily-drop/wan-2-2-hits-local-rigs-720p-video-on-24gb-of-vram); [instasd](https://instasd.com/post/wan2-1-performance-testing-across-gpus); [computingforgeeks](https://computingforgeeks.com/?p=171832)
- **Consumer-node preemption:** SaladCloud's Medium and Low tiers can be preempted by higher-priority groups, with a minimum run of about 30 minutes before reallocation. The Lowest (batch) tier suits "retryable batch work and stateless inference behind a queue". High priority is not preempted but can still lose a node to disconnection — [Salad pricing](https://salad.com/pricing/)
- **Chutes (Bittensor SN64)** serves 18+ models over its own API and OpenRouter. Its OpenRouter volume peaked at about 42B tokens/day on 7 Feb 2026, and a later reading was about 6.8B/day — [ownyourmind Chutes review](https://ownyourmind.ai/tokenomics/chutes-bittensor-revenue-machine/). Blockworks counts about 4,350 GPUs and 570M tokens/day through OpenRouter (Oct 2026) — [KuCoin summary of Blockworks](https://www.kucoin.com/news/flash/blockworks-report-7-crypto-inference-providers-process-211-billion-tokens-daily)
- In the hosted market the buyer pays per output second: fal lists Wan 3.0 at $0.10/s ($0.05 at 480p, $0.20 at 1080p) and Veo 3.1 Fast at $0.10/s without audio — [NodeTool](https://nodetool.ai/blog/ai-video-generation-cost); [DevTk](https://devtk.ai/en/blog/ai-video-generation-pricing-2026/)

### Inferences

- **Model availability decides routing.** A video model's weights are tens of GB, and a request cannot wait for them to download. A router has to keep an index of which node has which model (and quantisation) on disk, and ideally which is loaded and warm, and route only to those. Hearthscale's Servers already know their installed models, so the index is a natural extension.
- **Latency:** at about 9 minutes per 5-second clip on a 4090, a community video job is a background job with a notification, not an interactive one. Hosted fal or Veo run on datacentre GPUs and are much faster (no measured time found). A weak PC sending a job to a 4090 owner gets a result, but slowly.
- **Cold start:** loading weights from NVMe into VRAM takes seconds to tens of seconds (no source found). The real cold start is a model the node does not have, which is why routing must be restricted to holders.
- **Privacy:** every whole-request design shows the prompt and output to the provider's machine. Darkbloom's attestation tries to limit what the operator can see, but only on Apple Silicon and only for a hardened process. For a local-first product this is a consent issue for each request, not just a technical one.

### Gaps

- No measured cold-start times (model load, first-job latency) for community GPU networks were found.
- No figures were found for how often a requested model is unavailable on decentralised networks.
- Darkbloom's pricing page and its payout terms were not read.

## 3. Community and decentralised compute markets: what exists, economics, demand, verification, failures

### Takeaway

As of Oct 2026, paid demand on decentralised compute networks is small and mostly subsidised by token emissions. Blockworks counts seven crypto-native inference providers at about 211B tokens/day, about 1% of OpenRouter's volume, and no decentralised compute network has disclosed verifiable revenue above "tens of millions". The recurring failure mode is plentiful, subsidised supply chasing thin real demand: GPU counts inflated by Sybils, utilisation of about 2–34%, and customer payments a small fraction of supplier rewards. The non-crypto consumer-GPU network (Salad) folded into Render Network as a subnet in April 2026.

### Cited Findings

**Overall market (Blockworks, Oct 2026, via a KuCoin summary)**

- Seven crypto-native providers (Venice, Phala, Darkbloom, io.net, AkashML, NEAR AI, Chutes) averaged about 211B tokens/day over the past month, about 1% of OpenRouter's 21.9T tokens/day. Venice reported $100M ARR in July, less than 10% of it from OpenRouter. Phala was at about 54.6B/day, up from about 5B/day in July. io.net was at about 14.8B/day. The summary prints some figures 10× higher in its header than in its body; the body agrees with the 211B total — [KuCoin summary of Blockworks](https://www.kucoin.com/news/flash/blockworks-report-7-crypto-inference-providers-process-211-billion-tokens-daily)
- "No decentralized compute network has disclosed verifiable revenue above tens of millions of dollars." The liquid crypto-AI market cap is about $2.49B, below Crusoe's $3.09B alone — [same](https://www.kucoin.com/news/flash/blockworks-report-7-crypto-inference-providers-process-211-billion-tokens-daily)
- Of more than 650 DePIN projects, "fewer than 20" generate meaningful revenue. Falling token prices cut supplier yields, causing exits and further price falls, "a classic death spiral" — [vaasblock](https://www.vaasblock.com/news/depin-decentralized-physical-infrastructure-helium-io-net-2026/); [BlockEden](https://blockeden.xyz/blog/2026/04/12/depin-revenue-pivot-token-subsidies-ai-compute-akash-render-ionet/)

**Salad (fiat and gift cards; consumer gaming PCs)**

- Customer prices per GPU-hour, vCPU and RAM included: RTX 5090 $0.25–0.50, RTX 4090 $0.16–0.33, RTX 3090 $0.09–0.17 (Lowest to High priority). Some classes start at $0.015/h. The page says GPU owners are paid for idle time but does not state their share — [Salad pricing](https://salad.com/pricing/). Rates changed in a September 2026 update. The machine-readable earning-rate feeds now return 404 — [search summary of cloudearn and bestcloudmining](https://www.cloudearn.net/salad/)
- Owners redeem a Salad balance for gift cards, game codes, subscriptions, PayPal cash-outs to a bank and prepaid Visa or Mastercard — [Salad support](https://support.salad.com/rewards/redeeming-your-rewards/how-to-redeem-paypal); [Salad basics](https://support.salad.com/article/135-getting-started-with-salad-the-basics)
- Third-party earning estimates disagree: "up to $0.60/hour" for a 4090, which exceeds Salad's own top customer price of $0.33 and so is unreliable, against $100–250/month for a 4090 running 24/7 — [cloudearn](https://www.cloudearn.net/salad/); [bestcloudmining](https://www.bestcloudmining.net/providers/salad/)
- **Render Network RNP-023**, approved at RenderCon (16–17 April 2026), integrates the Salad network as an exclusive Render subnet with about 60,000 GPUs, paid on chain in RENDER that feeds Render's Burn-Mint Equilibrium — [BlockEden on RenderCon 2026](https://blockeden.xyz/blog/2026/04/30/rendercon-2026-render-network-dispersed-ai-subnet-blackwell-b200-depin-gpu/)

**Vast.ai (fiat marketplace; hosts set prices)**

- Host earnings for consumer cards like the 5090 are about $0.30–0.60 per GPU-hour, and H100/H200 hosts earn $2.15–4.00+. Live renter prices are "typically about 25% above what hosts earn". Example: four 5090s at 80% utilisation earn $700–1,400/month (vendor estimate, 18 May 2026). Verification is automated and runs on a random schedule; reliability score tracks uptime — [Vast.ai article](https://vast.ai/article/how-much-money-can-you-earn-renting-out-your-gpu-on-vast-ai)
- Renter side, Oct 2026: cheapest in-stock 5090 $0.87/h, median $1.19/h — [gpuperhour](https://gpuperhour.com/rent/rtx-5090). 4090 at $0.29–0.59/h in early 2026, spot as low as about $0.14/h in July 2026 — [search summary of gpunex and promptquorum](https://www.gpunex.com/blog/vast-ai-review-2026/)

**io.net (Solana; IO token)**

- Self-reported: $20M+ annualised revenue (2025 review) and an $8M enterprise contract (June 2026) — [CoinDesk press release](https://www.coindesk.com/press-release/2026/06/11/io-net-to-burn-up-to-12m-tokens-as-network-closes-usd8m-deal-and-hits-4-billion-daily-ai-tokens). An independent review estimates about $12.5M annualised — [ownyourmind io.net review, updated 13 Oct 2026](https://ownyourmind.ai/projects/io-net/)
- GPU counts: in Q1 2025, 327,000 GPUs were registered but the daily average of verified active GPUs was 6,720, about 2% (Messari, via review). io.net's own explorer on 23 Sep 2026 showed 2,976 registered devices and 1,253 active. In June 2026, client purchases were about **2.6% of supplier payouts**. Earnings arrive as hourly IO block rewards plus job payments. Job earnings "can't yet be withdrawn", and USDC withdrawals need a manual ticket. The worker binary is closed source — [ownyourmind io.net review](https://ownyourmind.ai/projects/io-net/)
- Fraud: in April 2024 about 1.8M fake GPUs tried to connect by spoofing metadata to farm airdrop rewards, and one RTX 4090 was reportedly split into many virtual GPUs. Responses were a proof-of-work hardware benchmark, a "Proof of Time-Lock" for uptime, a 12-hour initial stress test and a minimum of 5 hours of uptime per day — [ownyourmind io.net review](https://ownyourmind.ai/projects/io-net/)
- June 2026 "Incentive Dynamic Engine": emissions follow demand, at least half of post-payout revenue is burned, and at least 12M IO are expected to burn over 12 months. The reviewer says the burn is funded by emissions — [CoinDesk](https://www.coindesk.com/press-release/2026/06/11/io-net-to-burn-up-to-12m-tokens-as-network-closes-usd8m-deal-and-hits-4-billion-daily-ai-tokens); [ownyourmind](https://ownyourmind.ai/projects/io-net/)

**Akash (AKT; reverse auction; mainly datacentre providers)**

- Messari, Q1 2026: lease revenue of $253,250 (down 45% from $460,510 in Q4 2025), about $1M annualised. On average 84 GPUs were in use out of 334 available (both down about 57% QoQ), utilisation 33.7%, and active providers fell to 58, the lowest yet. Full-year 2025 revenue was $3.15M. Akash's own Q1 report claims about $5M of quarterly compute spend, about 5× Messari's figure — [Messari, State of Akash Q1 2026](https://messari.io/report/state-of-akash-q1-2026-final) (Messari page returned 429; figures from the secondary summaries at [ownyourmind](https://ownyourmind.ai/projects/akash/) and [BlockEden](https://blockeden.xyz/blog/2026/03/12/depin-compute-revenue-pivot-akash-ionet-aethir/))
- AkashML (Oct 2026): 283 active GPUs (peak about 897), about $3.7M in annual rental fees, and "GPU incentives have ended" — [KuCoin summary of Blockworks](https://www.kucoin.com/news/flash/blockworks-report-7-crypto-inference-providers-process-211-billion-tokens-daily). In low-demand periods, minimum bids reach $0.18–0.22/h — [BlockEden](https://blockeden.xyz/blog/2026/04/12/depin-revenue-pivot-token-subsidies-ai-compute-akash-render-ionet/)

**Nosana (Solana; NOS token)**

- Public GPU marketplace since 14 Jan 2025. Hosts run Linux with an NVIDIA card, at least 12 GB RAM, a 256 GB NVMe and 100/50 Mb/s; Windows via WSL2 is being phased out. It claims to be up to 6× cheaper than traditional cloud. No 2026 revenue or audited host earnings were found. On 17 Sep 2026 it reportedly said demand for 4090 and 5090 cards was outgrowing supply (snippet only) — [solanacompass](https://solanacompass.com/projects/nosana); [The Block](https://www.theblock.co/post/334565/nosana-launches-gpu-marketplace-to-drive-ai-innovation); [gamefi-roi tracker](https://gamefi-roi-web.onrender.com/opportunities/nosana-gpu-host)

**Render Network (RENDER; Burn-Mint Equilibrium; started as OctaneRender 3D rendering)**

- An epoch snapshot on 2 Apr 2026 showed 20,475.9 RENDER burned, with 1,228,380 RENDER burned in total. AI workloads are about 35–40% of volume (the sources disagree). RNP-019 (2024) opened the network to AI and general compute — [BlockEden, Jan 2026](https://blockeden.xyz/blog/2026/01/12/render-network-decentralized-gpu-compute-ai-hollywood/); [letsdatascience](https://letsdatascience.com/news/render-network-sees-rising-ai-compute-demand-23dafd7f)

**Golem (GLM; the oldest, 2016)**

- No 2026 utilisation or earnings data was found. GLM was at $0.136 on 26 Feb 2026, down 43.2% over 30 days. It is described as "a minority in market share" next to Akash and io.net. Golem's own guide warns that "your GPU might not be in use all the time" — [MEXC news](https://www.mexc.com/news/809416); [cryptoactu](https://cryptoactu.com/quest-ce-que-golem-gnt/); [Golem docs](https://docs.golem.network/docs/providers/gpu/gpu-golem-live)

**Bittensor inference subnets (TAO emissions)**

- Chutes (SN64): external revenue of $1.3–2.4M annualised (Pine Analytics, March 2026) against about 518 TAO/day of emissions, which Pine puts at **22–40× customer revenue**. Chutes self-reports $15.6K/day averaged over 90 days. Its emission share fell from 14.39% to 5.82% by 22 Sep 2026. Pine's unsubsidised break-even is about $1.41 per M tokens, while Chutes charges $0.03–1.72 per M (for example DeepSeek V3.1 at $0.27 in and $1.00 out, against $0.60 / $1.70 at Together). In Feb 2026 Chutes ended its free tier and removed frontier models from the Base subscription because "heavy users were extracting 56x to 324x their subscription value" — [ownyourmind Chutes review, updated 6 Oct 2026](https://ownyourmind.ai/tokenomics/chutes-bittensor-revenue-machine/)
- Bittensor subnets together are estimated at $28–35M annualised revenue across 24 subnets, with Chutes at $4–5M — [Crypto Briefing](https://cryptobriefing.com/bittensor-subnets-annualized-revenue/). Another piece cites $43M — [BlockEden, May 2026](https://blockeden.xyz/blog/2026/05/03/bittensor-43m-revenue-decentralized-ai-inflection/)

**Gensyn (training; AI token; Ethereum L2)**

- Token sale on Sonar in Dec 2025: 300M tokens (3% of supply) in an English auction with an FDV floor of $1M and a cap of $1B — [PR Newswire](https://www.prnewswire.co.uk/news-releases/gensyn-launches-ai-token-sale-on-sonar-302642323.html). Token generation was 29 Apr 2026. On 1 May 2026 the token fell 17% to a $46.7M market cap — [yellow.com](https://yellow.com/news/gensyn-ai-token-falls-17-percent-selling-pressure-may-2026). Sources conflict on whether the training mainnet is live — [ownyourmind Gensyn](https://ownyourmind.ai/projects/gensyn/); [icoanalytics](https://icoanalytics.org/projects/gensyn/)

**Prime Intellect (decentralised training and RL; TOPLOC)**

- See section 5 for TOPLOC. No INTELLECT-3 or market data was gathered.

**Inference.net (formerly Kuzco; Solana)**

- Ran a decentralised network of up to about 10,000 heterogeneous GPUs, from laptop cards to datacentre GPUs, for about 18 months (as of Nov 2025) — [Inference.net LOGIC post](https://inference.net/blog/logic/). Raised an $11.8M seed in Oct 2025 led by Multicoin and a16z CSX, to expand R&D and serve more companies — [Inference.net blog](https://inference.net/blog/seed-round/). The focus moved to custom models (Schematron HTML-to-JSON, V2 on 16 Apr 2026) — [Inference.net blog](https://inference.net/blog/schematron/). The Kuzco-era KZO points were never converted into a token, and one tracker infers the GPU network is inactive (no official sunset notice) — [solanacompass](https://solanacompass.com/projects/inference)

**Hyperbolic**

- A GPU marketplace with Hyper-dOS and an inference service. It claims renters save up to 75%, over 1B tokens/day and 30,000–40,000 developers, and raised $12M (Dec 2024) — [Decrypt](https://decrypt.co/295480/hyperbolic-secures-12m-to-advance-decentralized-ai-infrastructure). A Feb 2026 review describes Proof of Sampling as not yet live — [BlockEden](https://blockeden.xyz/zh/blog/2026/02/07/decentralized-gpu-networks-2026/)

**Nous Psyche (training)**

- Psyche coordinates training runs with smart contracts on Solana and sends gradients over a custom P2P mesh. Consilience 40B is "the largest distributed pre-training run ever". The next phase (29 Sep 2025) moves "from provability to performance" — [Nous Research](https://nousresearch.com/the-next-phase-of-psyche). Hermes 4.3 was trained on Psyche at an average of 144k tokens/s across 24 nodes — [search summary of Nous posts](https://nousresearch.com/?p=5073). Nous raised $50M led by Paradigm (Apr 2025) — [SiliconANGLE](https://siliconangle.com/2025/04/25/nous-research-raises-50m-decentralized-ai-training-led-paradigm/)

**Petals public swarm (volunteer, unpaid)**

- See section 1. The health page returned 503 on 2026-10-20.

### Inferences

- **What failed and why:** (1) Emission-funded supply. On io.net, customers paid about 2.6% of what suppliers received (June 2026); Chutes' subsidy is 22–40× its revenue; Akash's lease revenue fell 45% in a quarter once incentives ended. (2) Inflated, Sybil-prone supply (io.net: about 2% of registered GPUs verified active). (3) Weak, low-reliability consumer supply, which pushes networks towards batch and preemptible work (Salad tiers) or towards datacentre providers (Akash's 58 providers). (4) Consolidation: Salad became a Render subnet, and Inference.net moved from a decentralised network to model products. The pattern is "plenty of GPUs, not enough paying demand". It is not a lack of global GPU demand: Nosana and Blockworks report demand rising for specific cards.
- **Fiat versus crypto:** Vast.ai, a fiat marketplace with about a 20% effective cut (renter price ≈ host earnings × 1.25), is the clearest example of a sustainable consumer and prosumer GPU marketplace. Its customers rent raw machines rather than buying per-token inference. The crypto networks attract supply with tokens but struggle to convert it into demand.
- **The networks with real demand sell an API, not hardware** (Venice $100M ARR, Chutes, Phala, Darkbloom). Buyers want an OpenAI-compatible endpoint priced per token or per output, not machines.

### Gaps

- Salad's share paid to GPU owners and its company financials were not found. The terms of the Render subnet deal for Salad suppliers were not researched (search budget exhausted).
- Vast.ai's exact service fee was not stated on its page; the about-20% figure is inferred from its "about 25% above" statement.
- Nosana, Golem and Hyperbolic: no audited 2026 revenue was found.
- An unverified GitHub post claims Render recorded negative GPU supply in Q2 2026; it was not confirmed — [Ricosworks1 GitHub](https://github.com/Ricosworks1/depin-research-reports/releases/tag/depin-dispatch-compute-won-tokens-lost-20260928)
- Prime Intellect's market or compute-exchange data and INTELLECT-3 details were not gathered.
- The Messari Akash report itself returned HTTP 429; its numbers come from secondary summaries.

## 4. Economics: what a consumer GPU or Mac earns per hour against electricity, comparable cloud prices, and whether a platform cut leaves a margin

### Takeaway

At 2026 market prices, **LLM text tokens from one consumer GPU are worth about $0.05–0.20 per hour of single-stream generation, which is at or below the cost of German electricity (about €0.17–0.22/h for a 4090/5090 rig)**. Renting out the whole GPU (Vast.ai $0.30–0.60/h for a 5090) or **media generation priced per output second** are where a margin exists. Even there, utilisation (often 2–34% on decentralised networks) and a platform cut of 10–20% decide whether a German provider makes money. US providers (about 19 ¢/kWh) and Mac owners (200–300 W peak) are better placed.

### Cited Findings

**Electricity**

- Germany: 2026 household average 37.0 ct/kWh (BDEW price analysis, Aug 2026, for 3,500 kWh/yr, via a secondary source); 37.97 ct across ongoing contracts in H1 2026 (Destatis) — [monsterdealz](https://www.monsterdealz.de/magazin/strompreis). Eurostat H2 2025: Germany €0.3869/kWh, EU average €0.2896/kWh, Ireland highest at €0.4042, Hungary lowest at €0.1082 — [Cyprus Mail / Eurostat](https://cyprus-mail.com/2026/05/05/cyprus-electricity-prices-fastest-falling-in-the-eu); [kurzy.cz / Eurostat](https://zpravy.kurzy.cz/858129-eu-household-electricity-prices-stable-in-2025/). The cheapest new-customer fixed tariffs in Germany rose from about 24 to about 28 ct/kWh (+16%) between Feb and late Mar 2026 after the Iran war began (Verivox) — [Anadolu Agency](https://aa.com.tr/en/europe/iran-war-drives-german-electricity-prices-up-16-for-new-customers/3879201); 2025 average 39.6 ct — [Clean Energy Wire](https://www.cleanenergywire.org/factsheets/what-german-households-pay-electricity)
- US: residential average 18.83 ¢/kWh in April 2026 (EIA, up 7.3% year on year) — [Electricity Choice](https://www.electricchoice.com/electricity-rates-by-state/); [Newsweek](https://www.newsweek.com/map-electricity-prices-each-state-trump-deadline-passes-12222810). EIA's 2026 forecast is 18.2 ¢/kWh — [EIA STEO](https://www.eia.gov/outlooks/steo/report/elec_coal_renew.php?sfnsn=mo)

**Throughput of consumer hardware**

- RTX 5090, llama.cpp: Qwen3 8B Q4_K about 200 tok/s at 4k context (130 at 32k); Qwen3 32B Q4_K about 61 tok/s (44 at 32k) — [Hardware Corner](https://www.hardware-corner.net/gpu-llm-benchmarks/rtx-5090/). Its performance per watt is comparable to the 4090 — [Phoronix](https://www.phoronix.com/review/nvidia-rtx5090-llama-cpp/2)
- Mac Studio M3 Ultra peaks at about 200 W, M5 Ultra at about 300 W — [Apple ML Research](https://machinelearning.apple.com/research/mlx-distributed-inference)

**Rental income (whole GPU)**

- Vast.ai: a 5090 host earns $0.30–0.60/GPU-h — [Vast.ai](https://vast.ai/article/how-much-money-can-you-earn-renting-out-your-gpu-on-vast-ai). Salad customer prices: 4090 $0.16–0.33/h, 5090 $0.25–0.50/h, before the owner's share — [Salad pricing](https://salad.com/pricing/). Akash's bid floor in slow periods is $0.18–0.22/h — [BlockEden](https://blockeden.xyz/blog/2026/04/12/depin-revenue-pivot-token-subsidies-ai-compute-akash-render-ionet/)

**Cloud inference prices (the competition)**

- gpt-oss-120b costs $0.15 in and $0.60 out per M tokens at Together, Fireworks, Groq and Bedrock (late Oct 2026). Llama 3.3 70B costs $0.88–1.04 at Together, $0.90 at Fireworks and $0.10 / $0.32 at DeepInfra. Qwen3 235B-A22B FP8 costs $0.20 / $0.60 at Together — [search summary of beri.net, aipricing.guru, morphllm](https://www.beri.net/article/together-vs-fireworks-vs-groq-open-weight-inference-tool-call-accuracy-2026); [morphllm](https://www.morphllm.com/together-ai-pricing)
- OpenRouter handled about 250T tokens/month in June 2026, with Chinese open models at 50%+ of usage. Its fee is about 5% (5.5% on credit purchases), and per-token monetisation has fallen about 60% — [Sacra](https://sacra.com/research/openrouter-growing-29-mom-at-140m-year); [BetOnAI](https://betonai.net/?p=1131). The cheapest models cost $0.01 per M input tokens, and some models cost $0.03–0.21 per M output — [pricepertoken](https://pricepertoken.com/endpoints/openrouter); [Crypto Briefing](https://cryptobriefing.com/openrouter-developers-shift-cheaper-ai-models/). Volume was 21.9T tokens/day in Oct 2026 — [Blockworks via KuCoin](https://www.kucoin.com/news/flash/blockworks-report-7-crypto-inference-providers-process-211-billion-tokens-daily)
- Subsidised decentralised prices sit below cost: Chutes charges $0.03–1.72 per M against Pine's unsubsidised break-even of about $1.41 per M — [ownyourmind](https://ownyourmind.ai/tokenomics/chutes-bittensor-revenue-machine/)
- Video (fal, per output second; sources vary): Wan 3.0 $0.10/s (480p $0.05, 1080p $0.20); Kling 3.0 Pro $0.112/s without audio ($0.168 with audio; another source says $0.224 / $0.336); Veo 3.1 Standard $0.20/s ($0.40 with audio); Veo 3.1 Fast $0.10/s ($0.15); Veo 3.1 Lite $0.03/s ($0.05) at 720p — [NodeTool](https://nodetool.ai/blog/ai-video-generation-cost); [DevTk](https://devtk.ai/en/blog/ai-video-generation-pricing-2026/); [teamday](https://www.teamday.ai/blog/ai-api-pricing-comparison-2026)

### Inferences (my arithmetic; the power draws are assumptions, flagged)

- **Electricity per hour at load.** Assumed whole-system draw: 4090 rig about 0.45 kW, 5090 rig about 0.6 kW. In Germany at 37 ct/kWh that is €0.17/h and €0.22/h; at the EU average of 29 ct, €0.13/h and €0.17/h; in the US at 18.8 ¢, $0.085/h and $0.11/h. An M5 Ultra at 300 W costs €0.11/h in Germany and $0.056/h in the US; an M3 Ultra at 200 W costs €0.074/h in Germany.
- **Text tokens, single stream.** A 5090 running a 32B model at 61 tok/s produces about 220k tokens/h. At $0.22/M (Chutes' Qwen3 30B output price) that is about $0.05/h; at $0.60/M (gpt-oss-120b class) about $0.13/h. An 8B model at 200 tok/s produces 720k tokens/h, worth about $0.08/h at $0.11/M. All of these are at or below German electricity before any platform cut. Batching several requests at once multiplies aggregate throughput (exo showed 2.7× over three devices) and is the only way token serving clears power costs, but it needs steady concurrent demand, which these networks lack.
- **Whole-GPU rental.** A 5090 on Vast earns $0.30–0.60/h. At 34% utilisation (Akash's figure) that averages $0.10–0.20/h, against about €0.075/h of load-time electricity in Germany plus idle draw. There is a margin in the US and a thin one in Germany, before hardware wear.
- **Media per output.** At about 9 minutes per 5-second 720p clip, a 4090 makes about 33 seconds of video per hour. Priced at fal's Wan rate ($0.10/s) that is about $3.30/h gross, and at Veo 3.1 Lite ($0.03/s) about $1/h. After a 20% platform cut and €0.17/h of electricity there is a real margin, but only if buyers accept long waits and a smaller model than the one fal serves. **Image and video jobs are the plausible economic niche for routing to community machines; text tokens are not.**
- **Room for a platform cut.** Vast's implied cut of about 20% and OpenRouter's 5–5.5% bracket the market. Against hosted text APIs, a community network has almost no room for a cut, because hosted open-model prices are already at or below what a consumer GPU's electricity costs in the EU. Against media APIs priced per second there is room, if quality and latency are acceptable.

### Gaps

- No measured wall power for a 4090 or 5090 under LLM or diffusion load was found; the system draws above are assumptions.
- No Replicate prices and no per-image prices were gathered.
- No measured batched-serving throughput for consumer GPUs (for example vLLM with 16 concurrent streams on a 4090) was found.
- No data on GPU wear or depreciation from 24/7 inference was found.

## 5. Verifying honest work without trust

### Takeaway

There are workable, cheap checks for **LLM text** that compare against the claimed model on a few positions: TOPLOC (activation hashes) and LOGIC (log-probabilities). They catch model substitution and quantisation spoofing at a small fraction of the original cost, but the verifier must be able to run the same model. Game-theoretic spot checks (Proof of Sampling) and redundancy plus reputation cover the rest. Bit-exact reproducibility (Gensyn's Verde) needs custom deterministic kernels. Staking and slashing need a token. **No comparable cheap check exists for diffusion image or video generation**; for those, redundancy, reputation and spot re-runs are the only tools found.

### Cited Findings

- **TOPLOC** (Prime Intellect, ICML 2025): a locality-sensitive hash of intermediate activations. It detects unauthorised changes to the model, prompt or precision, and is robust across GPU types and algebraic reorderings. The authors report no false positives or negatives in their tests. Proofs take 258 bytes per 32 generated tokens for Llama 3.1-8B (against 262 KB to store the embeddings), and validation is up to 100× faster than the original inference — [arXiv 2501.16007](https://arxiv.org/html/2501.16007v2); [Prime Intellect blog](https://primeintellect.ai/blog/toploc); [PMLR](https://proceedings.mlr.press/v267/ong25a.html)
- **LOGIC** (Inference.net, 5 Nov 2025): operators return compressed top-k log-probabilities. The verifier recomputes about 10 randomly sampled decode positions and runs a Kolmogorov–Smirnov test, accepting at p ≥ 0.95. Honest H100 and RTX 4090 operators scored p > 0.999. A substituted 1B model scored about 0.006, and an FP8-quantised 3B scored 0.150. The payload is about 250–313 KB per 10,000 tokens, and verification takes about 0.98 s. Sampling decode positions catches operators who prefill with the claimed model and decode with a cheaper one. It lists threats such as model substitution, quantisation spoofing, speculative-decoding attacks and fraudulent text, but gives no observed cheating rates — [Inference.net LOGIC](https://inference.net/blog/logic/)
- **Proof of Sampling** (Hyperbolic with UC Berkeley and Columbia; arXiv 2405.00295, May 2024): honesty is the unique pure-strategy Nash equilibrium when the sampling probability p > C / ((1−r)(R+S)), where C is the cost of one re-run, R the reward and S the slashed stake. Because C is small relative to R+S, little overhead is needed. spML applies this to inference as a middle ground between optimistic fraud proofs and zkML — [arXiv 2405.00295](https://arxiv.org/pdf/2405.00295); [Hyperbolic blog](https://hyperbolic.ai/blog/proof-of-sampling-posp-breakdown). It was described as not yet live in Feb 2026 — [BlockEden](https://blockeden.xyz/zh/blog/2026/02/07/decentralized-gpu-networks-2026/)
- **Gensyn Verde / Judge:** refereed delegation, where several independent nodes run the task and, on disagreement, an arbiter finds the first diverging operator in the graph and re-runs only that operation. It depends on a Reproducible Execution Environment whose custom CUDA kernels make floating-point reductions deterministic, for bit-exact results across devices — [BlockEden (zh)](https://blockeden.xyz/zh/blog/2026/04/29/gensyn-judge-decentralized-verifiable-ai-evaluation-deai-quality-layer/); [BlockEden (ko)](https://blockeden.xyz/ko/blog/2026/03/27/gensyn-judge-verifiable-ai-model-evaluation-decentralized-networks/)
- **Hardware and uptime proofs against Sybils** (io.net): a proof-of-work benchmark, a "Proof of Time-Lock", a 12-hour stress test and at least 5 hours of uptime per day, introduced after 1.8M fake GPUs tried to join — [ownyourmind io.net](https://ownyourmind.ai/projects/io-net/)
- **Reputation and randomised tests** (Vast.ai): automated verification on a random schedule plus a reliability score. Verified machines rank higher — [Vast.ai](https://vast.ai/article/how-much-money-can-you-earn-renting-out-your-gpu-on-vast-ai)
- **Hardware attestation** (Darkbloom): keys rooted in Apple's Secure Enclave, a hardened runtime and attestation chains per response — [search summary of Darkbloom sources](https://daniliants.com/insights/darkbloom-private-ai-inference-on-apple-silicon/); [Darkbloom docs](https://docs.darkbloom.dev/introduction)
- **Validator scoring** (Bittensor): validators score miners on quality and uptime, and the top performers earn emissions. Chutes' miner code is private — [ownyourmind Chutes](https://ownyourmind.ai/tokenomics/chutes-bittensor-revenue-machine/)
- **BOINC precedent:** credit is CPU time multiplied by the measured benchmark, and teams pool their credit — [Jones & Darch 2010 (PDF)](https://www.dhi.ac.uk/san/waysofbeing/data/health-jones-darch-2010.pdf)

### Inferences

- For text LLM requests routed to a peer, a central verifier holding the same weights could re-score about 10 positions per sampled response (LOGIC) at about 1 s of compute, or check TOPLOC hashes. Spot-checking a small fraction p of jobs and confiscating a provider's pending credits (in place of a token stake) gives PoSP-style deterrence without a blockchain: S becomes the provider's held earnings plus their reputation.
- For image and video jobs, the only cheap checks found are redundancy (send the same seeded job to two nodes and compare, which is non-deterministic across GPUs unless kernels are deterministic), periodic honeypot jobs with known outputs, and a human or classifier quality check. This is an open design problem.
- Hardware attestation (Secure Enclave or TPM) can prove which binary ran, not that the output is honest. It can be combined with the checks above.

### Gaps

- No published fraud rate from a production consumer network was found (LOGIC reports none observed).
- No primary Gensyn Verde paper was read; the descriptions come from secondary blog posts.
- No verification scheme for diffusion models was found.

## 6. Volunteer computing precedents (BOINC, Folding@home): participation and motivation

### Takeaway

Volunteer computing reached exaflop scale for free when the cause was urgent: Folding@home in March 2020 grew from about 30,000 devices to over 4 million. Surveys say "the science matters" motivates most volunteers. Credits, teams and leaderboards (and later crypto add-ons like Gridcoin) retain a competitive minority. Payment was never the driver.

### Cited Findings

- Folding@home had about 30,000 devices before the COVID-19 pivot. About 400,000 new volunteers joined within two weeks (470 PFLOPS). The network passed 1 exaflop on 25 March 2020, and later reached about 1.5 EFLOPS with 4.63M CPU cores and about 430k GPUs. The device count reached "over 4 million to date" — [WashU Source, Mar 2021](https://source.washu.edu/2021/03/foldinghome-quickly-pivots-to-fight-covid-19/); [i-programmer](https://i-programmer.info/news/141-cloud-computing/13579-fight-coronavirus-at-home.html); [TechSpot](https://www.techspot.com/community/topics/folding-home-exceeds-1-5-exaflops-in-the-battle-against-covid-19.261524/)
- BOINC: about 30 science projects. Users can "participate in competitions and systems like Gridcoin" — [BOINC](https://boinc.berkeley.edu/)
- In BOINC surveys from 2006–2007, about three quarters of respondents joined because "the science is important and beneficial". Scientists and engineers instead credit the competitive credit system for continued participation — [Jones & Darch 2010](https://www.dhi.ac.uk/san/waysofbeing/data/health-jones-darch-2010.pdf). In MalariaControl.net, solidarity and the cause dominated, and volunteers stayed while they felt useful — [ictlogy](https://ictlogy.net/works/reports/projects.php?idp=1484). A clustering study of Russian BOINC users found practically no effect of credits on team or individual activity — [JINR / Tishchenko](https://indico.jinr.ru/event/447/contributions/4245/contribution.pdf). Nov, Arazy and Anderson model volunteer computing motivation more broadly — [WWW 2010](https://archives.iw3c2.org/www2010/_onov/Nov%20Anderson%20Arazy%20Volunteer%20Computing%20pdf.pdf)
- Petals (an unpaid volunteer swarm for LLMs) worked technically, but its health monitor was unreachable on 2026-10-20 — [health.petals.dev](https://health.petals.dev/)

### Inferences

- Unpaid contribution scales with a shared cause and a visible score (teams, leaderboards). It suits pooling inside a family, a company or a community ("our team's machines"). Paid contribution draws mercenary supply that leaves when payouts fall (the DePIN death spiral).
- A person's "own swarm" needs no payments at all. An organisation's pool needs fair-use accounting, not money.

### Gaps

- Current BOINC active-volunteer and FLOPS figures (computing.php) and current Folding@home active-device counts were not retrieved.

## 7. Legal and operational issues (EU, including Germany, and US)

### Takeaway

A platform that pays providers becomes a reporting platform. In the US, Form 1099-K applies at $20,000 and 200 transactions (third-party settlement), and 1099-NEC/MISC applies at $2,000 from 2026 for direct payments. In the EU, DAC7 has no de minimis for services. Whether renting out compute counts as a DAC7 "personal service" is unresolved. Content liability turns on knowledge and intent: in the US a provider must report CSAM once it has actual knowledge, with no duty to monitor, and German analysis says terms of service alone do not protect an operator that knowingly enables generation. Residential ISP terms historically ban serving outsiders. Paying out cashable "credits" raises payment-services questions that were not researched.

### Cited Findings

- **US 1099-K:** OBBBA §70432 restores the threshold of more than $20,000 and more than 200 transactions, retroactively "as if included in" ARPA §9674, replacing the $600 rule and its phase-in. It applies for 2026 — [CPA Practice Advisor](https://cpapracticeadvisor.com/2025/07/30/one-big-beautiful-bill-act-changes-1099-thresholds/165863/); [TaxAct](https://blog.taxact.com/4-common-misconceptions-about-the-new-1099-k-reporting-threshold/). Some states keep $600 (VT, MD, VA, MA). Income is taxable whether or not a form is issued — [search summary of ShopMy and OnPay](https://onpay.com/insights/1099-reporting-threshold-updates/)
- **US 1099-NEC/MISC:** OBBBA §70433 raises the threshold from $600 to $2,000 for tax year 2026, indexed from 2027 — [CPA Practice Advisor](https://cpapracticeadvisor.com/2025/07/30/one-big-beautiful-bill-act-changes-1099-thresholds/165863/)
- **EU DAC7:** four "relevant activities": rental of immovable property, personal services, sale of goods and rental of any mode of transport. The de minimis exclusion (fewer than 30 sales and at most €2,000) applies only to goods; there is no threshold for personal services, so one paid gig makes a reportable seller. A Commission proposal would raise the goods threshold to €3,000 (single source) — [jobbers.io](https://www.jobbers.io/dac7-explained-what-freelance-platforms-report-to-eu-tax-authorities/); [innovires](https://www.innovires.com/en/blog/dac7-bulgaria-platforms-sellers-2026.html); [Matheson](https://www.matheson.com/insights/irish-revenue-issues-guidance-in-respect-of-dac7-reporting-obligations/). Germany transposes DAC7 in the PStTG; §5 could not be fetched (HTTP 503) — [gesetze-im-internet PStTG §5](https://www.gesetze-im-internet.de/psttg/__5.html)
- **US CSAM reporting, 18 U.S.C. §2258A:** a provider must report to NCMEC's CyberTipline "as soon as reasonably possible after obtaining actual knowledge" (a)(1). A knowing and wilful failure is fined up to $600,000 for a first offence and $850,000 for later ones (providers under 100M monthly users), or $850,000 and $1M above that (e). Subsection (f) says providers need not monitor users or content or scan for it — [Cornell LII](https://www.law.cornell.edu/uscode/text/18/2258A)
- **US AI-generated CSAM:** after _Anderegg_, private possession of obscene AI images of no real child was held not prosecutable, but production, distribution and transfer to a minor remain prosecutable (commentary) — [Quire Substack](https://quire.substack.com/p/ai-generated-csam-after-anderegg). Whether Section 230 covers AI-generated output is open — [arXiv 2601.03788](https://arxiv.org/pdf/2601.03788)
- **Germany:** a University of Passau study with the Bavarian cybercrime unit (Jan 2026) found intent decisive. Operators who knowingly let users create CSAM without countermeasures risk liability for aiding and abetting. A ToS ban does not exempt the operator and can show awareness of the risk. Safeguards must be effective and "state of the art". Server location is not decisive, because German law can apply when a German user or developer is involved — [Tech Xplore](https://techxplore.com/news/2026-01-legal-framework-liability-ai-generated.html); [arXiv 2601.03788](https://arxiv.org/pdf/2601.03788). Another summary cites §27 StGB (aiding and abetting) for developers who knowingly facilitate or fail to mitigate — [search summary](https://arxiv.org/pdf/2601.03788)
- **Precedent from a P2P project:** Radicle tells its node operators to identify and report suspected CSAM following NCMEC guidance, and that operators are responsible for their own compliance — [Radicle legal](https://radicle.dev/legal)
- **Residential ISP terms:** Comcast's residential AUP (text from 2009 and 2013) barred servers serving anyone outside the home, except personal non-commercial use. Verizon barred hosting any server. Google Fiber relaxed its ban for non-commercial servers in 2013 — [EFF 2013](https://www.eff.org/deeplinks/2013/08/google-fiber-continues-awful-isp-tradition-banning-servers)
- **Operations:** Nosana hosts need at least 100/50 Mb/s, 12 GB RAM and a 256 GB NVMe — [solanacompass](https://solanacompass.com/projects/nosana). io.net requires at least 5 hours of uptime per day — [ownyourmind](https://ownyourmind.ai/projects/io-net/). Salad's preemptible tiers have about a 30-minute minimum run — [Salad](https://salad.com/pricing/)

### Inferences

- A Hearthscale credit market that pays out money makes Hearthscale (or its payment processor) the party that reports. That means collecting each provider's tax ID and address (DAC7 needs them from the first euro if compute is a service), plus US 1099-K or 1099-NEC/MISC. Credits that can only be spent inside the platform, never cashed out, avoid most of this but give providers a weaker incentive.
- The provider whose GPU renders an illegal image is exposed in proportion to their knowledge. The platform that routes jobs is the party with knowledge and control. A prompt or output classifier on media jobs, run on the requester's side and on the provider's side, and a refusal list are likely expected as "state of the art" safeguards in Germany. A US platform must report on actual knowledge.
- "Serve strangers from your home connection" can breach residential ISP terms (at least historically in the US). Hearthscale's iroh relays get through NAT but do not change those terms.

### Gaps

- No ruling or guidance on whether GPU or compute rental counts as a DAC7 "personal service" was found; §5 PStTG could not be read.
- The German VAT (Kleinunternehmer, §19 UStG) and trade-registration (Gewerbe) duties of private compute providers were not researched; the search budget was exhausted.
- E-money and payment-services licensing for cashable platform credits (EU PSD2 limited-network exclusion, EMD2, US state money-transmitter rules) was not researched. It is a material open question for the founder's design.
- Current Deutsche Telekom and Vodafone residential terms on servers were not found.
- The EU Digital Services Act classification of a job-routing platform (mere conduit, caching or hosting) was not researched.

## 8. Implications for Hearthscale

### Takeaway

The founder's vision splits into three products with very different risk. (a) **Pooling one's own devices** fits Hearthscale's architecture and is low risk, but it should route whole requests to the best own device rather than shard models. (b) **Routing an app's model request to a community member** is technically the same mechanism plus a model index, verification and consent; it is plausible for **media jobs**, not for text. (c) **A paid compute marketplace with a platform cut** goes where most decentralised networks have struggled (subsidised supply, thin demand, fraud, tax reporting, CSAM exposure). It should not be built until (a) and (b) show real demand. Each of these is an open area under the repository's rules and needs a person's decision.

### Cited Findings (repository context and the most relevant external facts)

- Hearthscale already has these building blocks. hearthd serves models and media jobs (image through stable-diffusion.cpp, Whisper, music). The platform dials a Server "over iroh" as a remote engine. "Add a computer" lists the computers on the signed-in account. The API service holds a device directory and link approval. The backlog lists, as not built: adding a Server by endpoint id, offline discovery over mDNS (hearthd registers it, but the platform's iroh dialer does not use it), and remote surfaces with pairing. The remote engine over iroh "is verified only by dialling this machine's own Server", and two-machine pairing, proxying and remote plan approval are untested — `docs/BACKLOG.md` lines 322–346, 348–371, 535–538; `CLAUDE.md` (Layout: apps/api, apps/inference)
- Decided rule 3 in CLAUDE.md: "providing a model never makes a device's filesystem, processes or credentials remotely controllable." Rule 4: runtimes ship in `apps/inference/engine-set.json`. Rule 6: prices for cloud models and other paid services are undecided, and "nothing invents a price for them" — `CLAUDE.md`
- The llama.cpp RPC server is "fragile and insecure" and must not be exposed to an open network — [llama.cpp RPC README](https://docs.rs/crate/llama-cpp-sys-4/0.4.4/source/llama.cpp/tools/rpc/README.md)
- Sharding gives real speedups only over Thunderbolt 5 RDMA between Macs — [Apple](https://machinelearning.apple.com/research/mlx-distributed-inference). Over 10GbE llama.cpp RPC halves generation speed — [benchmarks](https://github.com/kjaiswal/llama-cpp-distributed-benchmarks)
- Paid decentralised demand is about 1% of OpenRouter volume, and supply is subsidised (io.net clients paid about 2.6% of supplier payouts; Chutes' subsidy is 22–40× its revenue) — [Blockworks via KuCoin](https://www.kucoin.com/news/flash/blockworks-report-7-crypto-inference-providers-process-211-billion-tokens-daily); [ownyourmind io.net](https://ownyourmind.ai/projects/io-net/); [ownyourmind Chutes](https://ownyourmind.ai/tokenomics/chutes-bittensor-revenue-machine/)
- Darkbloom already runs the "idle Macs serve strangers" model, with attestation, and claims providers keep 100% — [Darkbloom docs](https://docs.darkbloom.dev/introduction); [Wavect](https://wavect.io/blog/darkbloom-ai-private-inference-mac/)

### Inferences

1. **Layer order (in line with the repository's "grow in layers" principle).**
   - **Own devices first.** Each person's or organisation's Servers on one account form a pool. The platform routes each whole request to the best own Server that has the model: a weak laptop sends a video job to the family's or office's 4090 desktop. This is the existing remote engine over iroh, plus a model and capability index per Server and a routing rule. No money, no verification (all devices belong to one trust domain), no content-liability shift. It needs the untested two-machine path (BACKLOG l. 535) to work first.
   - **Then trusted circles:** a team or community "shares" Servers with members by invitation, with fair-use quotas and a leaderboard rather than money. This is the BOINC and Folding@home pattern of cause plus score.
   - **Last, an open market with credits**, only if the first two layers show demand.
2. **Do not ship model sharding as a core feature for non-technical users.** It helps only for models that fit on no single device, and over home Wi-Fi or Ethernet it is slower than one device. Possible exceptions: (i) Macs linked by Thunderbolt 5, through MLX/jaccl or exo, which would come into `engine-set.json` as a new kind of runtime with a release; (ii) llama.cpp RPC carried only inside an authenticated iroh tunnel between one person's own devices, because the RPC server is insecure on a network. The product cannot offer either until a person decides it.
3. **Community routing should start with media (image and video), not text.** Hosted open-model text is priced at or below German electricity for a consumer GPU (gpt-oss-120b at $0.60 per M output; a 5090 single stream earns about $0.05–0.13/h at market prices against about €0.22/h of power). Video priced per second ($0.03–0.20/s on fal) leaves a margin even after a cut, but a 4090 takes about 9 minutes per 5-second 720p clip. Present it as a background job with a notification, and route only to nodes that already hold the exact model and quantisation, because downloads are the real cold start.
4. **Privacy is a product decision before it is a technical one.** Every whole-request design gives the provider plaintext (Darkbloom included, outside its hardened process). For a "local AI" product, each send to a stranger's machine needs explicit, visible consent and a distinct label. Requests must never fall back silently from local to community. Sending only to one's own devices keeps the local promise.
5. **Verification can stay simple for text:** LOGIC- or TOPLOC-style re-scoring of about 10 positions on a sampled fraction of jobs, by a verifier holding the same weights. Confiscating held credits and lowering reputation stand in for staking and slashing (the PoSP condition p > C / ((1−r)(R+S)) with S = held earnings). For media there is no cheap proof: use honeypot jobs with known seeds, occasional duplicate runs and requester ratings. This is open design work.
6. **Rule 3 constrains the provider side.** A community job must run as a pure inference request in the Server: a model in, bytes out. It must not touch the provider's apps, files or credentials. The provider's Server needs a per-request content policy (refusal list and output classifier on media) because, under German analysis, a ToS ban alone does not protect an operator who knowingly enables generation.
7. **Money is a separate legal project.** Cashable credits mean DAC7 reporting from the first euro (if compute counts as a service, which is unresolved), US 1099-K at $20k/200 or 1099-NEC/MISC at $2,000 (2026), possibly payment-services or e-money licensing, and an NCMEC reporting process in the US. Non-cashable credits (earn by contributing, spend on your own jobs) avoid most of this; the Salad gift-card model is a middle ground. Rule 6 forbids inventing a price or a cut, so the cut, the credit unit and cash-out are decisions for the founder.
8. **Avoid a token.** The networks that grew supply with tokens show the death spiral and Sybil fraud. Fiat Vast.ai (about a 20% implied cut) and Darkbloom's pass-through model are the healthier references. A platform cut of 5–20% sits within the observed market range (OpenRouter 5–5.5%, Vast about 20%). Demand, not supply, is the scarce side, so a market should open only after there are requesters (apps whose users' PCs are too weak).

### Gaps

- No market sizing was possible for how many Hearthscale users would have a weak PC and want media generation done elsewhere.
- No legal opinion was found on cashable credits (payment services), the DSA role of a routing platform, or DAC7's treatment of compute.
- No measured cold-start and job latency figures for routing between real machines over iroh exist yet; the BACKLOG says two-machine paths are untested.
