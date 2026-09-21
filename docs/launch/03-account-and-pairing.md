# 03 — Account and device pairing

## State against the code — 2026-09-21

Built: slices 1, 2a, 2b, 4 and 6; slice 3 without `DELETE /account/link` and
without a Cancel control (four routes are registered); slice 5 as corrected on
2026-09-11 (no account menu; the title-bar mark opens the account page); the
email-code, GitHub and Hugging Face sign-in of 2026-09-19. Not built: slice 7's
verification on the live origin (no deploy has run), and the offline mDNS
discovery of 2026-09-15. Stale below: the branch line (the product is on
`main` since 2026-09-14), "The platform half — nothing is built" and its
defects list, slice 2b's `[blocked]` tag, slice 7's "`/legal/` is reserved and
empty" (`/legal/privacy` and `/legal/terms` are built), and the Deferred row
"Apple and email sign-in", which is Apple alone. In full in [`NOT-BUILT.md`](NOT-BUILT.md), "The register against the tree — 2026-09-21".

Planned 2026-09-05 and decided the same day; its last open questions were
answered on 2026-09-06 — B2a holds the database decision, and section E holds
the shell's and the approval surface's. Nothing in it is open.
Branch `feat/greenfield`, HEAD `5d6d726`, 234 commits ahead of `main` and none
behind; every file reference below was re-read at that commit, and nothing but
documents has changed. This is a plan. It contains no implementation code.

---

## The ask

### Passwordless email sign-in (2026-09-19)

This decision replaces B1, B4 and the Google-only sign-in surface below.
`/account` offers one email-and-code flow for both login and signup, alongside
configured Google, GitHub and Hugging Face providers. No password is requested.
Better Auth's email OTP plugin creates the account only after verification.
Passwords, password-reset routes and stored credential accounts are removed.

**Name collection and code entry (2026-09-19).** An email account starts with
an empty name. After verification, `/account` requires a name before proceeding
to the account page or device approval. Saving a trimmed, nonempty name of at
most 80 characters completes this step; subsequent logins skip it. OAuth names
are kept. Device approval also checks that a name has been provided. A pending
device return survives the name step and a reload. No additional signup page
or profile-completion flag is needed: an empty name is the unfinished state.
The code field has six separate visual boxes with centered digits, backed by
the MIT `input-otp` component for continuous typing, paste and autofill. Email
and name fields remain left-aligned. The code screen says only “Code expires
in 10 minutes.”; the entry screen says “Verifying your email creates your account.”

Codes have six digits, expire in ten minutes, allow three wrong attempts and
are single-use. Resending replaces the previous code. Verification storage
uses a keyed hash. The same email includes an encrypted sign-in link carrying
the same code; its fragment is removed on arrival and a confirmation POST
consumes it, never a GET. Opening it on a phone signs in that browser; entering
the code on the desktop signs in the desktop browser.

Persistent limits are one send per minute, five per rolling hour and ten per
rolling day per email; ten send requests per fifteen minutes per IP; and an
auth allowance of 90 messages per UTC day and 2,700 per UTC month. Account
existence never changes the request response. Mail is queued with encrypted
contents and delivered through Resend with idempotency keys. Expired payloads
are deleted. A free Resend account still enforces its own shared allowance.

**Authentication review (2026-09-19).** The API trusts only its loopback proxy.
Caddy takes the client IP from Cloudflare's header only on the local tunnel
connection and forwards that resolved IP to the API. Device approval requires
a trusted browser origin and cannot replace an approval already given. Account
and approval responses are not cached. Queued mail wakes the local worker
immediately; the worker drains ready messages without a polling delay between
them, retaining the delivery lease and idempotency key for retries.
Request limits return an explicit 429 message for every email address,
independent of whether an account exists; a refused send does not claim success.

Browser sessions last 90 days and renew with activity at most daily. Account
deletion requires a session created within ten minutes, with inline email
reauthentication. Device credentials keep their existing revocable, nonexpiring
lifetime. The profile button and onboarding open `/account`; a validated
`returnTo` preserves the pending device approval and its verifier/signature.
Email markup belongs to `packages/ui`: centered brand mark, Inter, light
Hearthscale background and soft color gradients, a glass-like code card, and
plain-text alternative. Email clients without web fonts or gradients render
the readable solid-color version.

> account login, this is when you press the user icon, it should open a browser
> outside the app and prompt you to log in to auth. this should then auth the
> local desktop, there is nothing more to it for now. once authed hearthd and
> hearthp auto discover each other, so no need for the iroh ip and so on. later
> when we have a paid plan this will expand but this is all for now and the
> account.

**The account is for a remote engine, and for nothing else.** On one machine
`hearthp` and `hearthd` find each other at the well-known loopback port with no
account, no sign-in and no network, and they always will. Adding a computer
does not take the local engine away either: **two computers can serve models at
the same time** — this one and one you linked (decided 2026-09-05).

---

## Where we stand

Sources: `_research/codebase-pairing-account.md` (the platform, the api and
`hearthd` as built), `_research/codebase-canon-digest.md` (what canon decides),
`_research/ext-auth-discovery.md` (the outside world), and
`_research/codebase-desktop-shell.md` (the client).

### Canon that binds this category

- `PLATFORM.md` §11 is the whole decision: `apps/api` and `packages/db` survive
  as **the device directory**, "an account maps to its devices' iroh public
  keys so a second device can offer 'your computers' instead of a hand-copied
  ticket. Possession of the listing grants nothing… Linking is optional;
  nothing local requires an account." The Account card is "either unlinked (one
  'Sign in and link' button) or linked (account name, the account's other
  computers, Unlink), over the `/account/*` routes of §6.3."
- §11 fixes the flow verbatim: `POST /api/link/start { endpointId, name,
codeChallenge }` → `{ linkId, nonce }`; the device opens the browser; the
  signed-in user approves on a page the api serves; `POST /api/link/complete {
linkId, codeVerifier, signature }` → `{ deviceToken }`. Completion needs the
  verifier **and** an ed25519 signature over `hearthscale-link:{linkId}:{nonce}`.
  Approval needs a signed-in session (Better Auth, Google only). Link ids are
  single-use, expire in ten minutes and burn on a failed attempt.
- §1, the offline guarantee: "Same-machine discovery uses a well-known local
  port or a file, never the directory service; no online sign-in is required
  for local use; linking an account is optional and 'api unreachable' is the
  normal unlinked state."
- §1: "We host nothing on the hot path; the two things we host — the device
  directory and the hash-pinned OAuth client document (§8) — carry no
  conversation, no file and no key."
- §10: "On another machine the platform is a requester of `hearthd` exactly
  like any device: it dials by endpoint id, is approved once on `hearthd`'s
  machine through `hearthd`'s own grant flow… The directory service (§11)
  offers the account's inference endpoints so the choice is a click."
- §2 rule 3: "Pairing is the only act that creates authority, and it happens on
  the platform machine." §11: "pairing (§4.2) and `hearthd`'s grants still gate
  every connection." An account is discovery. It is never authority.
- §2 rule 14: "`hearthp` binds no iroh listener before… a written threat model
  for a full-authority remote surface exists. That is a rule, not a schedule
  item." §4.6 is that threat model, but §13 records that every entry point
  still passes `iroh: false`.
- §14 keeps open pricing, relay hosting, directory hosting and the operator
  console. This plan assumes none of them. §14's remaining line for this
  category — "The domain: registry lock and CAA, one decision for the api and
  the OAuth client document" (`docs/archive/PLATFORM.md:2198`) — is answered here: the
  origin is the apex `https://hearthscale.com` (decided 2026-09-05).

### The cloud half — built, and deployed from `main`

**The branch merges to `main` (decided 2026-09-05), so there is a pipeline
again.** `apps/api` and the site reach the internet through `main`'s existing
deployment: `.github/workflows/deploy.yml` → one AWS Lightsail container
service (`hearthscale`, `eu-west-2`, nano, scale 1) → Caddy → a Cloudflare
Tunnel, with Postgres on PlanetScale
(`_research/codebase-main-deploy.md` §2). The merge is a fast-forward — `main`
is an ancestor of this branch, 234 commits behind and none ahead — so it is one
push, and `main`'s tree becomes this tree. That is the danger rather than the
difficulty: this branch deleted every workflow, so after the fast-forward
nothing deploys and nothing says so. Restoring and rewriting the pipeline is
plan 10's deploy slice; this plan owns what the api image must contain and the
origin the api answers on.

**That PlanetScale database is shared with Simon's personal website, and the
code already draws the boundary.** Every Hearthscale table is schema-qualified:
`packages/db/src/schema.ts:13` declares `pgSchema('hearthscale')` and every
table is `hs.table(...)`, its header saying "the database is shared with another
project, so schema-qualifying every table is what guarantees this project can
neither read nor drop a co-tenant's tables" (`schema.ts:4-12`).
`packages/db/drizzle.config.ts:7-9` sets `schemaFilter: ['hearthscale']` for the
same reason, and `packages/db/src/migrate.ts:39` passes
`migrationsSchema: 'hearthscale'`, so even Drizzle's journal table
`__drizzle_migrations` lands inside our schema rather than in `drizzle`
(`drizzle-orm@0.45.2/pg-core/dialect.js:45-54`). **The Hearthscale tables are
exactly the objects in the `hearthscale` schema**, which is what makes B2a's
drop list finite and safe to write down.

| Piece                                                        | File                                     | State                                                                                                                                                                                                                   |
| ------------------------------------------------------------ | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Better Auth, Google only, fail-soft when env is absent       | `apps/api/src/auth/auth.ts`              | Works. `baseURL` is `PUBLIC_URL`, which the live deployment still sets to `https://app.hearthscale.com` (`_research/codebase-main-deploy.md` §2.5); slice 7 moves it to the apex.                                       |
| `POST /api/link/start`                                       | `apps/api/src/routes/link.ts:73-98`      | Validates `endpointId` as 64 lowercase hex, `name` ≤ 64, `codeChallenge` as 64 hex. 10 starts per IP per minute. Pending links live in process memory (`link.ts:34-36`).                                                |
| `GET /api/link/:id` — the approval page                      | `link.ts:100-133`, `page()` at `215-237` | Hand-written inline HTML with the brand mark and hard-coded colours. Signed out it says "Sign in to your Hearthscale account in this browser" and links to `/`, **where no sign-in exists**.                            |
| `POST /api/link/:id/approve`                                 | `link.ts:134-147`                        | Sets `approvedBy` from the Better Auth session.                                                                                                                                                                         |
| `POST /api/link/complete`                                    | `link.ts:149-205`                        | Timing-safe challenge compare plus `crypto.verify(null, …)` against an OKP JWK built from the raw endpoint id. Any failed proof burns the link. Mints a 32-byte token, stores `sha256(token)`, upserts by `endpointId`. |
| `GET /api/directory/devices`, `DELETE /api/directory/device` | `apps/api/src/routes/directory.ts`       | Bearer device token → `{ devices: [{ endpointId, name, self }] }` for the same `userId`; delete revokes the caller's own row.                                                                                           |
| `linkedDevice`                                               | `packages/db/src/schema.ts:90-118`       | `id, userId, endpointId (unique), name, tokenHash (unique), revokedAt, createdAt`. **No `kind`.** No `lastSeenAt`, by design.                                                                                           |

The relay-era tables and routes are already pruned; `apps/api/src/routes/`
holds `admin, directory, downloads, health, link, waitlist` and nothing else.

### The device half — only `hearthd` has it

`apps/inference/hearthd/src/link.rs` is a complete, working client of the flow
above: PKCE-shaped verifier and challenge, `open::that` on the approval URL,
an ed25519 signature by the device key, and a poll of `complete` every 2 s up
to 300 times. It stores `{ token, apiBase }` in a plain file
`device-token.json`. `api_base()` (`link.rs:14`) defaults to
`https://app.hearthscale.com`, the host the live pre-greenfield deployment still
answers on and the one the apex replaces. Its local routes are
`/local/account`, `/local/link`, `/local/unlink`, `/local/directory`
(`server.rs:493-549`), and the Tauri shell's dashboard draws the card
(`apps/inference/shell/ui/src/App.tsx:496-555`).

`hearthd`'s identity is `device.key`, 32 raw bytes at
`…\Hearthscale\inference\device.key` (`paths.rs:33-35`, minted by
`iroh_srv::secret_key()`). The public half is the endpoint id everywhere.

### The platform half — nothing is built

- No `/account/*` route exists in `packages/platform/src/server.ts`.
- No `core:`-prefixed keychain account exists. `KeychainSecretStore`
  (`packages/platform/src/secrets.ts:16-42`) uses the service name
  `hearthscale-platform (<dataRoot>)` with two accounts today: `token` and
  `iroh-secret`.
- `iroh-secret` is minted lazily by `ensureIrohSecret()` (`boot.ts:149-157`),
  and only when the iroh listener binds or a remote engine is configured.
  Because every launcher passes `iroh: false`
  (`apps/desktop/src/main/index.ts:73`, `packages/platform/dev/serve.ts:26`,
  `apps/hearthp/src/cli.ts:135`), **no real install has an iroh identity yet.**
