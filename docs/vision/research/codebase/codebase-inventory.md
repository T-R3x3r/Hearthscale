# Hearthscale codebase inventory against the founder's product vision

Repository: Hearthscale, branch `main`, git HEAD `311bbd4f1b2b14fad40d2d48cdf747f9b783fd3f`, committed Thu Oct 15 16:47:26 2026 +0200 ("platform README: the probe runs once the listener serves, and what starts before it waits on Fence::known, as the JS host's worker does"). Notes written 2026-10-20. Everything is from repository files; there was no web research. Each source is an absolute file path, with line numbers where they matter. The status words used throughout:

- **BUILT**: code exists and is wired.
- **PARTLY**: some pieces exist, others are missing.
- **BACKLOG**: named as not built in `docs/BACKLOG.md`.
- **ABSENT**: neither code nor a backlog entry.

Lines marked "BACKLOG Lnnn" are line numbers in `docs/BACKLOG.md` (576 lines).

## 1. App store / Marketplace ("Steam for local AI apps"), distribution, paid apps

### Takeaway

A full free Marketplace is BUILT. It covers a GitHub-release-based registry, a static scan, optional verified builds, a public catalogue, live store pages on the site, and in-client install, update and consent. It lists four kinds: app, headless app, connector and theme. Paid apps are only a disclosure flag (`payment: free|optional|paid`). The BACKLOG says no purchase, entitlement, price, payout or provider integration is written. Ratings and download counts are BACKLOG, and the live deploy of the Marketplace is BLOCKED (`deploy.yml` is dispatched by hand).

### Cited Findings

- The cloud api's registry polls each publisher's GitHub releases every five minutes: "a repository becomes one entry per package it releases, a five-minute conditional poll notices a release, and a scan that fails withholds that version and leaves the listed one standing." — [apps/api/src/market/registry.ts](../../../../apps/api/src/market/registry.ts) (header); [apps/api/README.md](../../../../apps/api/README.md) ("`src/market/` is the Marketplace's registry: a five-minute poll of each publisher's GitHub releases…")
- The scan reads "one zip of a release, read as the built code the machine will run, against the archive rules, the manifest, the files it names, the imports it may take, the code it may not run, the hosts its environment allows, concealment… Nothing a publisher wrote is executed." — [apps/api/src/market/scan.ts](../../../../apps/api/src/market/scan.ts) (header)
- In verified builds, "GitHub's own runner checks the tag out, builds the package the way `hearthscale pack` does and compares every file with the release's asset… a match writes the listing's verified mark." — [apps/api/src/market/verify.ts](../../../../apps/api/src/market/verify.ts) (header)
- The api routes are `GET /market`, `GET /market/mine`, `POST /market/submit`, `/market/:id/check|rescan|source|verified`, `GET /market/:id`, `/market/:id/versions`, and the admin routes `PUT /admin/market/:id/featured` and `DELETE /admin/market/:id`. The catalogue is "public and every origin may read it". — [apps/api/src/routes/market.ts](../../../../apps/api/src/routes/market.ts) L79–302
- DB table `market_entry`:
  - kind check: `in ('app', 'headless', 'connector', 'theme')`
  - states: `'listed' | 'withheld' | 'archived' | 'removed'`
  - a `featured` boolean, `repo` and `sourceRepo`
  - no price, sales or download columns

  Table `market_scan` holds the findings. — [packages/db/src/schema.ts](../../../../packages/db/src/schema.ts) L200–295

- The site's store pages are "rendered on every request from the live catalogue… Every page has a Markdown twin". — [apps/api/src/routes/market-site.tsx](../../../../apps/api/src/routes/market-site.tsx) (header)
- The platform's Marketplace client works like this:
  - "the conditional GET that replaces it wholesale, and `<data>/market.json`… an app or a headless app is adopted into `<data>/apps` and enabled, and a connector becomes a configuration of the connectors. The store asked the person with every consent fact before the call, and the installer refuses an entry whose facts disagree with the manifest. A package's `recommends` are installed beside it…"
  - The catalogue URL is fixed: `const REGISTRY_URL: &str = "https://hearthscale.com/api/market";`, with "`HEARTHSCALE_MARKET_URL` points a scratch daemon at another."
  - It refreshes every 6 hours.

  — [apps/platform/apps/src/market.rs](../../../../apps/platform/apps/src/market.rs) L1–17, L51–54

- Publishing requirements: "A public GitHub repository owned by you or an organisation you're a public member of… Source may stay private; the release repository must be public." CLI `hearthscale publish [dir]` "Packs, tags the commit and creates the GitHub release." — [apps/landing/docs/developers/publish/index.md](../../../../apps/landing/docs/developers/publish/index.md) L14–18; [apps/landing/docs/developers/reference/cli.md](../../../../apps/landing/docs/developers/reference/cli.md) L23–24
- The payment field exists only as a listing fact. Rust: "/// What a listing discloses about money, never a price: nothing is paid, something behind it is, or the whole of it is. `pub enum PaymentKind { Free, Optional, Paid }`". The manifest has `pub payment: Option<PaymentKind>`, and a catalogue entry has `pub payment: PaymentKind`. — [apps/platform/contract/src/app.rs](../../../../apps/platform/contract/src/app.rs) L95, L218–226; [apps/platform/contract/src/catalogue.rs](../../../../apps/platform/contract/src/catalogue.rs) L183, L277
- The UI shows `{ label: 'Price', value: PAYMENT_LABELS[entry.payment] }`. — [packages/ui/src/market/MarketDetail.tsx](../../../../packages/ui/src/market/MarketDetail.tsx) L378, L420
- User docs: "Prices are marked **Free**, **Optional payment** or **Paid**, with details in the README." and "Every package downloads from its publisher's GitHub releases." — [apps/landing/docs/marketplace/index.md](../../../../apps/landing/docs/marketplace/index.md) L22, L30
- The site claims a purchase flow that does not exist in code:
  - "Each developer sets the price of their own app, and a purchase pays that developer."
  - "Other apps can be downloaded or purchased from the App Marketplace. Pricing is up to the developer, and purchases support third-party developers."

  — [apps/landing/src/App.tsx](../../../../apps/landing/src/App.tsx) L542, L600–603

- Integration test `09-market.test.ts` covers the in-client Marketplace against a stand-in catalogue (`HEARTHSCALE_MARKET_URL`). — [integration-tests/tests/platform/09-market.test.ts](../../../../integration-tests/tests/platform/09-market.test.ts) L167
- BACKLOG quotes for this element:
  - L459–460: "**Paid plans, entitlements, seats and billing.** The prices are stated on the site; the plan button leads nowhere, and nothing charges them."
  - L461–463: "**Paid apps, and the headless apps bundled with them.** Allowed as a listing fact (`payment`); no purchase or entitlement check is written. It stands on the entitlements of the paid plans."
  - L452: "**Ratings and download counts on Marketplace listings.**"
  - L270–272: "**Updates for installed connectors.** The Marketplace page reads versions only from app records, so an installed connector shows no Update there, and the automatic update run skips connectors."
  - L338–340: "**Native binaries in a package.** A `binaries` manifest field, after the Marketplace's verified-source pipeline builds per-target artifacts; it builds one package per tag."
  - L344–346: "**The `vm` environment kind.** The manifest names it and the catalogue marks an app that asks for it unavailable; nothing runs it."
  - L164–170: "**The first-party apps on their `main`.** The platform takes only manifest api 6. Ash, Browser and Schedules are api 4 on their `main` and Artifacts is api 1, so the platform refuses all four… Each needs its `main`, a tag and a publish."
  - L114–118: "**Secrets for MCP servers.** No form takes the secrets that a server's `env` names: a connector installed from the Marketplace gets none…"
  - L70–73: "**CSS escapes in the theme lint.** Neither copy of the lint (`checkThemeFiles`…, which the Marketplace scan and the client's theme install use…) decodes CSS escapes…"
  - L407–409: "**The theme update over a broken Marketplace theme.**"
  - L472–474: "**An operator console.** The api's `/admin` routes list accounts, set roles and feature or remove Marketplace entries, but no page calls them…"
  - L482: "**The design pass over the store**, on the site and in the client."
  - L549–555: "**The live deploy.** `deploy.yml` is dispatched by hand. The site, the documentation, the Marketplace's migrations, the store's live pages… of `main` are not deployed."
