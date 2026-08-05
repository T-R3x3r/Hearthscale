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
  - [x] **macOS MVP client** — signed off for distribution 2026-07-26; the
        remaining unchecked items below are accepted follow-ups
        ([`docs/mvp/04-macos-client.md`](docs/mvp/04-macos-client.md)):
    - [x] `client/core` — the Rust daemon: hardware detection, the API-served
          model catalog with a last-good disk cache, a resumable checksum-verified
          downloader, `llama-server` supervision, device-code pairing, and the
          broker link with backoff reconnect and terminal handling of revocation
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
          Release CI now compiles and packages the macOS paths; their behavior
          and the onboarding UI are still not automated (§8.11, §8.23)
    - [x] `client/app` — the Tauri tray app: four onboarding screens and a
          menu bar item, over the same daemon
    - [x] **Bundle the inference engine** — the whole `sidecar-bin/` directory
          ships as a bundle resource ([`SHORTCUTS.md`](docs/mvp/SHORTCUTS.md) §8.22)
    - [ ] Launch-at-login and the "keep this Mac available" toggle
    - [x] **Signed, notarized DMG** — versioned `Hearthscale-<version>.dmg`, signed
          with a Developer ID, notarized by Apple and stapled, and built by CI
          on a tag or a manual dispatch. Gatekeeper accepts it copied out of
          the image and quarantined, so a stranger's Mac will open it
          ([`REMAINING.md`](docs/mvp/REMAINING.md) §1)
    - [x] **Installed on a second Mac** — Gatekeeper let it through, it paired,
          and onboarding showed the download progressing
    - [x] **Authenticated download from `app.hearthscale.com`** — every normal
          web deploy fetches the newest stable `client-v*` asset from this
          private repo's GitHub Releases, bakes it into the Lightsail app image,
          and serves it to signed-in users. Client releases deliberately do not
          trigger web deploys ([`REMAINING.md`](docs/mvp/REMAINING.md) §1)
    - [ ] Confirm a second signed build installed over the first prompts for no
          password — accepted as a post-sign-off risk, not a distribution blocker
          ([`SHORTCUTS.md`](docs/mvp/SHORTCUTS.md) §8.12)
  - [x] **Windows client** — full feature parity with the Mac client from the
        same `client/core` + `client/app` code: pairing, download, CUDA 12.4 /
        Vulkan / CPU engine selection at runtime, supervision + job-object
        orphan proofing, Credential Manager token, tray, NSIS per-user
        installer (unsigned for now — SmartScreen warns), one `client-v*` tag
        releasing DMG + installer together
        ([`docs/mvp/05-windows-client.md`](docs/mvp/05-windows-client.md)):
    - [ ] First dual-platform `client-v*` release published and a web deploy
          serving the authenticated Windows download in production
    - [ ] Windows code signing (hook is wired; needs a certificate decision)
  - [x] **Agent harness, Phase 1** — the device runs a tool-calling loop:
        read-only file tools (with Word/Excel/PowerPoint/PDF extraction), a
        risk-tier permission policy with a folder allowlist, live tool parts
        in the transcript, a composer toggle gated on the engine's own
        tool-support answer, and an idle-based broker deadline. Verified
        end-to-end on real hardware (Qwen3 14B on CUDA) on 2026-08-04
        ([`docs/mvp/06-agent-harness.md`](docs/mvp/06-agent-harness.md))
  - [x] **Agent harness, Phase 2** — consent and the doing tools: one ask
        round trip serves permission cards, clarify questions and directory
        requests; write_file/edit_file/shell/fetch_url behind writable
        folder grants (the agent's own config dir deny-listed); "don't ask
        again" as a durable loosen-only grant; the full mode menu; and tool
        parts persisted to Postgres so transcripts survive reloads. Verified
        on real hardware 2026-08-04: a real approval card gated a real file
        edit, and the remembered grant made the second write silent
  - [x] **Agent harness, Phase 3** — MCP client, which is also web search:
        `agent/mcp.json` (the ecosystem's `mcpServers` shape) feeds a hub
        that holds sessions across turns; server tools ride the same `Tool`
        trait, always in the `external` tier regardless of what a server
        claims about itself; a tool-definition budget skips whole servers
        that would not fit the model's window; keyless Exa search ships as
        config, not code. Verified on real hardware 2026-08-05: the real
        model searched the live web behind a real approval card and answered
        from what it found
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
  ui/                      @hearthscale/ui — the product design system: theme + components.
  fake-device/             Device emulator: CLI + integration-test fixture.
client/                    The desktop client — its own Cargo workspace, not pnpm's.
  core/                    Rust daemon: pairing, hardware, models, inference, broker link.
  app/                     Tauri "Hearthscale" tray app — onboarding + tray, macOS & Windows.
infra/caddy/               Public router container.
docs/
  ARCHITECTURE.md          How it's all built + hosted. CANON.
  DEPLOY.md                How it ships — Lightsail + Cloudflare tunnel.
  PRODUCT.md               Product scope + MVP architecture. CANON.
  BRAND.md                 Design guidelines — mark, colour, type. CANON.
  DESIGN.md                The surface layer: marketing system + product system. CANON.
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
The current local run is 222 Vitest tests (118 broker, 59 protocol, 45 API) plus
11 Playwright browser tests, with typecheck, lint and build also clean. The
browser suite seeds a real Better Auth session and signed cookie without adding
a production bypass, then runs Postgres + broker + `fake-device` for streaming,
stop, relay re-authentication, history reload, persistent device rename, and the
authenticated DMG download. It does not cover Google's external callback/token
exchange; that remains in
[`docs/DEPLOY.md`](docs/DEPLOY.md)'s manual checklist.

## Status

Brand and name locked. The website, the signed-in web app, and the broker are
all **live** and auto-deploy on push to `main`: Google sign-in, chat
persistence, and the browser → broker relay were verified against production on
2026-07-25.

**The demo loop is proven live (2026-07-26).** A real Mac paired with
`broker.hearthscale.com`, appeared online in the web app, and answered chats
from a **phone on cellular with Wi-Fi off** — the NAT claim the product rests
on. It also survived a broker redeploy mid-session by reconnecting on its own.
Every behavioural clause of the exit criterion is verified — including stop
mid-generation, revocation, and surviving a client kill mid-stream. The Tauri
app and bundled engine are signed, notarized, stapled, installed on a second
Mac, and explicitly signed off for MVP distribution. The next normal web deploy
will bake the latest stable private Release DMG into Lightsail and expose its
authenticated download in `app.hearthscale.com`.

"Covers" is not "finished": the client's own compromises are catalogued in
[`SHORTCUTS.md`](docs/mvp/SHORTCUTS.md) §8. The three that would have bitten a
real user — no engine supervision, no single-instance guard, and a multi-gigabyte
sidecar orphaned on quit — are fixed and verified live; getting `cargo test` into
CI (§8.11) is what stops them coming back.

`client/` is a **separate Cargo workspace**; `pnpm` commands do not build or
test it. Use `cargo test` in `client/core` (see its
[README](client/core/README.md)).