- The desktop's title bar draws a Profile mark that does nothing.
  `TitleBar.tsx:168-176` renders three `UtilityButton`s — Help, Profile,
  Settings — and only Settings passes an `onClick`. The mark is
  `PersonGlyph`, `remix('person', 'user-3-fill')`
  (`packages/ui/src/shell-icons.tsx:111`). Under rule 2 it is dead code until
  it gets a destination.
- The desktop already opens the system browser: `hs:open-external` →
  `shell.openExternal`, `http(s)` only (`main/index.ts`), exposed as
  `window.hearthscale.openExternal`.

### How `hearthp` finds `hearthd` today

- Loopback, at the well-known port: `LOOPBACK_PORT = 7283`
  (`packages/contract/src/index.ts:13`), `LoopbackProvider`
  (`packages/platform/src/inference.ts:31`).
- A remote engine seam exists and nothing drives it. `boot.ts:159-189` reads
  `<data>/inference.json` for `{ remote: { endpointId, relayUrl?,
directAddresses?, alpn? } }` and builds an `IrohDialer`. **No route writes
  that file and no UI names it.** Setting one up by hand is the
  "iroh ip and so on" that the ask removes.
- `InferencePlane` is built once at boot (`boot.ts:191-194`), its `provider` is
  `readonly`, and `providerId` is the constant `'hearthd:loopback'`
  (`inference.ts:156`).

### Defects in this category's path, at HEAD

1. **The approval page's signed-out branch leads nowhere.** It links to `/`,
   the marketing site, which has no sign-in. There is no working sign-in page
   on any live origin.
2. **`link.rs` points at the origin this product leaves behind** (`link.rs:14`):
   `https://app.hearthscale.com`, which serves the pre-greenfield product.
3. **`linkedDevice` has no `kind`**, so the directory cannot tell a `hearthp`
   row from a `hearthd` row (§11 requires it).
4. **No route returns the account name**, which §11's Account card shows.
5. **`IrohDialer`'s ALPN default is wrong for an engine.** `DIAL_ALPN` falls
   back to `hearthscale/1` (`packages/platform/host/iroh-endpoint.cjs:44`);
   `hearthd` speaks `hearthscale/contract/0` (`contract.rs:13`). An
   `inference.json` without `alpn` cannot connect.
6. **`IrohDialer`'s dial-failure text is the platform's card text** — "the
   platform is not reachable on this network; open it on the platform machine
   and pair again" (`iroh.ts:260`) — and it is thrown for an engine dial too.
7. **`providerId` is a constant**, so the per-turn disclosure of §5.2 would be
   false the moment a remote engine runs.
8. **`hearthd`'s local plane is CORS-permissive** (`daemon.rs:31-34`). Any web
   page in the user's browser can `POST http://127.0.0.1:7283/local/link`,
   `/local/revoke` or `/local/quit`. There is no token and no origin check.
9. **Shipped copy claims what the product does not do.** The inference
   dashboard says "A Hearthscale account will pair your devices automatically"
   (`apps/inference/shell/ui/src/App.tsx:486`). The account makes devices
   visible; it pairs nothing. §15 rule 22: "A compromise is never marketed as
   the design."
10. **`SurfaceStore.noteAddresses` is dead code** (`surfaces.ts:50-55`, no
    caller).
11. **After the merge, nothing deploys and nothing says so.** This branch
    carries no `.github/`, so the fast-forward removes `main`'s pipeline rather
    than breaking it: no run is queued, no run fails, and `hearthscale.com`
    keeps serving the image built on 2026-08-12
    (`_research/codebase-main-deploy.md` §5). Nothing in §11 has run against a
    deployed api yet.
12. **The dial worker binds a full listener.** `iroh-endpoint.cjs:58-77` calls
    `iroh.presetN0`, `builder.alpns([ALPN, PAIR_ALPN])`, `bind()` and
    `online()` **before** the `if (workerData.mode === 'dial') return;` guard.
    A dialer therefore advertises `hearthscale/1` and `hearthscale-pair/1` and
    publishes its relay URL and direct addresses to `dns.iroh.link`.
13. **The inference relay captures the engine once.** `server.ts:286` does
    `const engine = options.inference.provider.baseUrl;` at construction and
    the `relay()` closure (`287-299`) serves `GET /inference/:what`,
    `GET /v1/models` and `POST /v1/chat/completions` from that captured string.
    A swapped provider would leave every one of those routes on the old engine.
14. **`/inference/:what` owns the whole `/inference/*` space.** The map at
    `server.ts:301-305` names `health`, `models` and `usage`, and the route at
    `:306-310` answers 404 "no such inference route" for every other name, so
    no sibling route can be registered under `/inference/` at all.
15. **A dial failure at boot silently runs inference here.**
    `boot.ts:165-189` wraps the whole remote-engine setup in `try { … } catch
{ }` with the comment "No remote-engine config; the loopback engine is
    used". A chosen engine that cannot be reached becomes this computer's
    engine with no word to anyone — rule 3's "fallback branch keeping an old
    design alive".
16. **The desktop cannot dial iroh at all.** `apps/desktop/package.json` has no
    `@number0/iroh`; `electron.vite.config.ts:19` externalizes only
    `@napi-rs/keyring` and `@anthropic-ai/sandbox-runtime`, so the platform is
    bundled into `out/main`; `main/index.ts:73` passes no `irohWorkerPath`, and
    `IrohDialer`'s default (`iroh.ts:228`) resolves `../host/iroh-endpoint.cjs`
    from the bundled main, which then `createRequire`s a package the client
    does not carry.
17. **The chat header reads the wrong machine.** `Shell.tsx:323` fetches
    `http://127.0.0.1:${LOOPBACK_PORT}/control/bundle` directly, so the model
    chip would name this computer's bundle while a turn runs elsewhere.
18. **No route removes a sibling device.** `directory.ts:50-58` revokes
    `self.id` only, and §11 fixes that as canon: the device token "authorizes
    exactly listing the account's devices and unlinking itself"
    (`docs/archive/PLATFORM.md:1808`).

**Item 16 is slice 6's**, because the slice cannot be driven through the real UI
until the desktop carries `@number0/iroh`, externalizes it and passes an explicit
`irohWorkerPath`.

**Items 7, 13, 14, 15 and 17 belong to plan 02's provider registry**, which replaces
`packages/platform/src/inference.ts` with one record per provider, moves the
`/v1` relay's base URL and the `create_image` tool onto it, deletes
`<data>/inference.json` and gives every turn a resolved provider id. This plan
states what it needs from that registry and builds none of it.

---

## What we copy, and from whom

| Source                                                                 | Licence / access                                           | What we take                                                                                                                                                                                                                                                                                                                                                                                          | Verified or inferred                                                                                                                                                                                                              |
| ---------------------------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Better Auth 1.6.25** (`apps/api/package.json`)                       | MIT                                                        | The whole sign-in: Google social provider, session cookie, `auth.api.getSession`. Already deployed in this repository. Version 1.7 adds an RFC 8628 device plugin; we do not need it.                                                                                                                                                                                                                 | Verified — the licence file and the running code were read.                                                                                                                                                                       |
| **RFC 8628, the device authorization grant**                           | IETF, public                                               | The _shape_ only: poll a completion endpoint, a bounded lifetime, one-shot codes. §11 already chose this shape and bound it to the device key, which is stronger: completion needs the PKCE verifier **and** an ed25519 signature.                                                                                                                                                                    | Verified against the RFC text and `link.ts:149-205`.                                                                                                                                                                              |
| **RFC 8252 (BCP 212) and RFC 9700**                                    | IETF, public                                               | The rules the desktop obeys: no embedded webview, the system browser only, PKCE `S256`, exact redirect matching. Our desktop never runs an OAuth client at all, so these rules bind only the browser step.                                                                                                                                                                                            | Verified.                                                                                                                                                                                                                         |
| **iroh 1.0.3 source** (`~/.cargo/registry`, and `@number0/iroh` 1.1.0) | Apache-2.0 OR MIT                                          | The fact that decides the directory row: the N0 preset publishes each endpoint to `dns.iroh.link` every 5 minutes with a 30-second TTL (`pkarr.rs:127,143,145`), and `impl Display for PublicKey` is `HEXLOWER` (`iroh-base/src/key.rs:221`). So **an endpoint id alone is a dialable address** and the row needs no relay URL and no IP.                                                             | Verified in the crate source. The Node binding's string form is asserted to be hex by the api's regex and by `iroh-endpoint.cjs`; slice 1 prints one id to confirm.                                                               |
| **Syncthing global discovery v3**                                      | MPL-2.0, documents only                                    | One rule: take the identity from the connection, never from a field in the payload. Our `complete` already obeys it with the nonce signature. Our directory _read_ does not — it is a bearer token — and that is listed as deferred, not copied now.                                                                                                                                                  | Verified from the specification. No code copied.                                                                                                                                                                                  |
| **Tailscale**                                                          | Proprietary, documents only                                | One idea, and we reject it: node key expiry with forced re-authentication. §11 drops `lastSeenAt` as telemetry, so a device stays listed until a person removes it. We state that instead of adding an expiry.                                                                                                                                                                                        | Verified from published documents.                                                                                                                                                                                                |
| **T3 Code** (`C:\Users\Bebob\AppData\Local\t3code-src`)                | The owner's own tree; Clerk-specific and not reusable here | **No code.** Four hard-won failure cases only: (a) a signed-out browser sent straight to an authorize endpoint loses its parameters, so the browser must land on a page of your own origin first; (b) a ten-minute limit on an unfinished login; (c) a stored credential that cannot be read or refreshed must fall through to a fresh login, never dead-end; (d) one lock around read-refresh-store. | Verified by reading `CliTokenManager.ts` and `connectAuth.ts`. Adapted, not copied: our browser lands on our own approval page by construction, so (a) becomes "the sign-in button lives on the approval page and returns to it". |
| **Remix Icon**                                                         | Apache-2.0                                                 | Every mark. The account mark is `user-3-fill`, already named as `PersonGlyph`.                                                                                                                                                                                                                                                                                                                        | Verified in `packages/ui/src/shell-icons.tsx:111`.                                                                                                                                                                                |

**Not adopted, and why.** Clerk (50,000 free monthly retained users, proven for
this exact Electron-plus-daemon shape) puts a proprietary service in the
sign-in path of a product whose promise is that we host nothing on the hot
path, and it would replace a working Better Auth deployment. WorkOS and Auth0
are the same trade with a different price. Ory is two services and a database
we would have to write a UI for. `keytar` is archived and must not be added;
`@napi-rs/keyring` is already here.

---

## Design

### A. Where the account lives

**A1. The account belongs to the platform, not to the client.** "The desktop is
authenticated" means "the platform this desktop supervises is linked to an
account". The desktop holds no account token, runs no OAuth client, and knows
the account only by asking `hearthp`. Reason: §2 rule 4 — the core knows a
principal from the channel, never from a token the caller could copy. A second,
client-held credential would be a principal with nothing behind it.

**A2. The linked identity is the machine's iroh public key**, from the existing
keychain secret `iroh-secret`. Linking calls `ensureIrohSecret()`, so a
platform that has never bound the iroh listener still has a stable identity.
Linking itself binds nothing: it is `node:crypto` over the same 32 bytes (A3).

**But the dial worker binds, and today it accepts and publishes.**
`packages/platform/host/iroh-endpoint.cjs:59-78` runs one `main()` for both
modes: `iroh.presetN0(builder)`, `builder.alpns([ALPN, PAIR_ALPN])` (`:63`),
`await builder.bind()` (`:64`) and `await endpoint.online()` (`:65`) all run
**before** the `if (workerData.mode === 'dial') return;` guard (`:78`). A
dial-only worker therefore advertises `hearthscale/1` and `hearthscale-pair/1`,
and under the N0 preset it publishes a signed packet with its relay URL and its
direct IP addresses to
`dns.iroh.link` every five minutes with a 30-second TTL. That is the same key
the directory row names, and the directory hands that id to every device on the
account.

**Slice 6 narrows the worker.** In `mode: 'dial'` the endpoint binds with an
empty ALPN list, advertises neither the platform ALPN nor the pairing ALPN, and
the accept loop at `:80` is unreachable. After that narrowing the honest
sentence is _the endpoint is bound to dial and accepts nothing_ — not "the
listener stays unbound", which is what the code would make false. §2 rule 14
("`hearthp` binds no iroh listener before… a written threat model for a
full-authority remote surface exists. That is a rule, not a schedule item.",
`docs/archive/PLATFORM.md:147-149`) holds in substance because nothing can be dialled
_to_, and the plan says plainly that in the letter it no longer holds.

**Launch accepts the publication, and says so where it starts (decided
2026-09-05).** Adding a computer starts publishing this machine's relay URL and
direct addresses to `dns.iroh.link`, which engages §1 ("Nothing leaves the
machine unless the user made it so. No telemetry, ever.",
`docs/archive/PLATFORM.md:76-79`). It is accepted because **adding the computer is the
user act that starts it** and the platform publishes nothing before it: no
listener binds, no packet is sent, and an install that never adds one never
appears in n0's DNS. The Providers page carries that as one line of fact where
the computer is added, and removing the computer closes the dialer, so the
publication stops. The alternatives — the Minimal preset with addresses carried
in the directory row, or a self-hosted `iroh-dns-server` — are in Deferred with
their trigger.