- CLAUDE.md constraints:
  - Decision 6 helps here: "Hearthscale and its first-party apps (Ash, Browser, Files, Diff, Terminal, Schedules and Artifacts) are free; a Supporter plan at 5 USD a month; a licence for organisations at 20 USD per user a month or 200 USD per user a year. Cloud models and every other paid service are undecided, and nothing invents a price for them."
  - Decision 7: "Every package is an app… 'Plugin' is not a word of the product… This repository holds no UI of a particular app."
  - The closing rule: "Everything else is open and must not be assumed." So a revenue share, payout model or payment provider needs a human decision.

  — [CLAUDE.md](../../../../CLAUDE.md)

### Inferences

- The "Steam" basics are in place: catalogue, publisher pipeline, scan, verified builds, one-click install with consent facts, auto-update, featured entries, and bundles via `recommends`. The commerce half is missing entirely: purchase, entitlement, licence keys, refunds, payouts, sales stats, ratings and download counts.
- Distribution is anchored to public GitHub releases and one hard-coded catalogue URL. A Steam-like store with paid or private binaries would have to answer where paid artifacts live, since a public GitHub release is downloadable by anyone. Entitlement checks would then need either a gated download host or a platform-side check.
- BACKLOG orders paid apps after "the entitlements of the paid plans", so paid apps depend on account billing being built first.

### Gaps

- Which payment provider is intended is not in the repo. The legal text says only "processed by a payment provider" ([apps/landing/src/legal.tsx](../../../../apps/landing/src/legal.tsx) L152).
- No revenue-share percentage or payout terms are stated anywhere in the repo.

## 2. Central personal agent that delegates to apps and remembers everything (Ash, memory)

### Takeaway

Ash is a first-party Marketplace app kept in a separate repository. This repo contains none of its code (CLAUDE.md decision 7). The platform gives every agent several mechanisms (all BUILT):

- Calls to other apps' tools through `tool_search`/`tool_call`.
- Helpers through `spawn_agent`.
- Conversations started in another app through `ctx.sessions.create`.
- Skills.
- Memory, which is scoped per app and per project.

A cross-app "remembers everything" store is BACKLOG ("A shared index"). Agent memory is partitioned by app on purpose, and the floor between apps' memory stores is itself a Safety backlog item.

### Cited Findings

- On the landing page, Ash is "a powerful general-purpose agent built for Hearthscale and local models"; it is installed from the Marketplace. — [apps/landing/src/App.tsx](../../../../apps/landing/src/App.tsx) L600–601; [apps/landing/docs/app/start/install.md](../../../../apps/landing/docs/app/start/install.md) L65–75
- Ash's code is not in this repo: "This repository holds no UI of a particular app." (CLAUDE.md decision 7). BACKLOG L164–170 places Ash in its own repo, where it is "api 4 on their `main`" with views on the branch `parity/c3`.
- Memory is per app:
  - "Memory: the roots an agent keeps durable facts in, one store per app and project under `<data>/roots/<app>/project-<id>/`, and one user-wide store per app under `<data>/roots/<app>/user/` for the conversations outside projects, which the person switches on per app on the Memory page. A store holds `index.md`, one line per fact, and one Markdown file per fact; only the index enters a prompt… Every change keeps the previous version… under `.previous/`."
  - The user-wide switch "is off after a new install".

  — [apps/platform/harness/src/memory.rs](../../../../apps/platform/harness/src/memory.rs) L1–9; [apps/landing/docs/app/settings/memory.md](../../../../apps/landing/docs/app/settings/memory.md) L24–34

- Memory tool: "The `memory` tool's `remember` action saves a title and fact; `forget` removes a note by title. The prompt includes an index, and `read` opens notes." — [apps/landing/docs/developers/apps/agent.md](../../../../apps/landing/docs/developers/apps/agent.md) (section "Keep notes across conversations")
- Delegation to other apps' tools:
  - "Offer tools and skills through `capabilities`. Other apps discover and call them without importing your code. Calls use the caller's permission level."
  - Headless apps "offer tools to attached apps, initially every app with an agent."
  - "`tool_search` finds definitions without asking the user. `tool_call` calls one or more tools with arguments."

  — [apps/landing/docs/developers/apps/capabilities.md](../../../../apps/landing/docs/developers/apps/capabilities.md) L6–13, L41–49

- Cross-app conversations: "With `sessions.create`, you can also start conversations in other apps… `ctx.sessions.create({ app: 'ash', … })`… The conversation uses the target's agent, tools, roots and level. It appears in the target app with your app as `startedBy`." — [apps/landing/docs/developers/apps/sessions.md](../../../../apps/landing/docs/developers/apps/sessions.md) L47–68
- Schedules (a first-party app) runs tasks in a chosen app with a chosen model. — [apps/landing/docs/app/use/schedules.md](../../../../apps/landing/docs/app/use/schedules.md) L1–23
- Projects: the default agent's conversations can be filed into projects (`agent.projects: true`). — [apps/landing/docs/developers/apps/manifest.md](../../../../apps/landing/docs/developers/apps/manifest.md) L90
- Naming collision: hearthd's `memory/` module is the RAM/VRAM budget broker, not agent memory. — [apps/inference/README.md](../../../../apps/inference/README.md) "Memory"
- BACKLOG quotes for this element:
  - L201–206: "**A shared index.** One store of text for every app, with vectors, keyword search and rerank, file watching and re-indexing, and results that carry their source and page, so files, meetings, notes and memory are searched in one place. The Server computes embeddings and reranks, and nothing stores or searches for apps."
  - L247–252: "**Handoff to agents.** One way for an app or an outside event to start a turn in any app's agent with material and its source (selected text, a screenshot, a transcript, files; what comes from the screen marked untrusted) and to name where the answer goes… `ctx.sessions.create` starts a conversation with text only."
  - L11–14: "**The floor over other apps' memory stores.** The floor does not cover `<data>/roots`, so at Full access an agent of one app writes into another app's memory store with no card."
  - L213–219 (Capture), L229–231 (Desktop context), L232–236 (Desktop actions), L236–242 (Triggers and events), L243–246 (Overlays and popovers): the "always-on assistant" foundations, all not built.
  - L278–280: "**'Always loaded' connectors.** A connector's tools reach an agent only through the bridge's `tool_search` and `tool_call`…"
  - L475–479: "**A scheduled run that schedules again.** … Whether a run may create schedules is not decided; the guard belongs to the Schedules app."
  - L411–412: "**A product tour; importing data from another AI app; restoring a profile from another machine.**"
- CLAUDE.md constraints:
  - Decision 7 (apps own their UI; no first-party app UI in this repo).
  - Decision 9 ("The shell owns the chat, the composer, the approval cards and the live terminal").
  - Decision 5: lasting grants and levels apply per app ("The level of a call is the level of the conversation's app").

### Inferences

- The delegation plumbing a central agent needs is BUILT and generic (capability bus, cross-app sessions, typed results via `finish`). "Ash as hub" is therefore mostly a product and design decision inside Ash's own repository.
- "Remembers everything" conflicts with the current per-app memory partition and the planned per-app floor (BACKLOG L11–14). The planned "shared index" (L201–206) is the seam where cross-app recall would live. It is a foundation that is not yet built.

### Gaps

- Ash's manifest, prompt and current capabilities cannot be checked from this repo, because it lives in another repository that is not attached.

## 3. iroh networking: own devices, org networks, communities, multiplayer inside apps

### Takeaway

iroh is BUILT in three places:

1. hearthd serves the inference contract over iroh to granted peers. It uses mDNS plus n0 discovery and is gated by per-endpoint grants and "knocks".
2. The platform dials a paired Server over iroh and tunnels HTTP through a loopback proxy.
3. The platform's `peers` crate implements app "rooms": multiplayer between the same app on different computers, joined by a `hearthscale://join` ticket. A ticket can be passed to any person, with no account needed.

The account directory in `apps/api` lists an account's linked devices (platform and inference endpoint ids) for discovery only. Platform-to-platform session access ("Remote surfaces"), offline discovery and adding by endpoint id are BACKLOG. Org networks and communities (groups, ACLs, membership beyond a single account or ad hoc tickets) are ABSENT.

### Cited Findings

- iroh crate versions:

  | Workspace                        | Cargo.toml                                                                                                                                                                                     | Cargo.lock                                                                                |
  | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
  | `apps/platform`                  | `iroh = "1.3.0"` in `peers/Cargo.toml` L20 and `models/Cargo.toml` L23; `iroh-base = { version = "1.3.0", default-features = false, features = ["key", "relay"] }` in `account/Cargo.toml` L20 | iroh 1.3.0, iroh-base 1.3.0, iroh-dns 1.3.0, iroh-relay 1.3.0, iroh-metrics 1.0.2         |
  | `apps/inference`                 | `iroh = "1"` and `iroh-mdns-address-lookup = "0.4"` in `hearthd/Cargo.toml` L37–38                                                                                                             | iroh 1.0.3, iroh-base/dns/relay 1.0.3, iroh-mdns-address-lookup 0.4.0, iroh-metrics 1.0.1 |
  | `apps/installer`, `apps/srt-win` | none                                                                                                                                                                                           | none                                                                                      |

  No `iroh-blobs`, `iroh-gossip` or `iroh-docs`. — [apps/platform/Cargo.lock](../../../../apps/platform/Cargo.lock); [apps/inference/Cargo.lock](../../../../apps/inference/Cargo.lock)

