# Darkbloom and confidential community compute on consumer devices (state as of 2026-10-20)

Scope and method note: ~28 tool calls. Darkbloom's provider repo
(`github.com/Layr-Labs/d-inference`) was cloned and read directly — its docs, whitepaper
(`papers/dginf-private-inference.tex`, April 2026), provisional patent, and a 2,260-line
STRIDE threat model (`docs/threat-model.yaml`). Its live public APIs (`/v1/stats`,
`/v1/pricing`, `/v1/providers/attestation`) were queried on 2026-10-20 and the numbers
below are from that snapshot. The platform/coordinator repo (`darkbloom-platform`) is
private and was not read; coordinator behaviour is taken from the provider repo's own
descriptions and must be treated as the vendor's account. Constraint honoured: no legal,
licensing, regulatory or compliance analysis. Companion earlier notes (do not duplicate):
`docs/vision/research/compute/confidential-compute.md` and `docs/vision/research/compute/distributed-inference-and-compute-market.md` in the sibling
`docs/vision/research/` folders — this note goes deeper on Darkbloom's exact
design, the Apple/Windows/Linux building blocks, the DRM/anti-cheat analogs, and a layered
Hearthscale design.

## Key Question 1: Darkbloom — who, scale, economics, and its exact privacy/security design

### Takeaway

Darkbloom is an Eigen Labs (Seattle) research project, launched April 2026 by engineer
Gajesh Naik, that runs OpenAI-compatible inference on ~1,100 idle Apple Silicon Macs. Its
confidentiality design is **not a TEE and not end-to-end encryption**: the prompt is
plaintext in the coordinator (an AMD SEV-SNP confidential VM) and plaintext in the
provider's hardened macOS process. The claim is that the Mac's owner cannot read that
process, enforced by a stack of **macOS software/OS controls** (PT_DENY_ATTACH, Hardened
Runtime, SIP, in-process inference, memory wiping) whose _integrity_ is proven by a
multi-layer **Apple attestation** chain (Secure Enclave signature, MDM SecurityInfo, Apple
Managed Device Attestation certificate chain, APNs/App Attest code identity, 5-minute
challenge-response). Darkbloom's own threat model and whitepaper are candid that this is
software-path elimination, that several residual holes stay open (GPU memory not zeroed,
fail-open weight hash, timing side channels, RDMA), and that the only fully-excluded attack
is physically probing the SoC — the same residual Apple accepts for Private Cloud Compute.

### Cited Findings — who, scale, economics