**A3. `hearthp` derives its endpoint id and signs with `node:crypto`, not with
the iroh binding.** The iroh secret is 32 raw bytes, the seed of an ed25519
key; the endpoint id is the raw public key in lowercase hex, which is exactly
what the api verifies. This keeps the desktop free of `@number0/iroh` for
linking.

```
secret   = keychain('iroh-secret')                  // 64 hex characters
pkcs8    = hex('302e020100300506032b657004220420') + secret
priv     = crypto.createPrivateKey({ key: pkcs8, format: 'der', type: 'pkcs8' })
endpoint = hex(base64urlDecode(crypto.createPublicKey(priv).export({ format: 'jwk' }).x))
signature= base64(crypto.sign(null, `hearthscale-link:${linkId}:${nonce}`, priv))
```

**A4. The device token lives in the keychain under `core:device-token`**, on the
existing service name `hearthscale-platform (<dataRoot>)`, and the item holds the
record `{ token, api }` — the token and the origin that minted it. **One rule,
written once, obeyed by both programs.** `hearthd` already stores that exact
shape (`StoredToken { token, api_base }`, `link.rs:22-26`) and already presents
the token to `stored.api_base` rather than to the current `HEARTHSCALE_API`
(`link.rs:128,142`). `hearthp` copies it, so there is one answer to "which api
does this credential belong to" instead of two:

- `linked` is true only when `record.api` equals the current api base.
  Verification runs against a local api and launch runs against the live one, so
  a base change reads as unlinked — never as a token presented to the wrong
  origin.
- Unlink revokes against `record.api`, the origin that holds the row, and only
  then deletes the record.
- Linking overwrites the record. There is one item, so no second origin's token
  sits in the keychain unreachable by the origin that could revoke it. The row
  that token named stays on that other account until someone deletes it — which
  is the orphan case §F states, and the other origin here is a scratch api on
  this machine.
- A 401 from `record.api` means the row was revoked elsewhere. The program
  deletes the record and returns to unlinked. That is the state machine, not a
  fallback.

The api base is one constant in the platform, overridden by `HEARTHSCALE_API`.
The keychain account name is `core:device-token` everywhere in this plan — in
the routes and in the pseudo code — and it carries no origin suffix, because the
record inside it already answers that question.

§15 rule 3 says "A bootstrap credential becomes a revocable record on first
use; standing tokens rotate". **This token does not rotate, and the reason is
what it can do.** §11 fixes what it authorizes: "listing the account's
devices and unlinking itself". A stolen copy therefore reads a list of public
keys and can delete its own row — it grants nothing and reaches no
conversation, no file and no key. Rotation would add a write path to the api
and a lock around read-refresh-store for no gain.

### B. The server side, and its exact minimum

**B1. No new authentication vendor, and one sign-in provider.** Better Auth
with Google only stays, decided 2026-09-05: it is deployed, canon names it, and
it is one provider to keep correct. Apple and email sign-in are post-launch and
are in Deferred. The §11 link flow stays as written and as built. It is
stronger than RFC 8628 and needs no provider feature.

**B2. `linkedDevice` gains one column: `kind: 'platform' | 'inference'`.** A
machine has two identities (§11); the row must say which one it is, or the
inference picker cannot filter. `POST /api/link/start` accepts `kind` and
rejects anything else. `GET /api/directory/devices` returns it.

**The migration clears the table, and `kind` has no default.** There is nothing
in production to carry forward: `linked_device` is created by
`packages/db/drizzle/0009_linked_device.sql`, which exists on this branch only —
`main`'s `packages/db/drizzle/` ends at `0008_waitlist.sql` — and B2a recreates
the schema from `0000` on, so on the deployed api the table is created empty and
this plan's migration follows it in the same start. The only rows anywhere are
local, minted against a scratch api during verification, and each one names
`https://app.hearthscale.com` (`link.rs:14`) or a `localhost` origin. Rule 3
forbids both migration code for old records and an invented default hiding a
missing input, so the migration is `delete from linked_device;` — one line, which
is also what lets the `not null` add succeed on a developer database holding
those scratch rows — followed by
`alter table linked_device add column kind text not null;`, with no default and
no backfill. Every device links again, which is one browser round trip on each
machine and the same act the person is about to perform anyway.

**B2a. The first deploy replaces the Hearthscale tables, and touches nothing
else** (decided 2026-09-06). The database is **not** replaced: `DATABASE_URL`
keeps its value, the PlanetScale instance keeps its name, and the co-tenant
tables of Simon's personal website are neither read nor written. What is
replaced is exactly the set of objects the Hearthscale schema names. The list
below is read from `main`'s tree with `git show main:packages/db/…`, and it is
complete:

| Object in schema `hearthscale`               | Created by                                                                                          | After the deploy                                             |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `user`, `session`, `account`, `verification` | `0000_glamorous_the_leader.sql`                                                                     | recreated empty; Better Auth's four tables                   |
| `device`, `pairing_code`                     | `0000_glamorous_the_leader.sql`                                                                     | recreated, then dropped again by `0010_relay_era_pruned.sql` |
| `conversation`, `message`                    | `0001_stale_maginty.sql`                                                                            | recreated, then dropped again by `0010_relay_era_pruned.sql` |
| `waitlist`                                   | `0008_waitlist.sql`                                                                                 | recreated empty                                              |
| `linked_device`                              | `0009_linked_device.sql`, this branch only                                                          | created empty, then `kind` added (B2)                        |
| `__drizzle_migrations`                       | Drizzle's migrator, in this schema because `migrate.ts:39` passes `migrationsSchema: 'hearthscale'` | recreated, one row per applied migration                     |

Nothing else is in that schema: migrations `0002` to `0007` only add columns and
one check constraint to tables already listed, and `main`'s
`packages/db/src/schema.ts` declares these nine tables and no other.

**The act is one statement, run by hand at the cutover: `DROP SCHEMA
"hearthscale" CASCADE;`.** Naming the schema is what makes the blast radius the
list above and nothing beyond it — the same boundary `schemaFilter` and
`migrationsSchema` already draw in the code. The api then starts, Drizzle
recreates the schema for its journal, and every committed migration runs in
order on an empty schema — `0000` through `0010`, then this plan's `kind`
migration — ending at `user`, `session`, `account`, `verification`, `waitlist`
and `linked_device`.

**It is not a migration file, and it cannot be one.** A committed migration that
dropped the schema would drop `__drizzle_migrations` with it, so every later
start would find an empty journal and run the whole sequence again. It is also
not the api's to run: `DATABASE_URL` carries the `hearthscale_app` role
(`_research/codebase-main-deploy.md` §2.6), which may not be a role that owns
the schema, and the drop is run with one that does — an operational fact the
cutover establishes before it runs. **Plan 10's live cutover owns the step**;
this plan owns the list it drops and the reason.

**What that costs, said plainly.** Every pre-greenfield account signs in again —
there is no user data behind those accounts that any shipped surface still
reaches — and the waitlist rows go with them, while the landing still collects
them (`apps/landing/src/App.tsx`). So the cutover takes a full dump of the
`hearthscale` schema first and keeps it: it is the copy the rehearsal runs
against, and `waitlist` is created by `0008` and changed by no later migration,
so its rows can be put back into the recreated table if they are wanted.

**The rehearsal's pass conditions.** Restore the dump into a scratch database,
run the drop, then start the api against it, and confirm three things: the
schema held exactly the objects listed above and no other; nothing outside
`hearthscale` depended on anything inside it, so `CASCADE` removed nothing but
our own; and the api answers `GET /api/health` with `db: 'configured'`
(`apps/api/src/routes/health.ts:13-20`) over a schema that now holds the six
end-state tables and the journal. A dependency from outside the schema stops the
cutover: it would mean the boundary the code claims was never true, and that is
a fact to establish before a one-way step, not after.

**B3. The account name rides the directory read.** `GET /api/directory/devices`
answers `{ account: { name }, devices: [...] }`, joining `user.name` on the
caller's `userId`. No new route, and **the name is never device state**: nothing
caches it, no local route answers it, and the linked card shows a name only
while the api answers. The one durable copy anywhere is the label on the
`account.linked` line in `authority.jsonl`, which §4.3 requires — that file is
history, not a store any surface reads back.

**B4. The approval page gains sign-in, and is rendered from `packages/ui`.** Its
signed-out branch shows one **Continue with Google** button. §2 rule 13 lists
"the api-served approval page" and "the server app's dashboard" among the four
consumers rendering `packages/ui` outside the Electron client
(`docs/archive/PLATFORM.md:142-146`), so `link.ts:215-237`'s hand-written palette goes.

**The page is a React render on the server, because `hs-*` class names carry no
styling.** `packages/ui/dist/ui.css` holds no rule for `.hs-button`, `.hs-card`
or `.hs-mark`; `packages/ui/CLASSES.md` calls those names a versioned API that
"themes select on", not a style sheet, and every visible property comes from
Tailwind utility classes plus an inline style object inside the component
(`packages/ui/src/Button.tsx:64-77`). The Tailwind build is
`tailwindcss -i src/theme.css -o dist/ui.css` run inside `packages/ui`
(`packages/ui/package.json`), so it scans that package only and never emits a
utility that hand-written markup on the api origin names. Hand-written markup
would therefore paint unstyled, or copy each component's utility list and inline
styles by hand in another language — which drifts, and breaks "every UI element
comes from `packages/ui`".

So `page()` becomes `renderToStaticMarkup` from `react-dom/server` over the real
components: `ThemeRoot`, `Card`, `Button`, `Mark`, `PageTitle`, all exported from
`@hearthscale/ui` (`packages/ui/src/index.ts:7,9,18,31,33`). This needs no
bundler, no hydration and no build step on the api: `packages/ui/dist/index.js`
is plain ESM with no CSS imports, `apps/api` is already `"type": "module"`, and
Node imports it directly. It is less work than duplicating the styles, not more.

**What that costs, exactly.**

- `apps/api/package.json` gains `@hearthscale/ui` as a workspace dependency and
  `react` and `react-dom` beside it — the peer dependencies `packages/ui`
  declares, and the modules `react/jsx-runtime` and `react-dom/server` come from.
- **One static mount, not two.** `packages/ui`'s `exports` map has only `"."`
  and `"./ui.css"`, so Node blocks every `@hearthscale/ui/dist/*` subpath, and
  `dist/ui.css` loads its faces relatively — `url('./fonts/JetBrainsMono-Regular.woff2')`
  and its three siblings. The api therefore resolves `@hearthscale/ui/ui.css`,
  takes the folder that file sits in, and serves **that one folder** at one path
  ahead of the SPA fallback, so `ui.css` and `fonts/` keep their relative link.
  `apps/api`'s only static path today is `resolveFrontendDist()`
  (`app.ts:19-26,63-66`), which serves `FRONTEND_DIST` or `../web/dist` — the
  folder `AGENTS.md` records as missing — and it is untouched.
- The tokens live on `.hs-app` and `.hs-app[data-theme='dark']`
  (`packages/ui/src/theme.css:57,101`), which is what `ThemeRoot` renders, with
  the scheme resolved from `prefers-color-scheme`. A page that skips the wrapper
  paints unstyled.
- **How `packages/ui/dist` reaches the deployed container is answered.** There
  is no `Dockerfile` on this branch, but the image the api ships in is built
  from `main`'s, which runs a workspace build and then
  `pnpm --filter @hearthscale/api deploy --prod --legacy /prod/api`
  (`_research/codebase-main-deploy.md` §2.4). Making `@hearthscale/ui` a real
  dependency of `apps/api` is exactly what carries the built package into
  `/prod/api/node_modules`. This plan owns the dependency; plan 10's deploy
  slice owns the Dockerfile, and must build `packages/ui` before that line.

**The button needs a few lines of inline script, and the reason is Better Auth's
own shape.** Social sign-in is `POST /api/auth/sign-in/social` with a JSON body,
and it answers JSON `{ url, redirect: true }`
(`better-auth/dist/api/routes/sign-in.mjs:107-209`, verified in the installed
1.6.25). There is no `GET` that redirects, so an `<a>` or a plain `<form>` starts
no flow at all — a form POST would render the JSON as text. The page therefore
carries one inline `<script>`, and nothing else:

```
button.onclick:
  r = fetch('/api/auth/sign-in/social', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ provider: 'google', callbackURL: <the page's own path> }),
      })
  location = (await r.json()).url
```

That is the only script on the page: still no bundler, no hydration and no
client framework, and `callbackURL` returns the person to the page they came
from, already signed in. `trustedOrigins` is derived from `PUBLIC_URL` and
`SITE_DOMAIN` (`config.ts:59-62`), and Better Auth validates `callbackURL`
against it, so the api's own origin must be `PUBLIC_URL` (slice 2b).

**One page carries that button, and there is no second sign-in surface.** The
approval page is reachable only from a device that already has the client
installed, which is the only moment a person needs an account. The installer
download is public, and plan 10 deletes `apps/api`'s download routes and the
landing's signed-out branch in one commit, so a visitor with no device has
nothing to sign in for. A standalone `/api/signin` page would be a surface
nothing sends anyone to. There is no separate account site, and the deleted web
app is not replaced.

**B5. Nothing else lands on the server.** No plan, no entitlement, no seat, no
usage counter, no `lastSeenAt`, no expiry, no per-account limit. Pricing and
legal are open (§14) and are not assumed here.