- Relays: every endpoint is built with `Endpoint::builder(presets::N0)`, iroh's default n0 relays and discovery. No custom relay map or self-hosted relay is configured. — [apps/platform/peers/src/lib.rs](../../../../apps/platform/peers/src/lib.rs) L183; [apps/platform/models/src/dial.rs](../../../../apps/platform/models/src/dial.rs) L51; [apps/inference/hearthd/src/iroh_srv.rs](../../../../apps/inference/hearthd/src/iroh_srv.rs) L43; [apps/inference/hearthd/src/client.rs](../../../../apps/inference/hearthd/src/client.rs) L26
- hearthd's iroh server:
  - "The iroh transport: the identical contract router served over iroh. Each accepted bi-stream carries one HTTP/1.1 connection. A peer without a grant is refused the moment it dials, and its knock is recorded."
  - "The device keypair… The public half is the device's identity everywhere: grants, pairing, the directory service."
  - "mDNS runs beside the n0 preset's DNS lookup, so two devices on one LAN find each other with no internet at all."

  — [apps/inference/hearthd/src/iroh_srv.rs](../../../../apps/inference/hearthd/src/iroh_srv.rs) L1–5, L19–21, L38–49

- Grants are a flat list of endpoint ids: "Standing grants: the endpoint ids allowed to dial this device over iroh." Knocks: "the one answer to one knock writes the standing grant or records the refusal". — [apps/inference/hearthd/src/grants.rs](../../../../apps/inference/hearthd/src/grants.rs) L1–2; [apps/inference/hearthd/src/knocks.rs](../../../../apps/inference/hearthd/src/knocks.rs) L1–4
- Contract over iroh: `CONTRACT_VERSION = "5.0.0"`, `LOOPBACK_PORT = 7283`, `IROH_ALPN = b"hearthscale/contract/5"`. — [apps/inference/hearthd/src/contract.rs](../../../../apps/inference/hearthd/src/contract.rs) L8–15. Also "One protocol, two transports: loopback HTTP on one machine, the identical protocol over an iroh stream between paired devices." — [packages/contract/README.md](../../../../packages/contract/README.md) L122–124
- The platform's dialer: "reaches a paired Server by its endpoint id and pipes each socket of a local loopback listener through one outbound bi-stream… The endpoint it binds advertises no ALPN and accepts nothing." — [apps/platform/models/src/dial.rs](../../../../apps/platform/models/src/dial.rs) L1–6
- Account link: "The linked identity is the machine's iroh key… linking binds no listener. Linking grants nothing". The machine's iroh secret is minted into the OS keychain as `iroh-secret`. — [apps/platform/account/src/lib.rs](../../../../apps/platform/account/src/lib.rs) L1–5; [apps/platform/authority/src/secrets.rs](../../../../apps/platform/authority/src/secrets.rs) L206–212
- Device directory in api: "Discovery only: the listing carries public keys and names, never authority — connecting to a listed device still passes its grant check and consent." `GET /directory/devices` returns `{endpointId, kind, name, self}` for the account's non-revoked devices. — [apps/api/src/routes/directory.ts](../../../../apps/api/src/routes/directory.ts) L8–12, L38–60
- `linked_device.kind` is `'platform' | 'inference'` ("Which of a machine's two identities a row names"). — [packages/db/src/schema.ts](../../../../packages/db/src/schema.ts) L134–155
- Device link flow: "A device starts a link, a signed-in account with a name approves it on the site's `/link/<id>` page, and the device completes it with its code verifier and ed25519 signature." — [apps/api/src/routes/link.ts](../../../../apps/api/src/routes/link.ts) L17–24
- Rooms for apps (multiplayer):
  - "Rooms for apps over iroh: an app on this platform and the same app on other computers, joined by a ticket the person passes on. The platform that opens a room accepts its members on an endpoint of the room's own and relays every message between them… Each endpoint has a key made for it, so a room tells its members nothing of this machine's other identities and two rooms cannot be linked… No message is kept. A room lives while its opener's daemon runs…"
  - `ROOM_ALPN = b"hearthscale/room/1"`.

  — [apps/platform/peers/src/lib.rs](../../../../apps/platform/peers/src/lib.rs) L1–18, L47

- Ticket: "It is a `hearthscale://join` link… carries the room, the secret the opener admits members by, and where the opener's endpoint is reached." — [apps/platform/peers/src/ticket.rs](../../../../apps/platform/peers/src/ticket.rs) L1–5
- Message cap: `PEER_MESSAGE_BYTES = 64 * 1024`. — [apps/platform/contract/src/peers.rs](../../../../apps/platform/contract/src/peers.rs) L9
- The routes refuse an app that "does not name `peers` in `uses`". — [apps/platform/peers/src/routes.rs](../../../../apps/platform/peers/src/routes.rs) L1–4
- SDK: `ctx.peers.list/send/leave/on('message'|'changed'|'ended')`. "Backends cannot create or join rooms." Creation and joining need a user click, and joining needs Hearthscale's own confirmation sheet "at every permission level"; "admits only the same app ID". — [packages/app/src/index.ts](../../../../packages/app/src/index.ts) L312–330; [apps/landing/docs/developers/apps/peers.md](../../../../apps/landing/docs/developers/apps/peers.md)
- User docs: "Send the link to the other person… A room grants no access to files, models or other apps." — [apps/landing/docs/app/use/apps.md](../../../../apps/landing/docs/app/use/apps.md) L77–90
- The platform API is bound to loopback only: `TcpListener::bind(SocketAddr::from(([127, 0, 0, 1], port)))`. — [apps/platform/hearthp/src/boot.rs](../../../../apps/platform/hearthp/src/boot.rs) L286
- Principals know no remote peer: `PrincipalRef { Surface, App, View, Core }`. — [apps/platform/contract/src/principal.rs](../../../../apps/platform/contract/src/principal.rs) L12–17
- No integration test exercises rooms (grep for "rooms" in `integration-tests/tests` finds nothing).
- BACKLOG quotes for this element:
  - L332–337: "**Remote surfaces.** The platform's API answers only on loopback. An iroh listener and pairing with the confirm as a gesture in the desktop, `hearthscale pair` and `unpair`, attachments registered by a paired peer, and a second desktop driving sessions and answering cards with the person's full authority; then surfaces on a phone or in a chat channel that show cards, questions and results and take the answers."
  - L324–328: "**Adding a Server by its endpoint id.** Settings → Providers → Add a computer lists only the computers on the signed-in account and has no field for an endpoint id…"
  - L329–331: "**Offline discovery of nearby Servers.** hearthd registers mDNS; the platform's iroh dialer does not use it, and no surface lists a nearby Server."
  - L150–152: "**A paired Server after it restarts.** A paired Server whose computer restarts, or whose Server updates, is not dialled again…"
  - L464–465: "**Signed directory reads; linked-device expiry.** The device directory answers rows with no signature, and a linked device has no expiry."
  - L535–538: "**A second machine.** The remote engine over iroh is verified only by dialling this machine's own Server, and an app's rooms only between two daemons on this machine; pairing, proxying, remote plan approval and rooms between two real machines are untested."
  - L549–556 (live deploy): "…the device-link page of `main` are not deployed… its directory names no account usage id, so a 0.2.0 that signs in shows 'Your computers are not available right now.'"
- CLAUDE.md constraints:
  - Decision 3 ("providing a model never makes a device's filesystem, processes or credentials remotely controllable").
  - Code principle 3: the contract "breaks **loudly**: a peer on an older major is told so in the handshake and must fail visibly… Do not add capability negotiation or optional-field gates to accommodate a peer nobody is running."

### Inferences

