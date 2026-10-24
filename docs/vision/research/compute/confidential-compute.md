# Confidential AI inference and agent work on hardware owned by untrusted third parties (state as of 2026-10-20)

Research note on scope and method: about 45 tool calls. The shared web-search budget ran out partway through, so the later findings come from direct fetches of primary sources (arXiv, vendor docs) whose URLs were already known. These areas could not be searched and are marked as gaps: the shipping status of Arm CCA silicon, AMD Instinct confidential computing, Atoma Network, and the Cachemir FHE preprint. Dates are given wherever a source is older than 2026.

## 1. CPU TEEs: which exist on consumer PCs and Macs, and which only on servers?

### Takeaway

Every CPU TEE that can protect a whole VM or workload from the machine's own operator is a server feature: Intel TDX (Xeon), AMD SEV-SNP (EPYC), and Arm CCA (specified, with shipping status unconfirmed). Intel removed SGX from client CPUs from the 11th generation on. Apple's Secure Enclave runs only Apple's sepOS and is a key manager, not a place for third-party compute. Windows VBS enclaves exist on consumer Windows 11, but they are software-based (hypervisor) enclaves, CPU-only, and under the control of whoever owns the machine. **A consumer PC or Mac offers no attestable TEE that can hide an AI workload from its owner.**

### Cited Findings