The complete server surface after this plan:

```
POST   /api/link/start     { endpointId, kind, name, codeChallenge } -> { linkId, nonce, expiresInSeconds }
GET    /api/link/:id       -> HTML: sign in with Google, or approve this device
POST   /api/link/:id/approve
POST   /api/link/complete  { linkId, codeVerifier, signature } -> { status: 'pending' | 'linked', deviceToken? }
GET    /api/directory/devices  (Bearer device token) -> { account: { name }, devices: [{ endpointId, kind, name, self }] }
DELETE /api/directory/device   (Bearer device token) -> 204
```

### C. The platform routes

The routes §6.3 reserves, plus the one the Cancel row needs, and no more:

| Route                    | Answer                                                                                                        | Notes                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /account`           | `{ linked: boolean, linking: string \| null }`                                                                | Local state only: the keychain record, and the approval URL while a link is in flight. It answers no name (B3). It never calls the api, so an unlinked platform with no network answers instantly.                                                                                                                                                                                                            |
| `POST /account/link`     | 201 `{ linking: <approval url> }`, or 409 when already linked, or 503 `{ error: 'secret-store-unavailable' }` | Runs the flow below and returns the URL as soon as `start` answers, so the surface can open the browser. Polling continues in the background. **A second call while `linking` is not null answers the same URL and starts no second flow, so one link id is spent, not two** — the shape `hearthd` already uses (`server.rs:505-511`). It does not stop a second browser tab; that is the client's rule (D2). |
| `DELETE /account/link`   | 204, or 409 when nothing is in flight                                                                         | Cancel. Stops the poll loop, clears `linking`, and mints nothing. The link id at the api is left to expire on its own ten-minute clock; there is no cancel route on the api and none is added, because an unapproved id grants nothing.                                                                                                                                                                       |
| `POST /account/unlink`   | `{ unlinked: true }`, or 502 `{ error }`                                                                      | `DELETE /api/directory/device` against `record.api`, **then** delete the keychain record. On a network failure the record is **kept** and the route answers the failure, because a device can only revoke itself (§11) — throwing the token away would strand the row on the account with nothing left that could ever remove it. The card offers the action again.                                           |
| `GET /account/directory` | 200 `{ account: { name }, devices: [...] }`, 401 with no body, or 503                                         | One shape per status, so the contract type stays a single shape. 401 means the row was revoked elsewhere: the platform deletes the record and answers 401 with no body, and the client re-reads `GET /account`, which already carries `linked`. 503 means the api did not answer and the card says the list is not available (section F).                                                                     |

These are ordinary authenticated routes. No route is scoped to the local
surface — §17 already reversed that idea — so a paired remote surface can link
the platform it drives, exactly like the local one.

**`linking` is process state, and a restart ends the flow.** It is one field in
memory beside the poll loop, not a file. The desktop starts the platform
in-process when no daemon is running (`apps/desktop/src/main/index.ts:4,64`), so
quitting the app during a link stops the poll: the link id is spent, the token is
never collected, and `GET /account` answers unlinked on the next start. Pressing
**Sign in and link** again is a new link id and a new browser round trip. That is
stated rather than hidden, and it is verified in slice 5. Persisting a
half-finished link would be state that outlives the ten-minute clock it depends
on.

**When the secret store cannot be written, linking is not offered.** The flow's
first act is `ensureIrohSecret()`, which calls `SecretStore.set`;
`KeychainSecretStore.set` throws on a machine with no Secret Service daemon, and
only `get` swallows the error (`packages/platform/src/secrets.ts:24-33`). That
call is therefore the probe, and it runs **before** anything is asked of the api:
a throw becomes `503 { error: 'secret-store-unavailable' }` — "this machine has
no secret store, so an account cannot be linked here" — and no link id is
started. Without that ordering a headless Linux `hearthp` would burn a link id,
take the person through a real browser approval, and then fail on the keychain
write with no named error anywhere. This is ordinary error handling on the one
call that can fail, not a fallback: nothing carries on with an invented store.

**A device is removed only from itself.** §11 fixes the device token as
authorizing "listing the account's devices and unlinking itself"
(`docs/archive/PLATFORM.md:1808`), and `directory.ts:50-58` implements exactly that.
This plan does **not** widen it: no `DELETE /api/directory/device/:endpointId`,
no sibling-row control in the menu, and no sentence anywhere promising that the
Account menu prunes the list. The listing is read-only about other computers.

The link client inside `hearthp`, in full:

```
link():
  record = keychain('core:device-token')          // { token, api } | null
  if record and record.api == {api} -> 409
  secret   = ensureIrohSecret()                   // throws -> 503 'secret-store-unavailable'
  verifier = randomBytes(32).hex()               // 64 hex characters
  challenge= sha256(verifier).hex()
  { linkId, nonce } = POST {api}/api/link/start {
      endpointId: endpointOf(secret), kind: 'platform',
      name: hostname(), codeChallenge: challenge }
  linking = `{api}/api/link/{linkId}`            // returned to the caller now
  every 2 s, at most 300 times:
     r = POST {api}/api/link/complete { linkId, codeVerifier: verifier,
                                       signature: sign(secret, `hearthscale-link:{linkId}:{nonce}`) }
     r.status == 'pending'  -> keep waiting
     r.status == 'linked'   -> keychain('core:device-token') = { token: r.deviceToken, api: {api} }
                               d = GET {api}/api/directory/devices   // resolves the label
                               authority.append('account.linked', d.account.name,
                                                { api, endpointId })
                               linking = null; stop
     403 | 410              -> linking = null; record the named error; stop
     cancelled              -> linking = null; stop
  timeout                   -> linking = null; record 'the approval was not given in ten minutes'
```

`AuthorityLog.append(event, label, fields)` takes the label the user saw as its
second argument (`packages/platform/src/authority.ts:33-41`), so the account name
is that argument, not a field.

**The label in the log is resolved, not assumed.** `POST /api/link/complete`
answers `{ ok, status, deviceToken }` and nothing else (`link.ts:203`), so the
account name is not known at the moment the token arrives. §4.3 requires the
log to carry "the label the user saw", so the flow makes one
`GET /api/directory/devices` call — the read it already has a token for — and
logs the account name from it, beside the api origin and this machine's
endpoint id. If that one read fails, the line is still written and the label is
the api origin, which is the most specific true thing the act can name.

**C1. Linking is an authority act in the log.** `AuthorityEvent`
(`packages/platform/src/authority.ts:9-28`) gains `account.linked` and
`account.unlinked`. Linking grants nothing, but it publishes the machine's
public key to a server we host, and §1 promises that nothing leaves the machine
unless the user made it so. `authority.jsonl` is the answer to "what did I
allow, and when", so the act belongs in it.

**C2. The CLI gets the same three verbs**, because a headless install has no
Account card and the flow is loopback-free by design: `hearthscale account`,
`hearthscale account link` (prints the approval URL and waits), `hearthscale
account unlink`. This matches the existing `pair` / `unpair` shape
(`apps/hearthp/src/cli.ts:391-458`) and is the tool that verifies the routes by
hand before any UI exists.

### D. The client: the profile mark

_Corrected 2026-09-11._ The menu D1 describes is gone: the profile mark opens
the web login directly, and the computer list stays on the Providers page
(`OPEN-QUESTIONS.md`, **The profile mark opens the web login, with no menu**).
D1 and D2 below record the design as it was built and then replaced.

**D1. The profile mark in the title bar opens the account menu** (decided
2026-09-05). It is the exact place the ask names, it is one click, and it makes
an inert control real. The account is not a settings page: a page would need a
new `UiIconName` role, a `.design-sync/config.json` entry, a `CLASSES.md` row
and a nav slot, for a surface with four rows in it. The menu uses
the shell's existing anchored-menu vocabulary — `MenuSurface` with an anchor
from `anchorFrom(key, e)`, both already imported and used a dozen times in
`apps/desktop/src/renderer/src/shell/Shell.tsx:28,39,388,1142+` — so the menu
anchor state lives in `Shell.tsx` and that file is part of the slice. Its
states are §11's card:

| State                   | What the menu shows                                                                                                                                                                                                                                                                |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unlinked                | One row: **Sign in and link**. Under it, one `HelpTip`-length line of fact and nothing more: "Linking lists your computers so they can use each other for inference. Everything here works without an account."                                                                    |
| Linking                 | "Waiting for approval in your browser…", a row that re-opens the approval URL, and **Cancel** (`DELETE /account/link`).                                                                                                                                                            |
| Linked                  | The account name, then **Your computers** — one row per device with its name and its kind — then **Unlink**. The list is read-only: a row is not a control, because a device can only unlink itself.                                                                               |
| Linked, api unreachable | **Linked**, with no name — nothing on the device holds one (B3) — and one plain line: "Your computer list is not available right now." No error card, no retry spinner, and never an unlink. §1 makes "api unreachable" the normal state, so this is as calm as the unlinked card. |

**D2. The browser opens with `window.hearthscale.openExternal`**, the existing
`hs:open-external` channel, which accepts `http(s)` only. Nothing is embedded.
RFC 8252 §8.12 forbids an embedded user-agent, and the product has no reason to
want one.

**The renderer decides when a tab opens, because the route cannot.**
`POST /account/link` answers the same URL on a second press, but
`shell.openExternal` of the same URL opens a second tab in every common browser.
So the renderer calls `openExternal` **only when `linking` was null before the
call**. In the Linking state the browser opens from one place and one place
only: the explicit "re-open the approval page" row.

**D3. The client polls only while a link is in flight.** `GET /account` on
menu open, then every 2 s while `linking` is not null, and never otherwise.
**No new platform event**: the flow is bounded to ten minutes and the state is
correct on the next open.

**The contract does change.** `apps/desktop/src/renderer/src/api.ts:8-23`
imports every response type from `@hearthscale/contract`, and its own comment
says the renderer speaks "the same calls a paired remote surface makes". New
route shapes therefore land in `packages/contract/src/platform.ts` beside
`PlatformHello` and `SessionSummary` — `AccountState`
(`{ linked, linking }`), `AccountDirectory`
(`{ account: { name }, devices: AccountDevice[] }`) and `AccountDevice`
(`{ endpointId, kind, name, self }`). The renderer types nothing locally.

**D4. Device names are rendered as plain text.** A name reaches the directory
from another machine. It is data, not markup (§4.4's rule for untrusted text).

**D5. Onboarding asks once, and Skip costs nothing** (decided 2026-09-05).
First run has an account step: "create an account", a **Skip** button, and one
sentence of benefit — an account is what makes a second computer's compute easy
to set up. **Plan 12 designs that step by hand: the installer and onboarding are
one designed surface, and the account step lives in it.** This plan owns only
what the step calls (`POST /account/link` and `GET /account`, section C) and the
one claim the sentence may make: an account turns another computer's engine into
a click instead of an address. It removes no local capability, so Skip must read
as an ordinary choice and never as a warning — §1's offline guarantee is what
makes that true, and E1 is what keeps it true.

**The step runs only where `hearthp` runs, and that constrains where plan 12 may
put it.** Linking mints or reads the keychain item `iroh-secret` and calls the
platform's own `POST /account/link` (A2, C); nothing about it can happen while a
payload is still downloading and no platform exists. So either the step stands
after the client is installed and started, or the installer collects the intent
and the started client runs the link — the same hand-over plan 12 needs for
every step it shows before the client exists. This plan adds no second linking
client to make an earlier placement work.

### E. `hearthp` and `hearthd` find each other

**E1. On one machine there is nothing to sign in to** (decided 2026-09-05).
§1's offline guarantee is explicit: same-machine discovery uses the well-known
local port, never the directory. `hearthp` reaches `hearthd` at
`127.0.0.1:7283` (`LOOPBACK_PORT`, `packages/contract/src/index.ts:13`) on
first run, signed in or not, with no network. **The account is never part of
local inference**, and no surface in this plan may suggest that linking makes
the local engine work better.

**E2. Across machines, the directory removes the addresses, and only the
addresses.** The account's inference computers are offered; the person adds
one; that machine asks the person once, on whichever approval surface it has
(E4), and `hearthd` writes a standing grant. §10 says the choice is a click,
and §11 says possession of the listing grants nothing.

**Say the true count.** The ask says "once authed hearthd and hearthp auto
discover each other". For a **remote** engine the path is **four human acts**,
not one:

1. Sign in and link `hearthp`, in a browser on the desktop machine.
2. Sign in and link `hearthd`, in a browser on the engine machine (or from its
   terminal, E6).
3. Add the computer on the Providers page.
4. Answer the question at the engine machine: the Server app's popup, or, on a
   headless box, the prompt in `hearthd`'s terminal or `hearthd grant` (E4).

What the account removes is the endpoint id, the relay URL and the IP
addresses — the "iroh ip and so on" the ask names. Neither the link nor the
consent goes away, and neither should: §2 rule 3 makes pairing the only act
that creates authority, and §15 rule 22 says "A compromise is never marketed as
the design." The account menu's own line of fact says the same, so no surface
claims automatic discovery.

**E3. Two computers can serve models at once** (decided 2026-09-05). The engine
is not a switch with one position. This computer's `hearthd` is one record in
plan 02's provider registry, `hearthd`; every computer added from the
account is another, `hearthd-<endpointId8>` — one path segment each, because
plan 02 splits `<providerId>/<modelId>` on the first slash. Both serve into the one merged catalogue,
both appear in the model picker, and a role default may name a model from
either. Adding a computer neither replaces nor disables the local engine, and
removing one leaves everything else where it was. A remote record whose engine
is unreachable is one unreachable provider, not a broken product: the local
models keep answering.

**E4. A computer is added as a provider record, and that is the whole
mechanism.** Plan 02's registry owns the file, the record's life and the routes;
this plan adds the dial behind plan 02's `remote` field on a `hearthd` record,
and says what dialling it means.

- `POST /provider { kind: 'hearthd', remote: { endpointId, name } }` adds a
  computer. The name is the one the directory showed, stored because it is what
  the user saw, in the same spirit as a grant's label; it must survive an
  unlink.
- `DELETE /provider/:id` removes it, closes the `IrohDialer` and its worker and
  unbinds the endpoint, so the machine stops publishing to `dns.iroh.link`.
  Removal is refused while a turn is running on that record: nothing is queued
  and nothing is migrated.
- `POST /provider/:id/check` re-runs the probe below. It is the **Check again**
  control plan 02 already gives every provider row.

**No address is ever typed, and none is stored.** The record holds the endpoint
id and the label, and nothing else: an endpoint id alone is dialable (the
iroh constants above), and the ALPN is `hearthd`'s own constant
`hearthscale/contract/0` (`apps/inference/hearthd/src/contract.rs:13`), never an
input. A `hearthd` record's `ProviderState` carries the endpoint id it dials; the
derived local record has no `remote` field (plan 02), so `hearthp` reads this
computer's id once at boot from `http://127.0.0.1:7283/control/endpoint`
(`apps/inference/hearthd/src/server.rs:26`) — over loopback, presenting plan 01's
`hearthd` bearer token like every other loopback call it makes, and never through
the plane, which after plan 02 answers for whichever provider the request names —
and carries it on that record's state, because E5's list is the only thing that
needs to compare them.