- **User-to-user connections:** they already happen, but only through rooms. A room is ad hoc, has a single host that relays all messages, is limited to one app id, keeps no history, ends when the host quits, and has no notion of identity beyond a per-room random key.
- **Org networks:** an "org network" or "community" layer would need new foundations: group identity, membership and ACLs over endpoint ids, persistent or shared state, and probably gossip or blob layers that are not in the dependency tree.
- **Mixed-version peers:** the loud-break contract rule matters more as networks span many people's machines on mixed versions.
- **Relay dependence:** all connectivity depends on n0's public relays (`presets::N0`). An organisation-private relay is not configured anywhere.
- **Platform-to-platform:** this is BACKLOG-planned only as "Remote surfaces" (the same person's devices with full authority), not as multi-user.

### Gaps

- Whether rooms have ever run between two real machines: BACKLOG L535–538 says untested.

## 4. Pooling devices / distributed inference / routing requests to another machine

### Takeaway

"Use another computer's Server" is BUILT: a paired Server becomes one more provider in the platform's registry, and its models show up in pickers. A remote install request is half-built: the Server inbox exists, but no platform sends to it. Nothing pools devices. There is no sharded or tensor-parallel inference, no llama.cpp RPC, no load balancing or failover across Servers, and no request routing beyond a fixed choice of model card. These are ABSENT and not in BACKLOG.

### Cited Findings

- Registry: "every source of model cards this daemon reaches, merged into one catalogue under one id scheme, `<provider>/<model>`… a paired Server is a record dialled over iroh by its endpoint id; Ollama and LM Studio are found on their ports; an OpenAI-compatible endpoint is a record the person wrote." — [apps/platform/models/src/registry.rs](../../../../apps/platform/models/src/registry.rs) L1–9
- `ProviderKind { Hearthd, Ollama, Lmstudio, OpenaiCompatible }`. — [apps/platform/contract/src/models.rs](../../../../apps/platform/contract/src/models.rs) L39–44
- A paired Server's location is `ModelLocation::Lan` ("iroh dials an endpoint id, and the machine is one the person owns"). — registry.rs L164–170
- The automatic model pick takes "the first one an agent's author recommends, else the first" card in catalogue order, skipping cards "whose Server says this computer cannot hold it". It is single-choice, not balancing. — registry.rs L668–700
- Effective-model order: conversation model, app model, user default, agent's recommended, other catalogue models. — [apps/landing/docs/developers/apps/models.md](../../../../apps/landing/docs/developers/apps/models.md) "Which model runs"
- User flow:
  - Link the Server.
  - Link the desktop.
  - "Settings → Providers → Add a computer".
  - Approve on the Server ("Signing in to the same account doesn't automatically grant access").
  - "Its prompts reach the Server. It cannot reach the Server's files, commands, credentials or settings; tools always run on the computer that hosts the app."

  — [apps/landing/docs/server/sharing/index.md](../../../../apps/landing/docs/server/sharing/index.md) L8–43

- Remote install requests on the Server: "An app on an approved computer can ask this Server to install a model and its runtime… Approve… Deny… expires one hour after it was prepared." — [apps/landing/docs/server/sharing/requests.md](../../../../apps/landing/docs/server/sharing/requests.md). Plans: "the requester is the channel's principal (`loopback`… the endpoint id for a granted peer). `/control/plans` serves prepare, read, submit, cancel and delete." — [apps/inference/README.md](../../../../apps/inference/README.md) "Plans"
- The Server CLI can dial another device: "`hello` checks a device's handshake and `chat` streams one prompt's answer, over loopback or, with `--node`, over iroh to another device." — [apps/inference/README.md](../../../../apps/inference/README.md) "The command line"; [apps/inference/hearthd/src/cli/mod.rs](../../../../apps/inference/hearthd/src/cli/mod.rs) L124–184
- Usage telemetry records the origin: `model_usage` has `origin: z.enum(['this_computer', 'another_computer'])`. — [packages/contract/src/telemetry.ts](../../../../packages/contract/src/telemetry.ts) L360–371
- Runtimes, from `apps/inference/engine-set.json`:
  - llama.cpp b10825: Vulkan, CUDA, CPU-arm64, Metal, ROCm; "server" shape.
  - stable-diffusion.cpp master-841-6b3edaa: "job" shape.
  - whisper.cpp b5130: CPU.
  - sherpa-onnx v1.13.8: CPU.
  - A managed-Python Diffusers worker for music.

  "One build is selected per family and one runs at a time." — [apps/inference/engine-set.json](../../../../apps/inference/engine-set.json); [apps/inference/README.md](../../../../apps/inference/README.md) "Runtimes"

- Memory broker: "`memory/` keeps one budget for the whole computer". It is per machine, with no cross-machine planning. — [apps/inference/README.md](../../../../apps/inference/README.md) "Memory"
- A grep for `rpc-server|--rpc|tensor parallel|pipeline parallel|distributed|load balanc|failover|exo|petals` finds no inference code. "Shard" appears only for GGUF shard files and the asset store.
- The landing page's enterprise copy says "One capable machine running Hearthscale Server can serve inference to an entire team." — [apps/landing/src/App.tsx](../../../../apps/landing/src/App.tsx) L985–986
- BACKLOG quotes for this element:
  - L256–262: "**An app that needs a model that is not installed.** … With the person's yes, the platform installs a model on this computer's Server, or sends an install request to a paired Server, whose request inbox (`hearthd requests`, `/control/plans`) exists and has no sender."
  - L220–227: "**Real-time and priority models.** … priority classes so interactive work goes before batch jobs; an app's request to keep a model loaded…"
  - L372–376: "**The recommended model per computer**, from the computer's specs and a list of recommended models per kind of computer…"
  - L522–524: "**vLLM and MLX as runtimes.** Designed as managed-Python packages with the one-process-per-model server shape; nothing is written, for want of a Linux NVIDIA box and a Mac."
  - L466–468: "**Cloud models through the Server; a first-party Hearthscale cloud endpoint; per-model options…** Cloud providers are reached only from the platform."
  - L535–538 ("A second machine… pairing, proxying, remote plan approval… untested").
- CLAUDE.md constraints:
  - Decision 3 helps: inference sharing is cleanly separated from action.
  - Decision 4: "Runtimes ship in `apps/inference/engine-set.json`, and a new kind of runtime comes with a release… Nothing in code names a specific fork or model." A distributed runtime such as llama.cpp RPC would be a new kind of runtime that ships with a release.

### Inferences

- The architecture is ready for "pick which of my computers runs this". It is not ready for pooling: splitting one model across machines, or a scheduler over several Servers. Pooling needs a new runtime shape (for example llama.cpp's RPC backend, which would be a new runtime kind under decision 4) and a cross-machine broker. Today's memory broker is strictly one-machine.
- Request routing to another machine is user-chosen per provider card. Automatic routing, health-based failover or queueing across Servers would be new.

### Gaps

- Whether the founder's "pooling" means sharded single-model inference or a multi-Server scheduler is not stated in the repo.

## 5. Agent swarms and multi-agent orchestration

### Takeaway

Bounded multi-agent features are BUILT: helpers (`spawn_agent`/`message_agent`/`wait_agents`/`stop_agent`), named agents per app, typed results through `finish`, backend-driven conversations in other apps, and Schedules. The helper design caps it hard: at most four open helpers, helpers cannot spawn helpers, and the parent's turn budget is shared. Swarms (many agents, recursive delegation, agents across machines) are ABSENT and not in BACKLOG.

### Cited Findings

- Helpers: "the sessions an agent starts with `spawn_agent` and steers with `message_agent`, `wait_agents` and `stop_agent`. A helper runs in a session of its own under the calling app… What it spends counts against the budget of the parent's turn… A helper starts no helpers of its own, and a conversation keeps four open at most." — [apps/platform/harness/src/helpers.rs](../../../../apps/platform/harness/src/helpers.rs) L1–13
- Developer docs: "Up to four helpers can be open. Helpers cannot delegate further. Their usage counts against the parent's latest turn budget… Stopping the parent stops its helpers." — [apps/landing/docs/developers/apps/agent.md](../../../../apps/landing/docs/developers/apps/agent.md) L87–96
- Budget: `"budget": { "tokens": 200000, "rounds": 40 }`; "`tokens` counts the turn and helpers, including tool model calls…" — agent.md "Set a turn budget"
- Named agents (`agents` map) with `result` schemas. — [apps/platform/contract/src/app.rs](../../../../apps/platform/contract/src/app.rs) L353–370 (`AgentDefinition`: name, description, model, prompt, compaction, skills, tools, roots, budget, projects, result)
- Programs: "Limits: ten minutes, 200 calls and 1 MB output per program; four concurrent programs". — agent.md L80–85
- Integration test `17-helpers.test.ts` exists. — [integration-tests/tests/platform/17-helpers.test.ts](../../../../integration-tests/tests/platform/17-helpers.test.ts)
- BACKLOG quotes for this element:
  - L79–82: "**The reply of a turn that ended with none.** `wait_agents` and a backend's `sessions.wait` answer a turn that ended before its first reply… with the text of an earlier turn's reply."
  - L83–85: "**Turn and call ids with a collision check.** They are 32-bit random ids with no check…"
  - L295–296: "**A turn's budget on screen.**"
  - L475–479: "**A scheduled run that schedules again.** … an every-minute schedule that does so multiplies."
  - L247–252: "**Handoff to agents.**"
- CLAUDE.md constraints:
  - Decision 11: "The harness is the one path of every tool call, the consent check included."
  - Decision 5: what needs a yes is the same at every level; Auto sends it to a review.
  - Decision 3 blocks remote action: "providing a model never makes a device's filesystem, processes or credentials remotely controllable", and the docs say "tools always run on the computer that hosts the app".

### Inferences

- Orchestration inside one daemon is solid but intentionally shallow, with a depth of 1 and a width of 4. A swarm would need a design change to those caps and to budgeting.
- A swarm that executes tools on other people's machines collides with decision 3 and with the loopback-only platform API. Agents across machines would need "Remote surfaces"-style platform-to-platform links plus a new authority model.

### Gaps

- None found in the repo regarding planned swarms. There is no design note or backlog entry.

## 6. Confidentiality of work run on someone else's machine

### Takeaway

ABSENT and not in BACKLOG. The docs say plainly that prompts sent to a paired Server are visible to that Server ("Its prompts reach the Server"). Room messages are relayed in clear (to the platform layer) through the opener's daemon. There is no TEE, attestation, encryption at the inference layer, or any other confidential-computing code. What exists is transport security and isolation of action.

### Cited Findings

- "An approved computer can list the Server's models and send them requests. Its prompts reach the Server. It cannot reach the Server's files, commands, credentials or settings; tools always run on the computer that hosts the app." — [apps/landing/docs/server/sharing/index.md](../../../../apps/landing/docs/server/sharing/index.md) L43
- Rooms: "Connections are encrypted; the host forwards messages to other members." and "a message is data the platform hands to the app without reading it. No message is kept." — [apps/landing/docs/developers/apps/peers.md](../../../../apps/landing/docs/developers/apps/peers.md) L6–8; [apps/platform/peers/src/lib.rs](../../../../apps/platform/peers/src/lib.rs) L9–12
- The Server's contract plane "serves authenticated loopback and granted iroh peers, and never an open bind on the local network". — [apps/inference/README.md](../../../../apps/inference/README.md) "Interfaces"
- Measurement records keep "No prompt, answer, file name or path". — [apps/inference/README.md](../../../../apps/inference/README.md) "Memory"
- Diagnostics are "redacted by default". — same, "Interfaces"
- A grep for `attestation|enclave|TEE|SEV-SNP|TDX|confidential|homomorphic|end-to-end encrypt` returns no relevant hits. The only "tee" hit is the shell command in the judge's rule table.
- Site claim: "We never see your conversations, prompts or files: Hearthscale runs on your computers, and they stay there." — [apps/landing/src/App.tsx](../../../../apps/landing/src/App.tsx) L547
- CLAUDE.md decision 3: "**Inference and action are separate concerns**: providing a model never makes a device's filesystem, processes or credentials remotely controllable." This protects the host from the requester, not the requester's data from the host.

### Inferences

- Today's trust model assumes the Server belongs to "the machine… one the person owns" (registry.rs L164–166). Running work on someone else's machine, whether a community or a marketplace of compute, breaks that assumption. It needs a new foundation: an attested runtime or confidential VM, prompt encryption to an attested key, or a policy that restricts remote inference to trusted owners. None of this exists, and BACKLOG does not mention it.
- The `vm` environment kind (BACKLOG L344–346, "waits on the device tests of the on-device VM study") concerns isolating apps locally, not confidentiality for remote inference.

### Gaps

- No design or decision about confidential remote inference exists in the repo.

## 7. Model marketplace / model catalogue / model sharing

### Takeaway

PARTLY. There is a small curated catalogue (`apps/inference/catalog.json`, 4 models, 3 hardware tiers). Hugging Face Explore and download are BUILT, with pinned commits and verified digests, as are curated speech packs, local GGUF import, runtime forks added by repository, and crowd-sourced weekly performance reports. There is no model marketplace (no third-party model listings, no paid models, no model entries in the Marketplace's kinds). There is no model sharing between devices or users: each Server downloads its own copy, and nothing transfers weights peer to peer.

### Cited Findings

- `apps/inference/catalog.json` is `catalogVersion: "2026-09-08"` and has 4 models:

  | Id                             | Role    | Source                                      |
  | ------------------------------ | ------- | ------------------------------------------- |
  | `hearthscale/qwen3-4b`         | chat    | Qwen/Qwen3-4B-GGUF                          |
  | `hearthscale/qwen3-0.6b`       | utility | Qwen/Qwen3-0.6B-GGUF                        |
  | `ggml-org/qwen2.5-vl-3b`       | vision  | ggml-org/Qwen2.5-VL-3B-Instruct-GGUF        |
  | `stable-diffusion-v1-5/sd-1-5` | image   | stable-diffusion-v1-5/stable-diffusion-v1-5 |

  It has tiers `small`, `mid` and `large`. — [apps/inference/catalog.json](../../../../apps/inference/catalog.json)

- "Explore reads Hugging Face tasks, variants and lineage… Downloads pin a commit and verify digests… `local_import.rs` imports GGUF files from disk." — [apps/inference/README.md](../../../../apps/inference/README.md) "Models"
- Hugging Face listing: "Downloads pin a repository commit and verify LFS hashes or Git blobs." — [apps/inference/hearthd/src/huggingface.rs](../../../../apps/inference/hearthd/src/huggingface.rs) L1–7
- "The curated speech packs: three sherpa-onnx voices". — [apps/inference/hearthd/src/model_packs.rs](../../../../apps/inference/hearthd/src/model_packs.rs) L1–3
- Runtime forks: "a fork is one more source of builds, read with the family's release layout". — [apps/inference/README.md](../../../../apps/inference/README.md) "Runtimes"
- Performance reports: weekly per-model reports are posted to `/api/reports` and stored in the `model_performance` table ("one row per model of a performance report; no report id, address or time"). — [apps/inference/README.md](../../../../apps/inference/README.md) "Memory"; [packages/db/README.md](../../../../packages/db/README.md)
- Marketplace kinds exclude models: `in ('app', 'headless', 'connector', 'theme')`. — [packages/db/src/schema.ts](../../../../packages/db/src/schema.ts) L242–245
- Apps declare model needs, not models: "Declare model requirements, not a specific model." — [apps/landing/docs/developers/apps/models.md](../../../../apps/landing/docs/developers/apps/models.md) L6
- No `iroh-blobs` or other P2P transfer crate is in either Cargo.lock (see section 3).
- BACKLOG quotes for this element:
  - L372–376: "**The recommended model per computer**, from the computer's specs and a list of recommended models per kind of computer that ships with Hearthscale and is kept up to date by hand from the performance reports; no benchmark site is read automatically. It replaces the hardware tiers, the platform's fit rule and the 'Automatic' model choice."
  - L377–381: "**Running other apps' model files in place.** The models of LM Studio, Ollama, the Hugging Face and llama.cpp caches, Jan, GPT4All and Msty run in the Server without their own servers and without a copy…"
  - L382–384: "**Adapters on a base model.** Import refuses an adapter GGUF, the Hugging Face listing skips LoRA files, and nothing loads an adapter on top of its base model."
  - L256–262 (install a missing model, including on a paired Server).
  - L466–468 (cloud models through the Server).
  - L522–524 (vLLM and MLX).
  - L564–569 (a music job under a memory budget: "the catalogue's music model (27 GB)").
  - L410: "**Media rows for video**, once a video runtime family exists."
- CLAUDE.md decision 4: "Nothing in code names a specific fork or model." Model choices live in data (`catalog.json`), and a model marketplace would also have to stay data-driven.

### Inferences

- The performance-report pipeline is the beginnings of a community data asset (model × hardware speeds), and could support model recommendations or a ranked model catalogue.
- Model sharing between a person's own devices (copying weights over iroh instead of re-downloading) would need a new transfer layer, such as iroh-blobs or a contract route.

### Gaps

- No decision on whether models would ever be Marketplace listings, or paid.

## 8. Platform currency, credits, payments, payouts, revenue share

### Takeaway

ABSENT in code. There is no payment-provider SDK, wallet, credit balance, payout, revenue share or ledger anywhere. "Stripe" appears only as a vendor logo in the UI kit's brand marks. Paid plans, paid apps and cloud models are BACKLOG under "Accounts and payments". CLAUDE.md forbids inventing prices for anything not decided.

### Cited Findings

- Grep for `credits|wallet|payout|stripe|paddle|revenue|currency|coins` (word match) across apps, packages and docs finds only:
  - `packages/ui/src/brand-marks.tsx` L58/L224 and `brand-svg.ts` L104 (the "Stripe" vendor logo for connectors)
  - Remix icon names in `packages/app-ui/src/icon-names.ts`

  No DB tables for orders, subscriptions or balances exist; the full table list is in section 11. — [packages/db/src/schema.ts](../../../../packages/db/src/schema.ts)

- Pricing exists only as site copy:
  - Supporter "5" USD "Per month"
  - Enterprise "200" or "20" USD "Per user, per year/month", with "Invoiced billing" and "Become a featured organisation"

  — [apps/landing/src/App.tsx](../../../../apps/landing/src/App.tsx) L620–645

- Legal text: "Payments for a Supporter plan or a licence are processed by a payment provider. We never see your card details." and "The Supporter plan and the Enterprise license are billed monthly or yearly as described on the pricing page." — [apps/landing/src/legal.tsx](../../../../apps/landing/src/legal.tsx) L152, L267
- BACKLOG quotes for this element:
  - L459–460: "**Paid plans, entitlements, seats and billing.** The prices are stated on the site; the plan button leads nowhere, and nothing charges them."
  - L461–463: "**Paid apps, and the headless apps bundled with them.** … no purchase or entitlement check is written. It stands on the entitlements of the paid plans."
  - L466–468: "**Cloud models through the Server; a first-party Hearthscale cloud endpoint…**"
  - L539–548 (DPA, controller identity, legal notice): "Both wait for the company".
- CLAUDE.md constraints:
  - Decision 6 blocks inventing money mechanics: "Cloud models and every other paid service are undecided, and nothing invents a price for them."
  - The `PaymentKind` doc: "never a price".
  - "Everything else is open and must not be assumed. If a task needs a choice in an open area, surface it for a human decision."

### Inferences

- A platform currency, compute credits or a revenue share is greenfield. Building it needs a human pricing decision under decision 6, and a registered company for the legal and payment-processor prerequisites (BACKLOG L539–548 says the company is not registered yet). It also needs new foundations: a payments provider, entitlements, an account ledger, and publisher payout onboarding.

### Gaps

- None: absence is confirmed. Intent (provider, currency model) is not recorded in the repo.

## 9. User profiles, stats (tokens used), achievements, social features

### Takeaway

Accounts are minimal: email OTP or social sign-in, a name, a role of `user` or `admin`, and linked devices. Tokens are counted in three places, all BUILT:

- per conversation (`SpentTokens`, shown on the context ring)
- per turn budget
- hourly per model in the Server's `model_usage` telemetry (prompt and answer tokens), which goes to PostHog and an admin-only usage dashboard

There is no user-facing cumulative stats page, public profile, achievements, followers, ratings or other social features. These are ABSENT; only "Ratings and download counts" for listings is in BACKLOG.

### Cited Findings

- `user.role` is `'user' | 'admin'` (check `user_role_valid`). — [packages/db/src/schema.ts](../../../../packages/db/src/schema.ts) L40–58
- Email signup creates an account "with an empty name"; "Device approval requires a nonempty name." — [apps/api/README.md](../../../../apps/api/README.md)
- Better Auth plugins are only `emailOTP` and `lastLoginMethod`; social providers are `'google' | 'github' | 'huggingface'`. — [apps/api/src/auth/auth.ts](../../../../apps/api/src/auth/auth.ts) L60–74; [apps/api/src/config.ts](../../../../apps/api/src/config.ts) L139–145
- The site's account page has device links, "Publishing" and account deletion. — [apps/landing/src/Account.tsx](../../../../apps/landing/src/Account.tsx) L227, L296–318
- `SpentTokens { tokens, rounds }`: "What a conversation's requests have spent, by the log." — [apps/platform/contract/src/harness.rs](../../../../apps/platform/contract/src/harness.rs) L181–186
- Server usage event: `server('model_usage', { model, origin, requests, prompt_tokens, answer_tokens, prompt_per_second, answer_per_second })`, "Every hour, per model and origin". — [packages/contract/src/telemetry.ts](../../../../packages/contract/src/telemetry.ts) L360–371
- Usage dashboard: "every request for `admin.` + `PUBLIC_URL`'s host… six pages… for admins only." — [apps/api/README.md](../../../../apps/api/README.md)
- The account's usage id is "random, made by the api, and never the account's own id or its email". — [packages/contract/src/telemetry.ts](../../../../packages/contract/src/telemetry.ts) L45–48
- The privacy stance is to exclude "conversations, prompts, outputs, files, credentials and arbitrary user text". — [docs/TELEMETRY.md](../../../../docs/TELEMETRY.md) "Scope"
- Desktop settings pages are App, Appearance, Connectors, General, Keybindings, Memory, Permissions, Privacy, Providers and Skills. None is a stats or profile page. — `apps/desktop/src/renderer/src/shell/settings/pages/`
- A grep for `achievement|leaderboard|badge|follower|friend|community|profile` finds nothing social; the hits are the sandbox profile, the browser profile and the rail's `PersonGlyph`.
- BACKLOG quotes for this element:
  - L452: "**Ratings and download counts on Marketplace listings.**"
  - L295–296: "**A turn's budget on screen.** No surface shows how much of its budget the running turn has left; the context ring shows what the whole conversation spent."
  - L411–412: "…restoring a profile from another machine."
- CLAUDE.md constraints:
  - Decision 2: every surface renders from `packages/ui`.
  - Decision 12: "New UI has no subtexts". Profile and achievement UI would have to be added to the design system first.
  - Privacy commitments on the site (L547) constrain public stats.

### Inferences

- The raw signals for "tokens used" stats exist locally (per-conversation spend, the Server's hourly per-model counts). They are not aggregated per user for display.
- A public profile or achievements would sit in the api and db layers (new tables) and in packages/ui (new components). Both are greenfield.
- The telemetry design deliberately decouples account identity from usage (a random usage id). Any public stats feature would need to be an explicit, consented, separate path.

### Gaps

- No product intent for social features is recorded in the repo.

## 10. Local apps exposing MCP servers to external agents (Claude, ChatGPT, Cursor)

### Takeaway

ABSENT and not in BACKLOG as such. The platform is an MCP **client** only: `rmcp` is built with `client` features. The platform's HTTP API binds 127.0.0.1 and serves only Hearthscale's own session API to attached surfaces. Nothing serves an MCP endpoint (stdio or Streamable HTTP) that outside agents could connect to. Adjacent pieces that do exist:

- The Server's OpenAI-compatible `/v1` API on loopback with a token. It shares models, not app tools.
- `hearthscale import`, which ports ChatGPT/Codex apps into Hearthscale (the inbound direction).
- The session API client (`@hearthscale/client`), which local scripts can use with the bootstrap token.

BACKLOG items that would be prerequisites are "Triggers and events" (a local inbound API), "Listening ports for services" and "Remote surfaces".

### Cited Findings

- `rmcp = { version = "3.5.1", default-features = false, features = ["client", "elicitation", "transport-streamable-http-client-reqwest", "reqwest-tls-no-provider"] }`. There is no server feature. — [apps/platform/mcp/Cargo.toml](../../../../apps/platform/mcp/Cargo.toml) L31
- MCP crate scope: "the client of every MCP server (`rmcp`), a bundled one on its isolate's standard streams and a remote one over Streamable HTTP; the connectors… an app's own `mcp` servers; the OAuth…". — [apps/platform/README.md](../../../../apps/platform/README.md) (crate list, `mcp/`)
- Platform binds loopback only. — [apps/platform/hearthp/src/boot.rs](../../../../apps/platform/hearthp/src/boot.rs) L286. BACKLOG L332: "The platform's API answers only on loopback."
- Session API client: "The typed client every surface talks to the platform daemon through: the desktop's main process, the integration tests and scripts such as `apps/landing/scripts/seed-demo.ts` by URL and token". `register(url, bootstrapToken, …)` "mints one attachment with the bootstrap token from the keychain". — [packages/client/README.md](../../../../packages/client/README.md)
- Server OpenAI-compatible API: "Server provides an OpenAI-compatible Chat Completions API… API base URL `http://127.0.0.1:7283/v1`… The address works only on this computer." — [apps/landing/docs/server/api/index.md](../../../../apps/landing/docs/server/api/index.md) L6–21
- Porting ChatGPT apps in: "`hearthscale import <dir>`: Writes the `app.json` of a ChatGPT app's folder". — [apps/landing/docs/developers/reference/cli.md](../../../../apps/landing/docs/developers/reference/cli.md) L25. Also "Hearthscale runs apps the way ChatGPT does… An app built with OpenAI's Apps SDK runs here too, after one command." — [apps/landing/docs/developers/index.md](../../../../apps/landing/docs/developers/index.md) L6
- Tool visibility today is internal only: `ToolVisibility { Model, App }`, meaning "`model`, the agents; `app`, the app's own views". — [apps/platform/contract/src/app.rs](../../../../apps/platform/contract/src/app.rs) L372–379
- Principals have no "external agent" kind: `Surface | App | View | Core`. — [apps/platform/contract/src/principal.rs](../../../../apps/platform/contract/src/principal.rs) L12–17
- BACKLOG quotes for this element:
  - L236–242: "**Triggers and events.** An app names the events that start its backend: a global hotkey…, a tray item, a call on a local inbound API from a webhook, a browser extension or a script, or a computer event…"
  - L341–343: "**Listening ports for services.** A manifest declaration and a `ctx.net` call for a port other programs connect to, enforced by the fence; the environment has no `listen`, so no manifest may rely on one."
  - L332–337: "**Remote surfaces.** The platform's API answers only on loopback…"
  - L77: "**Importing a remote MCP app with view network hosts.**"
  - L263–265: "**MCP apps: sign-ins and changed tools.**"
  - L266–269: "**A connector's own client id and endpoints.**"
- CLAUDE.md constraints:
  - Decision 7: the bridge is "MCP Apps, with OpenAI's `openai/*` keys wherever OpenAI has one and `hearthscale/*` keys only where it has none, no alias, gated by `uses`".
  - Decision 11: "The harness is the one path of every tool call, the consent check included."
  - Decision 5: "The level of a call is the level of the conversation's app."

  An exposed MCP server would have to route through the harness and decide whose level applies, since an outside agent has no app.

### Inferences

- The tool catalogue, the capability bus and the harness dispatcher already turn every app's and headless app's tools into one consent-checked surface. An outbound MCP server could be a thin new surface over the capability bus. Its foundations are a new principal kind (an external agent), a consent and level rule for callers outside any app, a listener (stdio via the `hearthscale` CLI, or loopback Streamable HTTP), and the `rmcp` server feature. It is not built and not in BACKLOG.
- A stdio MCP server launched as a `hearthscale` CLI subcommand would fit the existing "every other command is a client of the running daemon" pattern ([apps/platform/README.md](../../../../apps/platform/README.md), `hearthp/`).

### Gaps

- No decision recorded on whether Hearthscale tools should be offered to third-party agents. It is an open area under CLAUDE.md.

## 11. Enterprise: orgs, private catalogue, SSO, admin

### Takeaway

Mostly ABSENT. What exists:

- An enterprise contact form that mails an inbox.
- A global `admin` role for operators, with admin api routes and an admin-only usage dashboard.
- Prices for the organisation licence, on the site only.

There are no org or team tables, no seats, no SSO (SAML/OIDC), no private catalogue (one hard-coded registry URL with an env override for development), no org-level device policy, and no org relay. BACKLOG covers seats and billing and the operator console. Code signing (BACKLOG, blocked) also matters for enterprise rollout.

### Cited Findings

- Enterprise route: "An organisation's request from the enterprise page: the writer's name, work email and organisation, how many people would use Hearthscale, and a message, passed on to the inbox as one mail". Team sizes run from "1 to 10" to "More than 1,000". — [apps/api/src/routes/enterprise.ts](../../../../apps/api/src/routes/enterprise.ts) L7–29
- Admin routes: "The operator's routes under `/api/admin`: accounts and roles… `requireAdmin`… re-reads the role from Postgres on every request." The routes are `/admin/access`, `/admin/overview`, `/admin/users` and `PATCH /admin/users/:id`. — [apps/api/src/routes/admin.ts](../../../../apps/api/src/routes/admin.ts) L1–95
- The full DB table list is:
  - Better Auth: `user`, `session`, `account`, `verification`
  - `linked_device`, `sign_in_request`, `sign_in_mail`
  - `market_*`, `docs_feedback`
  - `model_performance`, `report_nonce`
  - `usage_id`, `telemetry_outbox`

  None is an org, team, seat or licence table. — [packages/db/README.md](../../../../packages/db/README.md); [packages/db/src/schema.ts](../../../../packages/db/src/schema.ts)

- SSO: Better Auth plugins are `emailOTP` and `lastLoginMethod` only, and social sign-in is Google, GitHub and Hugging Face. No SAML/OIDC/`sso` plugin is present. — [apps/api/src/auth/auth.ts](../../../../apps/api/src/auth/auth.ts) L60–74
- Catalogue: `REGISTRY_URL = "https://hearthscale.com/api/market"`, and "`HEARTHSCALE_MARKET_URL` points a scratch daemon at another". — [apps/platform/apps/src/market.rs](../../../../apps/platform/apps/src/market.rs) L51–52, L274
- The client's theme install checks `assetAllowed(process.env.HEARTHSCALE_MARKET_URL ?? '', …)`. — [apps/desktop/src/main/theme-install.ts](../../../../apps/desktop/src/main/theme-install.ts) L30
- Publishers can be GitHub organisations: "owned by you or an organisation you're a public member of". github.ts reads "one organization's public members". — [apps/landing/docs/developers/publish/index.md](../../../../apps/landing/docs/developers/publish/index.md) L15; [apps/api/src/market/github.ts](../../../../apps/api/src/market/github.ts) (header)
- Site enterprise copy:
  - "Hearthscale lets an organisation build, use and serve local AI applications… built with data privacy, auditability and organisations in mind. One capable machine running Hearthscale Server can serve inference to an entire team."
  - Plan points: "Required for commercial use", "Become a featured organisation", "Priority support", "Invoiced billing".

  — [apps/landing/src/App.tsx](../../../../apps/landing/src/App.tsx) L982–1004

- Licence text: "Long-term use within an organization requires an Enterprise license". — [apps/landing/src/legal.tsx](../../../../apps/landing/src/legal.tsx) L223
- Server access for a team is per device: each requesting computer's key is approved on the Server ("Signing in to the same account doesn't automatically grant access"), and access is revoked per computer. — [apps/landing/docs/server/sharing/index.md](../../../../apps/landing/docs/server/sharing/index.md); [apps/landing/docs/server/sharing/access.md](../../../../apps/landing/docs/server/sharing/access.md)
- An authority log exists per daemon (`hearthscale authority` "Prints the authority log, one line per act and who did it"). It is a local auditability foundation. — [apps/landing/docs/developers/reference/cli.md](../../../../apps/landing/docs/developers/reference/cli.md) L15
- BACKLOG quotes for this element:
  - L459–460: "**Paid plans, entitlements, seats and billing.**"
  - L472–474: "**An operator console.** The api's `/admin` routes list accounts, set roles and feature or remove Marketplace entries, but no page calls them, and whether the product has an operator console is not decided."
  - L499–502: "**Windows code signing.** Nothing signs the installers, the client package or the Server bundle; an Azure Trusted Signing account is needed."
  - L511–517: "**The macOS release.** `release.yml` has Windows and Linux legs only…"
  - L413: "**A second release channel; staged rollouts; an in-app updater for the Server.**"
  - L539–548: "**A signed DPA with PostHog.** …" and "**The controller's identity and the legal notice.** … Both wait for the company".
  - L464–465 (signed directory reads; linked-device expiry).
- CLAUDE.md constraints:
  - Decision 6 helps: the licence price is decided, at "20 USD per user a month or 200 USD per user a year".
  - Decision 5 (permission levels, Bypass all permissions "chosen only on an app's settings page") is per person and has no org-policy override.
  - "Everything else is open": org admin policies, SSO and private catalogues are open areas.

### Inferences

- Enterprise needs new foundations across the stack:
  - api and db: orgs, members, seats, licence entitlements, SSO
  - platform: a configurable or private catalogue, and org-managed policy over levels and providers
  - Server: org-level grants instead of per-device approvals
  - release: code signing and macOS

  Only the price and the inbox exist today.

- A private catalogue is technically close: the platform already reads any catalogue URL with the same schema (the env override), and catalogues "served from this machine" are allowed for loopback assets (`assetAllowed`, [packages/contract/src/market.ts](../../../../packages/contract/src/market.ts)). A product-level setting and a private registry deployment would still be new work.

### Gaps

- No record of which SSO standards or identity providers enterprise customers are expected to need.

## CLAUDE.md decisions and constraints across the vision

### Takeaway

The project rules strongly favour building foundations properly and leaving open product areas to a human decision. Several decided items directly shape the vision: separating inference from action, per-app consent levels, the harness as the single tool path, the loud-break contract, the decided prices, runtimes shipped by release, and apps owning their UI. Most vision elements (currency, social, swarms, confidentiality, external MCP exposure, enterprise orgs) sit in areas CLAUDE.md marks "open", so they need explicit founder decisions before code.

### Cited Findings

- Each decision below is quoted from [CLAUDE.md](../../../../CLAUDE.md) "What is decided", with the elements it helps or blocks.

  | Decision                                                                                                                                                | Helps                                  | Blocks or constrains                                                                   |
  | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | -------------------------------------------------------------------------------------- |
  | 3, "Inference and action are separate concerns"                                                                                                         | Pooled inference (4); host safety      | Remote tool execution for swarms (5); does not address requester confidentiality (6)   |
  | 4, "Runtimes ship in `apps/inference/engine-set.json`, and a new kind of runtime comes with a release… Nothing in code names a specific fork or model." |                                        | Distributed or sharded runtimes (4) and model listings (7) must be data plus a release |
  | 5, permission levels; "The level of a call is the level of the conversation's app"                                                                      |                                        | Swarms (5) and external MCP callers (10) need a level rule for callers outside an app  |
  | 6, pricing; "every other paid service are undecided, and nothing invents a price for them"                                                              | Supporter and licence prices are fixed | Credits, revenue share and paid cloud (8); paid apps (1) beyond a disclosure flag      |
  | 7, "Every package is an app… 'Plugin' is not a word… This repository holds no UI of a particular app"                                                   |                                        | Ash's features (2) live in another repo; store terminology (1)                         |
  | 9, "The shell owns the chat, the composer, the approval cards and the live terminal"                                                                    | A central agent's UI is shell-provided |                                                                                        |
  | 10, "A view reaches only the hosts its app's manifest declares"                                                                                         |                                        | Any app-level networking (3) other than rooms                                          |
  | 11, "The platform is Rust… The harness is the one path of every tool call, the consent check included; the Rust types are the source of the contract"   |                                        | Any MCP exposure (10) or swarm (5) goes through it                                     |
  | 2 and 12, the design system and tokens                                                                                                                  |                                        | Profiles and achievements UI (9) start in `packages/ui`                                |

- Code principle 3: "The `packages/contract` boundary… breaks **loudly**… From the public launch on, required fields are never added to existing messages… Do not add capability negotiation or optional-field gates to accommodate a peer nobody is running." This affects device networks, org networks and communities (3) across versions.
- Principle 5: "Grow the system in layers… Never trade a working product for unfinished complexity" and "Do not defer a foundational seam behind a trigger; build it properly the first time."
- Closing rule: "**Everything else is open and must not be assumed.** If a task needs a choice in an open area, surface it for a human decision instead of guessing."
- Process constraint: "Neither [workflow] runs tests. Nothing is checked automatically". Tests are only in `integration-tests/` and only when asked (principle 4).

### Inferences

- The rules favour extending the existing seams (capability bus, provider registry, rooms, the Marketplace pipeline) over parallel systems. For example, "external MCP" should be a new surface on the harness, not a side door.

### Gaps

- No vision or strategy document exists in the repo. `docs/` holds only `BACKLOG.md` and `TELEMETRY.md`, and CLAUDE.md says "Nothing else in `docs/` is created".

## Implications for Hearthscale

### Takeaway

| Vision element                       | Status                                                                                                                    | Readiness                                                                                      |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 1. Marketplace                       | Free store BUILT; paid apps BACKLOG; commerce ABSENT                                                                      | Discovery and distribution ready; commerce needs new foundations                               |
| 2. Central agent and memory          | Delegation BUILT; shared index BACKLOG                                                                                    | Ready to extend; "remembers everything" needs the planned shared index                         |
| 3. iroh networking                   | Own-device Server pairing and app rooms BUILT; remote surfaces and discovery BACKLOG; org networks and communities ABSENT | Ready for own devices and ad hoc rooms; orgs and communities need identity and ACL foundations |
| 4. Pooling and distributed inference | Routing to a chosen remote Server BUILT; pooling ABSENT                                                                   | Needs a new runtime kind and a cross-machine broker                                            |
| 5. Swarms                            | Bounded helpers BUILT; swarms ABSENT                                                                                      | Needs a decision to lift caps; remote action blocked by decision 3                             |
| 6. Confidentiality                   | ABSENT                                                                                                                    | Needs a new foundation                                                                         |
| 7. Model marketplace                 | Catalogue and HF download PARTLY built; marketplace and sharing ABSENT                                                    | Recommendations ready via performance reports; listings and sharing are new                    |
| 8. Currency and payments             | ABSENT                                                                                                                    | Needs a human pricing decision and a company                                                   |
| 9. Profiles, stats, social           | Accounts minimal; token counts BUILT; social ABSENT                                                                       | Greenfield in api, db and UI                                                                   |
| 10. External MCP exposure            | ABSENT                                                                                                                    | Needs a new principal, a listener and the rmcp server feature                                  |
| 11. Enterprise                       | Inbox and admin role only; seats BACKLOG; SSO and orgs ABSENT                                                             | Needs foundations across the stack                                                             |

The architecture is ready to extend for:

- the Marketplace's discovery and distribution (1)
- the central agent's delegation (2)
- own-device inference sharing and per-app multiplayer rooms (3, partly 4)
- bounded orchestration (5)

New foundations are needed for:

- commerce (1, 8)
- cross-app memory (2, already planned as "A shared index")
- org and community networking (3)
- pooled or sharded inference (4)
- confidentiality on others' machines (6)
- a model marketplace and model sharing (7)
- profiles and social (9)
- outbound MCP exposure (10)
- enterprise orgs, SSO and private catalogue (11)

### Cited Findings

- The ready seams:
  - the registry, scan, verify and install pipeline (sections 1 and 11)
  - capabilities, `tool_search`/`tool_call` and `ctx.sessions.create` (section 2)
  - paired-Server providers over iroh and `peers` rooms (sections 3 and 4)
  - helpers and named agents with typed results (section 5)
  - performance reports in `model_performance` (section 7)
  - `SpentTokens` and `model_usage` token counts (section 9)
  - the harness as the single consent-checked tool path (section 10)
- Foundations BACKLOG already names, in its own order (BACKLOG L3–7: "first what is unsafe or wrong… then the foundations that later capabilities stand on, then the rest"):
  - "A shared index" (L201)
  - "Handoff to agents" (L247)
  - "Triggers and events" (L237)
  - "Remote surfaces" (L332)
  - "Listening ports for services" (L341)
  - "Native binaries in a package" (L338)
  - "Paid plans, entitlements, seats and billing" (L459)
  - "Paid apps…" (L461)
  - "Cloud models through the Server; a first-party Hearthscale cloud endpoint" (L466)
  - "Ratings and download counts" (L452)
  - "Signed directory reads; linked-device expiry" (L464)
  - "Offline discovery of nearby Servers" (L329)
  - "Adding a Server by its endpoint id" (L324)
- Foundations neither built nor in BACKLOG:
  - a model marketplace or model sharing
  - pooled, sharded or multi-Server scheduled inference
  - org or community identity, groups and ACLs over iroh, and an org relay
  - confidential or attested remote inference
  - agent swarms (caps of 4 helpers and depth 1)
  - outbound MCP server exposure to external agents
  - user profiles, stats pages, achievements and social
  - platform currency, credits, payouts and revenue share
  - enterprise SSO, org tables, private catalogue settings and org policy
- Release blockers that gate any vision work reaching users:
  - First-party apps refused by api 6 (L164–170)
  - Live deploy not done (L549–555)
  - Windows code signing (L499–502)
  - macOS release (L511–517)
  - "A second machine" untested (L535–538)
  - Company-dependent legal items (L539–548)

### Inferences

- The fastest vision wins on the current architecture:
  - Marketplace polish: ratings and counts, connector updates.
  - Ash as the delegating hub, using the existing capability bus.
  - Own-device Server pooling at the "choose a computer" level.
  - Multiplayer in apps via rooms.
- The vision elements that change the trust model are third-party compute, communities, currency and external agent access. Each needs a human decision under CLAUDE.md's "open areas" rule plus new security foundations (identity and ACLs, confidentiality, a consent rule for non-app callers) before code.
- Commerce (paid apps, credits, payouts) is gated on company registration and payment-provider setup (BACKLOG L539–548, L459–463) as much as on code.

### Gaps

- Ash's repository and the other first-party app repositories were not available, so their current features (including any Ash-side memory or orchestration) are unverified.
- Live deployment state cannot be verified from the repo. BACKLOG L549–555 says `main`'s site, Marketplace migrations and device-link page are not deployed.
