# What's left

Written 2026-07-26 as a handoff. **Read this first** after a context reset — it
says where things stand, what is blocked on a human, and what to do next, in
order.

Canon lives elsewhere and is unchanged: scope in [`../PRODUCT.md`](../PRODUCT.md),
architecture in [`../ARCHITECTURE.md`](../ARCHITECTURE.md), the client plan in
[`04-macos-client.md`](04-macos-client.md), the bill in
[`SHORTCUTS.md`](SHORTCUTS.md). This file is a to-do list, not a decision record;
when something here is done, mark it in those.

## Current priority — separate remote compute from local agency

Decided 2026-08-08: the web app and a paired compute device provide inference,
not remote computer control. Files, document creation, shell, MCP credentials
and other agent actions move into a locally installed desktop interface on the
computer where those actions happen. That interface may use either local
inference or a stronger paired Hearthscale device.

The rework and its safe build order are
[`07-local-agent-rework.md`](07-local-agent-rework.md). It supersedes the
execution architecture in [`06-agent-harness.md`](06-agent-harness.md) and is
the next product-architecture task before adding more agent capabilities.

---

## Where things stand

**The demo works end to end against production.** A real Mac runs the packaged
`Hearth.app`, pairs through its own window, downloads Qwen3-14B, serves
inference, and answers chats from a phone on cellular. Every behavioural clause
of the client's exit criterion is verified live — coming online, stop
mid-generation, client kill mid-stream, broker redeploy, revocation.

**As of 2026-07-26 there is a signed, notarized, stapled DMG.** `Hearth-0.1.0.dmg`,
28 MB, signed by `Developer ID Application: Andreas K. (2W8D5VKT63)`, notarized
by Apple and stapled — both the app and the disk image. Verified the way it will
actually be met: mounted, copied out, marked with a quarantine flag as a browser
download would, and assessed `accepted / source=Notarized Developer ID`.

CI builds it too: a manual dispatch of
[`release.yml`](../../.github/workflows/release.yml) went green in 12m54s, and
the artifact it produced was downloaded and re-verified here rather than taken
on trust. It has since been **installed and paired on a second Mac**.

**The client was signed off for MVP distribution by the product owner on
2026-07-26.** Distribution is now wired into the existing Lightsail app deploy:
the next normal web deploy takes the newest stable private `client-v*` Release
asset and exposes it only through the signed-in app (§1). The release and deploy
workflows remain deliberately independent.

| Component              | State                                                                      |
| ---------------------- | -------------------------------------------------------------------------- |
| Wire protocol, broker  | Built, deployed, verified live                                             |
| Web app                | Built, deployed; authenticated client downloads wired                      |
| `client/core` + daemon | Built; 101 tests on Windows, 79 on mac; verified vs production             |
| `client/app` shell     | Signed off (mac); builds and runs on Windows too                           |
| Packaging/distribution | Signed DMG in CI; NSIS installer job added; dual release pending           |
| Windows client         | Built 2026-07-29 ([`05-windows-client.md`](05-windows-client.md)); see §1b |

---

## 1. Packaging and distribution — done in code

**Done 2026-07-26, end to end, including CI.** A signed, notarized, stapled DMG
builds from one command locally and from a manual dispatch on a runner.

**Installed on a second Mac 2026-07-26** — Gatekeeper let it through, it paired,
and the onboarding window showed the download progressing. The exit criterion's
install clause is met.

**Distribution decided 2026-07-26 after explicit client sign-off:** use the
existing Lightsail app container for the MVP.

- The canonical binary remains the versioned asset attached by `release.yml` to
  a private `client-v*` GitHub Release. It is not committed to Git.
- Every ordinary web deploy independently selects the newest published,
  non-prerelease `client-v*` Release, requires exactly one `Hearth-*.dmg`, and
  verifies GitHub's SHA-256 asset digest before building the app image.
- The DMG sits outside the SPA static tree. Signed-in users receive it from
  authenticated `GET /api/downloads/macos` as `Hearth.dmg`, with `private,
no-store` caching. A direct signed-out request gets `401`.
- A client release does **not** trigger a web deploy. The previous DMG stays live
  until the next normal main-branch deploy or a deliberate manual web deploy.