**The add returns at once, because the answer may come an hour later.** A knock
is a durable question on the engine's machine, not a wait inside one connection
(plan 01), so `POST /provider` answers 202 with the new record, the dial and the
probe run behind it, and the settled status arrives on plan 02's
`provider/changed` event. The row is worded on its own at every step:

| The row's state   | What the page says                                                                      |
| ----------------- | --------------------------------------------------------------------------------------- |
| The probe is out  | "Waiting for <name> to approve this computer."                                          |
| `ready`           | The machine name, and the models it serves in the catalogue.                            |
| `unauthenticated` | "<name> has not approved this computer. Approve it on that computer, then check again." |
| `unreachable`     | "<name> did not answer. It may be off, or not on a network this computer can reach."    |

It says "has not approved", not "declined", because the dialling side is refused
with `not_approved` whether the knock is unanswered or was declined, and naming a
decline the platform cannot distinguish would be a guess presented as a fact.
Both words are the registry's own status vocabulary, so this plan mints no new
one.

**One question, and the Server app answers it** (decided 2026-09-06). Every
install that carries an engine carries the Tauri Server app — alone as the
Hearthscale Server download, and inside the combined install, where the client
starts it hidden and shows its window from the title bar's CPU mark — so the
incoming-connection question is always that app's popup. On a headless box the
pending knock prints in `hearthd`'s terminal output and is answered there: an
interactive prompt where a TTY is attached, `hearthd grant <endpointId>`
(`apps/inference/hearthd/src/main.rs:72-76`) where none is. Plan 01 owns the
local-plane record, the route and the frame all three answers write through;
plan 10 states which surface each download carries; this plan owns the row's
words.

**Unapproved stays unapproved, for ever.** Nothing turns an unanswered knock
into a grant: no timer, no first-turn exception, no auto-grant for a computer on
the same account. The row keeps saying "has not approved" until a person answers
on that computer, and **Check again** asks the question there again.

**A completed dial is not an approved dial, so the status comes from a probe.**
`hearthd` refuses an ungranted dial at once with `not_approved` and records the
knock (plan 01), so a completed handshake is still not an approved one and the
status comes from the probe. On the platform side
`IrohDialer` resolves `ready` the moment the worker posts `dialed`
(`packages/platform/src/iroh.ts:253-255`), and the worker posts it as soon as
`endpoint.connect()` returns (`host/iroh-endpoint.cjs:102`). Taking that as
success would report a declined engine as fine, and the first turn would fail
with a stream error — the case this design exists to remove. So the work behind
the add does one more step:

```
listen()                            -> the loopback proxy address
POST {proxy}/hello { contractVersion }
  an answer                          -> ready
  closed with `not_approved`         -> unauthenticated
  connect failed, or the connection
    died with any other reason       -> unreachable
```

`POST /hello` is on the contract router `hearthd` serves over iroh
(`apps/inference/hearthd/src/server.rs:20`), so the probe is the handshake the
platform already speaks and adds no route anywhere. To tell a refusal from an
unreachable machine the worker must carry the close reason:
`host/iroh-endpoint.cjs`'s `dial-failed` message (`:104`) and its stream errors
gain the peer's close code and reason.

**A record that will not dial stays.** It is never silently swapped for the
local engine: a provider the user added is a provider the user removes. The
registry reports it unreachable, the page says so in the words above, and a turn
that names one of its models fails with that named error rather than running
somewhere else.

**What this plan needs from the registry, and builds no part of.** Plan 02
replaces `packages/platform/src/inference.ts` with one record per provider,
moves the `/v1` relay's base URL off the capture at
`packages/platform/src/server.ts:286` and the `create_image` tool off the one at
`packages/platform/src/apps.ts:1014`, and gives every turn a resolved provider
id — `hearthd` here, `hearthd-<endpointId8>` for another computer,
the one-path-segment spelling plan 02 owns. §5.2's per-turn disclosure is
true because of that work, not because of this plan's. This plan mints no id
spelling of its own and adds no route to the inference group.

**E5. The Providers page is where a computer is added** (decided 2026-09-05).
The page is named **Providers**, plan 02 owns its shape and makes it read-write
for cloud and subscription providers, and this plan lands after both with one
kind of row: **a computer that runs inference.** Every `hearthd` row is
otherwise read-only — it shows what this client is connected to, and carries no
model, quantization, context or load control, because those belong to `hearthd`'s
own dashboard. §1's "they do not pick models" is untouched.

The one control is **Add a computer**, which lists the account's
`kind: 'inference'` devices and leaves out every device an existing record
already names — this computer's own engine included, because `hearthd`
names it. Underneath it stands one line of fact: adding a computer publishes
this machine's address to iroh's directory so the two can meet (A2).

**The hiding is a list rule, and the route stays honest.** `POST /provider`
accepts this machine's own endpoint id like any other and dials it over iroh;
only the list a person reads leaves it out. That is why the route needs no
special case, and why slice 6 is verified on one machine — by adding this
computer's own `hearthd` by hand and watching two records serve one catalogue.

**E6. `hearthd` keeps its own linking client and links itself as
`kind: 'inference'`** (decided 2026-09-05). §11 says the client "moves from
`hearthd/link.rs` into `hearthp`", and that sentence cannot hold: the device
token is bound to the key that signed for it, and a GPU box that runs only the
server app has no `hearthp` to link on its behalf. Each program links its own
identity. `link.rs` already works and was verified against a local api. The
changes there are two lines: send `kind: 'inference'`, and read the api base
from `HEARTHSCALE_API` over one constant that slice 7 sets. **`StoredToken.apiBase` stays**, because A4 makes its shape the rule for
both programs: `hearthd` already presents its token to `stored.api_base` rather
than to the current environment (`link.rs:128,142`), which is exactly the
behaviour `hearthp` copies.

**Its token stays in a file beside `device.key`, and the reason is the key, not
the keychain.** The earlier reason — that the inference daemon has no keychain
dependency — is not true after plan 01: its slice 3 mints a bearer token for
`hearthd`'s own planes "into the OS keychain (`hearthscale` /
`inference-token`)" (`01-inference-engine.md`, "On loopback, the principal is a
bearer token"), and this plan names that slice as
landing before its slice 4. The true reason is simpler and survives that: the
identity the token is bound to is `device.key`, 32 raw bytes in the inference
data root (`paths.rs:33-35`), and a credential and the key it is bound to belong
in one place, with one backup story and one deletion story. Two secrets in two
stores would be two answers to "is this machine linked". A box with no Secret
Service is a real case for `hearthd` too; Deferred carries it as one entry
covering `device.key` and the device token together.

**The headless box gets the CLI verbs that make that reason true.** `hearthd`'s
CLI is `run, id, grant, revoke, grants, hello, chat` (`main.rs:53-93`) — there
is no `link`, `link()` calls `open::that` on the approval URL (`link.rs:82`),
which does nothing without a browser, and the only linking surface named
anywhere is the Tauri shell's dashboard, which a headless box does not run. So
`hearthd account`, `hearthd link` and `hearthd unlink` land beside them, the
mirror of C2's three platform verbs: `link` prints the approval URL, polls, and
reports; `open::that` becomes best-effort beside the printed URL, not the only
path. A person opens the printed URL in a browser on any machine.

**The dashboard and the consent dialog are the Tauri shell's** (decided
2026-09-06). Hearthscale Server's window and its tray icon are the Tauri 2 shell
at `apps/inference/shell`: it starts `hearthd` in its own process
(`src/main.rs:35`), builds the tray (`src/main.rs:65`), renders
`@hearthscale/ui` and reads the machine-shared appearance from the daemon's
local plane (`ui/src/main.tsx:3-4,19-25`). The Server popup of E2 and E4 is that
shell's native yes/no dialog (`src/main.rs:105-124`), raised from the
`peer/knock` frame and answered with `POST /local/knocks/:endpointId` (plan 01).
Every install that carries an engine carries that shell, so the popup is the
surface on every machine with a screen; a headless box has none, and there the
pending knock prints in `hearthd`'s terminal output and is answered there. Until
one of them answers, the Providers page shows E4's "has not approved" row, for as
long as that lasts.

**Plan 01 owns that window, and this plan builds no part of it.** So that it and
the client's window read as one product, the shell gains a custom title bar with
the lockup and our own caption buttons — `decorations: false` and a drag region
in place of the decorated window `tauri.conf.json` declares today — the client's
glass CSS, and the appearance loading it already has. WebView2 is
Chromium-family, so the two windows match on Windows; WebKit's text smoothing
and scrollbars differ a little on macOS and Linux. What this plan puts into that
window is one corrected sentence (E7); the Account card it already draws
(`ui/src/App.tsx:496-555`) is the surface slice 4 verifies through.

**E7. What is deleted in this plan.**

- `DIAL_ALPN`'s fallback in `packages/platform/host/iroh-endpoint.cjs:44`. The
  ALPN becomes a required input of `IrohDialer`; a missing one is an error, not
  a guess.
- **The accept surface of a dial-mode worker.** In `mode: 'dial'` the builder
  takes an empty ALPN list, so `hearthscale/1` and `hearthscale-pair/1` are
  never advertised, and the accept loop at `:80` is unreachable from that mode.
  What remains bound is a dialer.
- `IrohDialer`'s baked-in failure sentence (`packages/platform/src/iroh.ts:260`).
  The dialer throws a named error and each caller words its own card, because
  the platform's "pair again" text is wrong for an engine.
- **Every `linked_device` row**, in the same migration that adds `kind` (B2).
  Each one was minted locally against a scratch api, so nothing is carried
  forward and `kind` needs no default.
- The line "A Hearthscale account will pair your devices automatically —
  everything here works without one" in
  `apps/inference/shell/ui/src/App.tsx:486`. Replaced by what is true: "A
  Hearthscale account lists your devices so they can find each other.
  Everything here works without one."
- The api approval page's hand-written palette, replaced by `packages/ui`.

### F. What "signed out" means

- **Unlinked is the normal state**, and everything local works in it. §1 says
  "api unreachable" is the normal unlinked state, so the Account menu shows the
  unlinked card without probing the network.
- **Linked and unreachable is also a normal state.** The card shows **Linked**
  with no name — the device holds none (B3) — and one line: "Your computer list
  is not available right now." It is not an error card, it offers no retry
  control, and it never unlinks. The next open tries again.
- **Unlink revokes the row, then deletes the token.** `DELETE
/api/directory/device` against `record.api` sets `revokedAt`; only then is the
  keychain record removed and `account.unlinked` appended to the authority log.
  If the api cannot be reached the record is kept and the failure is reported,
  because a device can only revoke itself: a discarded token would leave the row
  on the account with nothing anywhere that could ever remove it.
- **Losing the identity orphans the row, for good.** The row is named by the
  endpoint id derived from the keychain item `iroh-secret`, and only a device
  that can sign for that id can remove it. A reinstall onto a fresh data root, a
  wiped keychain, or a lost `device.key` on the inference side therefore leaves a
  row that nothing anywhere can ever delete. That is the direct consequence of
  §11's "unlinking itself", it is not a defect in the flow, and the person lives
  with one extra row until the whole account is deleted. **Launch accepts it**
  (decided 2026-09-05): no expiry, and no pruning of a row from another
  computer, because the alternative widens the only credential the product hands
  out. Deferred carries the alternative with its trigger.
