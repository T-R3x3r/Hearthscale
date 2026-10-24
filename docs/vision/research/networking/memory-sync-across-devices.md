# Keeping one person's memory and knowledge graph in sync across laptop, PC and phone with no plaintext cloud copy, preferably over iroh (state as of 2026-10-22)

**Method.** I used 31 web searches. Where I could, I fetched primary pages directly instead: project docs, Apple's documentation JSON, Android developer pages, raw GitHub READMEs, and the crates.io and npm registry APIs, all queried on 2026-10-22. GitHub's API was blocked in this session, so repository activity comes from registry release dates and READMEs. Facts about iroh itself (1.x stability, relays, pricing, NAT traversal) are in the earlier notes, `docs/vision/research/networking/iroh-and-external-agents.md`, and are only referenced here.

## 1. Sync engines and their fit for a personal memory store

### Takeaway

No shipping engine does everything Hearthscale wants: end-to-end encrypted, peer-to-peer over iroh, Rust-native, phone-ready, millions of records, and free to use.

- **The Ink & Switch stack** (Automerge 3, Subduction and Keyhive) comes closest in design. Subduction even ships an iroh transport. But Subduction and Keyhive are explicitly not for production use.
- **Loro** is the fastest CRDT and has the best large-document story. Its Swift binding is "experimental", it has no official Kotlin binding, and it has no encryption or group layer of its own.
- **iroh-docs** is pre-1.0, is not on n0's 1.0 path, and is excluded from iroh's Swift and Kotlin bindings.
- **cr-sqlite** has had no release since January 2024.
- **SQL sync products** (Turso sync, Electric, PowerSync, Zero, Replicache) are server-authoritative, and the server holds plaintext.
- **Jazz, DXOS, Anytype and Ditto** are each a whole platform, a JS-centric one, or proprietary.

A memory made of small assertions fits a signed, encrypted, per-device operation log materialised into SQLite on each device. The CRDT libraries remain the option for rich-text bodies.

### Cited Findings

**Automerge 3, automerge-repo, samod, Subduction (Ink & Switch / Automerge team)**