[`SHORTCUTS.md`](SHORTCUTS.md) §8.12 is still open: the second Mac got one
install, not two. The product owner accepted that risk as a post-sign-off
follow-up rather than a distribution blocker.

## 1b. Windows client — built 2026-07-29, release pending

The port is code-complete with feature parity
([`05-windows-client.md`](05-windows-client.md)): 101 core tests green on
Windows, real-engine supervision verified with the CUDA and CPU builds, the
NSIS per-user installer builds locally, `release.yml` gained the parallel
windows job (one tag → one release → DMG + `Hearth-<version>-setup.exe`), and
the app serves authenticated `GET /api/downloads/windows` with
platform-detected download buttons. What remains, in order:

1. **Tag the first dual release** (`client-vX.Y.Z`). The `workflow_dispatch`
   proof ran green on 2026-07-29 (run 30461050812): version → dmg ∥ windows →
   both artifacts produced (28 MB signed DMG, 342 MB installer past the
   engine-size floor), publish correctly skipped without a tag. After tagging,
   run a normal web deploy and confirm both artifacts stage, both image
   assertions pass, and the Windows download works from `app.hearthscale.com`
   on a real PC.
2. **Flip deploy's Windows grace-warning to an error** once that release
   exists — one line in `deploy.yml`'s staging step, marked with the trigger.
3. **Decide Windows signing** (Azure Trusted Signing vs Authenticode;
   SHORTCUTS §9.1). The hook is wired; this is a purchase + secrets, not
   engineering.
4. **Verify Vulkan on AMD/Intel hardware** the first time any is available
   (SHORTCUTS §9.2).
5. Partial GPU offload via GGUF layer counts, and VRAM-aware recommendation
   (SHORTCUTS §9.3) — post-MVP unless telemetry forces them earlier.

### The Apple set-up — complete

Kept as a record, because a certificate expires and this gets done again.

1. ~~**Decide Individual vs Organization.**~~ **Individual**, in the developer's
   own name. Gatekeeper says the app is from **Andreas K.** — the abbreviated
   form on the account, not "Hearthscale" — which is accepted, and worth having
   an answer ready for at a demo. Converting later is a Keychain ACL migration
   for every paired Mac, not a re-upload
   ([`SHORTCUTS.md`](SHORTCUTS.md) §8.12); see
   [`04-macos-client.md`](04-macos-client.md) decision 4.
2. ~~**Create a Developer ID Application certificate.**~~ Issued 2026-07-26 as
   `Developer ID Application: Andreas K. (2W8D5VKT63)`. Key and CSR came from
   `client/app/scripts/make-csr.sh` and live in `~/.hearthscale/signing/` —
   **outside the repo, and Apple cannot reissue the private key, so back that
   directory up.** It **expires 2027-02-01**, roughly six months out rather than
   the usual five years; renew before then or signing stops.
3. ~~**Import it.**~~ `client/app/scripts/import-cert.sh` did it, bundling
   Apple's intermediate — a `.p12` with only the leaf fails on CI runners with
   "unable to build chain to self-signed root".
4. ~~**Create notarization credentials.**~~ An App Store Connect API key, under
   Users and Access → Integrations → Keys, **Team Key with the Developer role**
   — the least privilege that can notarize. Note that the page needs API access
   granted by the Account Holder first; until then it shows only "Permission is
   required" and there is no issuer ID on it to read.
5. ~~**Store the six GitHub secrets**~~ listed at the top of
   [`.github/workflows/release.yml`](../../.github/workflows/release.yml).
6. ~~**Run the release workflow manually.**~~ Run 2026-07-26, **green in
   12m54s**. Both CI-only unknowns behaved: the `.p12` imported into a
   throwaway keychain with its chain intact, and `set-key-partition-list` did
   stop `codesign` blocking on the authorization prompt that would otherwise
   have hung the job to its 60-minute timeout. The artifact was downloaded and
   verified independently of the log — stapled, quarantined, `accepted`.
   `Publish` correctly skipped, being a dispatch rather than a tag.

   About **130 billed minutes** at the 10x macOS rate, ~7 of the 13 wall-clock
   minutes being `cargo install tauri-cli` on a cold cache. Later runs should be
   cheaper: both the CLI binary and `client/target` are cached against
   `client/Cargo.lock`.