- **Unlink does not change the engines.** The account never authorised those
  connections — `hearthd`'s standing grant did — so removing the account must
  not silently move where inference runs. The Providers page keeps showing every
  computer that was added, by the name recorded when it was added. Revoking a
  connection is done where it was granted: on the inference machine.
- **Unlink does not touch pairings, grants, sessions or connectors.** Nothing
  local depends on an account.
- **A 401 on the directory read means the row was revoked elsewhere.** The
  platform forgets the token and returns to unlinked. That is T3 Code's rule
  (c): a credential that cannot be used falls through to a fresh login and
  never dead-ends.

### G. Interfaces with the other plans

**This plan assumes:**

- The **distribution plan (10)** restores and rewrites `main`'s deploy
  workflow, the `Dockerfile` and `.dockerignore` after the merge, per
  `_research/codebase-main-deploy.md` §6, and its image builds `packages/ui`
  before `pnpm --filter @hearthscale/api deploy`. Every slice before slice 7
  verifies against a local api and a local Postgres, so nothing else here waits
  on it.
- The **distribution plan (10)** runs the cutover step B2a describes — the dump,
  the rehearsal against a copy, and `DROP SCHEMA "hearthscale" CASCADE;` against
  the production database, before the first start of the merged tree. This plan
  owns the list of what that drops and the reason it is a schema and not a
  table list; the deploy owns the running of it, and `DATABASE_URL` is unchanged
  by it.
- The **distribution plan (10)** deletes `apps/api`'s download routes and
  `apps/landing/src/download.ts`'s sign-in branch in one commit, which is all
  this plan needs: the api origin then serves no signed-out page but the
  approval page. The remaining `app.hearthscale.com` links on the marketing site
  belong to the redesign Simon runs after the build (decided 2026-09-06), and
  this plan claims nothing from them.
- **The installer and onboarding (plan 12)**, one designed surface, carries the
  account step: "create an account", a Skip button and one benefit sentence. It
  calls this plan's routes and adds none of its own, and it places the step
  where a running `hearthp` can serve it (D5).
- The **distribution plan (10)** proves the packaged installer carries
  `@number0/iroh` and its N-API binary. **The wiring itself is slice 6's**, not
  plan 10's, because slice 6 cannot be verified without it: today
  `apps/desktop/package.json` has no `@number0/iroh`,
  `electron.vite.config.ts:19` externalizes only `@napi-rs/keyring` and
  `@anthropic-ai/sandbox-runtime`, and `main/index.ts:73` passes no
  `irohWorkerPath`, so `IrohDialer`'s default resolves the worker out of the
  bundled main and `createRequire`s a package that is not there.
- The **inference plan (01)** owns `hearthd`'s two planes in full: its slice 3
  replaces `CorsLayer::permissive()` with an allowlist of the Tauri webview's
  own origin **and** puts a bearer token from the keychain on every route.
  **This plan builds no part of that lock** — a plan that refused any request
  carrying an `Origin` would refuse the dashboard itself, whose webview is a
  different origin from the loopback server it calls (`daemon.rs:27-34`;
  `App.tsx:17,64,70`), and that dashboard is the surface slice 4 verifies
  through. Plan 01's slice 3 lands before this plan's slice 4.
- The **inference plan (01)** owns Hearthscale Server's window: the Tauri shell
  keeps the tray, the dashboard and the native consent dialog, and gains the
  title bar, the caption buttons and the glass that make it match the client
  (section E). This plan changes one sentence inside it (E7).
- The **inference plan (01)** owns the pending knock as a question on
  `hearthd`'s local plane, the answer that writes the standing grant, and the
  Server shell's popup that raises it; the **distribution plan (10)** states
  which surface each download carries. This plan owns the words the Providers
  row shows while the question is unanswered (E4).
- The **inference plan (01)** owns the provider id table and deletes
  `/control/bundle`, so the chat header's model chip reads the platform's merged
  catalogue rather than this computer's daemon. That move is plan 01's, not
  slice 6's.
- The **cloud-subscriptions plan (02)** owns the provider registry, the
  Providers page's read-write shape, the merged catalogue and the role
  defaults. Slice 6 adds one record kind **on top of** that work and competes
  with none of it. One thing it needs from plan 02 and does not build:
  `ProviderState` carries the endpoint id a `hearthd` record dials, including the
  derived local record's, which `hearthp` supplies.

**This plan provides:**

- A linked account and a device directory, which unblocks the **account-wide
  memory app** (§13 records it as blocked on accounts).
- **One sign-in surface on the api origin, and no more.** The approval page
  (`GET /api/link/:id`), reachable only from a device that already has the
  client (B4). The installer download is public, so no other page on that origin
  needs a session; there is no separate account site, and the deleted web app is
  not replaced.
- The "your computers" listing that a later **pair-by-ticket** flow uses to
  offer a device instead of a hand-copied ticket (§4.2).
- A second source of compute, which is what makes plan 02's merged catalogue
  and its role defaults span two machines.
- The account step **onboarding (plan 12)** shows, and the one benefit its
  sentence may claim.
- The one hosted per-account record, which is where a paid plan would attach if
  one is ever decided. Nothing is built for it.

---

## Build order

**Slice 1 — Confirm the key math and the bare-id dial. [agent]**
_Goal:_ prove the two facts the whole design rests on before anything is
written.
_What changes:_ nothing in the repository. Two checks at the console: (a) print
one endpoint id from `@number0/iroh` and confirm it is 64 lowercase hex
characters and that `node:crypto` derives the same id from the same 32-byte
secret; (b) dial a running `hearthd` from Node by endpoint id alone, with no
relay URL and no direct addresses, on ALPN `hearthscale/contract/0`.
_Verified:_ the printed id matches the derived id character for character, and
the dial reaches `hearthd`'s `/hello`. If (b) fails, the directory row must
carry a relay URL and the design changes here, before any code.

_Found while building phase 11, 2026-09-08:_ both facts hold. The keychain's
`iroh-secret` derives
`510328d2fe842d276e9fec4c99b7a7f364c88c80aeba9fbb043c6a9fe0b79db8` identically
through `node:crypto` and through `@number0/iroh`'s `SecretKey.public()`, in 64
lowercase hex characters, and a signature over `hearthscale-link:…` verifies
against the OKP JWK the api builds from that id. The dial connected to
`hearthd` in ~50 ms with `relayUrl` null and `directAddresses` empty and
`POST /hello` answered `{"contractVersion":"0.1.0"}`, so **the directory row
needs no relay URL and no address**. `hearthd`'s ALPN is
`hearthscale/contract/0` exactly as written (`contract.rs:13`, `IROH_ALPN`).
Two facts slice 6 needs: the Node binding's `EndpointId.toString()` documents
itself as "Base32 string form" in `index.d.ts` and returns lowercase hex; and
**calling `SendStream.finish()` before reading the answer loses it** — the peer's
response never arrives and `RecvStream.read()` returns empty chunks for ever,
so a request over iroh keeps its send half open until the response is read.

**Slice 2a — The database column and the directory response. [agent]**
_Goal:_ the server half's data is complete, with no browser in the loop.
_What changes:_ `packages/db/src/schema.ts` (`kind` on `linkedDevice`) and a
Drizzle migration that clears `linked_device` and then adds
`kind text not null` with no default and no backfill (B2);
`apps/api/src/routes/link.ts` (accept, validate and store `kind` on `start`);
`apps/api/src/routes/directory.ts` (`kind` in each row, `account: { name }`
joined from `user.name`); and the `linkedDevice` header comment at
`packages/db/src/schema.ts:90-92`, whose `docs/PLATFORM.md` §11 reference is
rewritten to `docs/archive/PLATFORM.md` §11, the path that document now has.
_The prerequisites are environment, not Simon._ `hasAuth()` is all-or-nothing
(`config.ts:70-74`), and `resolveUserId` answers null without it, so the api
needs `DATABASE_URL`, a `BETTER_AUTH_SECRET` of at least 32 characters, and
`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` set to any non-empty placeholder —
no Google round trip happens in this slice.
_Verified:_ run the api and Postgres locally; seed the approving session with
`pnpm dev:session` in `apps/api`, which writes the same `user` and `session`
rows Better Auth writes after a real OAuth round trip and prints the signed
cookie (`apps/api/scripts/dev-session.mjs`; it refuses any non-local database).
Then `POST /api/link/start` by hand with a real endpoint id, approve with that
cookie, complete the link with a real signature from slice 1's key, and read
the device back from `GET /api/directory/devices` with `kind` and the account
name present. Start one more link with a `name` of `<b>test</b>` and confirm the
row stores the characters unchanged and `GET /api/directory/devices` returns them
(D4). Nothing is bypassed: the api still verifies the cookie through Better
Auth.

**Slice 2b — The approval page. [blocked: a Google OAuth client with the local
redirect URI registered]**
_Goal:_ a person signs in with Google and approves, on a page rendered from
`packages/ui`.
_What changes:_ `apps/api/package.json` gains `@hearthscale/ui`, `react` and
`react-dom`; `apps/api/src/app.ts` gains one static mount — resolve
`@hearthscale/ui/ui.css`, serve the folder it sits in, ahead of the SPA
fallback, so `ui.css` and its `fonts/` keep their relative link (B4);
`apps/api/src/routes/link.ts`'s `page()` (`215-237`) becomes a
`renderToStaticMarkup` of `ThemeRoot`, `Card`, `Mark`, `PageTitle` and `Button`
from `@hearthscale/ui`, its signed-out branch becomes the Continue-with-Google
button with the small inline script of B4 and `callbackURL` back to
`/api/link/{id}`, and the hand-written palette is deleted.
_The one blocker, before a single line:_ a Google OAuth client with
`http://localhost:3001/api/auth/callback/google` registered as a redirect URI in
the Google Cloud console. Only Simon can make that change, and the page has one
button because Google is the only provider (B1). Its environment follows from
it and needs no decision:

- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, a `BETTER_AUTH_SECRET` of at
  least 32 characters and `DATABASE_URL`: `hasAuth()` (`config.ts:73-74`) fails
  soft otherwise and the page has no sign-in at all.
- `PUBLIC_URL` set to the api's own local origin. It defaults to
  `http://localhost:5173` while the api serves 3001, so Better Auth would build
  a callback to an origin that does not serve `/api/link/:id`. `trustedOrigins`
  is derived from `PUBLIC_URL` and `SITE_DOMAIN` (`config.ts:59-62`).
  _Verified on Simon's machine:_ open the approval URL from slice 2a in the real
  browser, sign in with a real Google account, return to the page already signed
  in, approve, and see the device complete. Read the page in both colour schemes
  and confirm the button, the card and the mark look like `packages/ui`, not like
  plain HTML.

_Found while building phase 11, 2026-09-08:_ the code is built and everything a
placeholder Google client allows is verified; the round trip through Google is
not. Three facts changed how it is built. **`apps/api` cannot import the
`@hearthscale/ui` barrel**: the barrel reaches `Terminal`, whose `@xterm/*`
dependencies are CommonJS bundles with no ESM named exports, so a plain Node
process fails on the import — the desktop only survives it because Vite bundles.
And **the renderer must come from the design system's own React**: pnpm gives
`packages/ui` its own copy of the peer, so a `react-dom/server` resolved from
`apps/api` renders `ThemeRoot`'s hooks against a second React and every hook
call fails. So `packages/ui` gains one entry point, `@hearthscale/ui/server`,
exporting `ThemeRoot`, `Mark`, `PageTitle`, `Card`, `Button` and
`renderToStaticMarkup`; `apps/api` gains `@hearthscale/ui` and `react`, and no
`react-dom`. Third, **the page's one script also resolves the colour scheme**:
`ThemeRoot` reads `prefers-color-scheme` in an effect, which a static render
never runs, so the script sets `data-theme` on the root — without it every
branch of the page paints light on a dark machine. `link.ts` is `link.tsx` and
`apps/api`'s two tsconfigs carry `jsx: react-jsx`.

**Slice 3 — The platform's account routes and the CLI. [agent]**
_Goal:_ `hearthp` can link, list, cancel and unlink, with no client involved.
_What changes:_ a new `packages/platform/src/account.ts` (the link client of
section C, the keychain item `core:device-token` holding `{ token, api }`, the
endpoint id and signature from `node:crypto`); the five `/account/*` routes in
`packages/platform/src/server.ts`; the account shapes in
`packages/contract/src/platform.ts`; `account.linked` and `account.unlinked` in
`packages/platform/src/authority.ts`; `hearthscale account [link|unlink]` in
`apps/hearthp/src/cli.ts`; and **`packages/platform/src/boot.ts`**, which is
where the routes get what they need. `ServerOptions`
(`packages/platform/src/server.ts:127-152`) has no `secrets` member and
`ensureIrohSecret()` is a closure inside `startPlatform`
(`boot.ts:149-157`) that nothing exports, so without this the slice does not
compile. `boot.ts` builds the account client from `options.secrets` and that
closure and passes **the account client** into `createServer` —
`ServerOptions` gains that one member, not a raw `SecretStore`, so the keychain
stays behind one reader as §15 rule 15 requires.
**This slice lands no origin constant.** The api base is read from
`HEARTHSCALE_API` and verified against a local api. The apex constant appears
once, in slice 7, beside the deploy that makes it answer.
_Verified:_ run `hearthscale account link` against the local api, approve in the
browser, see `linked`, read `hearthscale account` and the directory listing,
then `hearthscale account unlink` and confirm the row is gone from the api and
the keychain item is gone from Credential Manager. Run `link` again and cancel
it, and confirm the poll stops. Pull the network during a directory read and
confirm the linked-and-unreachable answer. Confirm `authority.jsonl` has both
lines and that `account.linked` carries the account name as its label.
_One verification runs elsewhere, and this slice does not wait for it:_ the
`secret-store-unavailable` answer needs a machine whose keychain refuses a
write, which Simon's machine cannot show. Linux ships at launch, so it is a
launch check — it is **one step in 10-12**, the Linux slice in phase 12, run on
the same Ubuntu 24.04 desktop with its Secret Service daemon stopped. This slice
stays an agent's, end to end, on Windows.