- Automerge 3 (July 2025) cut memory use by more than 10x (Moby Dick went from 700 MB to 1.3 MB) and keeps the version 2 file format — [Automerge 3](https://automerge.org/blog/automerge-3/)
- Hexane v1 (July 2026) is a rewritten columnar storage engine. It is "around 2–9× faster" depending on benchmark; for example delta save (100k) is 7.8× faster and string load (100k) 2.8× — [This Month in Automerge, July '26](https://automerge.org/blog/2026-july/)
- The Automerge sync server had used filesystem storage. It ran out of inodes and hit ext4 block-padding issues, so it moved to a `redb` backend with write batching. The scale driver is Patchwork users who load "low thousands of Automerge documents at a time" — [July '26](https://automerge.org/blog/2026-july/)
- Subduction is "our new sync system", and its iroh transport now uses iroh v1.0. The team writes: "Sadly iroh doesn't support the browser well yet", while early desktop and mobile tests were "very promising" — [July '26](https://automerge.org/blog/2026-july/)
- The Subduction README:
  - describes "a peer-to-peer synchronization protocol … for CRDTs" that syncs "encrypted, partitioned data between peers without requiring a central server";
  - has transports for WebSocket, HTTP long-poll and Iroh/QUIC (`subduction_iroh`), plus Keyhive policy crates;
  - is MIT OR Apache-2.0;
  - warns: "early release preview … very unstable API … DO NOT use for production."

  — [Subduction](https://github.com/inkandswitch/subduction)

- Current releases are `automerge` (Rust) 0.12.0 (2026-09-16) and `@automerge/automerge-repo` 2.6.0-alpha.3 (2026-08-07) — [crates.io automerge](https://crates.io/crates/automerge); [npm automerge-repo](https://www.npmjs.com/package/@automerge/automerge-repo)
- `samod`, the Rust automerge-repo, is at 0.15.0 (2026-09-30). Its README says: "very much a work in progress … don't use this anywhere serious yet" — [crates.io samod](https://crates.io/crates/samod); [samod README](https://github.com/alexjg/samod)
- Mobile: there is an official Swift implementation, `automerge-swift`, plus `automerge-repo-swift` with WebSocket and peer-to-peer networking — [automerge-swift](https://github.com/automerge/automerge-swift). There is also a Java wrapper of the Rust core whose README shows Gradle for Android, at version 0.0.7 — [automerge-java](https://github.com/automerge/automerge-java)
- iroh documents an Automerge sync example over an iroh bidirectional stream — [iroh Automerge](https://docs.iroh.computer/protocols/automerge)

**Loro**

- Loro 1.0 (October 2024) loads a document with millions of operations in about 1 ms, down from about 16 ms. A "shallow snapshot", which keeps current state without full history like a Git shallow clone, brings that to about 0.37 ms. These are vendor numbers — [Loro 1.0](https://loro.dev/blog/v1.0)
- `loro` 1.17.1 was published 2026-10-22 and is MIT — [crates.io loro](https://crates.io/crates/loro); [npm loro-crdt](https://www.npmjs.com/package/loro-crdt)
- loro-ffi (UniFFI) supports Swift, Python and React Native, with C# and Go from the community. Kotlin is not listed — [loro-ffi](https://github.com/loro-dev/loro-ffi). loro-swift calls itself "experimental Swift bindings" — [loro-swift](https://github.com/loro-dev/loro-swift)
- Loro's protocol multiplexes documents, presence and an end-to-end encrypted document over one connection. Presence (`EphemeralStore`) exists in JS but not in Rust (see earlier notes) — [Loro protocol](https://loro.dev/blog/loro-protocol)

**Yjs / Yrs**

- `yrs` 0.28.0 (2026-09-17) and `yjs` 13.6.33 are both MIT. Bindings include yswift (Swift) and ykt (Kotlin); the README's compatibility table lists yswift at 0.2 — [crates.io yrs](https://crates.io/crates/yrs); [y-crdt README](https://github.com/y-crdt/y-crdt)

**iroh-docs and iroh-blobs**

- iroh-docs is a multi-writer key-value store. An entry is (namespace, author, key) mapped to a BLAKE3 hash, size and timestamp; content is not in the replica. Entries are signed by a namespace key (the write capability) and an author key. Sync uses range-based set reconciliation, and storage is a single `redb` file — [iroh-docs README](https://github.com/n0-computer/iroh-docs)
- Versions: `iroh-docs` 0.101.0 and `iroh-gossip` 0.101.0 (both 2026-06-15), and `iroh-blobs` 0.103.1 (2026-10-06) — [crates.io iroh-docs](https://crates.io/crates/iroh-docs); [crates.io iroh-blobs](https://crates.io/crates/iroh-blobs)
- n0 says it is "working toward 1.0 for irpc, iroh-gossip, and iroh-blobs" (2026-09-30). iroh-docs is not named — [iroh global content discovery](https://www.iroh.computer/blog/iroh-global-content-discovery)
- iroh's Swift, Kotlin, Python and Node bindings "mirror the stabilized iroh 1.0 surface … higher-level protocols not yet at 1.0 (`iroh-blobs`, `iroh-docs`, `iroh-gossip`) are out of scope" — [iroh-ffi README](https://github.com/n0-computer/iroh-ffi)

**Willow**

- Meadowcap (the capability layer) is final (2025-11-21) and has no direct revocation (see earlier notes) — [Meadowcap](https://willowprotocol.org/specs/meadowcap/)
- `willow25` 0.7.9 (2026-08-27) is hosted on Codeberg and has about 2k total downloads — [crates.io willow25](https://crates.io/crates/willow25)
- The NLnet-funded Rust sync work ran from 2023-10 to 2025-09 — [NLnet WillowSync](https://nlnet.nl/project/WillowSync/)
- An unofficial Go port (2026-05-18) says that if you need sync today you should use willow_rs — [willow-go](https://pkg.go.dev/github.com/Deln0r/willow-go)
- `iroh-willow` has been dormant since February 2025 (earlier notes).

**cr-sqlite and the SQLite session extension**

- cr-sqlite adds multi-master CRDT replication to SQLite. Columns can be last-write-wins, counter or fractional-index CRDTs. "Inserts into CRRs are 2.5x slower than inserts into regular SQLite tables" — [cr-sqlite README](https://github.com/vlcn-io/cr-sqlite)
- Its last npm release is 0.16.3, from 2024-01-17 — [npm @vlcn.io/crsqlite](https://www.npmjs.com/package/@vlcn.io/crsqlite)
- The SQLite session extension packages row changes into a "changeset" or "patchset". The target database must have "the same schema and compatible starting data". It works only with tables that have a declared PRIMARY KEY and does not capture virtual tables. On apply, conflicts are detected per row (a missing row, a primary-key clash, or old values that differ), and the handler can omit the change, abort, or apply anyway. Patchsets skip old-value checks — [SQLite session extension](https://www.sqlite.org/sessionintro.html)

**libSQL / Turso sync**

- Turso sync pushes local changes "as logical statements" and pulls remote changes, with "**last push wins**". A pull that has unpushed local changes rolls back, applies the remote changes and replays local ones "atomically". The docs assume Turso Cloud, and the page mentions neither self-hosting nor E2EE — [Turso conflict resolution](https://docs.turso.tech/sync/conflict-resolution); [Turso sync usage](https://docs.turso.tech/sync/usage)
- SDK examples cover TypeScript, Python and Go. On first connect the remote must be reachable for bootstrap, or `bootstrapIfEmpty=false` can be set — [Turso sync usage](https://docs.turso.tech/sync/usage)
- An earlier public-beta post called it "beta quality, not yet recommended for production". The post's date was not confirmed — [Turso offline sync public beta](https://turso.tech/blog/turso-offline-sync-public-beta)
- Current releases: `turso` 0.8.3 (0.9.0-pre.1 on 2026-10-15) and `@tursodatabase/sync` 0.8.3, MIT — [crates.io turso](https://crates.io/crates/turso); [npm](https://www.npmjs.com/package/@tursodatabase/sync)

**Server-centric sync engines (Postgres upstream)**

- **Electric** "Postgres Sync" is a "read-path sync engine for Postgres that handles partial replication" ("shapes"). Writes go through your own API or TanStack DB — [Electric llms.txt](https://electric.ax/llms.txt). `@electric-sql/client` is Apache-2.0 — [npm](https://www.npmjs.com/package/@electric-sql/client)
- **PowerSync**: client SDKs are Apache-2.0 and the self-hosted Open Edition service is under the Functional Source License. Backends are Postgres, MongoDB and MySQL (alpha), and "sync streams" choose which rows reach each client's SQLite — [PowerSync Open Edition](https://powersync.com/blog/powersync-open-edition-release)
- **Zero** (Rocicorp) replicates Postgres into a SQLite replica inside `zero-cache`. Mutations run "directly against Postgres upstream" through your server — [Zero llms.txt](https://zero.rocicorp.dev/llms.txt). `@rocicorp/zero` 1.11.2 is Apache-2.0 — [npm](https://www.npmjs.com/package/@rocicorp/zero). `replicache` 15.3.0 (2025-07-02) is licensed under Rocicorp terms — [npm](https://www.npmjs.com/package/replicache)
- **Triplit**: its co-founder joined Supabase on 2025-10-08, and Triplit is "not" being integrated into Supabase — [Supabase](https://supabase.com/blog/triplit-joins-supabase). Its last npm release was 2025-07-31, under AGPL-3.0 — [npm @triplit/client](https://www.npmjs.com/package/@triplit/client)

**Platforms with built-in encryption or P2P**

- **Jazz**:
  - CoValue transactions are encrypted with the group's read key;
  - removing a member rotates the read key, though "existing data they already had access to remains readable to them";
  - sessions are signed with Ed25519 and hashed with BLAKE3;
  - the sync server is open source (`npx jazz-run sync`).

  — [Jazz encryption](https://jazz.tools/docs/react/reference/encryption); [Jazz sync and storage](https://jazz.tools/docs/sync-and-storage). `jazz-tools` 0.20.19 is MIT — [npm](https://www.npmjs.com/package/jazz-tools)

- **DXOS** (ECHO database, HALO identity, MESH WebRTC networking) "leverages Automerge" — [dxos.org](https://dxos.org/). `@dxos/client` 0.16.0 uses the FSL-1.1-Apache-2.0 licence — [npm](https://www.npmjs.com/package/@dxos/client)
- **Ditto** offers mesh sync over BLE, P2P Wi-Fi and LAN, with relaying across offline devices. P2P pricing is not published (contact sales) — [Ditto P2P pricing](https://www.ditto.com/pricing/p2p-sync); [Ditto mesh](https://docs.ditto.live/key-concepts/mesh-networking). The npm package is under a custom licence ("SEE LICENSE IN LICENSE.md") — [npm @dittolive/ditto](https://www.npmjs.com/package/@dittolive/ditto)
- **Anytype any-sync** (MIT, Go) has sync, file, consensus and coordinator nodes. Spaces are "End-to-end encrypted" DAGs of signed CRDT changes, and the consensus node validates ACL changes — [any-sync](https://github.com/anyproto/any-sync)
- **Apple Core Data + CloudKit**:
  - it mirrors a local SQLite store into a CloudKit private-database zone, and does not support unique constraints or required relationships — [Apple: Core Data with CloudKit](https://developer.apple.com/documentation/coredata/mirroring-a-core-data-store-with-cloudkit);
  - encrypted fields cannot be indexed or used in predicates, and cannot be added to existing fields — [CKRecord.encryptedValues](https://developer.apple.com/documentation/cloudkit/ckrecord/encryptedvalues);
  - the keys live in the iCloud Keychain, and "If the user loses access to iCloud Keychain … iCloud can't decrypt it" — [Encrypting user data](https://developer.apple.com/documentation/cloudkit/encrypting-user-data).

  It is Apple-only.

### Inferences

- **What "millions of rows" favours.** The evidence favours SQLite (rusqlite is already in the platform workspace) as each device's materialised store. Sync should then operate on an operation log, not on database pages or a single giant CRDT document:
  - Automerge's own sync server scales by documents, in the thousands per user;
  - Turso ships pages one way and statements the other through a cloud;
  - cr-sqlite is stalled;
  - the session extension needs a common base state and offers no causal ordering.
- **iroh-docs as a reference.** Its design (signed per-author entries, BLAKE3 content hashes, range-based set reconciliation) is close to what a memory needs. Adopting the crate means a pre-1.0 dependency that is outside n0's 1.0 list and unavailable through the FFI bindings. Its ideas can be reused in Hearthscale's own Rust protocol over iroh streams.
- **Subduction plus Keyhive** is the most strategically aligned third-party stack: Rust, iroh transport, ciphertext-only relays, and group keys for households and teams later. Its production warnings make it a candidate to track, not a foundation in October 2026.

### Gaps

- No independent benchmark compares Automerge 3/Hexane, Loro and Yrs at millions of small records. Loro's numbers are its own.
- No measured iroh-docs performance or scale.
- I found no statement on whether cr-sqlite is formally abandoned, only the release silence since 2024-01-17.
- Ditto's licence terms for free or open-source use were not found.

## 2. Search indexes: sync them or recompute them, shippable formats, partial replicas

### Takeaway

Shipping systems treat search indexes as per-device derived data:

- Anytype states "indexes remain only on the device that created them";
- Hearthscale's own session index is "derived, deletable, rebuildable".

Re-embedding a lifetime memory is feasible on a desktop with a GPU or NPU. On a phone it is a multi-hour, charging-only job. The practical split is:

- the strong device computes embeddings once;
- vectors travel as derived, model-tagged data;
- the phone holds a partial replica with a small local index, and asks a stronger device over iroh for the rest.

### Cited Findings

**What others do**

- Anytype: "Your indexes remain only on the device that created them." — [Anytype privacy and encryption](https://doc.anytype.io/anytype/data/privacy-and-encryption)
- Hearthscale's store: the SQLite index is "derived, deletable, rebuildable … a mismatch deletes the file and rebuilds it … The record is the log" — `apps/platform/store/src/index.rs` (module doc)
- Hearthscale's backlog plans "A shared index": one store of text for every app, with vectors, keyword search and rerank, where "The Server computes embeddings and reranks" — `docs/BACKLOG.md` ("Foundations for new app capabilities")

**Embedding cost and phone-class models**

- EmbeddingGemma (2025-09-04):
  - 308M parameters, "sub-200MB" RAM with quantization-aware training;
  - "<15ms embedding inference time (256 input tokens) on EdgeTPU";
  - 768 dimensions, truncatable to 512, 256 or 128 (Matryoshka);
  - 2K context;
  - runs on LiteRT, llama.cpp, MLX, Ollama, transformers.js and others.

  — [Google Developers blog](https://developers.googleblog.com/en/introducing-embeddinggemma/)

- Google's model page now lists **EmbeddingGemma 2**: text and code "up to 8,192 tokens … over 100 languages", 128–768 dimensions, Apache 2.0. The same page gives EmbeddingGemma 1 as "<22ms on EdgeTPU" (the blog said <15 ms) and calls itself deprecated in favour of gemma.ai — [ai.google.dev EmbeddingGemma](https://ai.google.dev/gemma/docs/embeddinggemma)
- A June 2026 study ran a whole RAG pipeline on a laptop-class Snapdragon X Elite NPU. The NPU gave "9.1x higher embedding throughput and 12.3x less system energy" than the CPU for indexing. Absolute rates are not in the abstract — [arXiv 2606.11257](https://arxiv.org/abs/2606.11257). A search summary of the paper's body gave about 15.2 chunks/s on the NPU against 1.7 on the CPU for about 9.3k chunks. I could not verify this from the abstract page.

**Vector and text index formats**

- `sqlite-vec` is "pre-v1, so expect breaking changes!". It is pure C, "runs anywhere SQLite runs", and stores float, int8 and binary vectors in `vec0` virtual tables — [sqlite-vec README](https://github.com/asg017/sqlite-vec)
- sqlite-vec's ANN indexes (DiskANN, plus IVF marked "experimental, not enabled") exist only in 0.1.10 alphas. The latest is alpha.4 (2026-05-18), and the notes say DELETEs are "quite expensive on DiskANN" — [sqlite-vec releases](https://github.com/asg017/sqlite-vec/releases); [crates.io sqlite-vec](https://crates.io/crates/sqlite-vec)
- A separate `vec1` extension on sqlite.org (version 0.8, page updated 2026-10-01) uses IVFADC with OPQ, supports L2 and cosine, and uses AVX2/NEON SIMD. The page does not name its authors or describe its storage — [sqlite.org vec1](https://sqlite.org/vec1/doc/trunk/doc/vec1.md)
- The SQLite session extension does not capture virtual tables — [SQLite session](https://www.sqlite.org/sessionintro.html). So `vec0` and FTS5 tables cannot ride changesets.
- USearch (`usearch` 2.26.5, 2026-10-18) serialises to a stream, a buffer or a memory-mapped file, and can "View large indexes from disk without loading into RAM". Many smaller indexes can be viewed together — [USearch README](https://github.com/unum-cloud/USearch); [crates.io usearch](https://crates.io/crates/usearch)
- Tantivy (0.27.0, 2026-10-17): "A tantivy index is a collection of smaller independent immutable segments". A small `meta.json` lists the segments and is updated atomically on commit, and deletes are separate immutable bitset files — [Tantivy ARCHITECTURE.md](https://github.com/quickwit-oss/tantivy/blob/main/ARCHITECTURE.md); [crates.io tantivy](https://crates.io/crates/tantivy)
- LanceDB has a Rust core with Python, JS and Rust clients (`lancedb` 0.40.0, `lance` 13.0.0). I found no official iOS or Android SDK — [LanceDB FAQ](https://docs.lancedb.com/faq/faq-oss); [crates.io lancedb](https://crates.io/crates/lancedb)

**Partial replicas**

- Linear's sync engine, as reverse-engineered by a third party:
  - models load `instant`, `lazy`, `partial` (on demand), `explicitlyRequested` or `local`;
  - it has full, partial and local bootstrapping;
  - a monotonically increasing sync id lets a client ask for everything since its last id.

  — [reverse-linear-sync-engine](https://github.com/wzhudev/reverse-linear-sync-engine) (unofficial); [Linear, 2023-06-29](https://linear.app/now/scaling-the-linear-sync-engine)

- PowerSync "sync streams" and Electric "shapes" define per-client subsets of rows — [PowerSync](https://powersync.com/blog/powersync-open-edition-release); [Electric](https://electric.ax/llms.txt)

### Inferences

These are arithmetic, not measurements.

- **Re-embedding time.** Assume a lifetime memory of about 1M chunks of 256 tokens.
  - At EmbeddingGemma's quoted ~15–22 ms per 256 tokens on an EdgeTPU, that is about 4–6 hours of pure inference.
  - On a phone CPU, with the ~9× NPU-over-CPU gap seen on laptops, it plausibly takes tens of hours, before thermal throttling.
  - Android's job quotas and iOS's background rules (section 5) mean this can only run while charging, over several nights.
- **Vector storage at 1M vectors:**

  | Format         | Size   |
  | -------------- | ------ |
  | 768-d float32  | 3.1 GB |
  | 768-d int8     | 768 MB |
  | 256-d int8     | 256 MB |
  | 768-bit binary | 96 MB  |

  A phone can hold a full replica only with truncated or quantised vectors, or a recent and important subset.

- **Vectors are bound to one model.** Vectors from model A cannot be queried with model B. Shipping vectors between devices therefore requires every device to embed queries with the identical model and version. The embedding model then becomes part of the memory's format, and every vector must carry (model id, version, dimensions).
- **What can be shipped.** Immutable-segment formats (Tantivy segments, USearch files) can be shipped as content-addressed, encrypted blobs. SQLite virtual tables (FTS5, vec0) cannot be synced by row, only rebuilt or shipped as a whole database file. The simplest robust rule:
  - ship vectors as data, each tagged with its model;
  - let each device build its own ANN or FTS index;
  - use brute-force search over int8 or binary vectors on the phone, which is adequate at tens to hundreds of thousands of items.

### Gaps

- No phone-specific (Pixel or iPhone) embedding throughput or energy measurement for EmbeddingGemma or similar models was found.
- No published vec1 benchmarks or storage format were read. Its benchmark page was not fetched.
- I could not verify the absolute chunks-per-second figures from arXiv 2606.11257.

## 3. Encryption and keys across one person's devices: groups, rotation, recovery, removal

### Takeaway

The proven pattern has five parts:

- every device gets its own identity key;
- an existing device admits a new one by scanning its public key from a QR code (Signal, Apple's iCloud Keychain sponsor);
- data is encrypted under keys only member devices hold;
- removing a device rotates the key for future data, but it cannot un-share the past (Jazz, BeeKEM);
- loss of all devices is survivable only through a recovery secret the person saved beforehand (Signal's 64-character key, Apple's recovery key or contact, 1Password's Secret Key). Without one, the data is gone (Obsidian, Anytype).

MLS and BeeKEM matter for groups. For one person's three to ten devices, a symmetric space key, epoch rotation and a signed device list are enough.

### Cited Findings

**Signal (multi-device and backups)**

- Linked devices "share an identity key pair but have their own prekeys", and senders encrypt "each message … separately for every device on the account".
- History moves to a new device as one archive, encrypted with "a random, one-time-use 256-bit AES key". That key is delivered inside a provisioning message encrypted to the new device's Curve25519 public key from the QR code, and the archive goes through Signal's servers.
- Media older than 45 days cannot be synced, because "servers automatically delete encrypted attachments 45 days after they are uploaded".
- Dated 2025-01-27.

  — [Signal blog](https://signal.org/blog/a-synchronized-start-for-linked-devices/)

- Secure Backups:
  - use a 64-character recovery key generated on the device, which Signal "cannot recover, reset, or bypass";
  - can be restored only during first-time setup;
  - cannot be restored on linked devices.

  This comes from a search summary of Signal's support page; a direct fetch returned 403 — [Signal support](https://support.signal.org/hc/en-us/articles/10075139325850-Troubleshooting-Signal-Secure-Backups); [BleepingComputer](https://bleepingcomputer.com/news/security/signal-adds-secure-cloud-backups-to-save-and-restore-chats)

**Apple**

- iCloud Keychain:
  - each device creates its own P-384 "syncing identity" and signs its list of the user's other devices;
  - a new device joins "by pairing with and being sponsored by an existing iCloud Keychain device, or by using iCloud Keychain recovery", and the sponsor signs a voucher;
  - items are encrypted so "it can be decrypted only by a device within the user's circle of trust";
  - on concurrent edits, "one or the other is chosen".

  — [Apple Platform Security: keychain syncing](https://support.apple.com/guide/security/keychain-syncing-sec0a319b35f/web)

- Advanced Data Protection:
  - enabling it removes service keys from Apple's data centres and rotates the keys for each service;
  - it requires two-factor authentication, a device passcode and "at least one recovery method" (a recovery contact or recovery key);
  - "Apple can't help recover the user's end-to-end encrypted iCloud data";
  - Calendar, Contacts and Mail stay outside it.

  — [Apple Platform Security: ADP](https://support.apple.com/guide/security/advanced-data-protection-for-icloud-sec973254c5f/web)

**1Password**

- The Secret Key is 34 characters (128 bits of entropy), "created on your own device". It is combined with the account password to form the encryption key. "We have no record of your Secret Key and can't recover it." New devices need it once. Copies live on signed-in devices, in device backups or keychains, and in the Emergency Kit — [1Password](https://support.1password.com/secret-key-security/)

**Matrix**

- Cross-signing lets a new session be verified by another session (comparing emoji) or by a recovery key. Without that, "history is unreadable on a new device". Cross-signing is the control that detects a malicious homeserver admin adding a device — [Element cross-signing](https://ems-docs.element.io/books/element-support/chapter/cross-signing/export/html); [Security Alliance Matrix guide](https://frameworks.securityalliance.org/guides/account-management/matrix)

**MLS, BeeKEM and Keyhive (groups)**

- MLS is RFC 9420 (July 2023), a tree-based group key agreement with a delivery service — [RFC 9420](https://www.rfc-editor.org/rfc/rfc9420). Rust implementations: `openmls` 0.9.2 (2026-10-22) and `mls-rs` 0.56.0 — [crates.io openmls](https://crates.io/crates/openmls); [crates.io mls-rs](https://crates.io/crates/mls-rs)
- The BeeKEM paper (ePrint 2026/1434, July 2026, with Kleppmann and Ink & Switch among the authors) describes the "first decentralized group key agreement protocol with logarithmic update cost in the common case (degrading to linear in the worst case) and proofs of security", "competitive with OpenMLS" — [ePrint 2026/1434](https://eprint.iacr.org/2026/1434)
- In Keyhive, each device is its own member and rotation adds a new member and removes the old. Removal blanks the leaf and path, and periodic leaf rotation gives post-compromise security — [Keyhive notebook](https://www.inkandswitch.com/keyhive/notebook/)
- The code is "pre-alpha … DO NOT use this release in production … has not had a security audit". Beelay's successor is Subduction — [Keyhive README](https://github.com/inkandswitch/keyhive). `keyhive_core` 0.7.0 was published 2026-10-13 — [crates.io](https://crates.io/crates/keyhive_core)
- The automerge-repo Keyhive package (ARK):
  - is "still in alpha";
  - gives each instance an Ed25519 key pair;
  - has access levels `relay` ("sync bytes but no read access"), `read`, `edit` and `admin`;
  - rotates the document key when a member is added;
  - has "no key backup or recovery mechanism", and clearing storage "destroys the identity".

  — [ARK API guide](https://automerge.org/docs/keyhive/ark-api-guide/)

**Jazz (rotation on removal)**

- Removing a member rotates the read key, but data already accessible "remains readable to them" — [Jazz encryption](https://jazz.tools/docs/react/reference/encryption)

**Products where losing the secret loses the data**

- Obsidian Sync: AES-256-GCM with scrypt; "if you forget or lose your encryption password, your data remains encrypted and unusable forever" — [Obsidian Sync security](https://obsidian.md/help/sync/security)
- Anytype: the key is generated locally; "we can't reset your password or recover your account" — [Anytype](https://doc.anytype.io/anytype/data/privacy-and-encryption)

**Hearthscale today**

- Device linking uses "the machine's iroh key", and the endpoint id the account's row names is its public half. "Linking grants nothing" and "nothing local depends on an account" — `apps/platform/account/src/lib.rs` (module doc)
- The site approves a link through `/api/link/<id>/approve` — `apps/api/README.md`

### Inferences

- **One person's devices** are all trusted equally, so a single symmetric "memory space key" per epoch is enough. Keep it in each device's OS keychain, which the platform already uses for tokens, and attach a signed device list. TreeKEM or BeeKEM are needed only for large or shared groups (households, teams), where logarithmic rekeying matters.
- **Rendezvous versus authority.** The account server can broker a join, like Hearthscale's existing link approval, but it must not be able to add a device on its own. That is exactly what Matrix cross-signing and Apple's sponsor voucher prevent. The authority to admit a device must be a signature by an existing device.
- **Removal** is a signed "remove device" operation plus key rotation for new data. It cannot recall what the stolen device already decrypted. Disk encryption and the OS lock screen protect that.
- **Recovery** needs a secret the person keeps. Every product that lacks one (Obsidian, Anytype, ARK) loses data on total device loss. Apple and Signal both force or offer a recovery key. For non-technical people this is a product decision: a printed recovery kit, a recovery contact, or escrow with Hearthscale wrapped by a person-held secret.

### Gaps

- None of the Apple pages I read describes how a device is removed from the keychain circle.
- No production social-recovery (Shamir-style) system for a local-first data store was found, beyond Apple's recovery contact.
- Logseq's E2EE key design (it reportedly uses RSA key pairs) is not documented officially.

## 4. Always-available copies: blind relays and cloud peers holding only ciphertext, and their cost

### Takeaway

Every consumer product that "just works" across devices runs a provider-operated store that holds ciphertext:

- Anytype backup nodes, Obsidian Sync, Signal backups, Logseq Worker Sync and Ente;
- Holepunch blind peers and Keyhive/Subduction "relay" access are the P2P-native forms.

The relay sees metadata: who, when, how much, and in some designs document heads or path mappings. Raw storage cost is trivial at personal scale (about $0.015 per GB-month on R2). The real costs are operations, relay egress and a sign-in-bound admission check.

### Cited Findings

**What the blind store can see**

- Anytype backup nodes hold the first-layer key that links changes to an object, but "have no access to the second layer, so it can't read the actual changes" — [Anytype](https://doc.anytype.io/anytype/data/privacy-and-encryption)
- Anytype also offers "Self-Hosting: Run your own infrastructure to keep sync data entirely off Anytype nodes" — [Anytype](https://doc.anytype.io/anytype/data/privacy-and-encryption)
- Obsidian's server can read "which device uploaded or deleted a file, when it was uploaded, and the mapping between encrypted file paths" in order to route changes and keep version history — [Obsidian Sync security](https://obsidian.md/help/sync/security)
- Beelay and Keyhive: the "server holds only ciphertext", but document heads stay outside the encryption envelope — [Keyhive notebook](https://www.inkandswitch.com/keyhive/notebook/)
- ARK's `relay` access lets a server move ciphertext without reading it — [ARK guide](https://automerge.org/docs/keyhive/ark-api-guide/)

**Holepunch blind peering**

- Blind peers "cache cores without reading them" and fill the gap for private rooms, direct messages and offline authors — [Pear docs](https://docs.pears.com/explanation/storage-and-distribution/)
- The client registers cores or whole Autobases and picks two mirrors by default (`pick: 2`), spread across hosting "groups". It also supports wakeup notifications — [blind-peering](https://github.com/holepunchto/blind-peering); [blind-peer](https://github.com/holepunchto/blind-peer)
- The server's default disk budget is 100 GB. This comes from a mirror of the Pear docs — [Pear docs mirror](https://pear-docs-published-i1yp5-commit-16a220a.kinsta.page/p2p/explanation/blind-peering/)
- `blind-peering` 2.12.0 was published 2026-10-22 under Apache-2.0 — [npm](https://www.npmjs.com/package/blind-peering)

**Ente**

- Ente keeps "3 copies of your encrypted data, spread across 3 different cloud providers", one under an immutable compliance lock, and acknowledges that redundancy raises price. No per-GB cost is published — [Ente replication](https://ente.com/blog/replication-v3/); [Ente reliability](https://ente.com/reliability)

**Logseq**

- The new sync uses Cloudflare D1 for metadata and R2 for snapshots, with per-entity E2EE — [Logseq changelog, 2026-03-22](https://discuss.logseq.com/t/logseq-db-changelog/30013/35)

**Costs**

- Cloudflare R2: $0.015 per GB-month, $4.50 per million Class A operations, $0.36 per million Class B, free egress. The free tier is 10 GB-month — [R2 pricing](https://developers.cloudflare.com/r2/pricing/)
- Iroh Services Pro is $19/month with 100 GB of relay egress, then $0.09/GB; self-hosted `iroh-relay` is open source and can admit endpoints by callback (earlier notes) — [iroh shared relays](https://www.iroh.computer/blog/shared-relays)

### Inferences

- **Storage cost is negligible; operations are not.** A person's memory (facts, conversations, small blobs) is plausibly 1–20 GB over years, which costs $0.015–0.30 a month in R2 storage. The cost lives in sign-in-bound admission, abuse limits, operations and support.
- **The person's own PC can be the "cloud peer"**, but it is not always on. A Hearthscale-run blind store makes "it just works" possible. The open decision is whether Hearthscale's cloud may hold the person's ciphertext and its metadata, and on what terms. Pricing is undecided under CLAUDE.md, and none is proposed here.
- **Metadata can be minimised**: opaque per-space IDs, padded sizes, and no path names. It cannot be eliminated (timing, volume, device count).

### Gaps

- No published operating cost for Anytype backup nodes, Ente, Obsidian or Holepunch blind peers.
- No measured personal-memory sizes were found. The 1–20 GB figure is an assumption.

## 5. Phones: iroh bindings, background limits, battery and storage, push, local models

### Takeaway

A phone participates well in the foreground and badly in the background:

- **iOS** grants about 30 s of refresh time, longer processing tasks at the system's choice (typically while charging), and "two or three" silent pushes an hour with no delivery guarantee.
- **Android 15–16** caps jobs by standby bucket and `dataSync` foreground services at 6 h per 24 h.
- **iroh's Swift and Kotlin bindings** cover only the 1.0 core, with no blobs, docs or gossip, and Android needs a source build. Hearthscale would ship its own Rust core through UniFFI.
- **Phones can run** query-time embeddings (EmbeddingGemma-class, under 200 MB) and an OS-provided ~3B model (Apple) or Gemini Nano (Android, beta). Bulk re-embedding and consolidation belong on a stronger device.

### Cited Findings

**iroh on phones**

- iroh-ffi publishes Swift (SwiftPM and CocoaPods `IrohLib`), Kotlin/JVM (`computer.iroh:iroh`), Python and Node bindings for the 1.0 surface only — [iroh-ffi](https://github.com/n0-computer/iroh-ffi)
- Kotlin:
  - the published artifact covers macOS, Linux and Windows, and Android (aarch64, armv7) "requires building from source";
  - it is "single-platform. It does not yet ship a multiplatform build";
  - it needs JDK 21;
  - Android "suspends background processes, which can tear down sockets", so the docs recommend persisting the secret key, re-binding on foreground, and possibly a foreground service.

  — [iroh Kotlin docs](https://docs.iroh.computer/languages/kotlin)

- Swift: a prebuilt xcframework for iOS device, simulator and macOS arm64, needing Xcode 16. iOS must link Network.framework. The docs say nothing about background execution — [iroh Swift docs](https://docs.iroh.computer/languages/swift)

**iOS background execution**

- Background notifications are "low priority … the system doesn't guarantee their delivery … don't try to send more than two or three per hour". Only the newest held notification is kept, a force-quit discards held ones, and the app gets 30 s — [Apple: pushing background updates](https://developer.apple.com/documentation/usernotifications/pushing-background-updates-to-your-app)
- `BGAppRefreshTask` gets "up to 30 seconds". `BGProcessingTask` is meant for heavy work "such as overnight when the device charges", and the system picks the time — [Apple: choosing background strategies](https://developer.apple.com/documentation/backgroundtasks/choosing-background-strategies-for-your-app)
- `BGContinuedProcessingTask` (iOS 26) continues a task the person started in the foreground, with progress shown in a Live Activity. It can be cancelled by the person or terminated "under resource constraints" — [Apple: BGContinuedProcessingTask](https://developer.apple.com/documentation/backgroundtasks/bgcontinuedprocessingtask)
- `/tmp` and `Library/Caches` are purgeable: "The system periodically purges these directories". Rebuildable indexes fit there, and the replica must not — [Apple: iCloud backup data](https://developer.apple.com/documentation/foundation/optimizing-your-app-s-data-for-icloud-backup)

**Android background execution**

- Regular job quotas per standby bucket: Active 20 min per rolling 60 min (from Android 16), Working set 10 min per 4 h, Frequent 10 min per 12 h, Rare 10 min per 24 h, Restricted once a day. Network is disabled in the Rare and Restricted buckets.
- Under Doze, jobs wait for maintenance windows. High-priority FCM has "No execution limits", but the system downgrades apps that send high-priority messages "that don't result in a notification".
- Charging lifts job limits except in the restricted bucket.

  — [Android power details](https://developer.android.com/topic/performance/power/power-details)

- From Android 15, `dataSync` and `mediaProcessing` foreground services may run 6 hours in 24, and the timer resets when the app comes to the foreground — [Android FGS timeout](https://developer.android.com/develop/background-work/services/fgs/timeout)

**On-device models**

- Apple's on-device model is about 3B parameters at 2 bits per weight with an 8-bit KV cache and supports 15 languages. The Foundation Models framework provides guided generation (`@Generable`) and tool calling (2025-06-09) — [Apple ML research](https://machinelearning.apple.com/research/apple-foundation-models-2025-updates)
- WWDC26 materials, via a search summary of Apple session pages:
  - the on-device model is rebuilt, with better tool calling and vision;
  - on-device context is 4K against 32K on Private Cloud Compute;
  - iOS 27 lets the framework drive any model that conforms to the Language Model protocol.

  — [WWDC26 session 8121](https://developer.apple.com/videos/play/wwdc2026/8121/)

- The ML Kit GenAI Prompt API for Gemini Nano is "offered in beta, and is not subject to any SLA" — [ML Kit Prompt API](https://developers.google.com/ml-kit/genai/prompt/android). It runs on AICore, and the newer Nano shares Gemma 3n's architecture — [Android blog](https://developer.android.com/blog/posts/ml-kit-s-prompt-api-unlock-custom-on-device-gemini-nano-experiences)
- EmbeddingGemma 1 and 2 (section 2) are sized for phones (<200 MB RAM quantized) — [Google](https://developers.googleblog.com/en/introducing-embeddinggemma/)

**Other phone-capable local-first stacks**

- Pear mobile keeps storage in the OS sandbox (iOS Application Support, Android `files`). Its docs say nothing about background sync — [Pear docs](https://docs.pears.com/explanation/storage-and-distribution/)

### Inferences

- **Sync on open is the baseline.** "Sync when opened" (foreground, seconds) is the only reliable phone behaviour.
- **Background work is best-effort**: a silent push or high-priority FCM message that says only "something changed", followed by a few seconds of pull. A push needs an APNs/FCM sender, which means some Hearthscale cloud component that knows a device token. It need not know any content.
- **Heavy jobs** (index rebuild, re-embedding) belong in iOS `BGProcessingTask` or Android charging-time jobs. Better still, avoid them by receiving vectors from a stronger device.
- **Bindings.** iroh-ffi excludes blobs, docs and gossip, so a Hearthscale phone app would compile its own Rust crates (platform store, sync, iroh) into a UniFFI library, as iroh-ffi and loro-ffi do, rather than call iroh-ffi.

### Gaps

- No measurement of iroh connection survival or wake-up latency on iOS or Android in the background.
- No Apple-published iOS 27 on-device model specs beyond the session summaries. The WWDC26 claims come from a search summary, not a page fetch.
- I found no supported-device list for the Gemini Nano Prompt API in 2026.
- No phone storage quota guidance (apps have none fixed); budgets are a product choice.

## 6. Real multi-device local-first personal-data apps: what they built and what broke

### Takeaway

The lessons repeat across products:

- sync engines take years: Muse estimated about 10 years to build a sync database, and Logseq rewrote its RTC in 2026;
- servers drift from "dumb pipe" to "a pipe with a window";
- catch-up after long offline periods, and long histories, hurt performance (Muse, Anytype);
- text merges need a policy plus an escape hatch (Obsidian's diff-match-patch or a conflict file);
- losing the key loses everything.

### Cited Findings

**Muse (Metamuse episode 78, 2023-05-04)**

- What worked: building features was "dramatically faster" than with REST, "the offline case is the standard case", and server downtime was less stressful.
- What was hard:
  - the server needed content awareness ("a pipe with a window");
  - event data versus state data;
  - working out which offline devices need which change;
  - multi-user log stitching;
  - permissions needing a single order;
  - catch-up after long offline periods meant downloading a backlog ("an engineering deficiency").
- They estimated about 10 years to build a sync database and still advise most teams not to build their own.

  — [Metamuse 78](https://allume.com/podcast/78-local-first-one-year-later/)

- Muse resolves conflicts last-write-wins, ordered by hybrid logical clocks. This comes from a secondary write-up of Adam Wulf's talk — [segmentfault write-up](https://segmentfault.com/p/1210000046637019); [Metamuse 56, 2022](https://museapp.com/podcast/56-sync)

**Logseq**

- The 2026 "Worker Sync" is a "Complete rewrite of the real-time collaboration and sync engine" that "replaces the legacy RTC implementation". It adds rebase-based offline conflict resolution, checksums (disabled for encrypted graphs), per-entity E2EE, chunked import for large graphs, and a self-hosted option. Fixes included offline conflicts with deleted nodes and parent cycles — [Logseq changelog, 2026-03-22](https://discuss.logseq.com/t/logseq-db-changelog/30013/35)
- As of 2026-05-16, sync testing was open only to Open Collective sponsors — [Logseq, 2026-05-16](https://discuss.logseq.com/t/whats-new-with-logseq-db-may-16th-2026/35020)

**Obsidian Sync**

- Markdown merges with Google's diff-match-patch, other files are last-modified-wins, and settings JSON is merged. Since 1.9.7 there is a "Create conflict file" option, because automatic merges "may sometimes create duplicate text" — [Obsidian Sync troubleshoot](https://obsidian.md/help/sync/troubleshoot)

**Anytype (community reports, c. 2022, judging by the versions they mention)**

- Slow sync that needed restarts. One user with about 3,000 objects reported about 1.5 h to sync on Windows and suspected a long-history object was the cause — [Anytype forum](https://community.anytype.io/t/sync-slow-and-requires-restart-of-the-client/2747); [Anytype forum, large data](https://community.anytype.io/t/are-you-using-anytype-with-a-lot-of-content-data/2251?page=2)

**Linear (server-authoritative, not P2P)**

- Transactions run only on the server and come back as delta packets with sync ids. Offline transactions are cached in IndexedDB and resent. Partial and lazy loading are needed at scale — [reverse-linear-sync-engine](https://github.com/wzhudev/reverse-linear-sync-engine) (unofficial)

**Signal**

- The 45-day media limit for linked devices follows from server attachment expiry, and Secure Backups restore only at first setup — [Signal blog](https://signal.org/blog/a-synchronized-start-for-linked-devices/); [Signal support](https://support.signal.org/hc/en-us/articles/10075139325850-Troubleshooting-Signal-Secure-Backups)

**Delta Chat**

- "Add second device" transfers the profile and keys peer to peer over the local network, which users credit to iroh. Afterwards the devices are independent. These are community reports, not official docs — [nostr post](https://nostr.at/nevent1qqst44jdkly7lx9wdpt7229m355c527qr36e52lwhppdsu99cpzerkszyrggc9mpza0f20czkguljtgj0xa5py26neg0nxzy3fwzudanxa96gpxy426); [forum thread](https://piefed.nullspace.lol/post/41372/comment/257346)

**Automerge/Patchwork**

- The sync server's filesystem storage ran out of inodes and moved to redb — [Automerge July '26](https://automerge.org/blog/2026-july/)

**Local-First Conf 2026**

- Held in Berlin, 12–14 July, with about 350 people. Its theme went "beyond CRDTs" to peer-to-peer, self-sovereign identity and open-weight models. I found no sync-specific write-up — [Local-First Conf newsletter](https://buttondown.com/local-first/archive/talk-recordings-and-photos-for-2026/)

### Inferences

- **Compaction and catch-up are not optional.** Snapshots, a cap on history replay, and a progress UI for catch-up are what separate Muse and Anytype's pain from a smooth product.
- **Every surveyed consumer product runs a provider-hosted store** of ciphertext or plaintext. None relies on pure P2P for "my phone has my data while my PC is off".
- **Merge policies need an escape hatch.** Text auto-merge needs a visible way to restore the previous version. Obsidian added conflict files after users hit duplicate text.

### Gaps

- No official write-up of what broke in Logseq's legacy RTC, only that it was replaced.
- No official Delta Chat documentation on iroh's role in adding a second device.
- The Local-First Conf 2026 talk contents were not reviewed.

## Implications for Hearthscale

### Takeaway

The proposal is to treat memory like the platform already treats sessions: **the record is the log, everything else is derived.**

- Sync a per-device, signed, end-to-end encrypted operation log of memory facts.
- Sync conversations as append-only, single-writer logs.
- Sync attachments as encrypted, content-addressed blobs.
- Rebuild indexes on each device, shipping only vectors that are tagged with their model.

All of it runs over iroh between the person's devices, with an optional ciphertext-only store for when they are all offline. Device admission, key rotation, recovery, and whether Hearthscale's cloud may hold ciphertext are decisions for the founder. Under CLAUDE.md they are flagged here, not decided.

### Cited Findings (repository)

- Memory today is per app, plus one user-wide store per app. "A store holds `index.md`, one line per fact, and one Markdown file per fact; only the index enters a prompt." Each change keeps the previous version under `.previous/` — `apps/platform/harness/src/memory.rs` (module doc)
- Sessions are a JSONL store with a disposable SQLite index ("derived, deletable, rebuildable … The record is the log") and a global sequence that never decreases — `apps/platform/store/src/index.rs`, `apps/platform/store/src/seq.rs`
- Assets are content-addressed by SHA-256 under `<data>/assets/<xx>/<sha256>` with a registry in `assets.db` — `apps/platform/store/src/assets.rs`. iroh-blobs addresses by BLAKE3 — [iroh-docs README](https://github.com/n0-computer/iroh-docs)
- The backlog plans a shared index ("The Server computes embeddings and reranks") and remote surfaces, "then surfaces on a phone". It also lists a safety gap: the floor does not cover `<data>/roots`, so one app's agent can write another app's memory at Full access — `docs/BACKLOG.md`
- Device identity is the machine's iroh key, linked to an account that "grants nothing" — `apps/platform/account/src/lib.rs`
- The platform is Rust, and its contract types are generated from the Rust `contract` crate — `CLAUDE.md`

### Inferences: a concrete design, with the decisions marked

**A. What syncs, and how**

1. **Memory facts and the knowledge graph: a per-device operation log.**
   - **Data model.** Each enrolled device appends to its own log. That makes the log single-writer, so it needs no merge at the log level, like Hypercore feeds or iroh-docs authors.
   - **Operations:** `assert(fact)`, `retract(fact_id)`, `supersede(old, new)`, `link(entity, relation, entity)`, `merge_entities(a, b)`, `pin`, `forget`, and `correct` (made by the person).
   - **Fields on every op:** an ID (BLAKE3 of the ciphertext), the device's sequence number, a hybrid logical clock, causal parents (the heads the device had seen), the author (a device key, with the person, agent or app as metadata), the source (conversation id and turn), and the memory space id.
   - **Signing and encryption.** Each op is signed with the device's ed25519 iroh key, then encrypted with AEAD under the space key of its epoch.
   - **Sync protocol.** Exchange a version vector (device → highest seq), then stream the missing ranges. That suffices for linear per-device logs. Range-based set reconciliation, as in iroh-docs, is a later optimisation for large fan-in.
   - **Transport.** Own ALPN over iroh 1.x streams, consistent with the existing `hearthscale/contract/5` style, using iroh's endpoint-ID admission hooks.
   - **Materialisation.** Ops are materialised into a per-device SQLite database (rusqlite) holding entities, facts, relations and provenance, with FTS5 and vectors (section C). It is disposable and rebuildable from the log, exactly like `store/src/index.rs`.
   - **Snapshots.** A signed snapshot every N ops (a materialised state plus heads, encrypted as a blob) lets a new device or a phone start without replaying years, which answers Muse's and Anytype's catch-up pain.
   - **Why not a CRDT library for facts.** Facts are small assertions, not shared rich text. An op log gives provenance, an audit trail and undo (which the `.previous/` versions already provide). It scales as SQLite rows and needs no pre-1.0 dependency.
   - **The open choice for the founder:**

     | Option  | What it is                                                                                                                                                                                              |
     | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
     | **(a)** | Hearthscale's own op log as above, in Rust, owning its format                                                                                                                                           |
     | **(b)** | Automerge 3 + Subduction (iroh transport) + Keyhive, which gives groups and encryption for households and teams "for free" once production-ready, but today carries "DO NOT use for production" on both |
     | **(c)** | Loro documents per memory space: fast, with shallow snapshots, but experimental Swift, no Kotlin, and no group crypto                                                                                   |

     **Recommendation: (a)**, with the membership/key layer (B) built as its own module from day one, so that shared spaces reuse it rather than adding it later.

   - **Long note bodies.** Today's one-Markdown-file-per-fact can stay last-writer-wins per fact with retained versions. If two devices edit the same body concurrently, keep both versions and surface them, Obsidian's "conflict file" lesson. A text CRDT (Loro or Automerge text) is needed only if people co-edit notes live.

2. **Conversations: append-only, single-writer logs.**
   - Each conversation is written by one `hearthp` (the one that ran it), so there are no conflicts.
   - Sync it as encrypted log segments addressed by (session id, byte or seq range).
   - Phones receive recent and pinned conversations; older ones come on demand.

3. **Blobs (attachments, files, snapshots, vector segments): encrypted and content-addressed.**
   - Encrypt each blob with a random per-blob key carried in the op that references it. This avoids convergent encryption, which would leak equality.
   - Address the ciphertext by BLAKE3 so iroh-blobs' verified, resumable range transfer applies. iroh-blobs is pre-1.0 but on n0's 1.0 list. The alternative is Hearthscale's own transfer on iroh streams.
   - Phones fetch blobs lazily.
   - The SHA-256 asset store and BLAKE3 addressing must be reconciled. Under rule 3 of CLAUDE.md's code principles (no backwards compatibility) that means one address scheme for both, not a mapping layer. This is a decision.

4. **Indexes: derived on each device and never synced as truth.**
   - Vectors are shipped as data: an encrypted blob per batch, keyed by (model id, model version, dimensions, op range), produced by the strongest device through the Server, as the backlog already plans.
   - Each device builds its own FTS5 and ANN index from facts plus shipped vectors.
   - The phone uses brute-force int8 or binary search over its subset, or sqlite-vec once its ANN is out of alpha.
   - The embedding model becomes part of the memory format: changing it means re-embedding on the strong device and re-shipping. That is a format decision under the "no compatibility" rule.

**B. Keys, joining and removal**

- **Identity.** Each device keeps its existing iroh ed25519 key. A memory space has a symmetric key per epoch and a **membership log** of signed `add_device` and `remove_device` ops, which is itself in the op log.
- **Join**, following the Signal and Apple sponsor pattern:
  1. the new device shows a QR code or short code containing its endpoint id and an ephemeral X25519 key;
  2. an existing device scans it, and the person confirms on that device;
  3. the existing device signs `add_device` and sends the current epoch key (and older ones, if history is granted) encrypted to the new key over iroh.

  The account directory and link approval may act as rendezvous so the two devices find each other, but never as the authority. Possession of the account must never be enough to add a device, the Matrix cross-signing lesson.

- **Removal of a lost device.** From any remaining device:
  1. sign `remove_device`;
  2. rotate to a new epoch key and distribute it to the remaining devices;
  3. tell anchors and the blind store to refuse the removed endpoint id (iroh endpoint hooks and relay admission);
  4. unlink it at the account.

  What the lost device already had stays readable to whoever holds it. That is inherent, as Jazz's docs note.

- **Recovery when every device is lost.** At setup the person gets a recovery secret: a printed kit or a 128-bit-plus code, like 1Password's Emergency Kit or Signal's 64-character key. It decrypts an encrypted "key backup" holding the epoch keys and membership head, stored on the blind store or account server. Without it, the memory is gone, as with Obsidian and Anytype.
  - **Decisions:** whether setup forces a recovery method (Apple ADP requires one); whether to offer a recovery contact; whether to offer Hearthscale-held escrow. Escrow contradicts "no plaintext in the cloud" unless it is wrapped by a person-held secret.

**C. Which device holds what**

| Device                                    | Holds                                                                                                                                               | Role                                                                                  |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Anchors (PC and laptop running `hearthp`) | Full op log, all conversations, blobs (PC: all; laptop: by policy), full indexes, the Server for embeddings                                         | Answer remote queries                                                                 |
| Phone                                     | Full fact log (facts are small; est. hundreds of MB at 1M facts), recent ~90 days and pinned conversations, blobs on demand, vectors for its subset | Remote query to an anchor over iroh for anything beyond its replica, cached afterward |
| Optional blind store                      | Ciphertext ops, snapshots and blobs; admitted by account; sees only metadata                                                                        | Keeps the memory reachable when every personal device is off                          |

The blind store has three possible forms: Hearthscale-run, a self-hosted relay or blind peer, or the person's own always-on PC. The decision is the founder's, as is price; nothing here sets one.

**D. Conflicts in facts**

Facts are assertions with provenance, not mutable cells, so concurrent writes never overwrite each other. Contradictions are resolved in a derived "current belief" view by a fixed order:

1. an explicit correction by the person beats anything else;
2. a fact the person typed beats one an agent inferred;
3. a more recent valid time (when the fact became true) beats an older one;
4. a later hybrid logical clock breaks ties.

Losing facts are kept as history and stay visible ("previously: lives in Berlin").

- **Unresolvable contradictions.** Two agent-inferred facts with overlapping valid times are flagged for the person's review on any device, not silently picked.
- **Entity merges** are ops, so a mistaken merge can be undone.
- **Forget and retract win against concurrent asserts of the same fact id.** A "forget" from the person must hold on every device, and the decision is whether it also purges the ciphertext from the blind store.
- **Agent writes to memory follow the consent rules.** The backlog's floor gap (`<data>/roots` not covered) becomes a sync problem once memory replicates. A bad write by one app's agent would propagate to every device, so the floor should be fixed before sync ships.

**E. How a phone participates**

- **Core.** The same Rust crates (sync, store, keys, iroh 1.x) compiled through UniFFI into Swift and Kotlin; iroh-ffi lacks blobs, docs and gossip. The OS keychain or keystore holds the device key and epoch keys.
- **Sync.** Full sync on open. Best-effort background through an iOS background push (≤2–3 an hour, not guaranteed) or Android high-priority FCM, carrying no content. That needs a push sender, which is a cloud component and therefore a decision. Heavy work runs in iOS `BGProcessingTask` or Android charging-time jobs.
- **Writes.** New facts from chats on the phone are appended locally and pushed to an anchor or the blind store when online.
- **Models.** Query embeddings with the same model the anchors use (an EmbeddingGemma-class model under 200 MB, if chosen). An OS model (Apple Foundation Models, Gemini Nano beta) or Hearthscale's own small model handles short local answers. Fact extraction, consolidation, graph building and re-embedding go to an anchor over iroh when reachable.
  - **Decision under decided rule 3 of CLAUDE.md** (inference and action are separate): whether a phone may ask a home PC's memory a question. Providing inference never makes a device remotely controllable, and a remote memory read is neither, but it needs its own grant per paired device.

**F. Version and maturity choices to make deliberately**

- iroh 1.x core only. Hearthscale owns its protocol and does not depend on iroh-docs.
- iroh-blobs only once it reaches 1.0, or Hearthscale's own blob transfer.
- Track Subduction and Keyhive for shared spaces (households, teams, companies). BeeKEM's paper and the Keyhive policy crates are the reference for group membership.

### Gaps

- No measured iroh background behaviour on iOS or Android.
- No real size data for a person's lifetime memory. All storage and embedding-time figures above are assumptions and arithmetic.
- No production-grade, audited E2EE group layer for CRDT or op-log sync exists in Rust as of October 2026. Keyhive and Subduction are pre-production, and MLS needs a delivery service.
- Social recovery for non-technical people remains unproven in local-first products.
