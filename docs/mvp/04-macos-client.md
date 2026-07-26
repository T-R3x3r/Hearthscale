# Plan: macOS Client (`client/core` + `client/macos`)

## Context

The client — named **"Hearth"** per [`NAMING.md`](../NAMING.md) — is a tray daemon, **not** a chat app: it turns the user's Mac into a device in their Hearthscale account. First run: sign in via device code, detect hardware, download a recommended model, connect outbound to the broker, done. Zero-knowledge by design: it bundles and manages its own engine and does **not** detect or depend on existing runtimes (Ollama/LM Studio adapters are roadmap, as is the `hearth` CLI). Implements the device side of [the protocol](01-protocol.md).

> **Corrected 2026-07-26 against the deployed system.** This plan was written
> before the broker existed. The broker is now live at `broker.hearthscale.com`
> and the protocol is pinned by Zod schemas in `packages/protocol`, so the
> milestones below name the real endpoints, message shapes, and timeouts rather
> than sketches.
>
> **Refined 2026-07-26.** The three open decisions are settled (see
> [Decisions](#decisions-settled-2026-07-26)) and the milestones are split into
> the two branches they actually ship on: `client/core` + a headless `hearthd`
> binary first, the Tauri shell second. Everything the client talks to is
> deployed and verified; it can be developed against a local broker
> (`docker compose`) or the live one.

It is the last missing MVP component.

## Stack

- Tauri 2 with a Rust core crate (`client/core`) holding all logic; the Tauri app (`client/macos`) is a thin shell (tray + onboarding webview)
- Inference: llama.cpp's **`llama-server` bundled as a sidecar binary** (Metal build), spoken to over localhost HTTP (OpenAI-compatible). Sidecar over FFI bindings: crash isolation, trivial llama.cpp upgrades, no binding maintenance.
- Device token stored in the macOS Keychain
- Async runtime: Tokio. WebSocket via `tokio-tungstenite` (rustls), HTTP via `reqwest` (rustls) — no OpenSSL in the build.

`client/core` is a **standalone Cargo workspace**, not part of the pnpm
workspace. It depends on `packages/protocol` only through the checked-in fixture
corpus (see decision 2), so `pnpm install` and `cargo build` never need each
other.

**The core is cross-platform on purpose.** Windows and Linux clients are
roadmap, not never, so only two pieces are Apple-specific — the `sysctl`
hardware probe and the Keychain token store — and both sit behind traits
(`HardwareProbe`, `TokenStore`) with non-macOS implementations that return
`UnsupportedPlatform`. CI runs the suite on **Linux** to keep it honest — 77 of
79 tests pass there, the exceptions being the two that read real `sysctl`
values — so porting later should mean implementing two traits, not untangling
platform assumptions from the protocol, downloader, engine supervision and
broker link.

The trade-off: with no macOS runner, the `cfg(target_os = "macos")` code is
never compiled by CI ([`SHORTCUTS.md`](SHORTCUTS.md) §8.11). Packaging is where
that stops being acceptable, since a signed build is produced by CI rather than
by someone who would have noticed.

## Decisions (settled 2026-07-26)

These decisions are closed; the milestones below assume these answers.

1. ~~**The model catalog is compiled into the client.**~~ **Reversed
   2026-07-26 — the catalog is fetched from the API** at `GET /api/catalog`,
   and nothing ships in the installer.

   The original reasoning was that no endpoint served one and an API for three
   models would be infrastructure without a user. What changed the balance was
   the failure it left in place: a Hugging Face repo that re-uploads
   invalidates a `sha256`, and every installed client then fails checksum
   verification on a fresh download with no remote way to correct it. Adding a
   model needing a release was an accepted cost; being unable to fix a broken
   one was not.

   The `CatalogSource` trait that existed as the seam for this is **gone**,
   replaced by a concrete `CatalogLoader`. An abstraction over one
   implementation was worth keeping while it named a future; now that the
   future arrived, a loader with an explicit fallback is easier to follow.
   Three properties make the dependency safe:
   - **A disk cache of the last good catalog.** `run()` recommends on every
     start, not just the first, so a purely remote catalog would let an API
     outage stop a Mac that had been serving for weeks. An outage now costs
     freshness, not availability.
   - **Re-validation on arrival.** The catalog names URLs the client downloads
     and digests it trusts, so it is a security boundary rather than
     configuration. `Catalog::validate` enforces `https`, well-formed digests,
     path-safe ids and coherent sizes — rules that used to be test-only
     assertions over a file that could not change at runtime.
   - **The endpoint is unauthenticated**, necessarily: onboarding shows "we
     recommend Qwen3 14B for this Mac" before pairing completes, so there is no
     device token yet. It exposes a list of public Hugging Face URLs and
     nothing about any account.

   **Deployment order now matters.** A client build expects `/api/catalog` to
   exist; on a machine with no cache — every fresh install — a missing endpoint
   is a hard startup failure, not a degraded one. **Deploy the API before
   publishing a client that needs it.** The reverse order is safe: the API can
   serve a catalog nobody is fetching yet.

2. **Protocol sync is enforced by a shared JSON fixture corpus.** A script in
   `packages/protocol` emits one canonical example per message type into
   `packages/protocol/fixtures/`; the Vitest suite asserts every fixture still
   parses against the live Zod schemas, and the Rust suite serde round-trips the
   same files. A schema change that is not mirrored in Rust fails the Rust
   suite; a fixture that drifts from the schemas fails the TS suite. No codegen,
   and no Rust job needed in the existing CI to get the first half of the
   guarantee.
3. **On revocation the client parks in a "signed out" state.** Close code
   `4401` is terminal, not transient: stop reconnecting, delete the Keychain
   token, stop `llama-server`, and surface a re-pair affordance (a tray item in
   the shell; a non-zero exit with a clear message in `hearthd`). The one thing
   it must never do is reconnect-loop — the same bug `useRelay` has today
   ([`DEPLOY.md`](../DEPLOY.md) gotchas).
4. **The app is signed by an Individual account, in the developer's own name**
   (decided 2026-07-26). The certificate issued that day is
   `Developer ID Application: Andreas K. (2W8D5VKT63)`, so Gatekeeper tells a
   first-time user the app comes from **Andreas K.** — an abbreviated personal
   name, not "Hearthscale". That is the accepted cost of there being no company
   yet: an Organization account needs a D-U-N-S number and a verification
   round, which is not something a prototype should wait on. Three consequences
   to carry forward rather than rediscover:
   - The name shown on first launch is a **demo-day question waiting to be
     asked**, so expect it and answer it plainly. It is cosmetic, not a
     security difference — a Developer ID is a Developer ID.
   - **The certificate expires 2027-02-01**, roughly six months after issue
     rather than the usual five years, tracking the membership rather than the
     cert. Builds signed and notarized before then keep validating afterwards,
     because `package.sh` signs with `--timestamp`; what stops is signing
     anything _new_. Renew before the date, not after the demo breaks.
   - Converting to an Organization later **changes the signing identity**, and
     a signing-identity change is a Keychain ACL migration
     ([`SHORTCUTS.md`](SHORTCUTS.md) §8.12), not a re-upload. Every already
     paired Mac is the population at risk. Plan it as a migration.
5. **The client is signed off for MVP distribution** (human decision,
   2026-07-26). The existing Lightsail app container is the distribution origin:
   on every web deploy, CI downloads the newest stable published `client-v*`
   asset from this private repository and bakes it into the image. Signed-in
   users download it through authenticated `GET /api/downloads/macos`; the DMG
   is not in the SPA's public static tree. Client releases and web deploys stay
   deliberately unconnected, so a release becomes downloadable on the next
   ordinary or manually dispatched web deploy. Launch-at-login, the sleep
   toggle, and the second-build Keychain prompt check remain recorded follow-ups
   rather than distribution blockers.

**Availability defaults are _not_ settled.** The implementation opts a Mac into
launch-at-login and idle-sleep prevention after setup, both as independent tray
items that persist when turned off. Whether default-on is right — and what the
battery policy should be — is an owner decision, still open in Gate A of
[`CLIENT-AVAILABILITY-RELEASE-GATE.md`](CLIENT-AVAILABILITY-RELEASE-GATE.md).
Do not read the current defaults as a decision; they are what the unmerged code
does.

## Milestones

### Branch 1 — `client/core` + `hearthd` (this branch)

#### 1. Protocol

- Serde structs mirroring `packages/protocol`: envelope (`v`/`type`/`id`/`payload`), the seven device-relevant message types, and the wire/parse error catalogs.
- `parse_message` returns a parse-level error rather than panicking on any input (conformance rule 1), ignores unknown payload fields (rule 4), and rejects unknown types and versions without closing the socket.
- Round-trip tests over `packages/protocol/fixtures/`.

#### 2. Hardware & models

- Apple Silicon detection via `sysctlbyname` (`machdep.cpu.brand_string` → chip, `hw.memsize` → unified memory). The result must serialise to `hardwareInfoSchema`, which the broker validates on `device.hello`.
- Curated GGUF catalog keyed to RAM tiers (8 GB → 4B-class, 16 GB → 8B-class, 32 GB+ → 14B-class), with quant recommendations. Table-driven tests over the tier boundaries.
- Resumable downloader: HTTP `Range` continuation onto a `.part` file, SHA-256 verification before the file is promoted, progress reporting via callback.

#### 3. Inference

- `llama-server` lifecycle: spawn with model + Metal flags on a free localhost port, poll `/health` until ready. **Restart on crash is not built** — see [`SHORTCUTS.md`](SHORTCUTS.md) §8.1; the daemon starts the engine once and never watches it again.
- Streaming passthrough: `POST /v1/chat/completions` with `stream: true`, SSE parsed to deltas, cancellation by dropping the upstream request.

#### 4. Broker link

All of this is pinned by `packages/protocol` and the deployed broker; match those shapes exactly rather than inventing them.

- **Device-code pairing over HTTPS, not the socket.** `POST /pair/init` returns `{ code, expiresAt, pollIntervalSeconds }`; send the user to **`https://app.hearthscale.com/pair`** to type it, then `POST /pair/poll` with `{ code }` until it answers `{ status: "complete", deviceId, deviceToken }`. `pending` and `expired` are the other two states, and an unknown code is deliberately reported as `expired`. Store the token in the Keychain. Codes live 10 minutes; `/pair/init` is rate-limited to 10/min per IP and `/pair/poll` to 120/min, so honour `pollIntervalSeconds` and `retry-after`.
- **Persistent WSS to `wss://broker.hearthscale.com/ws/device`** with exponential-backoff reconnect. The socket opens _before_ authentication: the broker closes it if `device.hello` does not arrive within 10 s (`HELLO_TIMEOUT`, code 4003).
- `device.hello` carries `{ deviceToken, deviceName?, hardware, models }`; heartbeats carry `{ activeRequests, memoryUsedBytes? }` every 10 s and must arrive inside the 30 s timeout or the device is marked offline. The broker also pings idle sockets every 30 s and drops one that fails to pong within 90 s.
- Translate `inference.request` → local `llama-server` call → stream `inference.chunk` upstream, terminating with `inference.done` or `inference.error`; handle `inference.cancel` with `inference.done` (`finishReason: "cancelled"`). A request with no terminal message inside 120 s is failed as `TIMEOUT` by the broker.
- Close-code handling: `4401` is terminal (decision 3); everything else, including a bare `1006` from a rejected upgrade behind Cloudflare, is transient and retried with backoff.

#### 5. `hearthd` binary

A headless daemon exposing the core over a CLI, so the whole device side is demoable and integration-testable before any UI exists: `pair`, `run`, `status`, `models`. It is a development and test surface, not a shipped product — the `hearth` CLI remains roadmap.

#### What branch 1 actually shipped (2026-07-26)

All five items above are built, with 79 Rust tests plus opt-in suites
against a real `llama-server` and a real broker, both of which have been run.
`client/core` has paired with a Postgres-backed broker, come online, persisted a
device row, survived a keepalive sweep, and treated revocation as terminal.

Three things it does **not** do, none of which the milestones above made
obvious, all catalogued in [`SHORTCUTS.md`](SHORTCUTS.md) §8:

- ~~**No engine supervision** (§8.1)~~ and ~~**no single-instance guard**
  (§8.2)~~ — fixed 2026-07-26 and verified live, along with §8.19 (a 13.5 GB
  sidecar orphaned when the daemon is signalled). All three were invisible from
  the UI, which is why they were worth fixing before the shell inherits them.
- **Not in CI** (§8.11). Nothing automated runs `cargo test`, which means the
  cross-language protocol contract is only enforced on the TypeScript side —
  and the supervision work above can now regress unnoticed.

### Branch 2 — `client/macos` (Tauri shell)

- ~~Onboarding window: pair → hardware summary → "we recommend model X" → download with progress → done.~~ **Built 2026-07-26.** Four static screens, no framework — `client/` stays a pure Cargo workspace with no JS toolchain, and the design tokens are vendored rather than imported ([`SHORTCUTS.md`](SHORTCUTS.md) §8.20).
- ~~Tray menu: status, active model, pause serving, open dashboard, quit.~~ **Built 2026-07-26.** The menu is rebuilt on every state change rather than mutated, so it cannot keep a stale label — a tray insisting "Online" after the engine died is the lie §8.1 was about.
- Launch-at-login. **Implemented, unmerged, not signed off.** The Tauri autostart plugin writes a per-user LaunchAgent after setup.
  It defaults on, is reconciled on every app launch so a moved bundle repairs
  its executable path, and has an independent "Open Hearth at login" tray
  toggle. Source binaries and apps run from a mounted DMG do not automatically
  register their temporary paths. No installed build has yet exercised login or
  reboot; see §8.25 and the
  [release gate](CLIENT-AVAILABILITY-RELEASE-GATE.md).
- Sleep prevention via an IOKit power assertion, exposed as a "keep this Mac
  available" toggle. **Implemented on the same branch, not signed off.** A
  `PreventUserIdleSystemSleep` assertion is intended to be held only while
  Hearth is running, the default-on tray preference remains checked, **and the
  daemon is not waiting out a backoff** — a crash-looping engine or an
  unreachable broker releases it rather than keeping a laptop awake all night
  to accomplish nothing. It deliberately does not keep the display awake or
  override explicit/system-forced sleep. Only a direct create/release unit test
  has run; the real daemon and a real idle-sleep cycle have not.

The shell is deliberately thin: it owns a window, a menu bar item, and the
translation between them. Pairing, revocation, engine supervision, reconnection
and the single-instance lock all stay in `client/core`, where they are tested.

Three open gaps are catalogued in [`SHORTCUTS.md`](SHORTCUTS.md) §8:

- **§8.25 — availability controls have not passed installed-app acceptance.**
  Ordinary CI does not compile them, and their LaunchAgent, power, migration,
  and error-reporting shortcuts still need explicit owner acceptance.
- **§8.23 — the onboarding screens have no automated coverage**, and cannot be
  reached on a paired Mac without unpairing it.
- **§8.20 — the design tokens are copied**, so a palette change in the web app
  does not reach the shell.

### Branch 3 — Packaging and distribution — complete for MVP

**Completed and signed off 2026-07-26.** The machinery was first exercised end
to end with ad-hoc signatures, then with the real Developer ID and notarization
service. The signed DMG is published by CI and the next ordinary web deploy
bakes the latest stable release into the authenticated Lightsail download. The
list below preserves the gates that were worked through.

- App icon: build the `.icns` from the existing brand icon set (`web/brand/icon-1024.png` down through 16, per [`BRAND.md`](../BRAND.md) §4 — `iconutil`).
- Developer ID codesigning + notarization, DMG build, CI script. An Apple Developer account is in place. Two specifics that are cheaper to settle now than at packaging time:
  - The certificate must be **Developer ID Application** — not Apple Distribution / Mac App Store, which cannot sign self-distributed DMGs — and `notarytool` needs separate credentials (an App Store Connect API key or an app-specific password).
  - The account is **Individual**, so the signature carries the developer's legal name — settled as decision 4 above.
- The `llama-server` sidecar is fetched by `client/core/scripts/fetch-llama-server.sh` from a pinned llama.cpp release and checksum-verified; it is **not** committed. Packaging copies it into the bundle and it must be signed with the app.
- **Keychain: prove an update does not prompt.** A Keychain item's ACL is bound
  to the creating code identity, and a mismatch shows the user a modal asking
  for their **login password** — which on a consumer Mac reads as malware. Sign,
  install, pair, then install a _second_ signed build and confirm no prompt.
  Also ensure only one binary in the bundle reads the item. The shipped
  per-user LaunchAgent starts after login and can read the current login
  Keychain item. Moving that item to
  `kSecAttrAccessibleAfterFirstUnlock` remains a separate hardening step: on
  macOS it means opting into the data-protection Keychain and embedding a
  provisioning profile, not adding an attribute to the legacy item. Details
  and the three ways this reaches users:
  [`SHORTCUTS.md`](SHORTCUTS.md) §8.12.
- Auto-update via Tauri updater: stretch goal, not MVP-blocking.

#### What signing actually involves — measured 2026-07-26

Established against a real bundle with ad-hoc signatures, so none of it needed a
certificate:

- **37 Mach-O files must be signed**, not one: the app, `llama-server`, and 35
  dylibs. They have to be signed **inside-out** — every nested binary first,
  then the bundle. `--deep` is deprecated and does not reliably reach binaries
  in `Resources`. Done that way, `codesign --verify --deep --strict` reports
  "valid on disk / satisfies its Designated Requirement".
- **Hardened runtime breaks the engine**, and notarization requires hardened
  runtime. Signed with `--options runtime`, `llama-server` dies at launch with
  `Library not loaded: @rpath/libllama-server-impl.dylib`. The cause is
  **Library Validation**: it demands that loaded dylibs share the main
  executable's Team ID, and ad-hoc signatures have none.

  A real Developer ID certificate should satisfy it, because all 37 files would
  then carry the same team — but that is an assumption until there is a
  certificate to test. If it does not hold, the fallback is a
  `com.apple.security.cs.disable-library-validation` entitlement **on the
  sidecar only**, which was verified to work. Prefer same-team signing; reach
  for the entitlement only if forced.

- Bundling the engine under `Contents/Resources/` verifies cleanly. Whether the
  **notary service** accepts executables there rather than in `Contents/MacOS/`
  is still unknown, and is the first thing to find out once notarization can be
  run at all.

At that point, three things genuinely needed Apple and gated everything else: a
**Developer ID Application** certificate, notarization credentials, and the
decision between an Individual and an Organization account — the latter changes
the name Gatekeeper shows on first launch and is not an instant conversion.

#### What is built (2026-07-26)

The account question is answered (decision 4), the certificate exists, and the
pipeline has produced a real notarized DMG:

| Piece                                    | State                                                                |
| ---------------------------------------- | -------------------------------------------------------------------- |
| `scripts/make-csr.sh`                    | run — key + CSR in `~/.hearthscale/signing/`, outside the repo       |
| `scripts/import-cert.sh`                 | run — `Developer ID Application: Andreas K. (2W8D5VKT63)` imported   |
| `scripts/sign-app.sh`                    | run for real: 36 nested + the bundle = the measured 37, verify clean |
| `scripts/package.sh`                     | run to a notarized, stapled 28 MB `Hearth-0.1.0.dmg`                 |
| `entitlements/hearth.entitlements`       | empty dict — hardened runtime, no exceptions                         |
| `entitlements/llama-server.entitlements` | the library-validation fallback; **proved unnecessary, unapplied**   |
| `Info.plist` (`LSUIElement`)             | merged by the bundler; verified in the built app                     |
| `.github/workflows/release.yml`          | run successfully; publishes tagged `client-v*` DMGs                  |
| Web deploy + authenticated API           | latest stable private Release staged and served from Lightsail       |

The end state, assessed as a downloaded app rather than as a build artefact —
mounted from the DMG, copied out, quarantine flag applied:

```
Hearth.app: accepted
source=Notarized Developer ID
```

Two things this settled that were previously assumed:

- **Tauri will not sign the engine.** The bundler builds its sign list from
  frameworks and `externalBin` only; `copy_resources` output never reaches it.
  Set `signingIdentity` in `tauri.conf.json` and you get a bundle whose outer
  signature verifies and whose 36 nested Mach-O files are unsigned — finished
  to look at, broken to run. Hence `sign-app.sh` and `--no-sign` on the build.
- **`bundle.macOS.infoPlist` really does merge**, user keys winning, so
  `LSUIElement` needed no patching of generated output.

And two the certificate settled, both in the good direction — **neither forced a
change to the bundle layout**:

- **Same-team signing does satisfy Library Validation.** Under
  `--options runtime` with all 37 files on team `2W8D5VKT63`, `llama-server`
  starts and reports `version: 10107`. The ad-hoc failure was the missing Team
  ID and nothing else, so `disable-library-validation` is not used.
- **The notary service accepts an executable in `Contents/Resources/`.**
  `status: Accepted` for the app and again for the DMG. No `install_name_tool`,
  no dylibs moved to `Contents/Frameworks/`.

§8.12 remains genuinely unknown and needs two signed builds on a Mac that is not
the build machine. It was explicitly accepted as a follow-up when the client was
signed off for MVP distribution on 2026-07-26. `sign-app.sh` runs the signed
engine as its last step so that a Library Validation regression fails the build
rather than surfacing on a user's Mac.

## Verification

- Unit: RAM-tier → model-recommendation logic (table-driven); protocol serde round-trips against `packages/protocol/fixtures/`; backoff schedule; SSE delta parsing; resumable download against a local test server, including a mid-file restart.
- Integration: core crate against a local broker instance — pair, hello, scripted inference request, cancel, reconnect after broker restart. Gated behind `HEARTH_BROKER_URL` so `cargo test` stays hermetic.
- Manual: sleep/wake behavior with the power-assertion toggle on and off; download resume on flaky network.
- **Redeploy behaviour:** the broker shares a container set with the website, so any site deploy restarts it and drops every device socket. Reconnect must be automatic and the tray must not show a scary state for the few seconds it takes ([`SHORTCUTS.md`](SHORTCUTS.md) §2.1).

## Exit criterion

Fresh Mac → install DMG → onboard in under 5 minutes → device shows online on the website → chat works from a phone on cellular (true NAT test) → survives client kill mid-stream with a clean error in the web UI → survives a broker redeploy by reconnecting on its own.

### Where it stands (2026-07-26, live against `broker.hearthscale.com`)

| Step                               | Status                                                                                                     |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Install DMG, onboard in 5 minutes  | ✅ signed, notarized, stapled; installed and paired on a second Mac 2026-07-26 — Gatekeeper let it through |
| Device shows online on the website | ✅                                                                                                         |
| Chat from a phone on cellular      | ✅ the true NAT test, Wi-Fi off, real Qwen3-14B answers                                                    |
| Survives client kill mid-stream    | ✅ `SIGKILL` mid-generation → "client disconnected" in the web UI                                          |
| Survives a broker redeploy         | ✅ unstaged — drained socket, two reconnects, jittered backoff                                             |

**Every behavioural clause is verified, the DMG is signed/notarized/stapled,
and the client was signed off for MVP distribution on 2026-07-26.** The app
bundles its own inference engine, pairs, downloads, serves and sits in the menu
bar — verified by running the bundle, not by reading the config. The next web
deploy makes the newest stable private Release asset available to signed-in
users at `app.hearthscale.com`.

This table predates the availability branch and contains no launch-at-login or
sleep assertion check. Those later behaviors have their own unresolved
[release gate](CLIENT-AVAILABILITY-RELEASE-GATE.md); do not use the table as
evidence for them.

Two more, outside the criterion but tested the same session:

- **Stop mid-generation** — `chat.cancel` from the browser produced
  `finished (Cancelled)` on the device, through production.
- **Revocation is terminal** — Unpair in the web app closed the socket with
  4401; the client parked in `SignedOut`, wiped its Keychain token (verified
  independently with `security find-generic-password`), stopped `llama-server`,
  and made **zero** reconnect attempts. Decision 3, working.

The kill test also earned its keep: the broker marked the device offline within
a second and the web UI showed a clean error, but 13.5 GB of `llama-server`
survived the client's death ([`SHORTCUTS.md`](SHORTCUTS.md) §8.19). The
graceful path reaps the sidecar correctly — only the signal path does not.