- Intel's knowledge base says "Intel SGX support was deprecated from 11th Gen Intel Core processors and newer". As a consequence, Ultra HD Blu-ray, which required SGX, cannot be played on those systems (article last reviewed 2022-04-07) — [Intel support article via search summary](https://www.intel.com/content/www/us/en/support/articles/000089271.html); [ghacks, 2022](https://www.ghacks.net/2022/01/14/intels-dropping-of-sgx-prevents-ultra-hd-blu-ray-playback-on-pcs/)
- A 2026 report says that "Intel Client SGX" uses a hardware integrity tree and "Intel has since retired it". The remaining SGX is "Scalable SGX" on Xeon — [The Hacker News, Sep 2026](https://thehackernews.com/2026/09/new-ddrop-attack-breaks-intel-tdx-and.html)
- TEE.fail lists the affected TDX hardware as "Intel Scalable Xeon CPUs from 4th generation onward (all current TDX-capable CPUs)", and the affected SEV-SNP hardware as AMD EPYC Zen 4 and Zen 5. These are server parts only — [tee.fail](https://tee.fail/)
- Intel's TDX overview names its availability only on clouds (Alibaba Cloud, Intel Developer Cloud, Azure, Google Cloud). It describes memory as "opaque to cloud service providers (CSP) or operators" — [Intel TDX overview](https://www.intel.com/content/www/us/en/developer/tools/trust-domain-extensions/overview.html)
- NVIDIA's confidential-container support matrix lists only server host CPUs: AMD Genoa/Milan (SEV-SNP) and Intel Emerald Rapids/Granite Rapids (TDX) — [NVIDIA Confidential Containers supported platforms](https://docs.nvidia.com/datacenter/cloud-native/confidential-containers/latest/supported-platforms.html)
- Arm CCA "Realms are trusted execution environments" built on Armv9-A with the Realm Management Extension (RME). The host hypervisor still decides which Realm runs and what memory it gets. Arm's page names no shipping processor — [Arm CCA](https://www.arm.com/architecture/security-features/arm-confidential-compute-architecture). RME is an optional feature from Armv9.2 (2021-era sources) — [WikiChip Fuse](https://fuse.wikichip.org/?p=5699)
- DDRop researchers say Arm CCA "was not tested" and "may be affected" — [The Hacker News, Sep 2026](https://thehackernews.com/2026/09/new-ddrop-attack-breaks-intel-tdx-and.html)
- Apple Secure Enclave: the Secure Enclave Processor "runs an Apple-customized version of the L4 microkernel", and the Boot ROM checks that the sepOS image is "authorized to run on the device". Its Memory Protection Engine adds encryption, authentication tags, and (from A11/S4 on) anti-replay values protected by "an integrity tree rooted in dedicated SRAM". It is present on "All Mac computers with Apple silicon" and on T2 Intel Macs. It is used for keys and biometrics — [Apple Platform Security: Secure Enclave](https://support.apple.com/guide/security/secure-enclave-sec59b0b31ff/web)
- Windows VBS enclaves are "a software-based trusted execution environment inside the address space of a host application". They require VBS/HVCI and Windows 11 build 26100.2314+ or Server 2025, and a Trusted Signing account to develop — [Microsoft Learn: VBS enclaves](https://learn.microsoft.com/en-us/windows/win32/trusted-execution/vbs-enclaves)

### Inferences

- Of the consumer platforms, only Apple silicon has strong memory integrity and anti-replay, and only inside the Secure Enclave, which third parties cannot program. Apple uses the same kind of silicon in Private Cloud Compute, but only for Apple's own signed code (see section 4).
- The machine's owner controls the hypervisor that a VBS enclave relies on, can turn off VBS, and can attack the hardware. VBS enclaves defend against malware on a machine whose owner is trustworthy, not against the owner. They also cannot reach a GPU.
- Laptops and phones often use soldered LPDDR, while the physical attacks in section 3 target DIMMs. That does not make an untrusted consumer's machine a TEE: none of these platforms offers attestable, operator-proof isolation of an arbitrary workload.

### Gaps

- Whether any Arm CCA/RME silicon had shipped in servers, phones or PCs by October 2026 could not be confirmed. Arm's page names no implementer, and the search budget ran out.
- AMD's consumer Ryzen PRO "Memory Guard" (whole-memory encryption) was not verified. AMD's SEV page returned HTTP 503. Memory Guard is a full-memory encryption feature, not an attestable TEE, but no source was retrieved to confirm this.

## 2. GPU confidential computing: requirements, and is there any consumer GPU, Apple silicon or AMD Instinct support?

### Takeaway

GPU confidential computing exists only on NVIDIA datacenter parts: Hopper H100/H200, Blackwell B200/B300, the RTX PRO 6000 Blackwell **Server** Edition, and the newer Rubin. Each must be paired with a server CVM (TDX or SEV-SNP). No GeForce RTX card, no Apple silicon GPU, and (as far as was found) no shipping AMD Instinct part offers attestable GPU confidential computing. The measured overhead ranges from about 0–5% (2024 vendor-affiliated study) to 11–28% (independent May 2026 study on TDX).

### Cited Findings

- Supported GPUs for NVIDIA Confidential Containers: single-GPU passthrough on H100, H200, B200, HGX B300 and "RTX Pro 6000 BSE"; multi-GPU on B200 and HGX B300; Protected PCIe (PPCIe) multi-GPU on H100/H200. Requirements: Ubuntu 25.10/26.04 host, kernel 6.17+, guest driver 595.58.03, Kata Containers 4.0.0, Trustee v0.21.0 for attestation. "All GPUs on a host must be configured for Confidential Computing and assigned to one Confidential Container VM" — [NVIDIA CoCo supported platforms](https://docs.nvidia.com/datacenter/cloud-native/confidential-containers/latest/supported-platforms.html)
- NVIDIA marketing: CC "preserves the confidentiality and integrity of AI models deployed on Rubin, Blackwell, and Hopper GPUs" at "up to 98% of the performance of unsecured deployments". Vera Rubin NVL72 gives "a unified security domain spanning 72 NVIDIA Rubin GPUs, 36 NVIDIA Vera CPUs" — [NVIDIA Confidential Computing](https://www.nvidia.com/en-us/data-center/solutions/confidential-computing/)
- NVIDIA calls the RTX PRO 6000 Blackwell Server Edition "the first universal GPU to enable secure AI with NVIDIA Confidential Computing" — [NVIDIA blog](https://blogs.nvidia.com/blog/rtx-pro-6000-blackwell-server-edition). One secondary source ties the confidential computing support to the server edition's surrounding hardware, not to the GB202 silicon it shares with the Workstation Edition — [Flopper](https://flopper.io/gpu/nvidia-rtx-pro-6000-blackwell-server-edition)
- H100 design (Aug 2023, early access): the driver in the CPU TEE moves data "through an encrypted bounce buffer". Command buffers and kernels are encrypted and signed before crossing PCIe. "The on-package HBM memory is considered secure against everyday physical attack tools and is not encrypted." CC-On disables all performance counters. Attestation uses a device certificate with a device-unique ECC-384 key, OCSP revocation, and the NVIDIA Remote Attestation Service (NRAS); local verification is possible. GPU compute and HBM bandwidth are at par, but CPU–GPU bandwidth is limited to "roughly 4 GBytes/sec" by CPU encryption. CC mode is set by the hypervisor in-band or by the BMC out-of-band — [NVIDIA developer blog, 2023](https://developer.nvidia.com/blog/confidential-computing-on-h100-gpus-for-secure-and-trustworthy-ai/)
- Overhead, independent study (May 2026), H100 80GB under Intel TDX with Mistral-7B and Qwen3-30B-A3B: TTFT +21.8% and +27.8%; global token throughput −17.7% and −21.1%; closed-loop gaps 11.5–20.2%. The larger model saturates earlier — [arXiv 2607.19353](https://arxiv.org/abs/2607.19353)
- Overhead, Phala-affiliated study (Sep 2024): "for the majority of typical LLM queries, the overhead remains below 5%", with the cost mostly in CPU–GPU transfer — [arXiv 2409.03992](https://arxiv.org/html/2409.03992v1). Phala's marketing claims "up to 99% efficiency" — [Phala docs](https://docs.phala.com/phala-cloud/confidential-ai/benchmark). These conflict with the 2026 TDX numbers above.
- Azure confidential GPU: NCCadsH100v5 (AMD 4th Gen EPYC SEV-SNP + H100), Ubuntu 22.04 guest, no resizing. The page lists no Blackwell confidential SKU (page updated 2026-02-02) — [Microsoft Learn](https://learn.microsoft.com/en-us/azure/confidential-computing/gpu-options)
- One GPU cloud says confidential computing mode on its GPUs "is available only through reserved commitments", because it has to be enabled at BIOS/VBIOS level with the datacenter partner — [Spheron blog](https://www.spheron.network/blog/confidential-gpu-computing-nvidia-tee-encrypted-vram/)
- Consumer GPUs leak between processes. LeftoverLocals (CVE-2023-4969, Jan 2024) let a co-resident process read about 5.5 MB per GPU invocation on an AMD Radeon RX 7900 XT, estimated at about 181 MB per query for a 7B llama.cpp model. It reconstructed another process's LLM responses on Apple, AMD and Qualcomm GPUs; NVIDIA was not affected. The Apple M2 still appeared vulnerable at disclosure, while A17/M3 had fixes — [Trail of Bits, 2024](https://blog.trailofbits.com/2024/01/16/leftoverlocals-listening-to-llm-responses-through-leaked-gpu-local-memory/)

### Inferences

- A GeForce RTX card on a consumer motherboard has none of the pieces: no CC-On firmware mode, no SPDM-attested device identity, and no CPU CVM to anchor it. Its owner can read VRAM, host memory and PCIe traffic. Even within one machine, consumer GPUs have a history of cross-process leaks (LeftoverLocals).
- On-package HBM is the reason NVIDIA datacenter GPUs resist bus interposers (see DDRop below). A consumer card's GDDR sits on the board, which is a different exposure, though no attack on it was searched for.
- For video generation, which needs large GPUs, a confidential deployment means renting H100/H200/B200/B300 or RTX PRO 6000 Server Edition capacity in a CVM-capable server. It cannot run on a community member's gaming PC.

### Gaps

- AMD Instinct (MI300/MI350) confidential computing status could not be confirmed (search budget exhausted). No source found states that a shipping Instinct part offers attestable GPU confidential computing.
- No NVIDIA primary statement that GeForce lacks CC was retrieved. The absence comes from every NVIDIA support list naming only datacenter or server-edition SKUs.
- Apple silicon GPU: no source describes third-party-attestable GPU isolation. Apple's PCC uses Apple silicon only under Apple's own signed stack (section 4).

## 3. How robust are TEEs against the machine's owner? (Physical attacks 2024–2026)

### Takeaway

Against an operator with physical access, server CPU TEEs are broken in practice, and Intel and AMD say physical attacks are outside their threat models. The DDR4 attacks (Battering RAM <$50, WireTap $500–1,000; Sep/Oct 2025) were followed by TEE.fail on DDR5 (<$1,000; Oct 2025, IEEE S&P '26), which extracted Intel's attestation key and forged TDX quotes rated "UpToDate". DDRop (Sep 2026, ACM CCS '26, about $159 in parts) actively breaks TDX integrity, including attestation forgery. NVIDIA GPU memory is out of an interposer's reach, but GPU attestation is anchored in the CPU CVM and was not bound to it, so a forged CPU quote undermines the GPU's guarantees too. **TEEs protect against a remote or software-level operator, not against someone who holds the hardware.**

### Cited Findings

- TEE.fail: a DDR5 bus interposer for under $1,000 that fits in a briefcase. It exploits deterministic AES-XTS memory encryption. Affected: SGX, TDX (whose attestation "depends on SGX"), and SEV-SNP with Ciphertext Hiding, which "only prevents the software view of encrypted memory". It extracted Intel's Provisioning Certification Key from one signing operation and forged a TDX quote with fake measurements that passed DCAP at "UpToDate". It extracted ECDSA keys from constant-time OpenSSL inside an SEV-SNP VM. NVIDIA attestation reports were "borrowed" from GPUs the researchers did not own, because "Nvidia attestations are not bound to a specific CVM or CPU". Impact on dstack (Phala): a provider could run a plain VM with forged attestation. Secret Network: the consensus seed was extracted. Intel and AMD consider interposers out of scope, with no firmware fix. Advice: trust only servers in physically secure locations. "As far as we know, this has not been exploited in the wild" — [tee.fail](https://tee.fail/)
- Battering RAM (KU Leuven/Birmingham): an interposer under $50 that replays and aliases encrypted memory on DDR4. On SEV-SNP it replays outdated attestation reports. WireTap (Georgia Tech/Purdue): $500–1,000, passively decrypts SGX and extracts the Quoting Enclave key. Sources disagree on whether DDR5/TDX is affected — [TechSpot](https://www.techspot.com/news/109712-trusted-enclaves-intel-amd-shown-vulnerable-physical-attacks.html); [Kaspersky](https://www.kaspersky.com/blog/wiretap-battering-ram-tee-attacks/54598/); [TechRadar](https://www.techradar.com/pro/security/battering-down-the-doors-usd50-hacking-kit-is-enough-to-break-intel-and-amds-toughest-chip-defenses)
- DDRop (disclosed 2026-09-14; KU Leuven, ETH Zurich, Durham, Google; ACM CCS 2026). It is an active DDR5 interposer, about $159 in parts and fitted "in minutes", that silently drops writes so the CPU reads stale but valid ciphertext. Memory encryption has no freshness. On TDX it read a victim VM's memory, switched it to debug mode, and overwrote the launch measurement so an attacker VM passes remote attestation. Memory read and debug were shown under the default logical-integrity mode; attestation forgery is expected to work even with cryptographic integrity, but this is unverified. SEV-SNP impact is narrower (page copying). Client SGX is not affected because of its integrity tree. NVIDIA CC GPUs are "out of reach" because their memory is in-package. Intel: out of scope, no CVE, "out of scope, but not out of mind". AMD: "outside the scope of the published threat model for SEV / SNP". A full fix needs new memory-encryption hardware with integrity and freshness — [The Hacker News](https://thehackernews.com/2026/09/new-ddrop-attack-breaks-intel-tdx-and.html); [Cybersecurity News](https://cybersecuritynews.com/new-ddrop-attack/)
- Secret Network, after WireTap, "limited network participation to trusted operators". BuilderNet "remains permissioned" — [tee.fail](https://tee.fail/)

### Inferences

- A community member who runs a TEE-capable server at home is exactly the adversary these attacks model: someone with physical access and root. Even on server hardware, the confidentiality promise in that setting rests on that person not spending $159–$1,000 and some engineering effort.
- In datacenters, the residual risk becomes a question of physical-security vetting (staff, supply chain, legal seizure). This is why every serious deployment found (Secret Network, BuilderNet, Apple PCC, Google) relies on permissioned or vetted operators on top of TEEs.
- A verifier should bind the GPU's attestation to the specific CVM's attestation. TEE.fail shows NVIDIA reports could be relayed from other machines.

### Gaps

- No public NVIDIA advisory on GPU-attestation binding after TEE.fail was retrieved.
- Whether Intel's cryptographic-integrity mode is enabled on major clouds' TDX instances was not found.

## 4. Production confidential AI services, and how a client verifies them

### Takeaway

Production confidential inference exists in two forms. **First-party vertically integrated systems** (Apple PCC since 2024, Google Private AI Compute since Nov 2025) rely on the vendor's own hardware, signed code, transparency logs and operational controls. **TEE-based services on NVIDIA CC GPUs** (Tinfoil, Phala/NEAR AI, Azure NCCadsH100v5) let a client check a CPU+GPU attestation, bound to a TLS key and to a public measurement, before sending data. Every one of them runs in vetted datacenters, not on volunteers' machines. Anthropic has published a design sketch (Jun 2025) and in Oct 2026 made an acquihire from Opaque Systems, but no production confidential Claude was found.

### Cited Findings

- **Apple PCC.** Its requirements are stateless computation, enforceable guarantees, no privileged runtime access ("intentionally did not include remote shell or interactive debugging mechanisms"), non-targetability, and verifiable transparency. It runs on custom Apple silicon servers with Secure Enclave and Secure Boot; only Apple-signed code in a trust cache runs, and the Secure Enclave "randomizes the data volume's encryption keys on every reboot". Devices send data only to nodes that "can cryptographically attest" to software listed in an "append-only and cryptographically tamper-proof transparency log". Requests go through a third-party OHTTP relay and carry RSA blind-signature credentials, and each request is encrypted to a small subset of nodes. Physical attackers are in the threat model: a hardware attack at scale would be "prohibitively expensive and likely to be discovered", and target diffusion limits a compromised node to "a small portion of incoming requests" — [Apple Security Research blog, 2024](https://security.apple.com/blog/private-cloud-compute/)
- PCC Virtual Research Environment: runs on Apple silicon Macs with ≥16 GB on macOS 15.1, and inspects releases, transparency-log consistency, and a virtual SEP. The CloudAttestation library and bounties of $50k–$1M are offered — [SecurityWeek](https://www.securityweek.com/apple-opens-private-cloud-compute-for-public-security-inspection/); [CyberInsider](https://cyberinsider.com/apple-invites-scrutiny-of-ai-service-with-million-dollar-bounties/). A third-party tool, pcc-verify, checks exported attestation bundles against the live log — [dev.to](https://dev.to/nagayu/i-verified-apples-private-cloud-compute-from-my-own-device-export-2hm3)
- **Google Private AI Compute** (2025-11-11): Gemini on TPUs with Titanium Intelligence Enclaves. "Remote attestation and encryption are used to connect your device", and data is "accessible only to you and no one else, not even Google". First uses were Pixel 10 Magic Cue and Recorder — [Google blog](https://blog.google/technology/ai/google-private-ai-compute/). Secondary reports describe Noise connections with bidirectional attestation and an AMD-based TEE for CPU workloads, with TPUs "comparable to a typical TEE" via TIE, plus an external audit of the design. Only one outlet mentions the AMD TEE — [SDxCentral](https://www.sdxcentral.com/news/google-asserts-privacy-cred-with-ai-cloud-fort-knox/); [The Hacker News](https://thehackernews.com/2025/11/google-launches-private-ai-compute.html)
- **Tinfoil** client verification: (1) fetch the attestation document; (2) verify the chain to AMD's root (KDS); (3) the enclave's boot checks each NVIDIA GPU with `nvattest` and aborts if a check fails, so the client "transitively" verifies the GPU; (4) verify a Sigstore bundle that ties measurements to public source code; (5) check that the TLS key matches the attested key, otherwise "no data is sent"; (6) weights are checked with dm-verity against commitments. The proxies are untrusted ("can withhold material but cannot forge it"). The docs do not discuss physical attacks or whether datacenter operators are trusted — [Tinfoil attestation architecture](https://docs.tinfoil.sh/verification/attestation-architecture). Containers support up to 8 H200 or B200 GPUs — [Tinfoil blog, Mar 2026](https://tinfoil.sh/blog/2026-03-10-tinfoil-containers). Pricing: Tinfoil Chat $20/month; API pay-as-you-go per model; GPUs hourly with a monthly commitment — [Tinfoil pricing](https://tinfoil.sh/pricing)
- **Phala / NEAR AI**: Intel TDX + NVIDIA H100/H200 CC with open-source dstack and private-ml-sdk, an OpenAI-compatible API, and an attestation with each response — [Phala docs](https://docs.phala.network/overview/phala-network/gpu-tee). NEAR AI (Jan 2025): a TEE "guarantees the code and data running through it are not accessible to the operator of the machine". It also says "today's most popular decentralized AI platforms are not providing any privacy or security guarantees" — [NEAR AI blog](https://near.ai/blog/building-next-gen-near-ai-infrastructure-with-tees). Phala's GPU TEE starts "from $4.40/hour" — [Phala pricing](https://phala.com/pricing). TEE.fail showed a malicious provider could forge dstack attestation — [tee.fail](https://tee.fail/)
- **Azure**: NCCadsH100v5 (SEV-SNP + H100) — [Microsoft Learn](https://learn.microsoft.com/en-us/azure/confidential-computing/gpu-options)
- **Confidential Containers**: NVIDIA's CoCo stack (Kata 4.0.0, Trustee attestation, genpolicy agent policies) is the Kubernetes path — [NVIDIA CoCo](https://docs.nvidia.com/datacenter/cloud-native/confidential-containers/latest/supported-platforms.html)
- **Secret Network**: its SGX consensus seed was extracted by TEE.fail, and it restricted participation to trusted operators — [tee.fail](https://tee.fail/)
- **Anthropic**: "Confidential Inference via Trusted Virtual Machines" (2025-06-18, with Pattern Labs). A trusted loader in an isolated VM accepts only CI-signed code, and a keyserver releases keys after TPM-based attestation. Weights can be encrypted until the loader. "Not all accelerators fully support confidential computing", so Anthropic "will rely on compute providers for physical and hypervisor security". The page calls itself "just a sketch of our research" and says it is "too soon to forecast" products — [Anthropic](https://www.anthropic.com/research/confidential-inference-trusted-vms). Oct 2026: an acquihire from Opaque Systems is reported — [The New Stack, 2026-10-15](https://thenewstack.io/anthropic-opaque-confidential-computing/); a licensing and CEO hire is reported by secondary analysis — [explainx.ai](https://explainx.ai/blog/anthropic-opaque-confidential-ai-license-acquihire-300m-valuation-2026)

### Inferences

- The verification pattern every serious service converges on is: hardware quote (CPU + GPU, bound together) → measurement of an open, reproducible image → public transparency log → TLS key bound into the quote → keys or data released only after all of this checks out. Hearthscale would need every piece of this to make a TEE claim.
- PCC's extra layers (OHTTP relay, blind credentials, encrypting each request to a random subset of nodes) defend against a _targeted_ physical attacker. They are the best available answer to the physical attacks in section 3, and they depend on a fleet run by one accountable operator.

### Gaps

- Atoma Network: the docs returned HTTP 503 and could not be searched.
- OpenAI's confidential-inference work: the page "Reimagining secure infrastructure for advanced AI" returned HTTP 403, so it is not covered.
- No primary source was retrieved for the Google Private AI Compute technical brief.
- Azure per-hour confidential GPU prices were not retrieved.

## 5. Cryptographic alternatives: FHE, MPC, split inference — practical or not?

### Takeaway

They are not practical for interactive LLMs or video generation as of 2026. Fully encrypted (FHE) LLM decoding costs tens of seconds to minutes per token for an 8B model, and even BERT-Base prefill takes 225–602 s. MPC needs 5–13 minutes per token for LLaMA-7B, with non-colluding parties that a swarm cannot guarantee. Practical-speed "encrypted LLM" claims cover only partial encryption. A 2026 survey concludes that TEEs are the option that enables large-scale confidential inference today.

### Cited Findings

- FHE: GPU systems take about 284–602 s to run BERT-Base under HE; the best CPU result is 225 s, amortized with batching — [EDBT 2026 paper](https://openproceedings.org/2026/conf/edbt/paper-T1.pdf)
- FHE: Cachemir (Feb 2026 preprint, reported second-hand) does Llama-3-8B decoding at under 100 s per token on GPU — [securing.ai](https://securing.ai/homomorphic-encryption-ml/) (the original preprint was not verified)
- FHE "Llama 3" (Apr 2026) reports about 80 tok/s, but it encrypts only selected layers — [arXiv 2604.12168](https://arxiv.org/abs/2604.12168)
- Zama's production focus is on-chain confidential tokens (mainnet since 2025-12-31). Concrete ML targets small models. No Zama LLM tokens/s benchmark was found. Well-known "encrypted LLM" latency figures are argued to be MPC, not FHE — [Wavect, 2026](https://wavect.io/blog/fully-homomorphic-encryption-practical-2026/) (a practitioner opinion)
- MPC: PUMA (3-party) runs LLaMA-7B in "less than 5 minutes to generate one word given 8 token prompts" — [IACR 2023/1678](https://eprint.iacr.org/2023/1678). BumbleBee (2-party, NDSS 2025) takes about 8 minutes per token on CPUs; PUMA's authors put BumbleBee at more than 13 minutes (unreconciled) — [NDSS](https://ndss-symposium.org/ndss-paper/bumblebee-secure-two-party-inference-framework-for-large-transformers)
- A survey (IACR ePrint 2026/105, Jan 2026): TEE-based solutions enable large-scale confidential inference today; crypto-augmented designs cost more compute; FHE is a "principled long-term endpoint" — [IACR 2026/105](https://eprint.iacr.org/2026/105)
- ISPASS 2026 system-level comparison of MPC and FHE: earlier evaluations reported only online latency at one batch size, and hardware and network trends will shift the trade-offs (no numbers in the abstract) — [arXiv 2604.00169](https://arxiv.org/abs/2604.00169)

### Inferences

- An interactive agent turn of hundreds of tokens would take hours to days under FHE or MPC on an 8B model, and frontier-size models or video diffusion are further out of reach. MPC also needs several parties that do not collude, which a pay-for-compute marketplace cannot assure (Sybil identities are cheap).
- Split inference (keeping the first and last layers local) is covered in section 6: the intermediate activations it sends out are invertible.

### Gaps

- No verified 2026 end-to-end FHE tokens/s figure for any LLM ≥7B from a primary source.

## 6. Leakage when a model is sharded across nodes (pipeline parallelism, split inference, embeddings)

### Takeaway

Sharding gives no confidentiality. Hidden states of transformer LMs are provably injective, and an algorithm (SipIt, Oct 2025) recovers the exact input from them. A practical attack against collaborative inference recovers 88.4% of prompt tokens from activations on Llama-65B. Text embeddings can be inverted (92% of 32-token inputs exactly). Every node that holds a middle shard of the model therefore effectively holds the prompt, and the last shard sees the output.

### Cited Findings

- "Language Models are Injective and Hence Invertible" (Oct 2025; v4 Mar 2026): billions of collision tests on six models found no collisions. SipIt "provably and efficiently reconstructs the exact input text from hidden activations" — [arXiv 2510.15511](https://arxiv.org/abs/2510.15511)
- Prompt Inversion Attack against collaborative inference (IEEE S&P 2025): a malicious participant hosting layers recovers the prompt from the activations it receives. On Llama-65B it reaches 88.4% token accuracy, against 22.8% for the best baseline — [arXiv 2503.09022](https://arxiv.org/abs/2503.09022)
- Embedding inversion (EMNLP 2023): recovers 92% of 32-token inputs exactly, and full names from clinical-note embeddings — [arXiv 2310.06816](https://arxiv.org/abs/2310.06816)
- Petals (a public swarm with layers spread over volunteers): "Your data will be processed with the help of other people in the public swarm. ... For sensitive data, you can set up a private swarm among people you trust." — [Petals README](https://github.com/bigscience-workshop/petals)

### Inferences

- Pipeline-parallel inference across community members multiplies exposure: every hop is another party that can reconstruct the prompt.
- The same holds for diffusion or video models, where the conditioning embedding carries the prompt. This is inferred from the embedding-inversion results and was not tested.

### Gaps

- Defences tested against PIA (noise, quantization) were not in the abstract retrieved.

## 7. Verifiable inference: proof that the right model ran

### Takeaway

Integrity can be checked without TEEs. TOPLOC uses cheap activation hashes that another honest node can recheck. opML uses optimistic fraud proofs that need one honest challenger. zkML gives cryptographic proofs at about 15 minutes per inference for 13B (2024). TEE attestation proves which code and weights were loaded, at about zero extra cost, but only up to the physical attacks in section 3. **None of these gives confidentiality**: TOPLOC and opML even require a second party to see the input in order to recheck it.

### Cited Findings

- TOPLOC (Prime Intellect, Jan/May 2025) detects "unauthorized modifications to models, prompts, or precision" with locality-sensitive hashing of intermediate activations. It needs 258 bytes per 32 new tokens, against 262 KB for raw embeddings on Llama 3.1-8B, and reports 100% accuracy with no false positives in its evaluations, robust across GPU types. Validation is much faster than inference — [arXiv 2501.16007](https://arxiv.org/abs/2501.16007)
- zkLLM (ACM CCS 2024): proves the inference of a 13B model "in under 15 minutes", with proofs "less than 200 kB", using a CUDA implementation, while keeping parameters private — [arXiv 2404.16109](https://arxiv.org/abs/2404.16109)
- opML (Jan 2024): an interactive fraud-proof protocol like optimistic rollups; "can run a 7B-LLaMA model on standard PCs without GPUs" — [arXiv 2401.17555](https://arxiv.org/abs/2401.17555)
- Tinfoil's attestation chain verifies weights with dm-verity against published commitments — [Tinfoil docs](https://docs.tinfoil.sh/verification/attestation-architecture)
- Phala attaches remote attestation to each response — [Phala docs](https://docs.phala.network/overview/phala-network/gpu-tee)

### Inferences

- For a pay-for-compute swarm, TOPLOC-style spot-checking (redundant recomputation of sampled jobs by another node) is the cheapest integrity check. It doubles exposure of the checked prompts, so it suits non-confidential jobs. zkML at 15 minutes per inference is suited to rare audit challenges, not routine serving.
- A zero-knowledge proof hides the _model_ from the verifier, not the _prompt_ from the prover. The prover runs the model on the plaintext input.

### Gaps

- EZKL and Lagrange DeepProve 2026 benchmarks were not retrieved (search budget).

## 8. Mitigations without TEEs: fragmentation, minimisation, redaction, reputation, contracts — how strong?

### Takeaway

These lower exposure and raise the cost of misuse, but they are not confidentiality guarantees against the person running the hardware. Fragmenting a task so each node sees only a fragment only works for workloads that really decompose (independent documents, independent frames). Each fragment is still fully readable, and a provider who runs many Sybil nodes sees many fragments. Legal contracts and reputation deter misuse and give a remedy afterwards. Every TEE network studied fell back to permissioned, vetted operators after the 2025 attacks.

### Cited Findings

- Splitting a _model_ (not the task) leaks the prompt — [arXiv 2503.09022](https://arxiv.org/abs/2503.09022); [arXiv 2510.15511](https://arxiv.org/abs/2510.15511)
- Petals' own guidance is that sensitive data belongs in a private swarm "among people you trust" — [Petals README](https://github.com/bigscience-workshop/petals)
- Apple's "target diffusion" (requests encrypted only to a random subset of nodes, a third-party OHTTP relay, unlinkable credentials) limits a compromised node to "a small portion of incoming requests" without hiding the content from that node — [Apple](https://security.apple.com/blog/private-cloud-compute/)
- After WireTap/TEE.fail, Secret Network "limited network participation to trusted operators"; BuilderNet "remains permissioned"; researchers advise auditing where trusted servers are physically located — [tee.fail](https://tee.fail/)
- Hearthscale's transport: iroh relays "cannot read any of the traffic they handle; it's encrypted end-to-end" — [iroh docs](https://docs.iroh.computer/concepts/relays). Hearthd's contract plane serves only authenticated loopback and _granted_ iroh peers after pairing, never an open LAN bind — [apps/inference/README.md](file://apps/inference/README.md) (lines 206–210)

### Inferences

- **Transport encryption is not compute confidentiality.** iroh protects the request on the wire and from relays, but the receiving hearthd decrypts it and feeds plaintext to the engine.
- **Agent work makes the exposure larger.** An agent's context window holds its system prompt, the conversation, and every tool result it read (files, emails, web pages). Whoever runs inference for an agent turn sees everything the agent has seen so far. Hearthscale's decided rule 3 (inference and action are separate) keeps the _actions_ on the person's devices, but the _results_ of those actions flow into the prompt.
- **Unlinkability (Apple's technique) is achievable without TEEs** and is worth having: OHTTP-style relaying through Hearthscale, short-lived job credentials, and spreading each customer's jobs across random providers. It turns "the provider sees your conversation" into "a random provider sees one anonymous fragment". That is a meaningful reduction for some workloads, not secrecy.
- **Redaction and pseudonymisation before dispatch** (replacing names and identifiers locally, then restoring them locally) help with identifiers. They do not help when the content itself is sensitive (a medical question, an unreleased product image or video). No efficacy source was retrieved.
- **Contracts and reputation** (KYC'd providers, staking/slashing, audits, a DPA under GDPR) give legal recourse, and for some buyers that is enough. They do not stop a determined individual from copying data, and they are hardest to enforce against anonymous consumers across jurisdictions.

### Gaps

- No quantitative study of PII-redaction efficacy before LLM dispatch was retrieved.
- No study of Sybil-resistance for task-fragmentation schemes was found.

## 9. Protecting model weights placed on other people's machines

### Takeaway

On a consumer machine, weights must be in plaintext in GPU memory to run, so the owner can copy them. Encryption at rest only stops disk theft. Weights stay hidden from the operator only on CC-mode datacenter GPUs, with keys released after attestation (Anthropic's design, Tinfoil, NVIDIA's claims), and then only up to the physical attacks above. Fingerprinting and watermarking identify a copy after the fact; licences are a legal remedy. Even black-box API access leaks some parameters.

### Cited Findings

- Anthropic's design: weights stored encrypted and decrypted only at the trusted loader, with a keyserver releasing keys after attestation. Proposed extras include egress-bandwidth limits on servers holding cleartext weights — [Anthropic, 2025](https://www.anthropic.com/research/confidential-inference-trusted-vms)
- NVIDIA claims CC provides "hardware-level protection ... safeguarding data, model weights, and inference at runtime" — [NVIDIA](https://www.nvidia.com/en-us/data-center/solutions/confidential-computing/); "Confidential computing is the ideal solution to protect both AI models and data" (2023) — [NVIDIA developer blog](https://developer.nvidia.com/blog/confidential-computing-on-h100-gpus-for-secure-and-trustworthy-ai/)
- Apple PCC's Signed System Volume protects code and model assets; only Apple-signed code runs — [Apple](https://security.apple.com/blog/private-cloud-compute/)
- API-only access leaks parameters: the full embedding projection matrix of OpenAI Ada and Babbage was extracted for under $20, and gpt-3.5-turbo's hidden dimension recovered, with full extraction estimated at under $2,000 — [arXiv 2403.06634](https://arxiv.org/abs/2403.06634)
- Instructional fingerprinting (NAACL 2024): a private key is implanted as an instruction backdoor so the model "generate[s] specific text when the key is present". Tested on 11 LLMs and claimed robust to parameter-efficient training; full fine-tuning is not addressed — [arXiv 2401.12255](https://arxiv.org/abs/2401.12255)
- TEE.fail shows a malicious provider can forge attestation and run "without any TEE protections", which would defeat attestation-gated key release — [tee.fail](https://tee.fail/)

### Inferences

- For Hearthscale this matters mostly for proprietary or fine-tuned weights. Open-weight models (the bulk of local AI) have nothing to protect. A business's private fine-tune (a LoRA adapter, for example) sent to a community node should be treated as disclosed to that node.
- Fingerprinting verification needs query access to the suspect model, and its robustness to full fine-tuning is unproven. It is evidence for a licence dispute, not prevention.

### Gaps

- No 2026 study on extracting weights from a consumer GPU's VRAM was retrieved, though no mechanism prevents it.
- Weight-watermark removal attacks were not researched.

## 10. Implications for Hearthscale: what can be promised in each setting

### Takeaway

Hearthscale can honestly promise confidentiality on (a) a person's own devices and (b) an organisation's own devices, where the only people who can see the work already have the right to. On (c) vetted datacenters with confidential-computing GPUs, the promise is strong hardware-enforced confidentiality against the provider's software, administrators and remote attackers, checked by attestation, but conditional on physical security. On (d) arbitrary consumer community members, **no technology available in October 2026 lets Hearthscale promise that the person providing compute cannot see the inference or what the agent does.** The honest promise there is integrity (verifiable results), unlinkability, and legal recourse, and only for work the customer accepts may be seen.

### Cited Findings

- (a) and (b): iroh traffic is end-to-end encrypted and relays cannot read it — [iroh docs](https://docs.iroh.computer/concepts/relays). Hearthd serves only paired, granted iroh peers — [apps/inference/README.md](file://apps/inference/README.md)
- (c): the available hardware is H100/H200/B200/B300/RTX PRO 6000 Server Edition paired with SEV-SNP (Genoa/Milan) or TDX (Emerald/Granite Rapids) servers — [NVIDIA CoCo](https://docs.nvidia.com/datacenter/cloud-native/confidential-containers/latest/supported-platforms.html). Overhead is 11–28% (TDX, 2026) — [arXiv 2607.19353](https://arxiv.org/abs/2607.19353) — or below 5% (2024) — [arXiv 2409.03992](https://arxiv.org/html/2409.03992v1). Prices start at $4.40/hour for a GPU TEE at Phala — [Phala pricing](https://phala.com/pricing). Some providers offer CC only on reserved commitments — [Spheron](https://www.spheron.network/blog/confidential-gpu-computing-nvidia-tee-encrypted-vram/). The verification recipe is CPU quote, GPU attestation, Sigstore measurement, and attested TLS key — [Tinfoil](https://docs.tinfoil.sh/verification/attestation-architecture). Residual physical risk: TEE.fail (<$1,000) — [tee.fail](https://tee.fail/) — and DDRop (about $159) — [The Hacker News](https://thehackernews.com/2026/09/new-ddrop-attack-breaks-intel-tdx-and.html)
- (d): consumer CPUs have no TDX/SEV-SNP, and client SGX is deprecated — [Intel](https://www.intel.com/content/www/us/en/support/articles/000089271.html). GPU CC is datacenter-only — [NVIDIA CoCo](https://docs.nvidia.com/datacenter/cloud-native/confidential-containers/latest/supported-platforms.html). Sharded inference leaks prompts — [arXiv 2503.09022](https://arxiv.org/abs/2503.09022). FHE and MPC take minutes per token — [IACR 2023/1678](https://eprint.iacr.org/2023/1678); [EDBT 2026](https://openproceedings.org/2026/conf/edbt/paper-T1.pdf). Decentralized TEE networks retreated to trusted operators after physical attacks — [tee.fail](https://tee.fail/)

### Inferences

- **(a) A person's own devices.** Can promise: the conversation, the files and the agent's work never leave hardware the person owns. Traffic between their devices is end-to-end encrypted over iroh, and no relay or Hearthscale server can read it. Cannot promise: protection from malware on the person's own machine or from someone with physical access to it. That is normal endpoint security, not a confidential-compute problem.
- **(b) An organisation's own devices.** Can promise: work stays inside machines the organisation controls; the transport is end-to-end encrypted; Hearthscale and its cloud never see content. Cannot promise: secrecy from the organisation's own administrators or from whoever operates the device that serves inference. The honest wording is "visible to your organisation's machines and admins, as with any internal system". If an org needs secrecy from its own IT for some data (HR, legal), only per-device placement controls (which device may serve which app or person) help.
- **(c) Vetted datacenter providers with CC GPUs.** Can promise: "Your prompts, the agent's context and outputs are processed only inside a hardware-isolated, attested environment running Hearthscale's published, reproducible image; the provider's OS, hypervisor and staff cannot read them without a physical hardware attack, and your device checks this before sending anything." Prerequisites:
  1. hearthd (or a minimal inference image) packaged as a CVM image, reproducibly built, with measurements published to a transparency log.
  2. A client-side verifier for the Intel DCAP / AMD KDS quote plus NVIDIA GPU attestation (NRAS or local), with the GPU attestation bound to the CVM quote.
  3. The TLS or iroh key generated inside the CVM and bound into the quote.
  4. No shell and no unsanctioned egress in the image.
  5. Contractual and physical vetting of providers (audited datacenters, no home racks), because Intel and AMD exclude physical attacks.
  6. Optionally, PCC-style unlinkability (a relay, per-job credentials, random node choice) to blunt targeted physical attacks.

  Cost is a 0–28% throughput tax plus datacenter-class GPU pricing ($4+/GPU-hour), and access often needs reserved commitments. Video generation fits on B200/B300/H200. Note that this adds a "runtime ships in a CVM image" path, which touches decided rule 4 (runtimes ship in `engine-set.json`) and is a decision for a human.

- **(d) Arbitrary consumer community members.** Cannot promise that providers cannot see the inference or the agent's work, for any model, text or video. No GeForce GPU or consumer CPU offers attestable isolation, owners have physical access, sharding leaks, and cryptographic methods are 100–10,000× too slow. Can promise, if built: (i) **integrity**: results checked by TOPLOC-style recomputation spot checks or redundancy, so a provider cannot silently swap the model; (ii) **unlinkability**: providers do not learn who the customer is, and no provider sees more than a random slice of a customer's jobs; (iii) **minimisation**: only the inference request travels, never the agent's tools, files or credentials (rule 3), and identifiers are pseudonymised locally where the task allows it; (iv) **accountability**: identified providers, contracts, reputation and penalties. The honest product line is "community compute is for work you would be comfortable letting a stranger see". It suits public-data tasks, open-source code, marketing images and video generated from non-sensitive prompts. Confidential work is routed to (a), (b) or (c). Any UI promise stronger than that would be false as of October 2026.
- **The founder's requirement** ("people who provide compute cannot see the inference or what the agent does") can be met in settings (a), (b) and (c) (with the physical-security caveat in (c)), and cannot be met in (d) with any technology available in October 2026. A design that keeps the requirement must route confidential work only to own devices or to attested, vetted datacenter CC capacity. The consumer swarm is limited to non-confidential work, or to integrity-only guarantees that the product states as such.
- Watch items that could change (d) later: CC-capable consumer or workstation GPUs (none announced in the sources found), Arm CCA in client silicon, memory encryption with integrity and freshness (the fix DDRop calls for), and FHE hardware acceleration. None was found to be shipping as of 2026-10-20.

### Gaps

- No source was found for any product, research system or announced roadmap that gives attestable GPU confidentiality on consumer hardware as of October 2026.
- How Hearthscale would ship a CVM image alongside `engine-set.json` runtimes is an open product decision for a human, not answered here.
