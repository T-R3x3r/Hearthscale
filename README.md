# Hearthscale

**One click to bring your local AI online.**

## What it is

Hearthscale takes the AI model already running on your own machine — on your
laptop, workstation, or the GPU box in the corner — and gives it a secure,
reachable endpoint. One command, and that local model works from your phone, your
teammates' machines, and any app that speaks the OpenAI API. No port forwarding,
no firewall changes, no VPN.

It's for the people and companies keeping inference **local** — for privacy,
regulation, or proprietary data — who then need it available beyond the one box
it's running on.

> The name and the brand are locked, and **the site is live at
> [hearthscale.com](https://hearthscale.com)** — a static site auto-deploying to AWS
> Lightsail behind a Cloudflare tunnel (see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)).
> Personal use is free. Pro and Enterprise are coming soon; their exact prices
> remain open, so don't treat old mockup numbers as a decision (see
> [`docs/PRODUCT.md`](docs/PRODUCT.md)).

---

## Roadmap

The state of the company, at a glance. This is the main thing to keep current.

### Done

- [x] **Company name** — Hearthscale (rationale in [`docs/NAMING.md`](docs/NAMING.md))
- [x] **Domain** — `hearthscale.com` bought and owned
- [x] **Brand & design guidelines** — mark, Molten Gold palette, Space Grotesk +
      JetBrains Mono, industrial art direction ([`docs/BRAND.md`](docs/BRAND.md))