### Code work — done 2026-07-26

- ~~Entitlements and hardened-runtime configuration.~~
  `client/app/entitlements/` — an empty dict for the app (hardened runtime,
  no exceptions) and the library-validation fallback for the sidecar, which
  `sign-app.sh` applies only under `--relax-sidecar`.
- ~~`LSUIElement` in `Info.plist`.~~ `client/app/Info.plist`, merged by the
  bundler and verified present in a built app. The runtime
  `set_activation_policy` call stays, for a binary run straight out of
  `target/`.
- ~~An inside-out signing script.~~ `client/app/scripts/sign-app.sh`. Signs
  36 nested Mach-O files plus the bundle — the measured 37 — clean
  `--verify --deep --strict`, first ad-hoc and then with the real Developer ID.
- ~~A tag-triggered release workflow.~~
  [`.github/workflows/release.yml`](../../.github/workflows/release.yml), on
  `client-v*` plus manual dispatch, on an Apple Silicon runner.
- ~~Keep an ad-hoc verification path.~~ `--adhoc` on both scripts;
  `package.sh --adhoc --skip-notarize` builds a mountable DMG with no Apple
  involvement at all.

One discovery worth knowing before reading any of it: **Tauri's bundler will not
sign the engine.** It builds its sign list from frameworks and `externalBin`;
our engine is a bundle _resource_, and `copy_resources` output never reaches
that list. Setting `signingIdentity` in `tauri.conf.json` therefore produces a
bundle that verifies at the top and has 36 unsigned binaries inside it. The
build runs `--no-sign` and `sign-app.sh` owns signing for exactly this reason.

### Already measured, no certificate needed

From [`04-macos-client.md`](04-macos-client.md) branch 3. Both are handled by
`sign-app.sh` now; they are kept here because they explain why it looks the way
it does, and either would silently come back if someone "simplified" it into a
single `codesign --deep`:

- **37 Mach-O files need signing**, not one: the app, `llama-server`, and 35
  dylibs. Sign **inside-out** — nested binaries first, then the bundle.
  `--deep` is deprecated and does not reliably reach binaries in `Resources`.
- **Hardened runtime breaks the engine, and notarization requires hardened
  runtime.** `llama-server` dies with
  `Library not loaded: @rpath/libllama-server-impl.dylib`, because Library
  Validation demands loaded dylibs share the main executable's Team ID.

### Risks that needed the certificate — both closed 2026-07-26

Settled by the first real signed build, run locally with
`Developer ID Application: Andreas K. (2W8D5VKT63)`. Neither forced a change to
the bundle layout, which is the outcome worth knowing: **nothing was rearranged
to make signing work.**

- ~~**Does same-team signing satisfy Library Validation?**~~ **Yes.** Signed
  `--options runtime` with all 37 files carrying team `2W8D5VKT63`,
  `llama-server` starts and reports `version: 10107`. The ad-hoc failure
  (`Library not loaded: @rpath/libllama-server-impl.dylib`) was purely the
  absent Team ID, exactly as suspected. **`--relax-sidecar` is therefore not
  used**, and `llama-server.entitlements` stays unapplied — the sidecar runs
  with library validation fully on. `sign-app.sh` launches the engine as its
  last step, so a regression here fails the build rather than reaching a user.
- ~~**Does the notary service accept executables in `Contents/Resources/`?**~~
  **Yes.** `status: Accepted`, then `The staple and validate action worked!`.
  No `install_name_tool` rpath surgery, no moving 35 dylibs to
  `Contents/Frameworks/`. The engine stays where it is.

Still open, and genuinely cannot be closed here:

- **[`SHORTCUTS.md`](SHORTCUTS.md) §8.12 — the Keychain prompt.** Closing it
  needs **two** signed builds on a real Mac: install, pair, update, confirm no
  password modal. A modal asking for the login password reads as malware to a
  normal user. The release workflow uploads the DMG as an artifact on every run,
  including manual ones, so the second build does not need a tag.

