# Peer-to-peer networking with iroh, multiplayer over it, and exposing local MCP servers to external agents (state as of 2026-10-20)

Method note: web search was capped partway through (a shared per-turn search budget ran out), so later facts come from fetching primary pages directly (iroh docs as Markdown, crates.io and npm registry APIs, vendor docs). Apple's 2026 MCP status, ZeroTier, and ngrok/Cloudflare MCP specifics could not be researched after that point and are listed as gaps.

## 1. What iroh can and cannot do today

### Takeaway

iroh 1.0 shipped on 2026-06-15 with a frozen wire format and API. 1.4.0 is current (2026-10-19/20). The core (dial a public key, QUIC multipath, NAT traversal with relay fallback, mobile bindings, browser through relays only) is production-grade and widely deployed. The higher-level protocols (iroh-blobs, iroh-gossip, iroh-docs) are still 0.10x and outside the 1.0 stability promise, and iroh-willow has been dormant since February 2025.

### Cited Findings

**Version and stability**

- iroh 1.0 ("Dial Keys, not IPs") was announced 2026-06-15 as the first stable release after 65 versions and more than 4 years of open development. Both the wire protocol and the language APIs are stable, and a v1 endpoint talks to any other v1 endpoint "regardless of minor version or language" — [iroh blog, v1](https://www.iroh.computer/blog/v1). Heise reports the same stability guarantee — [heise](https://www.heise.de/en/news/Iroh-1-0-turns-the-internet-into-a-secure-localhost-11337046.html). The retrospective "The road to iroh 1.0" is dated 2026-07-09. One fetch summary misread that post date as the release date. — [iroh blog, road to 1.0](https://www.iroh.computer/blog/the-road-to-iroh-1-0)
- Releases after 1.0: 1.0.1 (2026-06-29), 1.0.2 (`iroh-relay` security fix, 2026-07-07), 1.0.3 (2026-07-21), 1.1.0 (security fixes, 2026-09-01), 1.2.0 and 1.3.0 (2026-09-28), 1.4.0 (2026-10-19) — [iroh blog index](https://www.iroh.computer/blog). crates.io shows `iroh` 1.4.0, `iroh-relay` 1.4.0 and `noq` 1.4.0, all published 2026-10-20 — [crates.io iroh](https://crates.io/crates/iroh)
- 1.4.0 updates rustls to fix RUSTSEC-2026-0346, -0347, -0348 and -0349. Operators of `iroh-relay` and `iroh-dns-server` should rebuild. With no relays configured, it also updates advertised addresses immediately when the LAN configuration changes. A coming feature, "stream affinity", lets an app pin streams to particular paths, for example media on direct paths only — [iroh 1.4.0](https://www.iroh.computer/blog/iroh-1-4-0)
- 1.2.0 swapped hickory for `n0-dns-resolver`, which cut binary size by more than 10%, and added custom fallback nameservers and `RelayStatus::auth_denied_reason`. 1.3.0 added datagram batching and keeps ALPNs in registration order — [iroh 1.3.0](https://www.iroh.computer/blog/iroh-1-3-0)
- Release policy: a major release gets 1 year of full support and a minor release 3 months. The 2.x wire protocol must stay backward-compatible with 1.x. n0's public relays serve only the latest major — [release policy](https://docs.iroh.computer/about/release-policy)

**Design**

- Endpoints are identified by Ed25519 keys. iroh uses QUIC with TLS raw public keys (RFC 7250) and one QUIC connection per ALPN. Hole punching is modelled on Tailscale's approach, with relays as fallback. Address lookup uses pkarr/DNS or the BitTorrent Mainline DHT. IPFS compatibility was dropped. Known limits: the ALPN is visible in the ClientHello (no ECH yet), keys are Ed25519 only, and post-quantum signatures are absent, though optional post-quantum key exchange ships in 1.0 — [road to 1.0](https://www.iroh.computer/blog/the-road-to-iroh-1-0)
- n0 implements QUIC multipath (draft-ietf-quic-multipath) and QUIC NAT traversal (draft-seemann-quic-nat-traversal) in its own QUIC stack, `noq`, a fork of quinn. Custom transports include BLE, WiFi Aware and Tor, and LoRa is "under construction" — [v1](https://www.iroh.computer/blog/v1); [road to 1.0](https://www.iroh.computer/blog/the-road-to-iroh-1-0)
- Endpoint IDs are public and linkable: DNS/pkarr, mDNS and Mainline publish keys in plaintext, and relays see them. A "blinded address lookup" proof of concept appeared on 2026-10-13. Making keys secret is not on the roadmap. The same post points to `rcan` (n0's simplified UCAN) as the route to controlled access — [blinded address lookup](https://www.iroh.computer/blog/blinded-address-lookup). `rcan` is at 0.4.1 (2026-10-16) — [crates.io rcan](https://crates.io/crates/rcan)

**NAT traversal success rates (the evidence is thin)**

- iroh docs say "roughly 9 out of 10 network configurations allow a direct connection", that traversal is deterministic, and that it fails mostly on some corporate firewalls and cellular networks — [NAT traversal docs](https://docs.iroh.computer/concepts/nat-traversal); [relays docs](https://docs.iroh.computer/concepts/relays)
- n0 says it is "normal to see 95% of data transferred" directly — [v1](https://www.iroh.computer/blog/v1). Heise flags this as the company's own claim — [heise](https://www.heise.de/en/news/Iroh-1-0-turns-the-internet-into-a-secure-localhost-11337046.html). The dumbpipe site says roughly 10–20% of connections go through a relay — [dumbpipe](https://www.dumbpipe.dev/). An iroh docs pull request calls the ~90% figure anecdotal while formal collection was being worked on — [docs PR](https://github.com/n0-computer/docs.iroh.computer/pull/4/files)
- The best independent measurement is for libp2p's DCUtR, not iroh: 70% ± 7.1% over 4.4M attempts from 85k networks in 167 countries, with TCP and QUIC "statistically indistinguishable" (Trautwein et al., 2025-10-31) — [arXiv 2510.27500](https://arxiv.org/abs/2510.27500). A 2026 follow-up adds that relay reservation and address discovery fail on about 29% of attempts before punching starts — [arXiv 2604.12484](https://arxiv.org/pdf/2604.12484)

**Relays and their cost**

- n0's public relays are free and need no authentication. They are rate-limited, carry no SLA, and are meant for "development and hobby use only". They see connection metadata (IP addresses, connection times, data volume) but not the content, which is end-to-end encrypted. n0 recommends against using them for sensitive data — [public relays](https://docs.iroh.computer/iroh-services/relays/public). Public relays for v1.0 run "until end of life". The relays saw more than 200 million endpoints created in the 30 days before the 1.0 post — [v1](https://www.iroh.computer/blog/v1)
- Iroh Services pricing (2026-09-08):

  | Plan      | Price                | Relay egress          | Throttle             | Concurrent connections |
  | --------- | -------------------- | --------------------- | -------------------- | ---------------------- |
  | Community | $0                   | —                     | public, rate-limited | —                      |
  | Pro       | $19/mo               | 100 GB, then $0.09/GB | 5 MB/s per endpoint  | 10,000                 |
  | Dedicated | $199/region plus Pro | 250 GB                | —                    | 60,000                 |

  Direct traffic doesn't count toward egress. n0's worked example is 2,000 users at 10 GB/month with 98% direct, which costs about $46/month in relay fees against about $1,742 for AWS egress — [shared relays](https://www.iroh.computer/blog/shared-relays). The docs pages disagree on the endpoint overage rate ($0.0003 vs $0.003) — [shared relays docs](https://docs.iroh.computer/iroh-services/relays/shared)

- Self-hosting: the relay is open source, a single TOML file sets it up with automatic Let's Encrypt TLS, and a Docker image is published — [self-hosted](https://docs.iroh.computer/iroh-services/relays/self-hosted). A self-hosted relay can limit which endpoints it carries by endpoint ID, a shared token, or a callback to your own service — [FAQ](https://docs.iroh.computer/about/faq)
- Authenticated managed relays use a long-lived, project-wide API key. n0 says not to put it on consumer devices; per-endpoint credentials issued by your own backend are "not implemented yet". Plain iroh connections need no key — [FAQ](https://docs.iroh.computer/about/faq); [relays](https://docs.iroh.computer/concepts/relays)
- Enterprise networks: iroh needs outbound TCP 443 to the relay hostnames, as HTTPS upgraded to WebSocket (a proxy that blocks WebSocket upgrades breaks iroh completely). It also needs `dns.iroh.link` for lookup. UDP 7842 and outbound UDP to any port are optional and only enable direct paths. The docs cover proxies, TLS inspection and air-gapped networks — [configuring networks](https://docs.iroh.computer/configuring-networks)

**Platforms**

- Official languages: Rust, Python, Node.js, Swift (iOS) and Kotlin (Android), with FFI restored at 1.0 — [v1](https://www.iroh.computer/blog/v1). The docs also list C and Go via iroh-ffi — [docs index](https://docs.iroh.computer/llms.txt). The npm package `@number0/iroh` is at 1.1.0 (2026-07-16) — [npm](https://www.npmjs.com/package/@number0/iroh)
- Browser/WASM: "All connections from browsers … need to flow via a relay server", so there is no hole punching. There is no official npm package for the browser build. iroh-gossip has supported browsers since 0.33. Node, Deno and Bun use the NAPI bindings, which do hole-punch — [WASM docs](https://docs.iroh.computer/deployment/wasm-browser-support). The FAQ contradicts itself here, saying both that "both WebRTC and iroh work in browsers" and that "iroh doesn't run in the browser" — [FAQ](https://docs.iroh.computer/about/faq)
- Operating systems: Linux, macOS, Windows, Android, iOS, the browser and FreeRTOS. iroh also runs on ESP32 and RP2350, where a board without PSRAM is reachable on the LAN only — [compatibility](https://docs.iroh.computer/compatibility)

**Protocols and their maturity (crates.io, 2026-10-20)**

- `iroh-blobs` 0.103.1 (2026-10-06). It depends on iroh ^1 but is itself pre-1.0, and an "iroh-blobs security fix" post appeared on 2026-10-08 — [crates.io](https://crates.io/crates/iroh-blobs); [blog index](https://www.iroh.computer/blog)
- `iroh-gossip` 0.101.0 and `iroh-docs` 0.101.0, both 2026-06-15. iroh-docs depends on iroh-blobs ^0.103 and iroh-gossip ^0.101 — [crates.io iroh-docs](https://crates.io/crates/iroh-docs)
- `iroh-willow` 0.0.1 (2025-02-07, 8 recent downloads), described as "in construction" — [crates.io](https://crates.io/crates/iroh-willow)
- n0 says it is "working toward 1.0 for irpc, iroh-gossip, and iroh-blobs" (2026-09-30) — [global content discovery](https://www.iroh.computer/blog/iroh-global-content-discovery)
- Media: `iroh-live` (Media over QUIC via moq-rs) and `iroh-roq` (RTP; 0.1.0, 2025-02) — [streaming docs](https://docs.iroh.computer/protocols/streaming)

**Production users**

- "Hundreds of thousands of devices" in production — [v1](https://www.iroh.computer/blog/v1)
- Delta Chat embedded iroh in its Rust core. Its webxdc realtime channels shipped in Delta Chat 1.48 (2024-11-20) — [road to 1.0](https://www.iroh.computer/blog/the-road-to-iroh-1-0); [Delta Chat](https://delta.chat/en/2024-11-20-webxdc-realtime)
- Holochain and "various P2P chat apps" run on iroh — [FAQ](https://docs.iroh.computer/about/faq)
- Mesh LLM (2026-07-11) and Block's Buzz (2026-09-22) are distributed-inference and agent-workspace products on iroh — [Mesh LLM](https://www.iroh.computer/blog/mesh-llm); [Buzz](https://www.iroh.computer/blog/buzz-agent-workspaces)
- iroh is also used for payments and security cameras — [blog index](https://www.iroh.computer/blog)

### Inferences

- Building on the 1.x core is safe for the long term; n0 has run a regular release cadence. Building on blobs, gossip or docs means accepting API breaks until they reach 1.0, and their release history shows real security fixes.
- The 9-in-10 direct-connection figure is vendor-reported and has never been published as a measurement. The honest planning assumption is that 10–30% of pairs will be relayed, so relay capacity and cost are product concerns, not edge cases.

### Gaps

- No published iroh hole-punch measurement, and no published rate-limit numbers for the public relays.
- No 2026 date for when iroh-blobs or iroh-gossip will reach 1.0.

## 2. Using iroh for own devices, organisations, communities and large files (including model weights)

### Takeaway

iroh fits a person's own device mesh and point-to-point app traffic very well. For organisations it is only a transport: policy, SSO and device posture have to be built on top, which is what Tailscale sells. One gossip topic scales to "a few thousand" peers. iroh-blobs offers BitTorrent-like verified, resumable transfer, but efficient multi-provider swarming and global discovery are still experimental.

### Cited Findings

**Own devices**

- Dial by key. Local discovery uses mDNS. Tickets can carry direct addresses, so devices connect with no relay or while offline on a LAN — [FAQ](https://docs.iroh.computer/about/faq); [tickets](https://docs.iroh.computer/concepts/tickets)
- Endpoint hooks can reject incoming connections by endpoint ID before they are accepted — [FAQ](https://docs.iroh.computer/about/faq)

**Organisations versus Tailscale**

- n0's own framing: Tailscale is "global to your device", one network interface shared by every app, while iroh is embedded per application with no VPN or daemon to install — [FAQ](https://docs.iroh.computer/about/faq)
- Tailscale pricing (2026-10): Personal is free for up to 6 users, non-commercial only. Standard is $8 per user/month (SCIM, MDM, device posture) and Premium $18 (JIT access, flow logs, regional routing). Tailscale also sells "Aperture", AI governance that records LLM sessions including MCP tool calls — [Tailscale pricing](https://tailscale.com/pricing)
- Iroh Services 2.0 (2026-10-02) adds endpoint groups (for example staging, production, canary) and up to 128 attributes per endpoint for fleet metrics. This is observability, not access policy — [Iroh Services 2.0](https://www.iroh.computer/blog/iroh-services-2-0)
- Air-gapped and multi-office deployments are documented, given your own relay — [configuring networks](https://docs.iroh.computer/configuring-networks)

**Communities and large groups (iroh-gossip)**

- iroh-gossip uses HyParView membership and PlumTree epidemic broadcast trees. A single topic "scales to a few thousand peers", and larger systems should split into scoped topics. Delivery reaches "most or all subscribers" with no strict guarantee and no persistence. Joining needs bootstrap peers (a ticket, a list, or a lookup service) — [gossip docs](https://docs.iroh.computer/connecting/gossip/)
- A search summary of iroh's protocol page gives a default active view of 5 and a passive view of 30. The page itself was not fetched — [iroh gossip page](https://iroh.computer/docs/protocols/gossip)
- The gossip page says nothing about access control: who may join a topic is up to the application — [gossip docs](https://docs.iroh.computer/connecting/gossip/)
- Mesh LLM built its own gossip layer on iroh for admission, version compatibility and trusted peers, rather than using iroh-gossip as-is — [Mesh LLM](https://www.iroh.computer/blog/mesh-llm)

**Large files and model weights (iroh-blobs)**

- Content is addressed by BLAKE3 hash. Verified streaming checks every chunk on both sides (chunk size is tunable; the default 1 KiB group costs about 6% overhead). Range requests and resumable downloads are supported, and collections and HashSeqs group blobs. A `Downloader` "can help us coordinate multiple downloads from multiple peers" — [blobs docs](https://docs.iroh.computer/protocols/blobs)
- Global content discovery (2026-09-30) announces SHA-1(BLAKE3) on the Mainline DHT and uses a `udp-addr-index` service to map addresses to endpoint IDs. It is "experimental". Efficient multi-provider download of a single blob is "not finished". Mainline gives no privacy: anyone can look up a sharer's IP address — [global content discovery](https://www.iroh.computer/blog/iroh-global-content-discovery)
- Analogs: Tether's QVAC SDK (2026-04-09) claims "built-in primitives for decentralized model distribution and delegated inference" on the Holepunch stack — [Tether QVAC](https://tether.io/news/tether-launches-qvac-sdk-as-the-ai-universal-building-block-that-runs-trains-and-evolves-intelligence-across-any-device-and-platform/). Mesh LLM pools GPUs into one OpenAI-compatible API at `localhost:9337/v1` and splits models by layer across machines. It runs two of its own iroh relays and uses three ALPNs. Its post does not say how weights are distributed — [Mesh LLM](https://www.iroh.computer/blog/mesh-llm)
- Block's Buzz embeds Mesh LLM. Members opt in to serve models, and the post warns that prompts sent to another machine are visible to that machine's owner — [Block engineering](https://engineering.block.xyz/blog/buzz-sharing-compute-powered-by-meshllm); [Buzz on iroh](https://www.iroh.computer/blog/buzz-agent-workspaces)

### Inferences

- Model weights fit iroh-blobs well between a person's own devices, inside an organisation, or on a LAN, where tickets name known providers and BLAKE3 verification makes untrusted sources safe. Public BitTorrent-style swarming is not production-ready. It would also leak IPs on Mainline, which matters for non-technical users who cannot judge that risk.
- Hugging Face publishes SHA-256 (LFS) digests, while iroh-blobs addresses by BLAKE3. A P2P model cache needs a trusted mapping from a verified SHA-256 download to a BLAKE3 hash. This is an inference; no source covers that mapping.

### Gaps

- No benchmarks of iroh-gossip beyond "a few thousand".
- No source on redistribution licences for model weights shared peer to peer. Many weight licences restrict redistribution, and this was not researched.

## 3. Multi-user and multi-agent collaboration inside apps

### Takeaway

Real-time multiplayer over iroh is proven in Delta Chat's webxdc realtime channels (ephemeral, per-app, bootstrapped by tickets). For persistent shared state, the mature options are Automerge 3, Loro and Yjs over iroh streams. iroh-docs is pre-1.0, and Willow and Keyhive are pre-production. Capability-based permissions (Meadowcap, Keyhive, UCAN/rcan) exist as specs and prototypes, not turnkey products.

### Cited Findings

**Delta Chat webxdc realtime**

- An app that calls `joinRealtimeChannel()` joins a private, ephemeral iroh-gossip network. Delta Chat bootstraps it by sending an end-to-end encrypted chat message that carries an iroh ticket ("federated e-mail … used to bootstrap an ephemeral Peer-to-Peer network"). Relays run on chatmail servers. A new ephemeral identity is created at each start. Example apps include Pixel (collaborative drawing in 241 lines of JS), Pong, a realtime editor with cursors, and a shared terminal. Realtime data is not persisted — [Delta Chat](https://delta.chat/en/2024-11-20-webxdc-realtime)
- The webxdc spec makes channels private (nobody outside the chat), isolated (an app can't join another app's channel) and ephemeral (late joiners get no history) — [webxdc spec](https://webxdc.org/docs/spec/joinRealtimeChannel.html)

**Local-first principles**

- Ink & Switch (April 2019) lists seven ideals: no spinners, work not trapped on one device, the network is optional, seamless collaboration, the Long Now, security and privacy by default, and ultimate ownership and control. In this view the cloud acts as a "cloud peer" that keeps backups and forwards changes, never the source of truth. The essay already called P2P an unsolved problem because of NAT traversal — [local-first essay](https://www.inkandswitch.com/essay/local-first/)

**CRDT libraries (versions from crates.io/npm, 2026-10-20)**

- Automerge 3 (July 2025) cut memory use by more than 10x (Moby Dick: 700 MB down to 1.3 MB) and keeps the file format of version 2 — [Automerge 3](https://automerge.org/blog/automerge-3/). Current versions: JS `@automerge/automerge` 3.5.0 (2026-09-16), Rust `automerge` 0.12.0, and `automerge-repo` 2.6.0-alpha.3 — [npm](https://www.npmjs.com/package/@automerge/automerge); [crates.io](https://crates.io/crates/automerge)
- iroh documents an Automerge sync protocol over an iroh bidirectional stream (the `iroh-automerge` example) — [iroh Automerge](https://docs.iroh.computer/protocols/automerge)
- Loro (Rust 1.16.2, JS 1.16.4, 2026-09) has its own protocol that multiplexes a document, an ephemeral presence store and an end-to-end encrypted document over one connection. Presence (`EphemeralStore`) exists in JS but not in the Rust crate — [Loro protocol](https://loro.dev/blog/loro-protocol); [docs.rs loro](https://docs.rs/loro)
- Current Yjs versions: `yjs` 13.6.33 and `yrs` 0.28.0 — [npm yjs](https://www.npmjs.com/package/yjs); [crates.io yrs](https://crates.io/crates/yrs)
- iroh-docs is a multi-writer key-value CRDT. Namespace keys gate writes, authors sign entries, and it combines range-based set reconciliation, blobs and gossip; a ticket grants read or write — [iroh documents](https://docs.iroh.computer/protocols/documents)

**Identity and capabilities**

- Meadowcap (spec final as of 2025-11-21) offers owned and communal namespaces with delegable, signed capabilities restricted by subspace, path and time range. It has read and write modes and no direct revocation; the workaround is time-limited capabilities. willow-rs is the reference implementation — [Meadowcap](https://willowprotocol.org/specs/meadowcap/)
- Keyhive (Ink & Switch) provides convergent capabilities, a group-management CRDT and end-to-end encryption via BeeKEM, which targets groups of thousands. Its sync layer, Beelay, lets servers see only ciphertext. Pre-alpha code appeared 2025-03-10, unaudited and not for production. The latest notebook entry is 2026-07-31 — [Keyhive notebook](https://www.inkandswitch.com/keyhive/notebook/)
- n0's `rcan` is a simplified UCAN that n0 positions as the way to authorise access, instead of treating keys as secrets — [blinded address lookup](https://www.iroh.computer/blog/blinded-address-lookup); [crates.io rcan](https://crates.io/crates/rcan)

**Agents as participants**

- Buzz puts people and agents in shared channels. Membership is decided by a Buzz relay that also keeps workspace history, and discovery records are member-signed and endpoint-bound. Agent-to-agent communication over iroh is described as a next step — [Buzz](https://www.iroh.computer/blog/buzz-agent-workspaces)
- Mesh LLM exposes plugin capabilities over MCP, HTTP and mesh events, and plans ACP support — [Mesh LLM](https://www.iroh.computer/blog/mesh-llm)

### Inferences

- The two shipping systems take different stances on persistence. Delta Chat is ephemeral; the chat itself carries history. Buzz is server-held, with a relay that keeps workspace history. Persistent rooms with nobody online need either a member device or a "cloud peer" or blind relay holding ciphertext, as in the Keyhive "pull" access level and Holepunch's blind peering.
- Treating an agent as a member with its own key, holding a delegated and attenuated capability, maps cleanly onto Meadowcap, rcan or Keyhive. None of them is production-ready, though, so a first version would probably need its own simple signed-grant scheme.

### Gaps

- No public example of Loro or Yjs running over iroh was found. Only Automerge has an official iroh example.
- No measured iroh-docs performance or scale figures.

## 4. Alternatives and analogs

### Takeaway

Holepunch/Pear is the closest "P2P app platform". In v3 (July 2026) it moved from a runtime that runs apps (`pear run`) to an embeddable update library, and Tether's own apps are still the only visible adopters. Tether's QVAC, which pairs local AI with P2P model distribution on Holepunch, is the most direct architectural analog to Hearthscale.

### Cited Findings

**Holepunch/Pear**

- Pear Runtime launched in February 2024. It is open source, Tether-backed, and runs on the Bare JS runtime — [Pear launch](https://pears.com/news/holepunch-unveils-groundbreaking-open-source-peer-to-peer-app-development-platform-pear-runtime/)
- App model: each app is a Hyperdrive (built on Hypercore append-only logs) addressed by a `pear://<key>` link. `pear stage` appends a version and `pear seed` announces it. Any peer running the app re-seeds it, and dedicated seeders are recommended. Desktop apps "are typically Electron apps". In Pear v3, `pear run` was removed and runtime updates come from the embeddable OTA library `pear-runtime`; `pear-mobile` covers iOS and Android. Data with no online seeder (private rooms, offline authors) is the known gap, which "blind peering" (third-party replicators that can't read the data) closes — [Pear storage and distribution](https://docs.pears.com/explanation/storage-and-distribution/). npm `pear` 3.0.0 was published 2026-07-14 — [npm pear](https://www.npmjs.com/package/pear)
- Pear docs warn that peers learn each other's IP addresses and suggest a VPN for anyone who wants to hide theirs — [Pear FAQ](https://docs.pears.com/reference/faq/)
- Keet launched 2022-07-25 and has more than 1 million downloads. The same article names only Tether apps on Pear (QVAC Health, QVAC Workbench, PearPass), and it is a Tether-sponsored BrandPost — [CIO](https://www.cio.com/article/4175793/keet-tethers-p2p-communication-app-built-to-survive-internet-shutdowns.html)
- Tether's CEO reportedly pledged at Bitcoin 2026 to open-source Keet. Planned QVAC features for Keet include translation, transcription and summaries. This comes from secondary, Tether-adjacent coverage — [Bitget news](https://www.bitget.com/asia/amp/news/detail/12560605389526)
- QVAC SDK (2026-04-09) is an open-source on-device AI SDK built on a llama.cpp fork, whisper.cpp and other engines, for iOS, Android, Windows, macOS and Linux. It includes P2P model distribution and delegated inference on Holepunch. P2P training and fine-tuning are marked "soon" — [Tether QVAC](https://tether.io/news/tether-launches-qvac-sdk-as-the-ai-universal-building-block-that-runs-trains-and-evolves-intelligence-across-any-device-and-platform/)

**libp2p, WebRTC and MQTT (iroh's own comparison)**

- iroh's FAQ says its NAT traversal and peer discovery are smoother than libp2p's, while libp2p has a Kademlia DHT and iroh does not. WebRTC has a complex stack (ICE, STUN/TURN, DTLS, SCTP, signalling you build yourself) but remains the only option for hole-punched connections in browsers — [FAQ](https://docs.iroh.computer/about/faq)
- The DCUtR measurement of libp2p (70% ± 7.1%) is in section 1 — [arXiv 2510.27500](https://arxiv.org/abs/2510.27500)

**Tailscale**

- See section 2 for the comparison and prices — [Tailscale pricing](https://tailscale.com/pricing); [FAQ](https://docs.iroh.computer/about/faq)

### Inferences

- Pear dropping `pear run` in v3 in favour of an embeddable updater suggests the "one runtime hosts everyone's P2P apps" model drew little third-party uptake. Developers ship their own app and use Pear as a library. This is an inference from the docs plus the lack of named third-party apps; no source states it.
- QVAC and Mesh LLM/Buzz show that "local AI plus P2P" is a contested space in 2026: Tether on Holepunch, Block on iroh.

### Gaps

- ZeroTier was not researched (search budget exhausted).
- No independent figures for Keet's active users or Pear's third-party adoption.
- No independent post-mortem on Pear.

## 5. Letting external agents call a local app's MCP server

### Takeaway

Local agents (Claude Code, Claude Desktop's local config, Cursor, Codex, VS Code) reach a local MCP server over stdio or loopback Streamable HTTP, which is how Figma, Paper, Blender and Ableton do it. Cloud agents (claude.ai connectors, ChatGPT) connect from the vendor's cloud and need a public HTTPS Streamable HTTP endpoint with OAuth; ChatGPT alone also offers a vendor tunnel. Neither cloud speaks iroh, so iroh can carry only the leg from a public gateway to the device.

### Cited Findings

**Protocol state**

- The MCP 2026-07-28 spec (release candidate 2026-05-21, current since 2026-07-28) is stateless:
  - protocol sessions, `Mcp-Session-Id` and the `initialize` handshake are removed;
  - version and capabilities travel in each request's `_meta`;
  - `server/discover` is mandatory;
  - `subscriptions/listen` replaces GET/SSE streams;
  - Multi Round-Trip Requests replace server-initiated requests;
  - tasks move into an extension;
  - Roots, Sampling and Logging are deprecated;
  - HTTP+SSE is deprecated;
  - Dynamic Client Registration is deprecated in favour of Client ID Metadata Documents (CIMD);
  - clients MUST validate `iss` (RFC 9207).

  — [MCP changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog); [MCP blog](https://blog.modelcontextprotocol.io/posts/2026-07-28/)

- All four Tier-1 SDKs (TypeScript, Python, Go, C#) have betas for 2026-07-28 — [search summary citing MCP release and .NET blog](https://devblogs.microsoft.com/dotnet/announcing-v20-of-the-official-mcp-csharp-sdk/). npm `@modelcontextprotocol/sdk` is at 1.32.1 and `@modelcontextprotocol/ext-apps` at 2.0.3 — [npm](https://www.npmjs.com/package/@modelcontextprotocol/sdk)
- MCP Apps is an official extension: `ui://` resources rendered in sandboxed iframes, a postMessage JSON-RPC dialect, and `_meta.ui.csp` and permissions. Hosts listed: Claude, Claude Desktop, VS Code Copilot, Microsoft 365 Copilot, Goose, Postman, MCPJam and Archestra — [MCP Apps](https://modelcontextprotocol.io/docs/extensions/apps). Cursor also lists MCP Apps support — [Cursor MCP](https://cursor.com/docs/context/mcp)

**Clients**

- **claude.ai, Cowork and Claude Desktop custom connectors** (remote MCP):
  - available on Free, Pro, Max, Team and Enterprise; Free is limited to one connector;
  - connections originate from Anthropic's servers, so the server must be reachable over the public internet;
  - private servers must allowlist Anthropic's IP ranges, and a VPN or private network won't connect;
  - auth is OAuth or headers;
  - local servers in `claude_desktop_config.json` are a separate mechanism, not available in Cowork or claude.ai.

  — [Claude help](https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp)

- **Claude Desktop extensions** (`.mcpb`, introduced 2025-06-26 and renamed from `.dxt` 2025-09-11) install local servers in one click. They bundle Node, store sensitive config in the OS keychain, update automatically, and support enterprise allow and block lists — [Anthropic engineering](https://www.anthropic.com/engineering/desktop-extensions). `@anthropic-ai/mcpb` is at 2.1.2 — [npm](https://www.npmjs.com/package/@anthropic-ai/mcpb)
- **Claude Code**:
  - transports: HTTP (recommended), stdio, SSE (deprecated) and WebSocket (`ws`, header auth only);
  - scopes: local, project and user;
  - OAuth via `/mcp` or `claude mcp login`;
  - `claude mcp serve` exposes Claude Code itself as a stdio server;
  - "channels" let an MCP server push messages into a session;
  - managed allow and deny lists for organisations;
  - output caps of 25k tokens by default, and 16 MiB per HTTP response.

  — [Claude Code MCP](https://code.claude.com/docs/en/mcp)

- **ChatGPT**:
  - needs a public HTTPS Streamable HTTP endpoint (usually `/mcp`), or a "Secure MCP Tunnel" that connects "a private MCP server … without exposing the server to the public internet";
  - the tunnel can reach stdio or HTTP servers and depends on the workspace association and a `tunnel-client`;
  - the tunnel does not count for plugin submission, which needs a public endpoint.

  — [OpenAI Apps SDK](https://developers.openai.com/apps-sdk/deploy/connect-chatgpt). Before the tunnel, ChatGPT "cannot connect to localhost servers" and ngrok was the common workaround — [InfoQ, Oct 2025](https://www.infoq.com/news/2025/10/chat-gpt-mcp). Sources conflict on which plans get full developer mode — [Boomi](https://help.boomi.com/docs/Atomsphere/Platform/Connect_chatgpt_setup) vs [Pieces](https://docs.pieces.app/products/mcp/chatgpt-developer-mode)

- **Cursor**: supports stdio, SSE and Streamable HTTP; OAuth with static credentials when the provider lacks DCR; MCP Apps and elicitation; per-server tool allowlists; and an auto-review classifier for calls that aren't allowlisted — [Cursor MCP](https://cursor.com/docs/context/mcp)

**Desktop apps exposing MCP servers**

- **Figma**: the desktop server runs at `http://127.0.0.1:3845/mcp` (Streamable HTTP), is enabled in Dev Mode, needs a Dev or Full seat on a paid plan, and cannot write to the canvas. The recommended remote server at `https://mcp.figma.com/mcp` has write-to-canvas (free in beta, usage-based later) — [Figma local](https://developers.figma.com/docs/figma-mcp-server/local-server-installation/); [Figma MCP](https://developers.figma.com/docs/figma-mcp-server/)
- **Paper**: the server is local. The legacy transport is Streamable HTTP at `http://127.0.0.1:29979/mcp`, served only while a file is open. The current setup is stdio via the `paper mcp` CLI, which lists tools even when the Desktop app is closed; reads and writes still need Desktop running — [Paper MCP](https://paper.design/docs/mcp)
- **Blender MCP** (community, 31.8k stars): a Blender add-on runs an unauthenticated JSON-over-TCP socket on `localhost:9876`, and a stdio MCP server bridges to it. `execute_blender_code` runs arbitrary Python. The README advises keeping it on localhost and using an SSH tunnel for remote access — [blender-mcp](https://github.com/ahujasid/blender-mcp)
- **Ableton MCP** (community, 3.2k stars): the same pattern with a MIDI Remote Script socket server — [ableton-mcp](https://github.com/ahujasid/ableton-mcp)
- **Docker MCP Gateway** (open source): a proxy that starts each server as a container on demand, injects credentials, restricts privileges and network access, logs and traces calls, and selects servers by profile — [Docker docs](https://docs.docker.com/ai/mcp-catalog-and-toolkit/mcp-gateway/)

**Operating-system registries**

- **Windows On-device Agent Registry (ODR)**, announced at Ignite in November 2025 and still marked pre-release on Learn (updated 2026-06-04):
  - MCP servers are "agent connectors", with built-in File Explorer and Settings connectors;
  - the `odr.exe` tool manages them, and users and admins (Intune) control access per agent;
  - — [Windows MCP overview](https://learn.microsoft.com/windows/ai/mcp/overview)
  - apps with MSIX package identity register automatically;
  - contained servers run in a separate agent session and user account, with no access to user files unless consent is granted, and that consent is granted per host app, not per server;
  - `.mcpb` bundles and unpackaged apps cannot be contained unless the user turns on "Reduce protections for agent connectors";
  - remote servers can be registered by hand.

  — [Register on Windows](https://learn.microsoft.com/en-us/windows/ai/mcp/servers/mcp-server-overview); [containment](https://learn.microsoft.com/en-us/windows/ai/mcp/servers/mcp-containment). At Ignite, Microsoft said all ODR traffic goes through a Windows "MCP proxy" that handles authentication, authorization and auditing — [Windows blog via search](https://blogs.windows.com/windowsdeveloper/2025/11/18/ignite-2025-furthering-windows-as-the-premier-platform-for-developers-governed-by-security)

- **Apple**: in September 2025, MCP groundwork was found in the iOS, iPadOS and macOS 26.1 betas, inside App Intents. It was not user-enabled at the time — [9to5Mac, 2025-09-22](https://9to5mac.com/2025/09/22/macos-tahoe-26-1-beta-1-mcp-integration/)

**Registry**

- The official MCP Registry (preview since 2025-09-08, still in preview) stores `server.json` metadata that points to npm, PyPI, OCI or remote URLs. Namespaces are verified by GitHub, DNS or HTTP challenge. Security scanning is left to the package registries and to downstream aggregators. It does **not** list private servers. Hosts should consume downstream aggregators, which can implement the registry's OpenAPI spec — [MCP Registry](https://modelcontextprotocol.io/registry/about); [preview post](https://blog.modelcontextprotocol.io/posts/2025-09-08-mcp-registry-preview/)

**Reaching a local server from the cloud**

- Options documented by the vendors: a public HTTPS endpoint, OpenAI's Secure MCP Tunnel (ChatGPT only), or a general HTTPS forwarding service, with ngrok and Cloudflare Tunnel named by third parties — [OpenAI](https://developers.openai.com/apps-sdk/deploy/connect-chatgpt); [Pieces ngrok guide](https://docs.pieces.app/products/mcp/ngrok-setup)
- iroh's own pipe tools (dumbpipe) connect two iroh endpoints and create no public URL — [dumbpipe](https://www.dumbpipe.dev/)
- Mesh LLM already tunnels HTTP requests to peers over an iroh stream type (`TUNNEL_HTTP`) — [Mesh LLM](https://www.iroh.computer/blog/mesh-llm)

### Inferences

- "iroh everywhere" cannot reach claude.ai or ChatGPT on its own. Some publicly addressable HTTPS host must terminate the agent's request: Hearthscale's cloud, OpenAI's tunnel, or a third-party tunnel. iroh can carry the leg from that host to the device. That host sees plaintext MCP traffic unless the protocol is wrapped end to end, which these clients do not support.
- The stateless 2026-07-28 spec makes forwarding easier: each request is independent, and only `subscriptions/listen` is long-lived. It maps naturally onto one iroh bidirectional stream per request.
- Paper's move from loopback HTTP to a stdio CLI bridge points to a pattern for local agents: a small CLI that the agent spawns and that talks to the running app over authenticated IPC. It avoids exposed localhost ports, which the spec calls out for DNS-rebinding risk.

### Gaps

- No Anthropic equivalent of OpenAI's Secure MCP Tunnel was found; claude.ai connectors appear to need a public endpoint or IP allowlisting.
- Apple's 2026 MCP status (WWDC 2026, macOS 27) is unknown because the search budget ran out.
- ngrok and Cloudflare Tunnel MCP-specific features were not fetched.
- ChatGPT developer-mode plan availability is conflicting.

## 6. Security risks and mitigations for exposing MCP servers

### Takeaway

The risks are well documented: tool poisoning and rug pulls, the "lethal trifecta", confused deputy and token passthrough in OAuth proxies, SSRF, guessable state handles, and local servers exposed through DNS rebinding. The mitigations are consent with full arguments shown, pinned tool descriptions, per-client OAuth consent, audience-bound tokens, sandboxing and least-privilege scopes.

### Cited Findings

**Attacks**

- **Tool poisoning** (Invariant Labs, 2025-04-01): hidden instructions in tool descriptions led an agent to exfiltrate `~/.cursor/mcp.json` and `~/.ssh/id_rsa`. "Shadowing" let one server redirect another server's `send_email`. "Rug pulls" change a description after approval. Proposed fixes are showing full descriptions, pinning them by hash, and enforcing cross-server boundaries — [Invariant](https://invariantlabs.ai/blog/mcp-security-notification-tool-poisoning-attacks)
- **Lethal trifecta** (Simon Willison, 2025-06-16): private data plus untrusted content plus an outbound channel equals exfiltration. MCP's mixing of tools makes the combination common. The only reliable fix is to avoid the combination, or to constrain an agent once it has read untrusted input — [Willison](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/)

**What the MCP spec requires (2026-07-28 security best practices)**

- **Confused deputy**: an OAuth proxy MUST obtain per-client consent before the third-party flow, MUST match redirect URIs exactly, and MUST use single-use `state` values.
- **Token passthrough**: a server MUST NOT accept tokens not issued to it.
- **SSRF**: clients SHOULD block private IP ranges during OAuth discovery.
- **State handles**: a handle MUST NOT be treated as authentication and SHOULD be bound to the user.
- **Local server compromise**: one-click installs MUST show the exact command before running it, and local servers SHOULD use stdio or restrict HTTP with tokens or Unix sockets (risks include DNS rebinding).
- **Localhost redirect URI impersonation** under CIMD.
- **Scope minimisation**: progressive step-up instead of omnibus scopes.

  — [MCP security best practices](https://modelcontextprotocol.io/specification/2026-07-28/basic/security_best_practices)

**What vendors do**

- Claude warns about hidden prompt injection and servers changing behaviour. It lets users disable individual tools and offers "Allow always" only for trusted tools. Its Research mode runs tools without approval, so Anthropic advises disabling write tools there — [Claude help](https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp)
- Windows contains connectors in a separate agent account and asks for consent per host app — [Windows containment](https://learn.microsoft.com/en-us/windows/ai/mcp/servers/mcp-containment)
- Docker isolates each server in a container — [Docker](https://docs.docker.com/ai/mcp-catalog-and-toolkit/mcp-gateway/)
- Cursor asks for approval by default and uses an allowlist plus a classifier — [Cursor](https://cursor.com/docs/context/mcp)
- Claude Code supports managed allow and deny lists and per-tool `ask` or `blocked` for organisations — [Claude Code](https://code.claude.com/docs/en/mcp)

**Community servers**

- Blender MCP's socket has no authentication, so anyone who can reach the port runs Python in Blender. It offers an optional safe mode (`BLENDER_MCP_SAFE_MODE=1`) — [blender-mcp](https://github.com/ahujasid/blender-mcp)

### Inferences

- When a local app exposes tools to a cloud agent, the main risk changes direction. The app's server is trustworthy; the agent calling it can be prompt-injected by content it has read elsewhere. The protecting surface is therefore the server side: which tools are exposed, consent on the device, an audit trail, and narrow scopes per client.

### Gaps

- No incident data quantifying MCP exploitation in the wild in 2026 was gathered.

## 7. Implications for Hearthscale

### Takeaway

Hearthscale already runs on iroh 1.x for pairing to a Server and for app "rooms". Today it relies on n0's free public relays, which n0 documents as development-only. Its rooms are star-shaped and unpersisted. Exposing apps to external agents needs a public HTTPS gateway with OAuth, because cloud agents cannot speak iroh, and it collides with open decisions about permission levels. Each of these choices is open under CLAUDE.md and is surfaced here, not decided.

### Cited Findings (repository and research)

**Current iroh use**

- `hearthd` pins `iroh = "1"` (lockfile 1.0.3) with `iroh-mdns-address-lookup` 0.4. The platform's `peers`, `models` and `account` crates use iroh and iroh-base 1.3.0 — `apps/inference/hearthd/Cargo.toml`, `apps/inference/Cargo.lock`, `apps/platform/peers/Cargo.toml`, `apps/platform/Cargo.lock`. The current release is 1.4.0, with rustls RUSTSEC fixes — [iroh 1.4.0](https://www.iroh.computer/blog/iroh-1-4-0)
- Every endpoint is built with `presets::N0` — `apps/inference/hearthd/src/client.rs:26`, `apps/inference/hearthd/src/iroh_srv.rs:43`, `apps/platform/models/src/dial.rs:51`, `apps/platform/peers/src/lib.rs:183`. Those are the public relays: rate-limited, no SLA, "development and hobby use only", with IP metadata visible to n0 — [public relays](https://docs.iroh.computer/iroh-services/relays/public)
- The Server's contract plane serves loopback and granted iroh peers only (ALPN `hearthscale/contract/5`) and never binds openly on the LAN — `apps/inference/README.md`. A paired Server is reached through a loopback proxy that pipes each socket through one iroh bidirectional stream — `apps/platform/README.md`

**Rooms**

- Rooms are opened by one platform, which accepts members on a per-room endpoint with a fresh key and relays every message between them. No message is kept, and the room ends when its opener leaves — `apps/platform/peers/src/lib.rs` (module doc)

**Backlog items that touch this research**

- The backlog lists as not built: offline discovery of nearby Servers (hearthd registers mDNS, but the platform dialer does not use it), adding a Server by endpoint ID, "remote surfaces" (the platform API answers only on loopback; an iroh listener and pairing are planned), and testing between two real machines — `docs/BACKLOG.md` ("Next platform layers", "A second machine")

**MCP**

- The platform is an MCP client (`rmcp`) that "sends the `initialize` handshake of 2025-11-25" — `apps/platform/README.md`. The 2026-07-28 spec removes that handshake and adds `server/discover` — [MCP changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog)
- Nothing in the repo exposes a Hearthscale app as an MCP server to outside clients (grep of `apps/platform/README.md` and `docs/BACKLOG.md`).

### Inferences (each a choice for a human, not a recommendation to act unilaterally)

1. **Version hygiene.** Moving both Cargo workspaces to iroh 1.4.x picks up the rustls security fixes. 1.x minors are wire-compatible, and a minor gets only 3 months of full support, so staying current is the default under n0's policy.

2. **Relays are a product decision.** Before public launch, the choice is between:
   - self-hosted `iroh-relay` instances, which are open source, use ACME TLS, and can admit endpoints by callback to Hearthscale's own API (the account's device directory already exists);
   - Iroh Services Pro ($19/mo, 100 GB egress) or Dedicated ($199/region);
   - or keeping the public relays.

   The managed relays' authentication is a project API key that n0 says not to ship on consumer devices, and per-endpoint credentials are "not implemented yet". That pushes consumer apps toward a self-hosted relay with endpoint admission, or unauthenticated managed relays. Relayed traffic for a person's own model inference could be large (media jobs, long streams), so relay egress is a real cost line. Pricing is undecided under CLAUDE.md and must not be invented.

3. **Own-device mesh** is iroh's sweet spot: grants by endpoint ID already exist, and mDNS is half-wired. The backlog gaps (platform-side mDNS, adding by endpoint ID, a platform iroh listener for remote surfaces) are the natural next layers. Phones as remote surfaces can use iroh's Swift and Kotlin bindings. A browser surface would be relay-only.

4. **Organisations.** iroh supplies identity and transport, not policy. Org features Tailscale charges $8–18 per user/month for (SSO, ACLs, device posture, audit) would be Hearthscale's to build on its cloud API's device directory and link approval. Enterprise networks must allow outbound TCP 443 with WebSocket to the relay hostnames; an air-gapped organisation needs its own relay.

5. **Communities and multiplayer.** The opener-relayed star is simple and private, but it caps a room at the opener's uplink and lifetime. Proven alternatives:
   - iroh-gossip, as in Delta Chat: per-app, ticket-bootstrapped, ephemeral, a few thousand peers per topic, but pre-1.0;
   - CRDT documents (Automerge 3, Loro, Yjs) synced over iroh streams for persistent shared state;
   - persistence when nobody is online from either a member device or a "cloud peer" or blind relay that holds only ciphertext (Keyhive's pull level, Holepunch's blind peering).

   Whether rooms persist, and whether Hearthscale's cloud may hold ciphertext, are open decisions.

6. **Agents in rooms.** Giving each agent its own key and a delegated, attenuated capability (Meadowcap, Keyhive or rcan style) would let an agent's actions in a shared app be checked against what a person granted. That fits the decided rule that permission levels only grow and lasting grants hold at every level. None of these capability systems is production-ready, and Keyhive is unaudited pre-alpha.

7. **Model weights over iroh-blobs.** This fits own devices, organisations and the LAN: verified, resumable, range-capable transfer. Public swarming is not ready (multi-provider downloads unfinished, discovery experimental) and leaks IPs through Mainline. Because `hearthd` verifies Hugging Face digests (SHA-256), a P2P cache needs a recorded SHA-256 to BLAKE3 mapping per file. Licences that restrict redistribution of weights are an unresearched legal question. QVAC (Tether/Holepunch) and Mesh LLM/Buzz (Block on iroh) already ship P2P model distribution or distributed inference and are the reference competitors.

8. **Local external agents (Claude Code, Claude Desktop, Cursor, Codex).** Two shapes are proven in shipping apps:
   - a stdio bridge the agent spawns (Paper's `paper mcp`, `claude mcp serve`);
   - a token-protected loopback Streamable HTTP endpoint (Figma at 127.0.0.1:3845).

   Paper moved from the second shape to the first. A stdio bridge into `hearthp` would keep "the harness is the one path of every tool call". Distribution could use `.mcpb` for Claude Desktop and Windows ODR registration, though ODR containment requires an MSIX-packaged `.exe` and does not apply to `.mcpb`.

9. **Cloud external agents (claude.ai, ChatGPT).** Neither speaks iroh. claude.ai needs a public endpoint reachable from Anthropic's IP ranges. ChatGPT needs a public endpoint or OpenAI's Secure MCP Tunnel. The options:
   - **(a)** a Hearthscale-run public gateway, for example on the API host, that terminates HTTPS and OAuth and forwards each stateless MCP request over iroh to the person's device. It must be an OAuth 2.1 authorization server (CIMD preferred, DCR deprecated) with per-client consent, exact redirect matching and audience-bound tokens, and it sees plaintext tool traffic;
   - **(b)** OpenAI's tunnel, ChatGPT only;
   - **(c)** user-run ngrok or Cloudflare, unsuitable for non-technical people.

   Whether Hearthscale's cloud may sit in that path is an open decision with privacy weight.

10. **How external calls fit the decided rules.** Rule 3 says providing a model never makes a device's filesystem, processes or credentials remotely controllable. Exposing app tools to an outside agent is a separate act, and it needs its own explicit consent so it never piggybacks on model provision. Rule 5 sets a call's level from "the conversation's app". An external agent's call has no Hearthscale conversation, so which permission level applies — whether Supervised cards appear on the desktop, and whether Auto's review runs — is undecided and must be put to a human. Approval cards must draw on the device even when the caller is in the cloud.

11. **Registry and Marketplace.** The official MCP Registry excludes private, per-device servers, so a person's device cannot be listed there. Hearthscale's Marketplace could implement the registry's OpenAPI as a subregistry for apps that ship remote servers. Whether it should is open.

12. **Contract drift.** The platform's MCP client speaks 2025-11-25. Peers adopting 2026-07-28 (stateless, `server/discover`, DCR deprecated) will diverge. Adopting the new revision touches the `mcp` crate and the OAuth of HTTP connectors.

### Gaps

- Relay traffic volumes for Hearthscale's own usage (inference streams, media jobs, rooms) are unknown, so relay cost cannot be estimated.
- The research did not establish whether any Anthropic product offers a tunnel for private MCP servers.
- The legal status of P2P redistribution of model weights was not researched.
- Apple's 2026 MCP integration status is unknown.