_Found while building phase 11, 2026-09-08:_ built and verified against the
local api, with the approval made by posting slice 2a's seeded session cookie to
`/api/link/:id/approve` — slice 2b's Google blocker still stands. The
verification platform ran on a scratch data root with the real keychain store,
because `KeychainSecretStore` names its service by data root: `core:device-token`
was a real Credential Manager item throughout, and no scratch api's token was
ever written beside the real install's. Three answers the route table does not
name were needed, and each is ordinary error handling rather than a new state:
`POST /account/link` answers 503 `no-api-base` where the environment names no
api — until slice 7 lands the constant, an install with no `HEARTHSCALE_API` has
no account service to link to — and 502 with the reason when
`POST /api/link/start` does not answer, because the flow cannot start;
`POST /account/unlink` answers 409 when the keychain holds no record.
`ServerOptions` gained the account client as its one new member, `close` cancels
a flow in flight, and the daemon's local log carries one line per ended flow —
linked, cancelled, refused, expired — because `{ linked, linking }` carries no
error and the CLI points at it.

_2026-09-09:_ **The `secret-store-unavailable` answer cannot be provoked by
stopping the Secret Service.** 10-12 ran the check on Linux, in the WSL2 Ubuntu
24.04 distro, where no `org.freedesktop.secrets` answers the session bus at all.
`@napi-rs/keyring` carries two backends: with no Secret Service it takes the
kernel's keyutils store, which needs no daemon, so `KeychainSecretStore.set`
succeeds and `ensureIrohSecret()` passes. `POST /account/link` therefore answers
503 `no-api-base` with no api base in the environment, and 502 `fetch failed`
with one that answers nothing — the link's first write to the store having
succeeded in both. The wording section C decides is not what a machine with its
Secret Service stopped says, because such a machine still has a store.

_2026-09-09:_ The one Linux state where the store does refuse is a session with
no kernel keyring — `set` answers `KeyRevoked` — and it is reached before any
link can be asked: `boot.ts` mints the platform's own token through the same
call, so the platform stops at boot and the client shows "The Hearthscale
platform could not start. Couldn't access platform storage: KeyRevoked". That is
this plan's rule working (nothing carries on with an invented store), and it
leaves the 503 reachable only for a store that takes the boot write and refuses
the link's. No machine seen so far is that one, so the answer stays written and
unread, and the by-hand pass on a real Linux desktop — where gnome-keyring
serves the bus and stopping it is a real state — is where it is next tried.

_2026-09-09:_ A consequence worth naming here, since this plan owns the device
token: on a Linux machine with no Secret Service the keyutils store is
**session-scoped**. A token written in one login is gone at the next, and no
second shell can read it, so an account linked on such a machine is unlinked
again after a logout and `hearthscale account` from another terminal cannot see
the daemon at all. A desktop that runs gnome-keyring has neither problem.

**Slice 4 — `hearthd` links as an inference device. [agent]**
_Goal:_ a GPU box, or this machine's engine, appears in the directory.
_Depends on:_ plan 01's slice 3, which locks `hearthd`'s local plane with a
bearer token and an origin allowlist. **This slice builds no part of that
lock**: a router that refused every request carrying an `Origin` would refuse
the Tauri shell's dashboard, whose webview is a different origin from the
loopback server (`daemon.rs:27-34`), and that dashboard is the only surface this
slice verifies through (`App.tsx:17,64,70`).
_What changes:_ `apps/inference/hearthd/src/link.rs` (send `kind: 'inference'`;
the api base comes from `HEARTHSCALE_API` over a constant that slice 7 sets;
`StoredToken` keeps `api_base`, which is the shape A4 makes the rule for both
programs); `apps/inference/hearthd/src/main.rs` (the
`account`, `link` and `unlink` verbs, printing the approval URL);
`apps/inference/shell/ui/src/App.tsx:486` (the false sentence is replaced).
_Verified:_ press "Sign in & link" in the Tauri shell's dashboard
(`App.tsx:520`), approve in the browser, then confirm the row appears with
`kind: 'inference'` in `hearthscale account` on the platform side. Then the
headless path: from a terminal with no dashboard running, `hearthd link`, open
the printed URL in a browser, approve, and see the same row.

_Found while building phase 11, 2026-09-08:_ both paths run, against the local
api of slice 2b. Four notes. **The slice lands no origin constant, on either
side.** `link.rs:13-15` defaulted to `https://app.hearthscale.com`, the deleted
web app, so the default is deleted rather than corrected: `HEARTHSCALE_API` is
the input, and an unset one is a named error. Slice 7 puts the apex constant
where that default was, which is the file and the lines it already names.
**The three verbs run beside the daemon, not through it**, which is what makes a
headless box the case they serve: each reads `device.key` and the token file
directly, so `hearthd link` needs no `run` beside it. `link::directory` answers a
typed shape rather than raw JSON, because `hearthd account` prints each row's
`kind`. **The dashboard's Account card polls while a link is in flight**, D3's
rule applied to this surface: `POST /local/link` raises no local event, so
without it the card sat on "Sign in & link" through an approval that had already
happened. Its Unlink and the button now refresh the card the same way.
_Two things this slice did not settle._ The Google client is a placeholder, so
both approvals were made with a seeded session cookie on `POST /api/link/:id`,
never through Google — the round trip is slice 7's. And `hearthd`'s `unlink`
swallows a failed revoke and deletes the token anyway, which is not F's rule for
the platform's; nothing in this slice's list touches it, and the surface that
would report the failure is the dashboard plan 01 rewrites.

**Slice 5 — The profile mark and the account menu. [agent]**
_Goal:_ the ask, end to end, through the real UI.
_What changes:_ `apps/desktop/src/renderer/src/shell/TitleBar.tsx` (the Profile
button gets its `onClick` and an `active` state);
`apps/desktop/src/renderer/src/shell/Shell.tsx` (the menu's anchor state and
its `MenuSurface`, in the vocabulary already used there); a new account menu
component built from `packages/ui`; five calls added to
`apps/desktop/src/renderer/src/api.ts`, typed from `@hearthscale/contract`. No
new icon is drawn: `PersonGlyph` already names `user-3-fill`.
_What the menu never does:_ link the local engine. The desktop links the
platform only, and the engine links from its own dashboard or its own CLI
(E6) — one program to one identity, which is what a device token already is.
_Verified:_ press the profile mark on a clean profile, press "Sign in and
link", watch the system browser open, sign in with Google, approve, return to
the shell and see the account name and the computer list without touching
anything else. Press "Sign in and link" twice in a row and confirm one browser
tab, not two — the second press finds `linking` already set and opens nothing
(D2). Then press the "re-open the approval page" row and confirm that one does
open a tab. Start a link and press Cancel, and confirm the menu returns to
unlinked. Start a link, approve it in the browser, and **quit the app while the
tab is open**; re-open it and confirm the unlinked card, and that pressing
"Sign in and link" again starts a working new link. With the menu open on a
linked profile, turn the network off and confirm the calm "not available right
now" line with no name and no error card. Then press Unlink and see the unlinked
card return.

_Found while building phase 11, 2026-09-08:_ built and verified against the
local api, with every approval made by posting slice 2a's seeded session cookie
to `/api/link/:id/approve` — slice 2b's Google blocker still stands, so the
sign-in itself is unverified and everything around it is not. Five notes. **The
account menu is a desktop file**,
`apps/desktop/src/renderer/src/shell/AccountMenu.tsx`, composed of
`MenuSurface`, `MItem`, `MSection` and `MDivider`: this slice's list names no
`packages/ui` change, the menu is bound to the renderer's own client for the
five routes, and the vocabulary it draws with is already the design system's, so
canon rule 13 is kept by composition rather than by a second, presentational
component nothing else could use. Its only new drawing is one wrapping line of
prose in a menu, which `Shell.tsx`'s context menu already draws the same way.
**Four calls were added, not five**: `getAccountDirectory` was already in
`api.ts`, put there by slice 6's Add a computer list, and both surfaces read the
one call. **`UtilityButton`'s `onClick` takes the mouse event**, because
`anchorFrom` measures the element that was clicked. **A press that cannot start
a link says why**, in the fact line's place and never beside it: "The account
service did not answer" for the 502, and one sentence each for the two 503s
(`secret-store-unavailable`, `no-api-base`) — the route table names no failure
state, and a press that does nothing and says nothing is worse than one
sentence. **The menu dismisses when the browser takes the pointer**, because
`MenuSurface` dismisses on mouse-leave and the opened tab comes to the front;
the card is read again on the next open, which D3 already makes the rule.

**Slice 6 — A second computer serves models. [agent]**
_Goal:_ add one of your computers as a source of compute, with no address typed
anywhere, and run turns on either.
_Depends on:_ plan 02's provider registry, which this slice grows on top of
rather than competing with.
_What changes:_