One thing that cost time and is worth not repeating: **notarization credentials
fail with a bare `401 Unauthenticated` that names nothing.** The cause was an
unrelated `.p8` sitting in `~/Downloads` from months earlier — App Store Connect
API keys and APNs keys are both 256-bit EC and indistinguishable on disk. The
issuer ID was right all along. Both `package.sh` and the release workflow now
authenticate against `notarytool history` **before** building or signing
anything, so a bad credential costs a second rather than eight minutes at 10x.

### Cost

A macOS runner bills at **10x** on a private repo. A release build is roughly
5–10 minutes, so 50–100 billed minutes per release. Fine **tag-triggered**;
do not put it on every push.

---

## 2. Accepted client follow-ups

- **Launch-at-login.**
- **Sleep prevention** via an IOKit power assertion, exposed as a "keep this Mac
  available" toggle. Load-bearing for the Mac-mini-as-home-server story.
- **[`SHORTCUTS.md`](SHORTCUTS.md) §8.23 — onboarding cannot be replayed.** The
  shell hardcodes the Keychain store, so once a Mac is set up the only way to
  see onboarding again is to unpair for real. That gap is exactly what forced a
  live device to be unpaired to find four shell bugs on 2026-07-26. An
  `--ephemeral` equivalent plus coverage of the four screens.

---

## 3. CI completeness follow-ups

[`SHORTCUTS.md`](SHORTCUTS.md) §8.11 is "mostly fixed": the Rust suite runs on
Linux. Two gaps remain:

- Code inside `#[cfg(target_os = "macos")]` — the `sysctl` probe and Keychain
  store — is compiled by release CI, but has no automated behavioral coverage.
- `client/app` is built by the macOS release workflow, but its window, tray,
  capabilities and onboarding screens still have no automated UI coverage.
- §8.20 — the design-token sync script has a `--check` mode that is not wired
  into CI.

---

## 4. The rest of the bill

[`SHORTCUTS.md`](SHORTCUTS.md) §8 is the client's full list. Beyond §8.12 and
§8.23 above, the ones most likely to bite a real user:

- **§8.3** — a killed engine reports `finishReason: "stop"`, so a truncated
  answer is persisted as a complete one.
- ~~**§8.17**~~ — **corrected and downgraded to Low, 2026-07-26.** The entry
  claimed a paired Mac is invisible until 9 GB lands; it is not. The device row
  is created at pairing, so it is listed immediately, and the client's own
  window shows the download progressing. What remains is that it reads as
  offline rather than "preparing" for twenty minutes.
- **§8.4** — daemon events are dropped when the consumer lags, so a tray can
  show a stale state indefinitely.
- **§8.8 / §8.9** — one model, chosen for the user, changeable only by shipping
  a new client.

Broker- and web-side compromises are §1–§6 of the same file.

---

## 5. Not client work, still open

From [`../../README.md`](../../README.md) and
[`00-overview.md`](00-overview.md):

- **Integration hardening:** reconnect storm with _multiple_ devices after a
  deploy; Mac sleep/wake behaviour; two devices on one account.
- **Web app:** the mobile pass.
- **Website:** real marketing copy (the mockup text is placeholder),
  self-hosted fonts, the `www` redirect.
- **Pricing** — still an open decision, and the mockup numbers are invented.
- **The YC application itself:** written answers, the video, submission. The
  demo dry-run — recording the flow end to end — is the final acceptance test.

---

## Picking this up cold

```sh
# the engine is not committed; fetch it once
client/core/scripts/fetch-llama-server.sh

cd client && cargo test          # 84 tests across the daemon and the shell
cd macos && cargo tauri dev      # runs the app; watches files and restarts on save

# the whole packaging pipeline, no Apple account involved: builds, signs
# ad-hoc, produces a mountable DMG. Proves structure, never runtime.
client/app/scripts/package.sh --adhoc --skip-notarize
```

`client/` is a **separate Cargo workspace** — no `pnpm` command builds or tests
it, so a green `pnpm test` says nothing about the client.

An already-paired Mac skips onboarding and starts serving with its window
hidden. To reach the onboarding screens you currently have to unpair for real
(§8.23).

Read [`client/core/README.md`](../../client/core/README.md) and
[`client/app/README.md`](../../client/app/README.md) before changing either
— between them they list the traps that have already cost a day: template
icons, vendored design tokens, the sidecar being a directory rather than a
binary, and Tauri capabilities failing silently.
