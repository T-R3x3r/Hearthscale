# What's left

Written 2026-07-26 as a handoff. **Read this first** after a context reset — it
says where things stand, what is blocked on a human, and what to do next, in
order.

Canon lives elsewhere and is unchanged: scope in [`../PRODUCT.md`](../PRODUCT.md),
architecture in [`../ARCHITECTURE.md`](../ARCHITECTURE.md), the client plan in
[`04-macos-client.md`](04-macos-client.md), the bill in
[`SHORTCUTS.md`](SHORTCUTS.md). This file is a to-do list, not a decision record;
when something here is done, mark it in those.

---

## Where things stand

**The demo works end to end against production.** A real Mac runs the packaged
`Hearth.app`, pairs through its own window, downloads Qwen3-14B, serves
inference, and answers chats from a phone on cellular. Every behavioural clause
of the client's exit criterion is verified live — coming online, stop
mid-generation, client kill mid-stream, broker redeploy, revocation.

What a stranger cannot do is **install it**. There is no signed, notarized DMG,
and Gatekeeper will refuse an unsigned app. That is the whole remaining gap
between "it works on our Mac" and "it works on someone else's".

| Component              | State                                                         |
| ---------------------- | ------------------------------------------------------------- |
| Wire protocol, broker  | Built, deployed, verified live                                |
| Web app                | Built, deployed; mobile pass still pending                    |
| `client/core` + daemon | Built; 79 tests; verified against production                  |
| `client/macos` shell   | Onboarding + tray built; launch-at-login and sleep toggle not |
| Packaging              | **Not started** — the blocker                                 |

---

## 1. Packaging — the only thing between here and a shippable demo

### Blocked on a human (Apple)

Nothing in this section can be done from a terminal, and everything else waits
on it.

1. **Decide Individual vs Organization** on the Apple Developer account. On an
   Individual account the signature carries the developer's **legal name**, and
   that is what Gatekeeper shows a stranger on first launch — not "Hearthscale".
   Converting is not instant (D-U-N-S, verification), so settle it before the
   certificate, not after.
2. **Create a Developer ID Application certificate.** Specifically that one.
   Apple Distribution and Mac App Store certificates **cannot** sign
   self-distributed apps, and the mistake only surfaces when signing fails.
3. **Create notarization credentials.** An App Store Connect API key (issuer ID,
   key ID, `.p8`) is preferable to an app-specific password because it works
   unattended in CI. Note the **Team ID** while you are there.
4. **Store them as GitHub secrets**: the certificate as a base64 `.p12`, its
   password, and the notarization credentials.

### Code work — can be done before the certificate exists

- Entitlements file(s) and hardened-runtime configuration.
- `LSUIElement` in `Info.plist`. The app currently sets its accessory policy at
  runtime, which can flash a Dock icon on launch.
- An **inside-out signing script**. Already proven ad-hoc; see the measurements
  below.
- A **tag-triggered release workflow** on a macOS runner: build → sign →
  notarize → staple → upload the DMG.
- Keep an ad-hoc verification path so the bundle's structure can be checked
  without a certificate, which is how everything below was learned.

### Already measured, no certificate needed

From [`04-macos-client.md`](04-macos-client.md) branch 3 — worth re-reading
before writing the signing script, because two of these would otherwise only
appear at the first signed build:

- **37 Mach-O files need signing**, not one: the app, `llama-server`, and 35
  dylibs. Sign **inside-out** — nested binaries first, then the bundle.
  `--deep` is deprecated and does not reliably reach binaries in `Resources`.
- **Hardened runtime breaks the engine, and notarization requires hardened
  runtime.** `llama-server` dies with
  `Library not loaded: @rpath/libllama-server-impl.dylib`, because Library
  Validation demands loaded dylibs share the main executable's Team ID.

### Open risks that need the certificate to settle

Find these out **early**, not at the end:

- **Does same-team signing satisfy Library Validation?** It should — all 37
  files would carry one team — but it is an assumption. Verified fallback: a
  `com.apple.security.cs.disable-library-validation` entitlement on the sidecar
  alone. Prefer same-team; reach for the entitlement only if forced.
- **Does the notary service accept executables in `Contents/Resources/`?** The
  engine lives there because it needs its dylibs beside it. If notarization
  refuses, the fix is `install_name_tool` to rewrite the rpath and move dylibs
  to `Contents/Frameworks/` — real work, so attempt the first notarization
  before building anything on top of the current layout.
- **[`SHORTCUTS.md`](SHORTCUTS.md) §8.12 — the Keychain prompt.** Closing it
  needs **two** signed builds: install, pair, update, confirm no password modal.
  A modal asking for the login password reads as malware to a normal user.

### Cost

A macOS runner bills at **10x** on a private repo. A release build is roughly
5–10 minutes, so 50–100 billed minutes per release. Fine **tag-triggered**;
do not put it on every push.

---

## 2. Finish branch 2 of the client

- **Launch-at-login.**
- **Sleep prevention** via an IOKit power assertion, exposed as a "keep this Mac
  available" toggle. Load-bearing for the Mac-mini-as-home-server story.
- **[`SHORTCUTS.md`](SHORTCUTS.md) §8.23 — onboarding cannot be replayed.** The
  shell hardcodes the Keychain store, so once a Mac is set up the only way to
  see onboarding again is to unpair for real. That gap is exactly what forced a
  live device to be unpaired to find four shell bugs on 2026-07-26. An
  `--ephemeral` equivalent plus coverage of the four screens.

---

## 3. CI completeness — after packaging, not before

[`SHORTCUTS.md`](SHORTCUTS.md) §8.11 is "mostly fixed": the Rust suite runs on
Linux. Two gaps remain, and **a macOS runner only earns its cost once it
produces the DMG**, which is why this comes third:

- Code inside `#[cfg(target_os = "macos")]` — the `sysctl` probe, the Keychain
  store — is compiled by no CI.
- **`client/macos` is built by no CI at all.** The Tauri app pulls GTK and glib
  on Linux, so the job is scoped to `-p hearth-core`. Window, tray,
  capabilities and bundling have no automated coverage anywhere.
- §8.20 — the design-token sync script has a `--check` mode that is not wired
  into CI.

---

## 4. The rest of the bill

[`SHORTCUTS.md`](SHORTCUTS.md) §8 is the client's full list. Beyond §8.12 and
§8.23 above, the ones most likely to bite a real user:

- **§8.3** — a killed engine reports `finishReason: "stop"`, so a truncated
  answer is persisted as a complete one.
- **§8.17** — a first run is invisible in the web app until 9 GB has arrived,
  which reads as "pairing failed" and produces duplicate devices.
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
```

`client/` is a **separate Cargo workspace** — no `pnpm` command builds or tests
it, so a green `pnpm test` says nothing about the client.

An already-paired Mac skips onboarding and starts serving with its window
hidden. To reach the onboarding screens you currently have to unpair for real
(§8.23).

Read [`client/core/README.md`](../../client/core/README.md) and
[`client/macos/README.md`](../../client/macos/README.md) before changing either
— between them they list the traps that have already cost a day: template
icons, vendored design tokens, the sidecar being a directory rather than a
binary, and Tauri capabilities failing silently.