- `packages/platform/src/inference.ts` (plan 02's registry) — the dial behind a
  `hearthd` record's `remote` field: the dial by endpoint id alone, the
  `POST /hello` probe of E4 that settles the status, the endpoint id carried on a
  `hearthd` record's `ProviderState`, and removal that closes the dialer.
- `packages/platform/src/iroh.ts` and `packages/platform/host/iroh-endpoint.cjs`
  — the `DIAL_ALPN` fallback (`:44`) and the baked-in failure sentence
  (`iroh.ts:260`) deleted; the dial-mode builder given an empty ALPN list so it
  advertises nothing; and the peer's close code and reason carried on
  `dial-failed` (`:104`) and on stream errors, so an unapproved computer reads
  differently from an absent one (E4).
- `packages/platform/src/boot.ts` — the local engine's endpoint id read once at
  boot from `http://127.0.0.1:7283/control/endpoint`, never through the plane.
- `apps/desktop/package.json` (`@number0/iroh`),
  `apps/desktop/electron.vite.config.ts` (the rollup external),
  `apps/desktop/src/main/index.ts` (`irohWorkerPath` from
  `@hearthscale/platform/host/iroh-endpoint.cjs?asset`) — without these the
  desktop cannot dial at all, and this slice cannot be verified through the
  real UI. This closes item 3 of `hs-verify/slice6/DEFERRED.md`.
- `packages/platform/src/surfaces.ts` — `noteAddresses` (`:50-55`) deleted; it
  has no caller anywhere in the tree, and the remote-surface work it was written
  for is deferred.
- The Providers page gains **Add a computer** and its one line of fact.
  _Verified, with no development-only code anywhere._ The hiding is a list rule,
  not a route rule (E5), so the iroh path is driven by calling the shipped route
  by hand: `POST /provider { kind: 'hearthd', label: <this machine's name>,
remote: { endpointId: <this machine's hearthd id>, name: <this machine's name> } }`,
  the id read from
  `GET /control/endpoint` on loopback, with the engine started from Hearthscale
  Server, because a dialog is raised only where the shell runs (section E). Watch
  the consent dialog appear, approve it, then run a turn on a model that record
  serves and read the resolved provider id in the composer and in the `assistant`
  entry — `hearthd-<endpointId8>` beside `hearthd` in one catalogue, which is two
  sources of compute on one machine. Decline the popup once and confirm the "has not approved" wording, and that it
  stays there until the knock is granted on that computer;
  stop `hearthd` and confirm the "did not answer" wording, and that a turn naming
  that record's model fails with the named error rather than quietly running on
  the local engine. Then through the real UI: open the Providers page, confirm the
  Add a computer list leaves out this computer's own engine and any computer
  already added, remove the record, and confirm the local models keep answering, and that the
  computer list draws a device name as text rather than as markup (D4).
  **No environment override ships.** A variable that no product surface writes or
  reads is a branch nothing calls, and a development-only path that is meant to be
  deleted later is exactly the stopgap `AGENTS.md` refuses.
  _Still deferred:_ NAT traversal and relay behaviour, which one machine cannot
  exercise (`hs-verify/slice6/DEFERRED.md`).

_Found while building phase 11, 2026-09-08:_ **the desktop's dial wiring was
already there**, landed by plan 02's phase-10 repair, by a different route than
the three changes above name and with one path serving both builds:
`apps/desktop/src/main/index.ts` passes `irohWorkerPath: hostEntry('iroh-endpoint.cjs')`,
`hostEntry` resolves the link, and `IrohDialer` derives the worker's module root
from that path — so a development run requires `@number0/iroh` out of
`packages/platform`'s own tree and the packaged build out of
`resources/node_modules/@number0`, which `apps/desktop/package.json` already
copies with `packages/platform/host`. `@number0/iroh` in the client's own
dependencies and a rollup external for it would both be configuration nothing
reads: the main bundle never imports the package, only the worker's own
`createRequire` does. Item 3 of `hs-verify/slice6/DEFERRED.md` is closed either
way.

_Found while building phase 11, 2026-09-08:_ **the local engine's endpoint id is
read on the derived record's probe, not once in `boot.ts`.** The client starts
the platform before it starts Hearthscale Server
(`apps/desktop/src/main/index.ts`), so a read at boot answers nothing on every
cold start and the page would offer this computer to itself for ever. The read
is the same one in every other respect — `GET /control/endpoint` on the record's
own base URL, which is loopback and the engine's own bearer token, never through
the plane — and it runs when the engine's catalogue first answers, so a client
that starts before its engine still learns the id. It is read once: the probe
asks only while the state carries none.

_Found while building phase 11, 2026-09-08:_ **the close reason is one string,
not a code and a reason.** `@number0/iroh` exposes
`Connection.closeReason(): string | null` and no separate code, so `dial-failed`
and the new `pfail` carry that string, and `not_approved` is read out of it. A
stream that dies now ends the proxied socket rather than leaving the request to
wait out its own deadline, which is what makes the refusal reach the row at all.

_Found while building phase 11, 2026-09-08:_ **a dropped catalogue stream is
worded about the machine too.** Plan 02's `onLost` puts the transport's own words
on the row, and "other side closed" is not something to tell a person about a
computer, so a `hearthd` record with a `remote` field takes E4's two sentences on
that path as well as on the probe's.

_Found while building phase 11, 2026-09-08:_ **a declined knock is never asked
again from this side.** `hearthd` clears an _approved_ knock on a new dial but
keeps a refused one (`knocks.rs:53-55`), and the Server app skips any knock that
carries an answer (`shell/src/main.rs:179`), so after a decline **Check again**
dials, is refused with `not_approved`, and raises no second dialog: the way back
is `hearthd grant <id>` on that computer. E4's "**Check again** asks the question
there again" holds for a knock nobody answered and not for one that was
declined. The behaviour is plan 01's; this slice's row says "has not approved"
for both, which stays true.

_Found while building phase 11, 2026-09-08:_ **a record's reason is now a whole
sentence, so the refusal that quotes it adds no second full stop.**
`resolveChat` and `picked` composed `…: ${reason}.`, which reads "…this computer
can reach.. Pick another model." once a paired machine's row states a sentence.

**Slice 7 — The live origin. [blocked: a Google OAuth client whose external
consent screen Google has verified]**
_Goal:_ the flow runs against the deployed api, from an installed build.
_Depends on:_ the merge to `main` and plan 10's deploy slice, which restores the
pipeline the fast-forward removes, builds `packages/ui` into the api image, and
runs B2a's cutover — the dump, the rehearsal against a copy, then `DROP SCHEMA
"hearthscale" CASCADE;` — before the merged tree starts for the first time.
_What changes:_ the api base constant in `packages/platform/src/account.ts`,
which slice 3 creates, and in `apps/inference/hearthd/src/link.rs:13-15` — the
only two places either appears — set to `https://hearthscale.com`; `PUBLIC_URL`
in the deployment environment, which is where Better Auth's `baseURL` comes from
(`apps/api/src/auth/auth.ts:19`, `apps/api/src/config.ts:8`) and which the live
deployment still sets to `https://app.hearthscale.com`; and the Google redirect
URI, re-registered for the apex before the first deploy, or every sign-in
breaks.
_Blocked on Google, not only on us:_ a published external consent screen needs a
verified brand plus a privacy policy URL and a terms URL. Without verification
the flow is capped and shows a warning screen to every new user. The URLs are
`/legal/privacy/` and `/legal/terms/` on the same origin. Google's verification
will not pass until both resolve on the apex, so publishing them is part of this
blocker: plan 11 reserves `/legal/` and writes nothing in it, and the copy is
Simon's. Nothing here is a review of what we ship — no trademark check, no
licence review — only two pages Google requires to exist.
_The release script needs no new line:_ `docs/archive/PLATFORM.md:2158-2161` already
carries "link this computer to an account → the approval page, then the device
listed in `GET /account/directory`; unlink → gone from both".
_Verified:_ first the database, then the flow. List the objects in the
`hearthscale` schema after the deploy and confirm the six end-state tables and
the journal, and list the objects outside it before and after the cutover and
confirm the two lists are identical, which is what "we touched only our own
tables" means. Then the whole of slice 5 again, against the live origin, on a
scratch profile (§15 rule 16).

_2026-09-14:_ The constant is set in both places, `https://hearthscale.com`,
with `HEARTHSCALE_API` overriding it; `AccountState.origin` is a string and the
`no-api-base` refusal is gone with the null it answered. `PUBLIC_URL` in
`deploy.yml` is the apex. The Google redirect URI for the apex is not
registered and the consent screen is not verified, so a sign-in on the live
origin fails at Google until both are done; the slice's flow verification waits
on that.

---

## Open questions for Simon

None.

---

## What the older documents say that this plan supersedes

This plan stands on its own. The launch plan is approved: `PLATFORM.md` and
`DESKTOP.md` are archived under `docs/archive/`, the canon rule in `AGENTS.md`
and `CLAUDE.md` names `docs/launch/`, and `docs/SOMEDAY.md` stays live
(2026-09-06). The lines below are a record of what those documents said that this
plan makes false.

### `docs/archive/PLATFORM.md` §11 — the directory service

- "The linking client moves from `hearthd/link.rs` into `hearthp`. The device
  token moves into the keychain under a `core:` prefix and the JSON file is
  deleted." (`docs/archive/PLATFORM.md:1812-1814`) — each program links its own
  identity, and `hearthd`'s token stays in a file beside `device.key`, the key
  it is bound to (E6, A4).
- "the Account card is either unlinked (one 'Sign in and link' button) or
  linked (account name, the account's other computers, Unlink)"
  (`docs/archive/PLATFORM.md:1790-1792`) — there are four states, not two: linking, with
  a Cancel; and linked with the api unreachable, which shows no name at all
  because no device stores one (D1, B3).
- "It has never run against the deployed api, because the api deploys from
  `main` and this branch does not merge." (`docs/archive/PLATFORM.md:1819-1822`) — the
  branch merges to `main`, and slice 7 runs the whole flow against the deployed
  api.

### `docs/archive/PLATFORM.md` §6.3 — the route table

- The Account group is exactly "`GET /account`, `POST /account/link`, `POST
/account/unlink`, `GET /account/directory`" (`docs/archive/PLATFORM.md:769`). There is
  a fifth: `DELETE /account/link` cancels a link in flight, mints nothing, and
  leaves the api's link id to expire (C).

### `docs/archive/PLATFORM.md` §2 rule 14 and §13 — the iroh listener

- "`hearthp` binds no iroh listener before Slice 6, and none before a written
  threat model for a full-authority remote surface exists."
  (`docs/archive/PLATFORM.md:147-149`) — false in the letter once slice 6 lands: the
  dial worker binds an endpoint. It advertises no ALPN and accepts nothing, so
  nothing can be dialled to, and the rule's substance holds (A2).
- "**iroh remote surfaces are turned off.** … every entry point that launches
  the platform … passes `iroh: false`, pending the desktop pair-by-ticket UI and
  the platform picker." (`docs/archive/PLATFORM.md:1980-1983`) — adding a computer binds
  a dial-only endpoint and publishes this machine's relay URL and direct
  addresses to `dns.iroh.link`, with no pair-by-ticket UI involved.
- "`boot.ts` reads `<data>/inference.json` and dials a remote `hearthd` over
  iroh when it names one, but nothing writes that file"
  (`docs/archive/PLATFORM.md:1984-1986`) — **Add a computer** writes the record, and
  plan 02 replaces that file with the provider registry.
- "the platform's `/account/*` routes and the desktop Account card are not
  built … This blocks the account-wide memory app."
  (`docs/archive/PLATFORM.md:1973-1979`) — slices 3 and 5 build them, and the block
  lifts.

### `docs/archive/PLATFORM.md` §14 — what is open

- "The domain: registry lock and CAA, one decision for the api and the OAuth
  client document." (`docs/archive/PLATFORM.md:2198`) — the origin is decided: the apex
  `https://hearthscale.com`, with `app.` and `admin.` staying deleted.

### `docs/archive/DESKTOP.md`

- "The `Providers` page stays read-only." (`docs/archive/DESKTOP.md:245`) — the page is
  read-write, and this plan adds **Add a computer** to it (E5).
- The not-built table's "Project memory | The account-wide memory app
  (`PLATFORM.md` §11)" (`docs/archive/DESKTOP.md:976`) — its trigger is met the moment
  slice 3 lands.

### `docs/SOMEDAY.md`

Nothing in it becomes false. It carries no entry about accounts, device linking
or the directory service.

---

## Offline discovery of nearby Servers — 2026-09-15

Required product behavior: the desktop automatically finds Hearthscale Servers
on the same local network and connects to an approved Server without internet
access or an account. Discovery does not authorize a device; Server approval
remains required. Across the internet, the existing account directory and iroh
transport supply discovery and encrypted connections.

This is incomplete: `hearthd/src/iroh_srv.rs` and `client.rs` register mDNS, but
`packages/platform/host/iroh-endpoint.cjs` uses the n0 preset without mDNS and
waits on `endpoint.online()` before reporting readiness. The desktop has no
nearby-Server discovery list. Complete the desktop discovery and offline dial
path and verify two machines with internet disconnected before onboarding says
nearby machines appear automatically or that remote LAN use works offline.

## Deferred

| Left out                                                                                                                                                                                                                                                                                                                                                                              | Trigger that brings it back                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| **Apple and email sign-in.** Google is the one provider at launch (B1). Each extra one is another client registration, another set of redirect URIs, another consent screen, and a provider list on the approval page.                                                                                                                                                                | Post-launch, when Simon wants them.                                                                           |
| **Paid plans, entitlements, seats and billing.** The directory is the only hosted per-account state, so it is the only natural gate. Nothing is built for it, and no column, route or flag anticipates it. §14 keeps every number open and §17 records that `entitlement` was deleted and "licensing returns as an install-time gate when pricing is decided".                        | Pricing and the legal terms being decided.                                                                    |
| **Signed directory reads.** Replace the long-lived bearer device token with a per-read ed25519 signature, as Syncthing's global discovery does, so the account system holds no long-lived secret at all.                                                                                                                                                                              | A leaked device token, or the first hardening pass on the api.                                                |
| **Linked-device expiry, and pruning a row from another computer.** Tailscale re-authenticates a node every 180 days; Hearthscale lists a device until the machine it names removes it, so a lost identity orphans its row (F). The alternative — `DELETE /api/directory/device/:endpointId` for a row on the caller's own account — widens the only credential the product hands out. | A user reporting a device list they cannot explain.                                                           |
| **`hearthd`'s secrets in the OS keychain.** `device.key` and the device token are plain files in the inference data root, together on purpose (E6).                                                                                                                                                                                                                                   | A hardening pass that also answers what a `hearthd` on a box with no Secret Service daemon does.              |
| **Our own iroh relays and DNS origin.** A machine with a computer added publishes its relay URL and direct addresses to `dns.iroh.link` every five minutes. The alternatives are a self-hosted `iroh-dns-server`, n0's paid custom DNS, or the Minimal preset with addresses carried in the directory row; the free public relays are what the N0 preset already uses.                | The privacy statement being written, or a relay rate limit reached.                                           |
| **Pairing a second desktop as a remote surface** — the QR, the fingerprint confirm, the platform picker, the desktop's own surface key and where it lives, and binding the iroh listener. §2 rule 14 and §13 keep the listener off; this plan does not turn it on.                                                                                                                    | A second machine that must drive this platform, and the desktop pair-by-ticket UI in the remote-surface plan. |
| **The directory offering a ticket** — "your computers" as a pairing shortcut (§4.2).                                                                                                                                                                                                                                                                                                  | Remote surfaces shipping.                                                                                     |
| **`GET /surface/pair` and the surface list in the client**, and the missing live-connection close on `DELETE /surface/:id`.                                                                                                                                                                                                                                                           | The remote-surface plan, which owns those defects.                                                            |
| **An operator console over other people's accounts.** §14 keeps the question open; `apps/api/src/routes/admin.ts` stays as it is, accounts and roles only.                                                                                                                                                                                                                            | A support case that cannot be answered without it.                                                            |
| **Cross-machine verification of the remote engine.** Slice 6 verifies the whole path by dialling this machine's own `hearthd` over iroh; NAT traversal and relay behaviour are not exercised.                                                                                                                                                                                         | A second machine or a GPU box (`hs-verify/slice6/DEFERRED.md`).                                               |
| **Persisting a link in flight across a restart, on either side.** At the api they live in process memory (`link.ts:34-36`); on the platform `linking` is process state beside the poll loop (§C). A restart on either side means "start again", which both sides state rather than hide.                                                                                              | A second api replica, or a deploy that interrupts real users.                                                 |
| **An account avatar, an account page, or anything about the person beyond a name.** §11 asks for a name and a device list.                                                                                                                                                                                                                                                            | A decision that the product needs more than a name.                                                           |