- [x] **Brand assets** — logo, wordmark, favicon + full app-icon set ([`web/brand/`](web/brand/))
- [x] **Landing-page mockup** — ([`web/index.html`](web/index.html))
- [x] **Website live** — [hearthscale.com](https://hearthscale.com) is up: an
      on-brand static site (pnpm monorepo, Vite/React + Express, full favicon set)
      deployed to AWS Lightsail behind a Cloudflare tunnel, auto-deploying on push
      to `main` ([`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) ·
      [`docs/DEPLOY.md`](docs/DEPLOY.md))
- [x] **MVP hosting decided** — the whole product targets the **same Lightsail
      service** as the marketing site: broker at `broker.hearthscale.com` as a
      second container behind the existing Caddy + tunnel, Postgres on
      PlanetScale (decided 2026-07-25 —
      [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) §7). Both containers are
      deployed as of 2026-07-25, so every Lightsail deploy now disconnects
      paired devices and in-flight chats.
- [x] **Product stack** — the product UI folds into the existing Vite + React SPA
      (no Next.js), auth is **Better Auth with Google only**, and `mvp/` merges
      into the root pnpm workspace (decided 2026-07-25 —
      [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) §2, §7)
- [x] **Plan boundaries** — Personal is free for one account and up to three
      devices; Pro and Enterprise are coming soon with their feature boundaries
      recorded in [`docs/PRODUCT.md`](docs/PRODUCT.md)

### Next

- [ ] **Proof of concept** — the working demo for the YC application
      (plans in [`docs/mvp/`](docs/mvp/00-overview.md)):
  - [x] **Wire protocol** — the contract between client, broker and web app
        ([`docs/mvp/protocol.md`](docs/mvp/protocol.md))
  - [x] **Broker** — WebSocket relay, device pairing and presence, plus a
        `fake-device` harness that stands in for the real client so the web app
        can be built now; its Postgres store is durable across restarts
        ([`apps/broker`](apps/broker)).
  - [x] **Merged `mvp/` into the root workspace** — one lockfile, one CI job
        (typecheck + lint + test + build), root ESLint/Prettier over everything
  - [x] **Database** — Drizzle schema + migrations in [`packages/db`](packages/db);
        the broker is durable and survives a restart with devices still paired
  - [x] **Server with login + basic chat UI** — live at
        [app.hearthscale.com](https://app.hearthscale.com):
    - [x] Google-only Better Auth, the app-host auth gate, cross-subdomain session
          cookie, broker-side signature verification, and automated Postgres
          integration coverage
    - [x] Session/device-aware entry routing: the app root sends a signed-out
          user to login, an account with no devices to pairing, an account with
          only offline devices to the dashboard, and an account with a usable
          online device to chat
    - [x] Test-only Playwright authentication with a real seeded Better Auth
          session and signed cookie; no production bypass
    - [x] Core device dashboard and pairing, wired to Postgres
    - [x] Conversation/message schema and ownership-safe persistence API,
          including incremental stream saves, resume, rename, and delete
    - [x] Chat route with online device/model selection, streamed Markdown,
          stop, reconnect/error handling, conversation sidebar, and durable
          resume/rename/delete
    - [x] Full-stack Playwright coverage against Postgres + the real broker +
          `fake-device`; no mocked relay
    - [x] Inline device rename, persisted through the ownership-safe API and
          covered through browser reload
    - [x] Google OAuth client and secrets provisioned; a real login, sign-out,
          production cookie, and the broker relay handshake were verified
          against the live site on 2026-07-25
          ([`docs/DEPLOY.md`](docs/DEPLOY.md))
  - [ ] **macOS client** — the last MVP component
        ([`docs/mvp/04-macos-client.md`](docs/mvp/04-macos-client.md)):
    - [x] `client/core` — the Rust daemon: hardware detection, the compiled-in
          model catalog, a resumable checksum-verified downloader, `llama-server`
          supervision, device-code pairing, and the broker link with backoff
          reconnect and terminal handling of revocation
          ([`client/core`](client/core))
    - [x] Cross-language protocol contract — `packages/protocol/fixtures/` is
          asserted against the Zod schemas by Vitest and round-tripped through
          serde by `cargo test`, so the two implementations cannot drift apart
    - [x] `hearthd`, a headless daemon for driving and testing all of it
    - [x] **Engine supervision, a single-instance guard, and no orphaned
          sidecar** — a crashed `llama-server` now takes the device offline and
          restarts; a second daemon refuses to start; `SIGTERM` shuts the engine
          down and a `SIGKILL`ed one is reaped at next start. All verified
          against the live broker
          ([`SHORTCUTS.md`](docs/mvp/SHORTCUTS.md) §8.1, §8.2, §8.19)
    - [x] **`client/core` in CI** — `client.yml` runs the Rust suite on Linux,
          so the cross-language protocol contract is enforced from both ends.
          Still uncovered: `cfg(target_os = "macos")` code, and `client/macos`,
          which no CI builds (§8.11)
    - [x] `client/macos` — the Tauri tray app: four onboarding screens and a
          menu bar item, over the same daemon
    - [x] **Bundle the inference engine** — the whole `sidecar-bin/` directory
          ships as a bundle resource ([`SHORTCUTS.md`](docs/mvp/SHORTCUTS.md) §8.22)
    - [x] **Launch-at-login and "keep this Mac available"** — both default on
          after setup, persist independently, and remain controllable from the
          tray; the IOKit assertion exists only while Hearth is running
    - [x] **Signed, notarized DMG** — `Hearth-0.1.0.dmg`, signed with a
          Developer ID, notarized by Apple and stapled, and built by CI on a
          tag or a manual dispatch. Gatekeeper accepts it copied out of the
          image and quarantined, so a stranger's Mac will open it
          ([`REMAINING.md`](docs/mvp/REMAINING.md) §1)
    - [x] **Installed on a second Mac** — Gatekeeper let it through, it paired,
          and onboarding showed the download progressing
    - [ ] **Somewhere to download it from** — **deferred on purpose** until the
          client is signed off; the site says "install the Hearth client" and
          deliberately says nowhere ([`REMAINING.md`](docs/mvp/REMAINING.md) §1)
    - [ ] Confirm a second signed build installed over the first prompts for no
          password ([`SHORTCUTS.md`](docs/mvp/SHORTCUTS.md) §8.12)
  - [ ] Installer for Windows
- [ ] **Polish the website** — real marketing copy (the mockup text is placeholder),
      self-hosted fonts, and the `www` redirect
- [ ] **Decide paid rates** — the Pro price and Enterprise per-seat rate remain
      open; old mockup numbers are placeholders
- [ ] **Talk to customers** — line up design partners / early users
- [ ] **Write the YC application** — the written answers
- [ ] **Film the YC video** — the founder video
- [ ] **Submit the YC application**

---

## Repo layout

```
README.md                  You are here — roadmap + what this is.
AGENTS.md                  How to work here (for people and coding agents).
apps/
  web/                     Vite + React SPA — marketing site + product UI.
  api/                     Express — serves the SPA + /api.
  broker/                  WebSocket relay — devices, pairing, presence.
packages/
  protocol/                The wire protocol — Zod schemas + TS types.
    fixtures/              Canonical messages both implementations are held to.
  db/                      Shared Drizzle schema, migrations, pool factory.
  fake-device/             Device emulator: CLI + integration-test fixture.
client/                    The desktop client — its own Cargo workspace, not pnpm's.
  core/                    Rust daemon: pairing, hardware, models, inference, broker link.
  macos/                   Tauri "Hearth" tray app — onboarding + menu bar.
infra/caddy/               Public router container.
docs/
  ARCHITECTURE.md          How it's all built + hosted. CANON.
  DEPLOY.md                How it ships — Lightsail + Cloudflare tunnel.
  PRODUCT.md               Product scope + MVP architecture. CANON.
  BRAND.md                 Design guidelines — mark, colour, type. CANON.
  NAMING.md                Why "Hearthscale", domain evidence, alternates.
  mvp/                     Product plans, the protocol spec, and SHORTCUTS.md.
web/                       Brand assets + the original marketing mockup (BRAND.md source).
```

**Two workspaces.** pnpm covers `apps/` and `packages/`: `pnpm install`, then
`pnpm typecheck` · `pnpm test` · `pnpm lint` · `pnpm build` at the root, and
`pnpm test:e2e` for the Chromium suite.

`client/` is a **separate Cargo workspace** that none of those touch — a green
`pnpm test` says nothing about the desktop client. Use `cd client && cargo test`
(84 tests). CI mirrors the split: `ci.yml` for pnpm, `client.yml` for cargo.

**Tests need Postgres** — `docker compose up -d postgres` first. The broker's
store adapter and the API's routes are tested against a real database on
purpose, so the suite fails with an actionable message rather than skipping.
The current local run is 213 Vitest tests (118 broker, 57 protocol, 38 API) plus
ten Playwright browser tests, with typecheck, lint and build also clean. The
browser suite seeds a real Better Auth session and signed cookie without adding
a production bypass, then runs Postgres + broker + `fake-device` for streaming,
stop, relay re-authentication, history reload, and persistent device rename. It
does not cover Google's external callback/token exchange; that remains in
[`docs/DEPLOY.md`](docs/DEPLOY.md)'s manual checklist.

## Status

Brand and name locked. The website, the signed-in web app, and the broker are
all **live** and auto-deploy on push to `main`: Google sign-in, chat
persistence, and the browser → broker relay were verified against production on
2026-07-25.

The desktop client is the only thing standing between this and the demo. Its
core — [`client/core`](client/core), a Rust crate plus the `hearthd` daemon —
now exists and covers the whole device side: pairing, model download,
`llama-server`, and the broker socket. What is left is the Tauri tray shell and
a signed DMG, so real hardware can join an account without a terminal.

**The demo loop is proven live (2026-07-26).** A real Mac paired with
`broker.hearthscale.com`, appeared online in the web app, and answered chats
from a **phone on cellular with Wi-Fi off** — the NAT claim the product rests
on. It also survived a broker redeploy mid-session by reconnecting on its own.
Every behavioural clause of the exit criterion is verified — including stop
mid-generation, revocation, and surviving a client kill mid-stream. What remains
is packaging: there is no `.app`, so onboarding is still a terminal exercise.

"Covers" is not "finished": the client's own compromises are catalogued in
[`SHORTCUTS.md`](docs/mvp/SHORTCUTS.md) §8. The three that would have bitten a
real user — no engine supervision, no single-instance guard, and a multi-gigabyte
sidecar orphaned on quit — are fixed and verified live; getting `cargo test` into
CI (§8.11) is what stops them coming back.

`client/` is a **separate Cargo workspace**; `pnpm` commands do not build or
test it. Use `cargo test` in `client/core` (see its
[README](client/core/README.md)).