- **Who / origin.** Darkbloom is "a distributed network of Apple Silicon devices" run by
  Eigen Labs, a five-year-old Seattle company; Eigen engineer Gajesh Naik announced it and
  is sole author of the whitepaper ("Private Distributed Inference on Consumer Hardware,"
  Eigen Labs, April 2026) and the provisional patent — [The Register, 2026-08-24](https://www.theregister.com/a/5292002); [Eigen Labs blog, 2026-04-15](https://www.eigenlabs.org/blog/project-darkbloom-unlocking-idle-compute-for-ai/); whitepaper `papers/dginf-private-inference.tex`.
- The provider code lives under the **Layr-Labs** GitHub org; the coordinator/console/admin
  live in a separate private repo `Layr-Labs/darkbloom-platform` — [d-inference README](https://github.com/Layr-Labs/d-inference).
- **Launch.** Began as an experiment in April 2026; blog dated 2026-04-15 calls it a
  "research preview" with the paper published and code open-sourced — [Eigen Labs blog](https://www.eigenlabs.org/blog/project-darkbloom-unlocking-idle-compute-for-ai/).
- **Scale (2026-08-24, The Register):** 4.5B tokens served, ~$102K ARR, ~250 machines
  online, >900 registered providers, >42M inference requests — [The Register](https://www.theregister.com/a/5292002).
- **Scale (live `/v1/stats`, 2026-10-20):** 1,120 active providers; last-24h 17.98B total
  tokens (15.61B prompt + 2.37B completion) over 5.48M requests; lifetime 922.9B tokens and
  288.5M requests; network capacity 22,330 tok/s at 16.96% utilization; 105,932 GB aggregate
  unified memory, 40,783 GPU cores, 181 kW active draw; providers in 33 countries (Tokyo and
  Los Angeles are top cities) — queried `https://api.darkbloom.dev/v1/stats`.
- So the network grew from ~250 to ~1,120 Macs and from 4.5B to ~900B+ lifetime tokens
  between August and October 2026. The "1,231 idle Macs" from earlier notes sits between the
  August and October readings; the live figure on 2026-10-20 was **1,120**.
- **Economics.** Public-alpha platform fee is **0%**, providers keep 100% of token revenue,
  paid out via **Stripe Connect** to a bank or debit card — [docs quickstart-provider](https://docs.darkbloom.dev/provider/quickstart.md); [docs provider/earnings](https://docs.darkbloom.dev/provider/earnings.md). (One third-party review states "95%" — [Wavect/Eigen blog](https://www.eigenlabs.org/blog/project-darkbloom-unlocking-idle-compute-for-ai/) — contradicted by Darkbloom's own "0% platform fee / keep 100%" docs; treat the official docs as current.)
- **Payouts.** Eigen estimates $120–$200/machine/month on average; top model (Qwen 3.6 35B
  A3B) ~$399/mo in usage; estimated annual $192–$4,983 after ~$2/mo electricity; renting
  cloud machines to participate is forbidden (must be personally owned) — [The Register](https://www.theregister.com/a/5292002).
- **Consumer pricing (live `/v1/pricing`, per 1M tokens):** gpt-oss-20b $0.018 in / $0.090
  out; gemma-4-26b $0.042 / $0.220; qwen3.6-35b-a3b $0.050 / $0.700; qwen3.5-35b-a3b $0.065 /
  $0.750; nvidia-nemotron-3.5-lightning $0.025 / $0.120; fallback $0.050 / $0.200 — queried
  `https://api.darkbloom.dev/v1/pricing`. Claimed ~50% below centralized providers — [byteiota](https://byteiota.com/darkbloom-launches-private-ai-on-idle-macs-at-50-cost/).
- **Models served (live):** gpt-oss-20b, gemma-4-26b (8-bit and QAT-4bit), Qwen3.5-9B,
  qwen3.5-35b-a3b, qwen3.6-35b-a3b-vl (vision), ternary-bonsai-2 (9B/27B), nvidia-nemotron-3.5,
  mimo-v2.6-flash, plus audio transcription (Whisper) and image generation endpoints — [docs llms.txt](https://docs.darkbloom.dev/llms.txt); `/v1/stats`. Minimum RAM per model: 36 GB (26B), 128 GB (122B), 256 GB (239B MoE) — [docs provider/install](https://docs.darkbloom.dev/provider/install.md).
- **Local-only mode exists:** `darkbloom start --local` runs an OpenAI endpoint on the Mac
  with no coordinator, no earnings, "requests never leave the machine" — [docs provider/direct-mode](https://github.com/Layr-Labs/d-inference/blob/master/docs/provider/direct-mode.md). (Relevant: this is the Hearthscale "own-device" pattern.)

### Cited Findings — the exact privacy/security design

- **Not E2E encrypted; two trusted plaintext endpoints.** Darkbloom's own site: "The
  provider is the plaintext endpoint; this is not end-to-end encryption between consumer and
  provider." The provider repo README: "The provider is the plaintext inference endpoint.
  Network encryption does not hide prompts from that process or from the coordinator's
  transient request processing." — [darkbloom.ai](https://www.darkbloom.ai/); [d-inference README](https://github.com/Layr-Labs/d-inference). (Note: the _consumer-facing_ docs page `security/overview.md` and the provider SDK page `provider/overview.md` both say "end-to-end encryption"/"consumers cannot read your data" — the repo's own `encryption.md` flags this marketing copy as finding **SEC-015**, "Product copy claiming otherwise is SEC-015.")
- **Hop-by-hop encryption, NaCl box.** Primitive on all legs is NaCl `box` (X25519 key
  agreement + XSalsa20-Poly1305), `golang.org/x/crypto/nacl/box` on the coordinator and
  libsodium on the provider. The coordinator decrypts each request in memory to parse/route/
  bill, then re-seals it with a fresh per-request session key to the provider's registered
  X25519 key over WebSocket — [encryption.md](https://github.com/Layr-Labs/d-inference/blob/master/docs/architecture/security/encryption.md).
- **No forward secrecy against key compromise.** "The provider's X25519 key lasts for its
  process lifetime; that key and the transmitted ephemeral public keys can decrypt recorded
  requests from the same lifetime." The X25519 private key is generated in memory per process
  (`NodeKeyPair.generate`), never written to disk — [encryption.md](https://github.com/Layr-Labs/d-inference/blob/master/docs/architecture/security/encryption.md); threat model asset A-003.
- **Coordinator = AMD SEV-SNP confidential VM.** "even the hypervisor host cannot read
  coordinator state"; logs keep request IDs, model names, token counts, timestamps but never
  prompt/response content — [security/overview](https://docs.darkbloom.dev/security/overview.md). Whitepaper: coordinator is "a trusted plaintext intermediary for routing, not a blind relay."
- **Provider process hardening (the core claim).** Inference runs **in a single hardened
  Swift process** (mlx-swift-lm on the Metal GPU) with "no subprocess, no local server, no
  IPC" — eliminating tcpdump-on-localhost and subprocess-swap attack surfaces. The three
  kernel-enforced mechanisms:
  1. **PT_DENY_ATTACH** via raw `ptrace(PT_DENY_ATTACH,0,nil,0)` at startup; any non-zero
     result is fatal ("refusing to continue without anti-debug protection"), no env override;
     also disables core dumps (`RLIMIT_CORE=0`) and scrubs 13 DYLD/malloc-debug env vars
     (DYLD_INSERT_LIBRARIES, LD_PRELOAD, MallocStackLogging, etc.) — `AntiDebug.swift`,
     `SecurityHardening.swift`, `EnvironmentScrubber` (threat model TB-003).
  2. **Hardened Runtime** without `com.apple.security.get-task-allow` → kernel denies
     `task_for_pid()` and `mach_vm_read()` from any external process, blocks code injection.
  3. **SIP** makes 1–2 immutable for the process lifetime; "Disabling SIP requires a reboot,
     which terminates the provider process. There is no way to weaken the protections while
     inference is running." SIP is checked at startup by spawning `csrutil status`.
     — [security/overview](https://docs.darkbloom.dev/security/overview.md); whitepaper §System Architecture; threat model TB-003, T-014, T-015.
- **Five-layer attestation** (whitepaper §5; docs `security/attestation.md`): (1) Secure
  Enclave hardware-bound **P-256** key signs the attestation blob (key never leaves the SE);
  (2) **MDM SecurityInfo** checked independently via Apple MDM that SIP, Secure Boot, FileVault
  are on ("runs from outside the provider process, so the provider cannot manipulate the
  result"); (3) **Apple Managed Device Attestation (MDA)** certificate chain rooted at the
  Apple Enterprise Attestation Root CA — "Apple itself has cryptographically vouched for the
  device"; (4) **challenge-response every 5 minutes** re-proving SIP/Secure Boot (a Mac
  rebooted to disable SIP fails the next challenge and is dropped); (5) **APNs/App Attest
  code identity** — only the genuine team-signed binary can receive/decrypt a pushed nonce
  and sign it — [docs security/attestation](https://docs.darkbloom.dev/security/attestation.md); [docs trust-levels](https://docs.darkbloom.dev/security/trust-levels.md).
- **Binary hash gate.** The provider SHA-256-hashes its own executable at startup
  (`BinaryHasher.swift`), puts it in the SE-signed blob, and the coordinator checks it
  against a registry of **blessed** hashes; "Providers cannot run modified code." Weights are
  stored in the normal HuggingFace cache and the SE-wrapped KV cache uses a DBK3
  authenticated-encryption format — [attestation](https://docs.darkbloom.dev/security/attestation.md); [encryption.md](https://github.com/Layr-Labs/d-inference/blob/master/docs/architecture/security/encryption.md).
- **Trust levels.** `self_signed` (SE + blessed binary + 5-min challenge, MDM SecurityInfo)
  vs `hardware` (adds the verified Apple MDA chain). Per-request response headers expose
  `x-provider-attested`, `x-provider-trust-level`, `x-se-signature` (SE ECDSA over the
  response hash), `x-response-hash`, `x-se-public-key`; attestation is public and
  unauthenticated at `GET /v1/providers/attestation` — [trust-levels](https://docs.darkbloom.dev/security/trust-levels.md); [attestation](https://docs.darkbloom.dev/security/attestation.md).
- **Live attestation fleet (1,120 providers, 2026-10-20):** trust_level hardware 652 /
  self_signed 460 / none 8; `app_attest_authorized` 864; `mda_verified` 504; `mdm_verified`
  652; `code_attestation_enforced=true`, 1,064 code-attested; SIP reported false on only 5;
  921 report macOS 27+. Each record exposes chip, hardware_model, memory_gb, gpu_cores,
  `system_volume_hash`, `se_public_key`, `sip_enabled`, `secure_boot_enabled`,
  `authenticated_root_enabled` — queried `/v1/providers/attestation`.
- **Architecture migration (2026).** Darkbloom is moving from MDM/MDA (which needs
  enrollment with an org holding Apple attestation authority) to **App Attest on macOS 27**,
  which needs only a Developer-ID-signed app, the opt-in entitlement, and (Apple-required)
  **Full Security + SIP enabled**. On macOS 27+ new providers "skip MDM profile download …
  and wait for App Attest serving approval"; "Darkbloom MDM will be deactivated soon" —
  [provider-authorization.md](https://github.com/Layr-Labs/d-inference/blob/master/docs/reference/provider-authorization.md); [attestation.md](https://github.com/Layr-Labs/d-inference/blob/master/docs/provider/attestation.md). This matters for Hearthscale: App Attest for Developer-ID Mac apps is the enrollment path that does **not** require an MDM/Apple Business Manager relationship.

### Cited Findings — what critics and the project's own threat model say

- **Independent review (Wavect, 2026-08-25, updated 2026-09-02):** the model is
  "hop-by-hop encrypted private inference with a confidential coordinator and an attested
  provider process," not E2E; "the coordinator and the selected provider both need access to
  prompt plaintext inside protected execution boundaries"; attestation + hardened process is
  "stronger than an ordinary unmanaged peer, but not equivalent to a confidential-computing
  enclave"; verdict: worth a bounded evaluation for non-sensitive workloads, "its public
  alpha should not yet inherit production trust by default." Also flags a public report of
  "extreme Metal memory pressure" under sustained traffic — [Wavect review](https://wavect.io/blog/darkbloom-ai-private-inference-mac/).
- **PT_DENY_ATTACH is a speed bump, not a guarantee** (community analysis): "it only takes
  effect after it is called, so a breakpoint set before the call can still allow attachment,
  and it can be bypassed by patching the binary or the ptrace call" — [news.hada.io summary](https://news.hada.io/topic?id=19303). Darkbloom's own threat model concedes "a narrow race window exists on very fast process restart where a debugger could attach before the syscall fires" (TB-003).
- **Darkbloom's own stated residual holes (threat-model.yaml, candid):**
  - **GPU memory not wiped (T-028, open, severity medium):** "GPU-side MLX buffers (Metal
    allocations for activations, KV-cache, logits) are not explicitly zeroed between
    requests. Residual inference data from one consumer could persist." "No hardware memory
    isolation exists for inference memory. Hypervisor Stage 2 page-table isolation was never
    implemented; the `hypervisor_active` attestation field was a hardcoded-false stub and is
    retired."
  - **memset_s wipe not actually called on the inference path:** "secureZero* (memset_s)
    functions are defined but their invocation in the actual inference data path … is not
    confirmed by static analysis." (The whitepaper nonetheless claims per-request memory
    sanitization — a documented gap between paper and code.)
  - **Weight-hash check fail-open (SEC-007, open):** "The operator can read and replace model
    weight files at ~/.cache/huggingface. The coordinator's weight hash check is currently
    fail-open … a substituted model may be served without detection." So a provider can see
    the plaintext weights of open models, and can swap models undetected.
  - **SIP self-reported between challenges (T-037, medium):** 5-minute window where a provider
    self-reports SIP state; mitigated only by the reboot-kills-process argument.
  - **RDMA over Thunderbolt 5 (macOS 26.2+) bypasses everything:** "RDMA … permits a
    physically connected Mac to read host memory at 80 Gb/s via DMA, bypassing PT_DENY_ATTACH,
    Hardened Runtime, and SIP entirely." Disabled by default, needs a Recovery OS boot to
    enable; currently only telemetry, "the coordinator does not yet enforce a strict
    hypervisor gate." Planned Hypervisor.framework Stage-2 isolation is validated but not
    enforced (whitepaper §Hypervisor, §Limitations).
  - **Timing side channels unmitigated:** "token timing is observable … reveal approximate
    prompt length … response length … relative generation difficulty. We do not implement
    constant-time inference." (whitepaper §Limitations) Plus a same-account KV-cache TTFT
    oracle (SEC-035).
  - **Persistent SE key reachable by same-team signed binaries:** the keychain item is bound
    to access group `SLDQ2GJ6TL.io.darkbloom.provider`; any Apple-Developer-ID binary from
    that team with the entitlement could sign with the identity (team-scoped, so not third
    parties) (TB-003).
  - **App-identity overclaim (T-056, critical, open):** "A compromised running endpoint can
    expose prompts, keys or results; the coordinator also remains a plaintext endpoint";
    attestation "does not turn CPU/GPU inference into Secure Enclave execution."
- **The explicit residual (whitepaper + docs):** after eliminating software paths, "the only
  remaining attack is physically probing the memory chips soldered into the Apple SoC
  package. This is the same residual threat model Apple accepts for Private Cloud Compute."
  Security overhead measured at ~12 ms/request — [security/overview](https://docs.darkbloom.dev/security/overview.md); whitepaper abstract.
- **Provider-side minimization:** the coordinator strips caller-supplied `user`, `metadata`,
  `safety_identifier`, `prompt_cache_key` before re-sealing to the provider, but "prompts,
  nested content or other caller fields can still identify a person … It remains the plaintext
  endpoint." Cache scope is an account-bound pseudonym visible to the provider — [encryption.md](https://github.com/Layr-Labs/d-inference/blob/master/docs/architecture/security/encryption.md).

### Inferences

- Darkbloom is the **strongest existing design for the exact problem Hearthscale faces** (hide
  work from a consumer-device owner without a TEE). It is an existence proof that the founder's
  "at least very hard to crack" goal is pursued seriously by a funded team — but its own
  engineers rate it as _raising the cost_, not as cryptographic confidentiality. The honest
  one-line summary: it stops a **casual or scripted owner** with high confidence, slows a
  **skilled hobbyist**, and does not stop a **determined local attacker** who patches the
  binary before PT_DENY_ATTACH, reads un-wiped GPU memory, enables RDMA, or exploits a kernel
  bug (see Q3).
- The design's real innovation for Hearthscale is the **attestation chain**, not the process
  hardening: Apple MDA/App Attest lets a remote verifier learn, with Apple vouching, that a
  specific Mac has SIP on, Full Security boot, no third-party kexts, and is running a blessed
  binary — before any plaintext is sent. That is a reusable building block regardless of how
  strong the in-process hiding is.
- Because the weight-hash check is fail-open and weights sit in the plain HF cache, Darkbloom
  gives **no protection to model weights** today — only open-weight models are served, so there
  is nothing to protect. This confirms the earlier note's conclusion for Hearthscale.

### Gaps

- The coordinator source (`darkbloom-platform`) is private; the exact verifier logic, key
  management, and whether the SEV-SNP coordinator attestation is exposed to consumers were not
  read first-hand.
- No independent security audit or red-team of Darkbloom was found; all security claims trace
  to Darkbloom's own repo/docs or one practitioner review.
- No Hacker News thread was located; the HN discussion the brief mentions could not be
  retrieved within budget.

## Key Question 2: Similar companies/projects running "private" inference on consumer or community hardware

### Takeaway

Everyone else who claims real confidentiality from an untrusted operator uses a **datacenter
hardware TEE** (Intel TDX + NVIDIA Confidential Computing, or AMD SEV-SNP) in a vetted
facility — Chutes, Phala/NEAR AI, Venice, Nillion, Atoma. The projects that actually run on
**consumer/community devices** (Gradient Parallax, Mesh LLM, exo, Tether QVAC, Petals) give
**no confidentiality from the device owner at all**; their "private" means "stays on your own
hardware" or "data is local," which is the own-device case, not the untrusted-provider case.
Darkbloom is the lone outlier that attempts operator-adversarial confidentiality on consumer
Macs, and it does so with OS hardening + Apple attestation rather than a TEE.

### Cited Findings

- **Chutes (Bittensor):** TEE mode on **Intel TDX + NVIDIA Confidential Computing**, measured
  boot, remote attestation (RTMR, TD Quote signed by CPU hardware), signed-image admission;
  explicitly aims to protect data "even from a compromised host or the machine owner
  themselves" in an "anonymous and permissionless" miner setting — i.e. miners run the TEE
  hardware, not consumer laptops — [Chutes news, Dec 2025](https://chutes.ai/news/private-ai-inference-verifiable-confidential-llm-serving); [chutes.ai/tee](https://chutes.ai/tee). Some components (cfsv filesystem validator) are closed-source.
- **Phala / NEAR AI:** Intel TDX + NVIDIA H100/H200 CC, open-source dstack, OpenAI-compatible,
  attestation per response; datacenter GPUs — [Phala docs](https://docs.phala.network/overview/phala-network/gpu-tee) (from earlier notes). TEE.fail showed a malicious provider can forge dstack attestation.
- **Venice AI:** "TEE models" run in **Intel TDX + NVIDIA CC** enclaves ("Venice cannot access
  the computation … verify with attestation"); "E2EE models" encrypt client-side so "only the
  TEE can decrypt." TEE infra run by partners NEAR AI Cloud and Phala. E2EE mode disables web
  search, memory and connected tools; Pro-only — [Venice docs](https://docs.venice.ai/guides/features/tee-e2ee-models); [Phala×Venice](https://phala.com/posts/venice-ai-phala-tee-verifiable-private-ai). Anonymous mode hides identity but not prompt content from the upstream provider.
- **Nillion nilAI:** LLMs run inside TEEs, OpenAI-compatible, result returned with a crypto
  signature; "hidden from the cloud provider." Phase 0 mainnet 2025-07-01; >1.2M inference
  calls (self-reported); serves Gemma 4 26B, Qwen3.6-35B — [Nillion docs](https://docs.nillion.com/blind-computer/build/llms/overview); [Nillion news](https://nillion.com/news/phase-0-nillions-biggest-upgrade-is-now-live/). TEE-based; trust rests on hardware vendor + attestation; no independent audit found.
- **Atoma Network:** decentralized AI on Sui mainnet (Dec 2024), AI processing "inside
  trusted execution environments … inputs and outputs stay private from AI companies";
  companion arXiv paper (2410.13752, Oct 2024) notes TEEs are "early-stage … with their own
  set of limitations" — [HackerNoon/Chainwire launch](https://hackernoon.com/lang/es/atoma-launches-private-decentralized-ai-on-sui); [arXiv 2410.13752](https://arxiv.org/abs/2410.13752). Status beyond late-2024 unconfirmed.
- **Gradient — Parallax (consumer devices):** open-source (Nov 2025), shards large models
  across consumer machines on Windows/macOS/Linux, NVIDIA + Apple Silicon, 40+ models. Privacy
  pitch is "keeps data local by default … auditable, reproducible computation" — i.e.
  on-device, **not** operator-adversarial; no audit announced; $10M seed (Pantera, Multicoin)
  — [Decrypt](https://decrypt.co/326140); [efficientlyconnected](https://www.efficientlyconnected.com/gradient-introduces-parallax-an-open-source-os-for-sovereign-ai-at-scale/). Note: sharding leaks the prompt (see earlier notes, arXiv 2503.09022 / 2510.15511).
- **Mesh LLM:** open-source P2P GPU pooling over **iroh** (same transport as Hearthscale),
  OpenAI-compatible, "skippy" runtime assigns contiguous layer ranges to peers (llama.cpp);
  a July 2026 review found 68→21→12 tok/s as nodes are added. No confidentiality claim against
  peers — [Mesh LLM README](https://meshllm-readme.static.hf.space/README.md); [Wavect review](https://wavect.io/blog/mesh-llm-distributed-inference-multiple-computers.md).
- **exo labs:** links Macs/workstations into a **local** cluster (pool memory to run big
  models), tensor-parallel over Thunderbolt-5 RDMA on macOS 26.2+; OpenAI/Claude/Ollama APIs;
  Linux is CPU-only, NVIDIA is a community fork. A local-cluster tool, no untrusted-provider
  confidentiality — [noqta guide](https://noqta.tn/en/blog/exo-distributed-ai-cluster-apple-silicon-local-llm-2026).
- **Tether QVAC:** local-first cross-platform app, "all chats … remain local on-device"; a
  P2P "delegated inference" feature offloads from phone to a desktop workstation "while
  keeping all data private and local," built on the Holepunch stack (Apache-2.0 QVAC Fabric
  LLM, LoRA fine-tune on consumer HW) — [Decrypt, Oct 2025](https://decrypt.co/345859); [Decrypt toolkit](https://decrypt.co/363809). Own-device / own-devices model, not adversarial-operator.
- **Petals:** volunteer swarm; its own guidance says sensitive data belongs in "a private
  swarm among people you trust" — no confidentiality in the public swarm (earlier notes).

### Inferences

- The market splits cleanly: **TEE-in-a-datacenter** players sell operator-adversarial
  confidentiality (and inherit the physical-attack caveats of TEE.fail/DDRop from the earlier
  notes); **consumer-device** players sell "local/sovereign," which is only the own-device
  guarantee. Darkbloom is the only one claiming operator-adversarial confidentiality **on**
  consumer devices, and it does it without a TEE.
- For Hearthscale, the practical menu is therefore: (a) own-device/own-org (honest strong
  promise, like QVAC/exo/Parallax); (b) vetted datacenter CC GPUs (honest strong promise with
  physical caveat, like Venice/Phala/Chutes); (c) Darkbloom-style OS-hardening+attestation on
  community Macs (a "very hard to crack, not impossible" promise). There is no fourth option
  that gives cryptographic confidentiality on an arbitrary consumer GPU in 2026.

### Gaps

- No 2026 independent audit of any of these TEE networks' consumer-facing claims was found.
- io.net, Akash, Ritual confidential-inference status not re-checked here (covered as
  non-confidential in earlier notes).

## Key Question 3: Apple platform building blocks (and how robust against the owner)

### Takeaway

Apple gives three usable building blocks: **Secure Enclave** hardware-bound keys (strong, not
a place to run third-party compute); **attestation** — Managed Device Attestation (needs MDM/
org enrollment) and **App Attest** (Developer-ID apps on macOS 14+/27) — which can report
SIP, Secure Boot, and third-party-kext state with Apple vouching; and **runtime hardening**
(Hardened Runtime + SIP) that blocks the OS-level read paths. The hardening holds against a
casual/scripted owner but is defeated by binary patching before PT_DENY_ATTACH, un-wiped GPU
memory, Thunderbolt-5 RDMA, microarchitectural side channels, and kernel 0-days — including a
May-2026 AI-assisted kernel exploit that bypassed Apple's newest M5 memory-safety hardware.

### Cited Findings — Secure Enclave, memory protections

- **Secure Enclave:** runs an Apple-customized L4 microkernel (sepOS), Memory Protection
  Engine with encryption + anti-replay integrity tree; key manager/biometrics only — not a
  place for arbitrary third-party compute (earlier notes, Apple Platform Security). SE P-256/
  ECIES keys are hardware-bound and non-exportable; "very strong protections against key
  extraction" even if the Application Processor is compromised — [Apple MDA security guide](https://support.apple.com/guide/security/sec8a37b4cb2/web).
- **GoFetch (2024):** DMP side-channel on M1/M2/M3; a **co-located unprivileged process**
  extracts crypto keys (OpenSSL DH, Go RSA-2048, Kyber, Dilithium). DIT bit disables the DMP
  only on M3+; M1/M2 have no usable kernel mitigation — [gofetch.fail](https://gofetch.fail/).
- **SLAP / FLOP (disclosed 2024-25):** Load Address Predictor (M2/A15+) and Load Value
  Predictor (M3/A17+); demonstrated in-browser same-process leakage; needs the attacker page
  in the same process, so not a general cross-process read; software patches required —
  [predictors.fail](https://predictors.fail/).
- **Memory Integrity Enforcement (MIE):** Apple's A19/M5+ memory-safety system (EMTE
  synchronous + Tag Confidentiality Enforcement), protecting the kernel "without a major cost
  in power or performance." SPTM (A15+/M2+) replaces PPL — [Apple Platform Security MIE/SPTM](https://support.apple.com/en-ae/guide/security/sec8b776536b).
- **MIE bypassed (2026-05-15):** security firm Calif (researchers Bruce Dang, Dion Blazakis,
  Josh Maine), with Anthropic's Mythos Preview, built "the first public macOS kernel memory
  corruption exploit capable of bypassing Apple's Memory Integrity Enforcement" — local
  privilege escalation from an unprivileged account to a root shell with MIE enabled, on
  macOS 26.4.1 / Apple M5; data-only, no physical access, built in ~6 days (bugs 2026-04-25,
  working chain 2026-05-01); no patch at disclosure — [CyberInsider](https://cyberinsider.com/researchers-claim-the-first-macos-kernel-exploit-on-apple-m5-chips/); [SCWorld](https://www.scworld.com/brief/researchers-bypass-apples-m5-security-with-ai-powered-macos-exploit). A root shell defeats Darkbloom-style SIP/Hardened-Runtime hardening entirely (a kernel LPE breaks Darkbloom whitepaper Assumption 1).

### Cited Findings — attestation: exactly what it can report

- **Managed Device Attestation (MDA / ACME):** uses the Secure Enclave to give "cryptographic
  assurances about the identity of a device and its security posture"; iOS/iPadOS 16, **macOS
  14+**, Apple silicon only. The attested properties and OIDs (from the Apple Platform
  Security guide) include:
  - Serial `…8.9.1`, UDID `…8.9.2` (omitted under User Enrollment)
  - OS version/iBoot `…8.10.1`, sepOS version `…8.10.2`, LLB version `…8.10.3`
  - Freshness code `…8.11.1`
  - **SIP status `1.2.840.113635.100.8.13.1`** (macOS 14+)
  - **Secure boot configuration `…8.13.2`** (macOS 14+)
  - **Third-party kernel extensions allowed `…8.13.3`** (macOS 14+)
    — [Apple MDA security guide](https://support.apple.com/guide/security/sec8a37b4cb2/web); OID→SIP/SecureBoot/kext mapping confirmed via localized copies of the same guide — [securew2 explainer](https://securew2.com/blog/apple-managed-device-attestation-explained).
- **MDA threat model:** protects against "a compromised device lying about its properties,"
  "providing an outdated attestation," "sending a different device's identifiers," and key
  extraction. It does **not** claim to protect against a compromised OS in general; a failed
  attestation can't tell whether hardware or software caused it — [Apple MDA guide](https://support.apple.com/guide/security/sec8a37b4cb2/web). Freshness: one `DeviceInformation` attestation per device per 7 days unless a `DeviceAttestationNonce` forces a fresh one.
- **MDA enrollment constraint:** requires the Mac enrolled with an org that has Apple
  attestation authority (MicroMDM + Apple push cert / Apple Business Manager). Darkbloom's
  whitepaper lists this as a limitation; "Expanding to arbitrary consumer devices requires
  integration with Apple Business Manager or an equivalent enrollment pathway." This is why
  Darkbloom is migrating to App Attest.
- **App Attest on macOS 27 (the consumer path):** WWDC 2026 session 201 confirms App Attest
  "now including macOS 27," and treats an unexpected `isSupported==false` as a fraud signal —
  [WWDC 2026 session 201](https://developer.apple.com/la/videos/play/wwdc2026/201/). Apple engineer: "On macOS, you can only generate keys, attest, and assert them from the main app bundle … Extensions are not supported on macOS." — [Apple dev forum 831492](https://developer.apple.com/forums/thread/831492). Apple requires **Full Security + SIP enabled** for App Attest on Mac (the attested "Mac access-policy/ACL" value) — Darkbloom `attestation.md`, `app-attest-shadow.md`. One beta report: `DCAppAttestService.isSupported` returned false for a third-party Developer-ID app on macOS 27.0 because `devicecheckd` rejected clients lacking a private entitlement — single unconfirmed report, flag for verification — [Apple dev forum 836329](https://developer.apple.com/forums/thread/836329).
- **What App Attest proves on macOS (from Darkbloom's integration):** a Developer-ID (launch
  category 6), type-2 CodeDirectory **cdhash** (full 32-byte or truncated 20-byte) measurement
  of the main app, bound to team+signing identity, with Apple's cert chain, nonce, and an
  increasing counter — i.e. Apple vouches the genuine signed binary is running — [app-attest-shadow.md](https://github.com/Layr-Labs/d-inference/blob/master/docs/reference/app-attest-shadow.md).
- **Apple PCC** (Apple's own answer for Apple-owned servers): stateless compute, no privileged
  runtime access (no shell/remote debug), transparency log of signed images, OHTTP relay +
  blind credentials for non-targetability, each request to a random node subset; physical
  attack treated as "prohibitively expensive and likely to be discovered" (earlier notes,
  Apple Security blog). The PCC _ideas_ (transparency log, OHTTP relay, target diffusion) port
  to a consumer fleet; the PCC _hardware isolation_ does not, because it depends on
  Apple-signed-only code on Apple-owned servers.

### Inferences

- Attestation (MDA or App Attest) is the **portable, reusable piece** for Hearthscale: it lets
  a verifier learn SIP/Secure-Boot/kext/binary state with Apple vouching. App Attest is the
  realistic path because it needs only a Developer-ID app, not an MDM/ABM relationship — the
  same choice Darkbloom made. But App Attest proves _code identity and boot posture_, not
  _that the owner cannot read the running process_ (T-056).
- The runtime-hardening layer's robustness ceiling is set by kernel security: the May-2026 MIE
  bypass shows a data-only kernel LPE from an unprivileged account is achievable even on
  Apple's newest hardware, and a root/kernel attacker defeats PT_DENY_ATTACH + Hardened
  Runtime + SIP. Against the **machine's owner**, who starts with admin and physical custody,
  this is the decisive limitation: the owner is better-positioned than the unprivileged
  attacker these exploits assume.
- Virtualization.framework guests do **not** protect against the host owner: the host owns the
  hypervisor and can read guest memory (earlier notes; Darkbloom never shipped its planned
  Stage-2 isolation and retired the stub attestation field). RDMA-over-Thunderbolt-5 is a new,
  owner-reachable DMA path that bypasses all OS controls.

### Gaps

- Whether a third-party Developer-ID Mac app can actually complete App Attest on shipping
  macOS 27 (vs the `isSupported==false`/private-entitlement report) is unresolved — Darkbloom's
  live fleet shows 864 `app_attest_authorized` providers, which suggests it works for them, but
  the entitlement path for a non-Eigen developer is unconfirmed.
- Whether MDA/App Attest can report _debugger-attached_ or _kernel-extension-loaded-at-runtime_
  (beyond the static "third-party kexts allowed" policy bit) was not found; the OIDs cover
  policy/posture, not live runtime instrumentation.

## Key Question 4: Windows / PC and Linux building blocks

### Takeaway

Windows gives **TPM 2.0 / Pluton measured-boot attestation** (Azure Attestation / Device
Health Attestation) that proves Secure Boot, HVCI, BitLocker and code-integrity state, and
**VBS enclaves** for in-process isolation — but VBS enclaves are _software_ enclaves under the
machine owner's hypervisor, defend against malware not the owner, and **cannot reach a GPU**.
Linux has **TPM + IMA measured boot/runtime attestation** (Keylime) with the same owner-trust
limitation. **No consumer NVIDIA/AMD GPU exposes attestable confidential memory**; NVIDIA's
protected-memory paths are for DRM video, not general compute, and GPU CC is datacenter-only.
So on Windows/Linux, the equivalent of Darkbloom's stack is: TPM/Pluton attestation (analog of
Apple attestation) + protected-process/VBS hardening (weaker analog of Hardened Runtime+SIP),
with the GPU — where inference actually runs — left unprotected from the owner.

### Cited Findings

- **TPM 2.0 / measured boot attestation (Azure Attestation):** "a unified solution for
  remotely verifying the trustworthiness of a platform," supporting TPM-backed platforms, VBS
  enclaves, SGX, SEV-SNP, TDX. TPM attestation proves "boot integrity isn't compromised" and
  surfaces Secure Boot / measured-boot PCR claims (`secureboot`, `x-ms-azurevm-attested-pcr-
values.*`); "Client applications … [delegate] security-sensitive tasks to only take place
  after a platform has been validated to be secure" — [Azure Attestation overview](https://learn.microsoft.com/en-us/azure/attestation/overview). (Windows Device Health Attestation / Intune device-compliance is the consumer-fleet equivalent.)
- **Microsoft Pluton:** CPU-integrated secure crypto-processor that can act as the TPM; on
  AMD Ryzen 6000/7000/8000/9000 + Ryzen AI, Intel Core Ultra 200V/Series-3, Qualcomm Snapdragon
  8cx Gen3/X. "Information is significantly harder to be removed even if an attacker … has
  complete physical possession of the PC." It resists the physical bus-sniffing attacks that
  hit discrete TPMs (keys never leave the SoC), and firmware updates via Windows Update — but
  it is a key store / RoT, **not** an isolated place to run inference, and it does not touch
  GPU memory — [Microsoft Pluton docs](https://learn.microsoft.com/en-us/windows/security/hardware-security/pluton/microsoft-pluton-security-processor).
- **VBS enclaves:** "a software-based trusted execution environment inside the address space
  of a host application," on Windows 11 build 26100.2314+ / Server 2025, requiring VBS/HVCI and
  a Trusted Signing account; isolate a workload "from both the host application and the rest of
  the system" — [Microsoft VBS enclaves](https://learn.microsoft.com/en-us/windows/win32/trusted-execution/vbs-enclaves). Limitation (earlier notes + inference): the owner controls the hypervisor and can turn VBS off; VBS enclaves defend a trustworthy machine against malware, not against the owner, and cannot run a GPU workload.
- **Linux TPM attestation (Keylime, CNCF):** "a highly scalable remote boot attestation and
  runtime integrity measurement solution … hardware based cryptographic root of trust" (TPM
  2.0, IMA runtime integrity), with a revocation framework — [keylime.dev](https://keylime.dev/). Same owner-trust limit: the verifier learns boot/IMA state but the owner with root/physical access controls the box.
- **DRM-grade GPU/CPU protected media paths exist but are narrow.** PlayReady **SL3000**
  requires "a Trusted Execution Environment (TEE) of the processor"; key material and
  "decrypted compressed and uncompressed video samples are protected by leveraging hardware
  security" — but this is a closed DRM pipeline for video frames, not a programmable confidential
  compute surface for LLM/diffusion weights and activations — [Microsoft PlayReady security levels](https://learn.microsoft.com/en-us/playready/overview/security-level). NVIDIA consumer-GPU protected memory is used for this DRM path (HDCP/PlayReady video), not exposed to CUDA workloads.
- **GPU confidential computing is datacenter-only** (from earlier notes): only NVIDIA H100/
  H200/B200/B300 and RTX PRO 6000 Blackwell **Server** Edition, each paired with a TDX/SEV-SNP
  server CVM; no GeForce RTX, no consumer AMD Radeon, no Apple-silicon GPU offers attestable CC
  — [NVIDIA Confidential Containers supported platforms](https://docs.nvidia.com/datacenter/cloud-native/confidential-containers/latest/supported-platforms.html). Consumer GPUs also leak cross-process (LeftoverLocals, earlier notes).

### Inferences

- A Windows/Linux "Darkbloom" would attest boot/OS state via TPM/Pluton (strong analog of
  Apple attestation) and could hide a _CPU_ workload in a VBS enclave or a protected process —
  but inference runs on the **GPU**, and nothing on a consumer PC hides GPU VRAM from the owner.
  So the Windows/Linux story is **weaker** than the Mac story: the Mac at least runs inference
  inside one hardened, non-debuggable process in unified memory with no get-task-allow; a
  Windows box has the owner's hypervisor above everything and an open GPU below.
- Windows protected processes (PPL) and anti-tamper are the realistic analog of
  PT_DENY_ATTACH+Hardened Runtime, but they are the same arms race as anti-cheat (Q5) — the
  owner can disable VBS/HVCI/Secure Boot, and the game-anti-cheat experience shows these can be
  toggled off to run bypasses. Hence the "disable Windows security features" step in Denuvo
  hypervisor cracks and the IOMMU-off step in DMA cheats (Q5).

### Gaps

- No primary source confirming GeForce/Radeon lack a CUDA-accessible confidential memory mode
  (the absence is inferred from every NVIDIA CC list naming only datacenter/server SKUs).
- AMD consumer "Memory Guard" (full-memory encryption) status unverified (earlier-notes gap);
  it is whole-memory encryption, not an attestable per-workload TEE, and would not hide VRAM.

## Key Question 5: Proven analogs — code that resists its own machine's owner (DRM, anti-cheat, obfuscation)

### Takeaway

Every mature technology that makes code resist the machine's owner buys **time, not secrecy**.
Hardware-TEE DRM (PlayReady SL3000, Widevine L1, FairPlay) and kernel anti-cheat hold for
months-to-years and are maintained by **revocation** of broken devices/keys, not by being
unbreakable. Software-only DRM/obfuscation (Denuvo, VMProtect, white-box crypto, PlayReady
SL2000 software path) falls in hours-to-weeks. The lesson for prompt/weight confidentiality:
with the owner holding the hardware, a determined professional eventually gets in; the viable
posture is to make it expensive, detect/revoke compromised nodes fast, and keep the crown
jewels (sensitive prompts, private weights) off those nodes entirely.

### Cited Findings

- **Denuvo (2026):** most 2026 cracks are **hypervisor bypasses** (group MKDev, late 2025)
  that run below Windows and feed the DRM a valid signal, rather than removing it. Several 2026
  titles (Resident Evil Requiem, Crimson Desert, Life is Strange: Reunion) cracked on release
  day; Assassin's Creed Shadows held 11 months then fell. The hypervisor method requires
  **disabling Windows security features** ("gamers have to disable certain Windows security
  features") — [Korben](https://korben.info/en/denuvo-falls-in-hours-hypervisor-bypass.html); [Notebookcheck, 2026-10-09](https://www.notebookcheck.net/1419498.html). Irdeto's countermeasure in Star Wars: Galactic Racer (released 2026-10-06) "disables a CPU flag that allows targeted Denuvo games to boot" and kept the game uncracked for several days past launch — the goal is only to protect the launch-window sales period. A voices38 lawsuit disbanded one group; a slower file-patching method that avoids disabling Windows security continues.
- **PlayReady software path (SL2000) broken software-only (Gowdiak, 2024-04-23):** PMP
  vulnerabilities expose plaintext content keys; keys are stored XORed and "the plaintext value
  … can be obtained by … a simple XOR operation with a magic 128-bit key sequence," with just
  two such sequences across Windows 10/11 since 2022. "An attacker needs just the Windows OS and
  access (subscription)." ~9 months of research; downloaded HD movies from Canal+, got a Netflix
  content key — [SecurityWeek](https://www.securityweek.com/microsoft-drm-hacking-could-allow-movie-downloads-from-popular-streaming-services/).
- **PlayReady hardware path (SL3000) attacked via leaked device certificates:** a "Widevineleak"
  GitHub account published SL2000 and SL3000 certificate lists; the SL3000 leak is "particularly
  problematic because SL3000 is designed to protect the highest-quality content, including 4K
  and UHD." Microsoft issued a GitHub takedown of the SL3000 repo and two forks; original source
  unknown — [search summary of Red Hot Cyber / TorrentFreak](https://www.securityweek.com/microsoft-drm-hacking-could-allow-movie-downloads-from-popular-streaming-services/) (the Red Hot Cyber primary page returned HTTP 410/403). Response is revocation of the leaked certificates.
- **Widevine L1 / revocation mechanics:** license servers check the keybox public key on each
  request, so a device certificate "is revoked once it shows up in mass piracy"; research (e.g.
  the 2026 "Wideshears" work targeting Qualcomm's TEE to pull device keyboxes) continues, but no
  authoritative 2025–26 mass-revocation advisory was confirmed — [search summary, VideoHelp + racunalniske-novice](https://forum.videohelp.com/showthread.php?p=2790982) (the racunalniske-novice primary page returned HTTP 403). A 2022 academic Widevine reverse-engineering (arXiv 2204.09298) mapped the key chain and the authors surrendered extracted keys for revocation.
- **Kernel anti-cheat + DMA cheats (2025-26):** EA's Javelin (Battlefield 6) requires **HVCI/
  Memory Integrity, DMA Protection and VBS enabled in the OS**, and Secure Boot; commentators
  doubt TPM/Secure Boot alone stops professional cheat developers and point to **DMA hardware**
  (a programmable card disguised as an SSD, piping game memory to a second PC) as the common
  path — [PCGH](https://www.pcgameshardware.de/Battlefield-6-Spiel-75270/News/Secure-Boot-Anticheat-Zweifel-1478193/); [FACEIT Windows security FAQ](https://support.faceit.com/hc/en-us/articles/23117181142556). The **IOMMU** is the main countermeasure ("a firewall for your RAM … DMA-card cheats can't read game memory"); "We require VBS to support IOMMU reliably on Windows," and "nobody in the Anti-Cheat industry is enforcing it on all players currently" — [FACEIT](https://support.faceit.com/hc/en-us/articles/23117181142556).
- **Riot Vanguard pre-boot DMA update (2025-12-18):** some motherboards' firmware falsely
  reported "Pre-Boot DMA Protection" active while the IOMMU was not yet initialized — "This
  brief window is all a sophisticated hardware cheat needs." Without the fix the flaw "would have
  completely nullified all existing DMA detection and prevention tech currently on the market."
  Firmware CVEs: Asus CVE-2025-11901, Gigabyte CVE-2025-14302, MSI CVE-2025-14303, ASRock
  CVE-2025-14304 (CERT VU#382314). Vanguard enforces via VAN:Restriction at account/HWID level,
  checking Secure Boot/VBS/IOMMU/Pre-Boot DMA; Riot is "investigating rolling this requirement
  out to all players at the highest level of play" — [Riot Vanguard update](https://riotgames.com/en/news/vanguard-security-update-motherboard). May-2026 Vanguard update reportedly enforces IOMMU and blocks most SATA/NVMe DMA-cheat firmware (secondary).

### Inferences

- **Hardware-rooted DRM (SL3000/L1/FairPlay) is the right reference class for Darkbloom-style
  claims:** it resists the owner for a long time and is operationally maintained by
  **revocation**, not by being uncrackable. The practical implication for confidentiality: a
  determined professional with the hardware will eventually read a given node; the defense is to
  (a) raise cost, (b) detect anomalies and revoke that node fast, and (c) ensure any single
  broken node sees only a small, non-sensitive slice (target diffusion).
- **Software-only hiding falls fast** — Denuvo in hours, PlayReady-SW with a magic XOR, white-box
  crypto routinely extracted (earlier/standard results). Darkbloom's process hardening is better
  than pure software obfuscation because its _integrity_ is anchored in Apple hardware
  attestation and the attack must either patch-before-attach (racing a kernel syscall) or use a
  kernel 0-day — but the MIE bypass (Q3) shows kernel 0-days against even current hardware are
  real.
- **The anti-cheat arms race maps directly onto the GPU problem.** Anti-cheat's hardest unsolved
  adversary is a **DMA card reading memory from a second machine** — exactly the RDMA-over-
  Thunderbolt hole Darkbloom admits. The industry's answer (IOMMU + VBS, enforced via
  attestation, with the owner forced to enable them) is the same answer a Hearthscale design
  would need, and even the biggest studios haven't fully enforced it.
- **Timeframes for the report:** day-one to a few weeks for software DRM; months to ~1 year for
  strong hardware DRM/anti-cheat before a public break, then ongoing cat-and-mouse maintained by
  revocation. No analog achieves permanent secrecy against the owner.

### Gaps

- No single authoritative "Denuvo average crack time 2026" figure; sources disagree (hours for
  hypervisor bypass vs ~1 month for a true crack of the same title).
- FairPlay (Apple) break timeline not separately sourced here; treated as in the same
  hardware-DRM class as PlayReady SL3000 / Widevine L1.

## Key Question 6: Extra layers that reduce what one provider can see

### Takeaway

On top of (or instead of) per-node hardening, a set of **systemic** layers shrinks exposure
without trusting any single node: split a job across providers, choose providers randomly,
relay through an anonymizing hop (Apple PCC / OHTTP style), use short-lived per-job keys, strip
identity, and pad timing. None hides the _content_ of a fragment from the node that processes
it, but together they turn "a known provider sees your whole conversation" into "a random,
unlinkable provider sees one anonymous slice." This is the most honest, buildable confidentiality
gain for a consumer swarm in 2026.

### Cited Findings

- **Apple PCC "target diffusion":** requests encrypted only to a random subset of nodes, routed
  through a third-party **OHTTP** relay, carrying **RSA blind-signature** unlinkable credentials,
  so a compromised node is limited to "a small portion of incoming requests" — without hiding the
  content from that node (earlier notes, Apple Security blog). Darkbloom's whitepaper lists OHTTP
  (RFC 9458) + RSA blind signatures as **future work** to reach non-targetability — whitepaper
  §Future Work.
- **Darkbloom already strips caller identity fields** (`user`, `metadata`, `safety_identifier`,
  `prompt_cache_key`) before re-sealing to the provider, but warns "This does not provide
  anonymity: prompts … can still identify a person" — [encryption.md](https://github.com/Layr-Labs/d-inference/blob/master/docs/architecture/security/encryption.md).
- **Per-process/per-request short-lived keys:** Darkbloom generates a fresh X25519 keypair per
  provider process and a fresh NaCl box session key per request (earlier finding) — limits a key
  compromise to one process lifetime.
- **Splitting the model leaks the prompt** (not a confidentiality layer): transformer hidden
  states are injective/invertible (SipIt, arXiv 2510.15511) and a malicious layer-host recovers
  88.4% of prompt tokens on Llama-65B (arXiv 2503.09022) — so pipeline sharding across providers
  _increases_ exposure. Splitting the **task** (independent documents/frames) is the only form
  that helps, and each fragment is still fully readable by its node (earlier notes).
- **Verifiable-integrity layers** (TOPLOC activation hashes, LOGIC log-prob spot checks, Proof-
  of-Sampling, Gensyn Verde) catch model/quantization substitution cheaply but **require a second
  party to see the input**, so they add integrity, not confidentiality (earlier notes).

### Inferences

- The buildable confidentiality stack for a consumer swarm, strongest-to-weakest, is:
  1. **Minimization / rule-3 separation** — send only the inference request, never the agent's
     tools, files, credentials; pseudonymize identifiers locally where the task allows.
  2. **Unlinkability** — OHTTP-style relay through Hearthscale + per-job credentials + random
     provider choice, so no provider learns _who_ and no provider sees more than a random slice.
  3. **Node hardening + attestation** (Darkbloom-style) — raises the cost that the chosen node
     can read the slice it does get.
  4. **Integrity spot-checks + reputation + revocation** — detect and evict a cheating/compromised
     node fast (the DRM/anti-cheat lesson).
     None of these makes a sensitive prompt safe to send to a stranger; they make _non-sensitive_
     work safe-enough and _targeted_ attacks expensive.

### Gaps

- No quantitative study of pre-dispatch PII-redaction efficacy for LLM prompts was found
  (earlier-notes gap persists).

## Implications for Hearthscale: a concrete layered design for confidential community compute

### Takeaway

Confidential community compute on consumer devices is achievable as a **"very hard to crack,
not cryptographically secret"** promise, exactly as the founder frames it — and Darkbloom is the
working proof. Hearthscale already has the two hardest pieces: inference runs in the
`hearthd` Rust process on the local GPU, and the transport is iroh (end-to-end encrypted,
relays can't read it, paired+granted peers only). To match Darkbloom's posture, Hearthscale
would add, Mac first: (L0) own-device/own-org routing as the honest-strong default; (L1) OS
hardening of `hearthd`; (L2) Apple **App Attest** code+posture attestation gating who may
receive community work; (L3) systemic layers (relay unlinkability, random provider choice,
minimization, per-job keys); (L4) integrity spot-checks + reputation + fast revocation. Windows
is a deliberately weaker tier because no consumer GPU hides VRAM from the owner. The critical
product rule: **route genuinely confidential work only to L0 or to vetted datacenter CC
capacity; the community swarm carries non-confidential or integrity-only work, labelled as
such.** This stays inside decided rule 3 (inference and action separate) and needs a human
decision on whether to ship a hardened/attested `hearthd` build (touches rule 4 and rule 11).

### Proposed layered design, with honest break-ratings

Break-rating key — who can defeat the layer and roughly how hard:

- **Casual owner:** a curious non-technical device owner using built-in tools.
- **Skilled hobbyist:** a competent developer/reverse-engineer with public tools, days of effort.
- **Professional:** a funded specialist with custom hardware (DMA/RDMA card, bus interposer) or
  kernel-0-day capability.

**L0 — Own-device / own-org routing (the honest default).**

- What: a conversation's work runs only on the person's own paired devices, or an organisation's
  own devices, over iroh. This is Hearthscale's existing posture (`/control/*` + `/v1/*` serve
  authenticated loopback and granted iroh peers only; iroh relays can't read traffic) and mirrors
  Darkbloom `--local`, QVAC, exo.
- Break-rating: confidential against everyone except someone with malware/physical access to the
  person's _own_ machine (ordinary endpoint security, not a community-compute problem).
- Effort: low — already built.

**L1 — `hearthd` process hardening (Mac first).**

- What: port Darkbloom's process controls to the Rust `hearthd` serving community work: run
  inference in-process (no debuggable subprocess exposing a loopback port — note today's
  server-shape runtime runs a loopback router child; a community-serving mode would need an
  in-process or non-inspectable engine), `PT_DENY_ATTACH` at startup, Hardened Runtime without
  `get-task-allow`, disable core dumps, scrub DYLD/malloc env vars, refuse to serve if SIP is off,
  and actually zero prompt/KV buffers (Darkbloom defined but didn't call its wipe — Hearthscale
  should call it, though GPU/Metal buffers remain a known gap).
- Break-rating: **casual owner — very hard** (needs Recovery reboot to disable SIP, which kills
  the process); **skilled hobbyist — hard but feasible** (patch the signed binary before attach,
  or read un-wiped GPU VRAM between requests, or a public SIP-bypass); **professional — defeated**
  (RDMA-over-Thunderbolt-5 DMA, bus work, or a kernel 0-day like the 2026 MIE bypass).
- Effort: high (new hardened Mac build path; touches rule 11 "app code runs in V8 isolates" and
  rule 4 "runtimes ship in engine-set.json" — a hardened serving binary is a human decision).

**L2 — Apple App Attest code + posture attestation (the real differentiator).**

- What: before Hearthscale routes community work to a Mac, require an App Attest assertion (macOS
  27, Developer-ID signed `hearthd`/Server app, opt-in entitlement) proving the genuine blessed
  binary is running with SIP on and Full Security boot; re-challenge on an interval; expose the
  posture + per-response SE signature to the requester so they can verify before sending. This is
  Darkbloom's model minus the MDM/MDA dependency, and avoids needing Apple Business Manager.
- Break-rating: **casual owner — very hard**; **skilled hobbyist — very hard** (forging an
  Apple-signed assertion or the SE key is impractical; the weak point is that attestation proves
  _code identity + boot posture_, not that the owner can't read the process — so a hobbyist who
  wins at L1 is not stopped by L2); **professional — the attestation itself holds, but the
  underlying read still succeeds via L1/L3 weaknesses.**
- Effort: medium-high; depends on the unresolved question of whether a non-Apple Developer-ID Mac
  app can complete App Attest on shipping macOS 27 (see Q3 gap) — must be verified before
  committing.

**L3 — Systemic unlinkability + minimization (works on any OS, highest confidentiality/effort
ratio).**

- What: (a) minimization — send only the inference request, never the agent's tools/files/creds
  (decided rule 3 already enforces this; the _results_ of tool calls still enter the prompt, so a
  per-request "this will be sent to a community provider" consent + content label is needed); (b)
  pseudonymize identifiers locally; (c) relay community jobs through a Hearthscale OHTTP-style hop
  so the provider never learns the requester; (d) random provider choice + per-job short-lived
  keys so no provider sees more than a random, unlinkable slice.
- Break-rating: a provider still reads the _content_ of its slice (not defeated), but no provider
  learns _who_ or accumulates a _profile_ — strong against **targeted** attack by casual/hobbyist/
  professional alike; weak against a provider who simply wants to read whatever random slice it
  gets.
- Effort: medium (relay + routing policy; iroh gives the encrypted transport already).

**L4 — Integrity, reputation, revocation (the DRM/anti-cheat lesson).**

- What: TOPLOC/LOGIC-style spot re-checks on sampled jobs (text), redundancy/honeypots for
  media; identified providers with held earnings as the slashable stake; fast eviction on failed
  attestation challenge or anomaly (Darkbloom drops a provider on the next 5-minute challenge;
  DRM revokes a leaked cert). This doesn't add confidentiality but makes a broken/cheating node
  cheap to detect and remove, which is how every hardware-DRM system actually survives.
- Break-rating: raises cost and limits blast radius; a professional who stays quiet still reads
  their slices until caught.
- Effort: medium (spot-check infra + reputation ledger; aligns with earlier-notes PoSP design).

**Windows / Linux tier (deliberately weaker).**

- What: TPM 2.0 / Pluton measured-boot attestation (analog of L2) proving Secure Boot, HVCI, VBS,
  IOMMU, BitLocker, code-integrity; protected-process / VBS-enclave hardening for CPU-side pieces.
  But inference runs on the GPU and **no consumer GPU hides VRAM from the owner**, and the owner
  can disable VBS/HVCI/Secure Boot (as Denuvo/anti-cheat bypasses require). So Windows/Linux
  community nodes get L3+L4 (unlinkability, integrity, reputation) and attestation of boot state,
  but not an L1/L2-equivalent that resists the owner reading GPU memory.
- Break-rating: **casual owner — hard** (needs to disable OS security + read VRAM); **skilled
  hobbyist — feasible** (consumer GPU VRAM is readable with the owner's tools); **professional —
  easy relative to Mac.**

### Honest promise matrix for the product UI

- **Own devices / own org (L0):** "Your work only runs on machines you/your org control; traffic
  between them is end-to-end encrypted and Hearthscale never sees it." (True, strong.)
- **Vetted datacenter CC GPUs (external option):** "Processed inside a hardware-isolated, attested
  environment; the provider's OS and staff can't read it without a physical hardware attack, and
  your device checks this first." (True, strong, with the TEE.fail/DDRop physical caveat from
  earlier notes.)
- **Community Macs with L1–L4:** "Run on a stranger's Mac that proves (via Apple) it's running
  our unmodified software with its security on; the owner has no ordinary way to read your work,
  and no single provider learns who you are. This is very hard, not impossible, to defeat — use it
  for work you'd accept a stranger might see." (Matches Darkbloom's honest framing and the
  founder's "at least very hard to crack.")
- **Community Windows/Linux:** "Integrity-checked and unlinkable, but the provider could read the
  work — for non-sensitive public-data tasks only." (The GPU gap makes a stronger claim false.)

### What this means for the founder's requirement

- The requirement "providers cannot see the inference or what the agent does" is **fully met** at
  L0 and at vetted datacenter CC. On **community consumer devices** it is met only in the
  Darkbloom sense: against a casual/scripted owner with high confidence, against a skilled
  hobbyist with meaningful but breakable cost, and **not** against a determined professional with
  DMA hardware or a kernel 0-day. The design above is the strongest practical build; the product
  rule that keeps the promise honest is to **route confidential work to L0 or datacenter CC, and
  limit the consumer swarm to non-confidential or integrity-only work with explicit per-send
  consent and a content label** (never a silent local→community fallback).
- Watch-items that would upgrade the community tier later (none shipping on 2026-10-20):
  CC-capable consumer/workstation GPUs; Apple shipping a programmable confidential-compute surface
  beyond PCC; Hypervisor.framework Stage-2 isolation enforced against RDMA (Darkbloom validated
  but never shipped it); memory encryption with integrity+freshness on any consumer part.

### Gaps

- Whether a non-Eigen Developer-ID Mac app can complete App Attest on shipping macOS 27 is the
  single biggest open technical question for the Mac tier (Q3 gap).
- How Hearthscale would ship a hardened/attested serving binary alongside `engine-set.json`
  runtimes (which today are third-party llama.cpp/sd.cpp builds, not Hearthscale-signed) is an
  open product decision touching rules 4 and 11 — a human decision, not resolved here.
- Darkbloom's coordinator (`darkbloom-platform`) internals are private; the exact strength of its
  verifier and whether consumers can verify the SEV-SNP coordinator attestation were not confirmed
  first-hand.
