# 03 — Account and device pairing

Planned 2026-09-05. Branch `feat/greenfield`, HEAD `f7fbde2`. This is a plan.
It contains no implementation code. Simon reads and amends it before any build
starts.

---

## The ask

> account login, this is when you press the user icon, it should open a browser
> outside the app and prompt you to log in to auth. this should then auth the
> local desktop, there is nothing more to it for now. once authed hearthd and
> hearthp auto discover each other, so no need for the iroh ip and so on. later
> when we have a paid plan this will expand but this is all for now and the
> account.

---

## Where we stand

Sources: `_research/codebase-pairing-account.md` (the platform, the api and
`hearthd` as built), `_research/codebase-canon-digest.md` (what canon decides),
`_research/ext-auth-discovery.md` (the outside world), and
`_research/codebase-desktop-shell.md` (the client). Every file reference below
was re-read in the repository at HEAD `f7fbde2`.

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
- §14 keeps open: "Pricing numbers, legal, the trademark check, the enterprise
  per-seat rate", "Relay hosting… directory hosting", the operator console, and
  — blocked on a human — "The domain: registry lock and CAA, one decision for
  the api and the OAuth client document."

### The cloud half — built, never deployed from this branch

| Piece | File | State |
| --- | --- | --- |
| Better Auth, Google only, fail-soft when env is absent | `apps/api/src/auth/auth.ts` | Works. `baseURL` is `PUBLIC_URL`, which the deleted deploy set to `https://app.hearthscale.com`. |
| `POST /api/link/start` | `apps/api/src/routes/link.ts:73-98` | Validates `endpointId` as 64 lowercase hex, `name` ≤ 64, `codeChallenge` as 64 hex. 10 starts per IP per minute. Pending links live in process memory (`link.ts:34-36`). |
| `GET /api/link/:id` — the approval page | `link.ts:100-133`, `page()` at `215-237` | Hand-written inline HTML with the brand mark and hard-coded colours. Signed out it says "Sign in to your Hearthscale account in this browser" and links to `/`, **where no sign-in exists**. |
| `POST /api/link/:id/approve` | `link.ts:134-147` | Sets `approvedBy` from the Better Auth session. |
| `POST /api/link/complete` | `link.ts:149-205` | Timing-safe challenge compare plus `crypto.verify(null, …)` against an OKP JWK built from the raw endpoint id. Any failed proof burns the link. Mints a 32-byte token, stores `sha256(token)`, upserts by `endpointId`. |
| `GET /api/directory/devices`, `DELETE /api/directory/device` | `apps/api/src/routes/directory.ts` | Bearer device token → `{ devices: [{ endpointId, name, self }] }` for the same `userId`; delete revokes the caller's own row. |
| `linkedDevice` | `packages/db/src/schema.ts:90-118` | `id, userId, endpointId (unique), name, tokenHash (unique), revokedAt, createdAt`. **No `kind`.** No `lastSeenAt`, by design. |

The relay-era tables and routes are already pruned; `apps/api/src/routes/`
holds `admin, directory, downloads, health, link, waitlist` and nothing else.

### The device half — only `hearthd` has it

`apps/inference/hearthd/src/link.rs` is a complete, working client of the flow
above: PKCE-shaped verifier and challenge, `open::that` on the approval URL,
an ed25519 signature by the device key, and a poll of `complete` every 2 s up
to 300 times. It stores `{ token, apiBase }` in a plain file
`device-token.json`. `api_base()` (`link.rs:14`) defaults to
`https://app.hearthscale.com` — the deleted web app. Its local routes are
`/local/account`, `/local/link`, `/local/unlink`, `/local/directory`
(`server.rs:493-549`), and the Tauri dashboard draws the card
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
2. **`link.rs` points at a deleted host** (`link.rs:14`).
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
    caller). It belongs to the remote-surface work, not to this plan, but rule
    2 applies to whoever touches that file next.
11. **The api deploys from `main`, and this branch never merges.** Nothing in
    §11 has ever run against a deployed api.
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
14. **`/inference/:what` owns the whole `/inference/*` space.**
    `server.ts:305-309` maps `health`, `models`, `usage` and answers 404 "no
    such inference route" for everything else, so a sibling `/inference/engine`
    is shadowed or shadowing, depending on registration order.
15. **A dial failure at boot silently runs inference here.**
    `boot.ts:159-188` wraps the whole remote-engine setup in `try { … } catch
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
    (`docs/PLATFORM.md:1808`).

---

## What we copy, and from whom

| Source | Licence / access | What we take | Verified or inferred |
| --- | --- | --- | --- |
| **Better Auth 1.6.25** (`apps/api/package.json`) | MIT | The whole sign-in: Google social provider, session cookie, `auth.api.getSession`. Already deployed in this repository. Version 1.7 adds an RFC 8628 device plugin; we do not need it. | Verified — the licence file and the running code were read. |
| **RFC 8628, the device authorization grant** | IETF, public | The *shape* only: poll a completion endpoint, a bounded lifetime, one-shot codes. §11 already chose this shape and bound it to the device key, which is stronger: completion needs the PKCE verifier **and** an ed25519 signature. | Verified against the RFC text and `link.ts:149-205`. |
| **RFC 8252 (BCP 212) and RFC 9700** | IETF, public | The rules the desktop obeys: no embedded webview, the system browser only, PKCE `S256`, exact redirect matching. Our desktop never runs an OAuth client at all, so these rules bind only the browser step. | Verified. |
| **iroh 1.0.3 source** (`~/.cargo/registry`, and `@number0/iroh` 1.1.0) | Apache-2.0 OR MIT | The fact that decides the directory row: the N0 preset publishes each endpoint to `dns.iroh.link` every 5 minutes with a 30-second TTL (`pkarr.rs:127,143,145`), and `impl Display for PublicKey` is `HEXLOWER` (`iroh-base/src/key.rs:221`). So **an endpoint id alone is a dialable address** and the row needs no relay URL and no IP. | Verified in the crate source. The Node binding's string form is asserted to be hex by the api's regex and by `iroh-endpoint.cjs`; slice 1 prints one id to confirm. |
| **Syncthing global discovery v3** | MPL-2.0, documents only | One rule: take the identity from the connection, never from a field in the payload. Our `complete` already obeys it with the nonce signature. Our directory *read* does not — it is a bearer token — and that is listed as deferred, not copied now. | Verified from the specification. No code copied. |
| **Tailscale** | Proprietary, documents only | One idea, and we reject it: node key expiry with forced re-authentication. §11 drops `lastSeenAt` as telemetry, so a device stays listed until a person removes it. We state that instead of adding an expiry. | Verified from published documents. |
| **T3 Code** (`C:\Users\Bebob\AppData\Local\t3code-src`) | The owner's own tree; Clerk-specific and not reusable here | **No code.** Four hard-won failure cases only: (a) a signed-out browser sent straight to an authorize endpoint loses its parameters, so the browser must land on a page of your own origin first; (b) a ten-minute limit on an unfinished login; (c) a stored credential that cannot be read or refreshed must fall through to a fresh login, never dead-end; (d) one lock around read-refresh-store. | Verified by reading `CliTokenManager.ts` and `connectAuth.ts`. Adapted, not copied: our browser lands on our own approval page by construction, so (a) becomes "the sign-in button lives on the approval page and returns to it". |
| **Remix Icon** | Apache-2.0 | Every mark. The account mark is `user-3-fill`, already named as `PersonGlyph`. | Verified in `packages/ui/src/shell-icons.tsx:111`. |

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
`packages/platform/host/iroh-endpoint.cjs:58-77` runs one `main()` for both
modes: `iroh.presetN0(builder)`, `builder.alpns([ALPN, PAIR_ALPN])`,
`await builder.bind()` and `await endpoint.online()` all run **before** the
`if (workerData.mode === 'dial') return;` guard. A dial-only worker therefore
advertises `hearthscale/1` and `hearthscale-pair/1`, and under the N0 preset it
publishes a signed packet with its relay URL and its direct IP addresses to
`dns.iroh.link` every five minutes with a 30-second TTL. That is the same key
the directory row names, and the directory hands that id to every device on the
account.

**Slice 6 narrows the worker.** In `mode: 'dial'` the endpoint binds with an
empty ALPN list, advertises neither the platform ALPN nor the pairing ALPN, and
the `for (;;) acceptNext()` loop is unreachable. After that narrowing the
honest sentence is *the endpoint is bound to dial and accepts nothing* — not
"the listener stays unbound", which is what the code would make false. §2 rule
14 ("`hearthp` binds no iroh listener before… a written threat model for a
full-authority remote surface exists. That is a rule, not a schedule item.")
holds because nothing can be dialed *to*.

**The residual exposure is stated, not deferred.** Picking a remote engine
starts publishing this machine's addresses to n0's DNS, which engages §1
("Nothing leaves the machine unless the user made it so. No telemetry, ever.").
`AGENTS.md` forbids deferring a foundational seam behind a trigger, so this is
open question 9 and a dated §1 canon line, not a `SOMEDAY.md` entry.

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
the routes, in the pseudo code and in the §11 canon line — and it carries no
origin suffix, because the record inside it already answers that question.

§15 rule 3 says "A bootstrap credential becomes a revocable record on first
use; standing tokens rotate". **This token does not rotate, and the reason is
written into canon.** §11 fixes what it authorizes: "listing the account's
devices and unlinking itself". A stolen copy therefore reads a list of public
keys and can delete its own row — it grants nothing and reaches no
conversation, no file and no key. Rotation would add a write path to the api
and a lock around read-refresh-store for no gain.

### B. The server side, and its exact minimum

**B1. No new authentication vendor.** Better Auth, Google only, stays. The
§11 link flow stays as written and as built. It is stronger than RFC 8628 and
needs no provider feature.

**B2. `linkedDevice` gains one column: `kind: 'platform' | 'inference'`.** A
machine has two identities (§11); the row must say which one it is, or the
inference picker cannot filter. `POST /api/link/start` accepts `kind` and
rejects anything else. `GET /api/directory/devices` returns it.

**The migration clears the table, and `kind` has no default.** No row can be
carried forward and none needs to be. Every `linked_device` row that exists was
minted against `https://app.hearthscale.com` (`link.rs:14`), a host that no
longer resolves, so its device token names an origin that cannot answer and the
device must link again against the new one whatever the migration does. This
branch also cannot read the deployed database — `apps/api` deploys from `main`,
this branch never merges, and no verification here touches it — so any claim
about what those rows hold is a guess, and rule 3 forbids both migration code
for old records and an invented default hiding a missing input. The migration is
therefore `delete from linked_device;` followed by
`alter table linked_device add column kind text not null;`, with no default and
no backfill. Every device links again, which is one browser round trip on each
machine and the same act the person is about to perform anyway.

**B3. The account name rides the directory read.** `GET /api/directory/devices`
answers `{ account: { name }, devices: [...] }`, joining `user.name` on the
caller's `userId`. No new route, and **the name is never device state**: nothing
caches it, no local route answers it, and the linked card shows a name only
while the api answers. The one durable copy anywhere is the label on the
`account.linked` line in `authority.jsonl`, which §4.3 requires — that file is
history, not a store any surface reads back.

**B4. The approval page gains sign-in, and is rendered from `packages/ui`.** Its
signed-out branch shows one **Continue with Google** button. §2 rule 13 already
lists "the api-served approval page" as one of the four consumers that render
`packages/ui` outside Electron (`docs/PLATFORM.md:143-146`), so the hand-written
palette at `link.ts:215-237` goes.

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
- How `packages/ui/dist` reaches the deployed container is a deploy question,
  not a code question: the deploy carries no workspace build today (there is no
  `Dockerfile` at HEAD). It belongs to slice 7 and to open question 2.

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

**Two pages use that button, because a first-time visitor has no link id.** The
approval page is reachable only from a device that already has the client
installed, and `apps/api/src/routes/downloads.ts:21-22` answers 401 to a visitor
with no session — so without a second surface nobody can sign in to download the
client in the first place. The api therefore serves
`GET /api/signin?next=<path on this origin>`: the same renderer, the same one
button, the same script, with `callbackURL` set to `next`. `next` is accepted
only as a path on this origin, never as an absolute URL. The download page's own
copy and its button belong to whoever owns that page; this plan supplies the
destination it sends a signed-out visitor to.

**B5. Nothing else lands on the server.** No plan, no entitlement, no seat, no
usage counter, no `lastSeenAt`, no expiry, no per-account limit. Pricing and
legal are open (§14) and are not assumed here.

The complete server surface after this plan:

```
POST   /api/link/start     { endpointId, kind, name, codeChallenge } -> { linkId, nonce, expiresInSeconds }
GET    /api/link/:id       -> HTML: sign in with Google, or approve this device
POST   /api/link/:id/approve
POST   /api/link/complete  { linkId, codeVerifier, signature } -> { status: 'pending' | 'linked', deviceToken? }
GET    /api/signin?next=   -> HTML: sign in with Google, then return to `next`
GET    /api/directory/devices  (Bearer device token) -> { account: { name }, devices: [{ endpointId, kind, name, self }] }
DELETE /api/directory/device   (Bearer device token) -> 204
```

### C. The platform routes

The routes §6.3 reserves, plus the one the Cancel row needs, and no more:

| Route | Answer | Notes |
| --- | --- | --- |
| `GET /account` | `{ linked: boolean, linking: string \| null }` | Local state only: the keychain record, and the approval URL while a link is in flight. It answers no name (B3). It never calls the api, so an unlinked platform with no network answers instantly. |
| `POST /account/link` | 201 `{ linking: <approval url> }`, or 409 when already linked, or 503 `{ error: 'secret-store-unavailable' }` | Runs the flow below and returns the URL as soon as `start` answers, so the surface can open the browser. Polling continues in the background. **A second call while `linking` is not null answers the same URL and starts no second flow, so one link id is spent, not two** — the shape `hearthd` already uses (`server.rs:505-511`). It does not stop a second browser tab; that is the client's rule (D2). |
| `DELETE /account/link` | 204, or 409 when nothing is in flight | Cancel. Stops the poll loop, clears `linking`, and mints nothing. The link id at the api is left to expire on its own ten-minute clock; there is no cancel route on the api and none is added, because an unapproved id grants nothing. |
| `POST /account/unlink` | `{ unlinked: true }`, or 502 `{ error }` | `DELETE /api/directory/device` against `record.api`, **then** delete the keychain record. On a network failure the record is **kept** and the route answers the failure, because a device can only revoke itself (§11) — throwing the token away would strand the row on the account with nothing left that could ever remove it. The card offers the action again. |
| `GET /account/directory` | 200 `{ account: { name }, devices: [...] }`, 401 with no body, or 503 | One shape per status, so the contract type stays a single shape. 401 means the row was revoked elsewhere: the platform deletes the record and answers 401 with no body, and the client re-reads `GET /account`, which already carries `linked`. 503 means the api did not answer and the card says the list is not available (section F). |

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
(`docs/PLATFORM.md:1808`), and `directory.ts:50-58` implements exactly that.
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

**D1. The profile mark in the title bar opens the account menu.** It is the
exact place the ask names, and it makes an inert control real. The menu uses
the shell's existing anchored-menu vocabulary — `MenuSurface` with an anchor
from `anchorFrom(key, e)`, both already imported and used a dozen times in
`apps/desktop/src/renderer/src/shell/Shell.tsx:28,39,388,1142+` — so the menu
anchor state lives in `Shell.tsx` and that file is part of the slice. Its
states are §11's card:

| State | What the menu shows |
| --- | --- |
| Unlinked | One row: **Sign in and link**. Under it, one `HelpTip`-length line of fact and nothing more: "Linking makes this computer visible to your other computers. Everything here works without an account." |
| Linking | "Waiting for approval in your browser…", a row that re-opens the approval URL, and **Cancel** (`DELETE /account/link`). |
| Linked | The account name, then **Your computers** — one row per device with its name and its kind — then **Unlink**. The list is read-only: a row is not a control, because a device can only unlink itself. |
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
(`{ account: { name }, devices: AccountDevice[] }`), `AccountDevice`
(`{ endpointId, kind, name, self }`) and, in slice 6, `EngineChoice`. The
renderer types nothing locally.

**D4. Device names are rendered as plain text.** A name reaches the directory
from another machine. It is data, not markup (§4.4's rule for untrusted text).

### E. `hearthp` and `hearthd` find each other

**E1. On one machine, nothing changes and the account is not involved.**
§1's offline guarantee is explicit: same-machine discovery uses the well-known
local port, never the directory. `hearthp` reaches `hearthd` at
`127.0.0.1:7283`, signed in or not.

**E2. Across machines, the directory removes the addresses, and only the
addresses.** The account's inference computers are offered; the person clicks
one; `hearthd` on that machine shows its own consent dialog once and writes a
standing grant. §10 says the choice is a click, and §11 says possession of the
listing grants nothing.

**Say the true count.** The ask says "once authed hearthd and hearthp auto
discover each other". The path this plan designs is **four human acts**, not
one:

1. Sign in and link `hearthp`, in a browser on the desktop machine.
2. Sign in and link `hearthd`, in a browser on the engine machine (or from its
   terminal, E6).
3. Pick the computer on the Providers page.
4. Approve `hearthd`'s consent dialog, at the engine machine.

What the account removes is the endpoint id, the relay URL and the IP
addresses — the "iroh ip and so on" the ask names. Neither the link nor the
consent goes away, and neither should: §2 rule 3 makes pairing the only act
that creates authority, and §15 rule 22 says "A compromise is never marketed as
the design." The same sentence goes into the "profile mark owns the account"
decision so the canon text does not claim automatic discovery either.

**E3. The engine choice is one new pair of routes and one reshaped file.**

```
GET /inference/engine -> { engine: { endpointId, name } | null,
                           localEndpointId: string,
                           status: 'ok' | 'dialing' | 'refused' | 'unreachable',
                           providerId }
PUT /inference/engine    { endpointId, name } | null      // null returns to this computer
```

**`localEndpointId` is read from `http://127.0.0.1:7283/control/endpoint`, the
fixed loopback daemon, and never through the plane.** `GET /control/endpoint` is
on `hearthd`'s shared contract router (`server.rs:26`), so it is served over iroh
as well as over loopback, and after E4 the relay reads the provider's base URL
per request. A read through the plane with a remote engine attached would
therefore answer the *remote* machine's id, the picker would fold the remote row
into "This computer", and the real local engine would appear as a separate row —
the exact confusion the fold exists to prevent. `LOOPBACK_PORT` is the contract
constant 7283 (`packages/contract/src/index.ts:13`) and no plan moves it, so the
platform reads that id there once at boot and holds it — presenting plan 01's
`hearthd` bearer token, like every other loopback call it makes.

**`/inference/:what` is replaced by two explicit routes** —
`/inference/health` and `/inference/models` — so `/inference/engine` is
unambiguous whatever the registration order. The three-entry map at
`server.ts:305-309` and its "no such inference route" 404 go with it; a wildcard
that answers 404 for every name it does not know is not a route, it is a guard
against a shape nobody needs. **`/inference/usage` is not re-registered:** it
relays to `/control/usage`, which `hearthd`'s router does not serve
(`server.rs:18-33`), so it has always answered `hearthd`'s 404. Plan 01 deletes
it and strikes it from §6.3 (plan 01, line 694 and its §6.3 amendment), plan 01's
slice 4 lands before this plan's slice 6, and writing it back as one of the
explicit routes would restore dead code. A usage read, if one is ever wanted,
belongs to the plan that owns `hearthd`'s routes.

`<data>/inference.json` becomes `{ engine: { endpointId, name } }`. The
`relayUrl`, `directAddresses` and `alpn` fields are **deleted, not migrated**:
an endpoint id alone is dialable (see the iroh constants above), and the ALPN
is `hearthd`'s own constant, never an input. Absence of the file means the
engine is this computer's, which is the decided design, not an invented
default. `name` is stored because it is what the user was shown, in the same
spirit as a grant's `label`; it must survive an unlink.

**The pick returns at once, and every outcome has its own words.** `hearthd`
holds a consent knock for up to 120 seconds before it refuses
(`iroh_srv.rs:77-137`), so a `PUT` that dialed in line would hang for two
minutes on the first pick. Instead `PUT` writes the record, answers 202
immediately with `status: 'dialing'`, and the dial runs behind it. `GET` then
reports the state, and each one is worded on its own:

| `status` | What the page says |
| --- | --- |
| `dialing` | "Waiting for <name> to approve this computer." |
| `ok` | The machine name, and nothing else. |
| `refused` | "<name> has not approved this computer. Approve it there and pick again." |
| `unreachable` | "<name> did not answer. It may be off, or not on a network this computer can reach." |

`refused` says "has not approved", not "declined", because `hearthd` closes with
the same reason whether the person declined or nobody was at the machine
(`ask_consent` returns false on a decline and on its 120-second timeout alike,
`iroh_srv.rs:112-137`). Naming a decline the platform cannot distinguish would be
a guess presented as a fact.

**A completed dial is not an approved dial, so the status comes from a probe.**
`hearthd` completes the QUIC handshake first and asks for consent afterwards,
closing the connection with code 1 and the reason `no grant` when the person
declines or does not answer within 120 seconds (`iroh_srv.rs:69-86,112-137`). On
the platform side `IrohDialer` resolves `ready` the moment the worker posts
`dialed` (`packages/platform/src/iroh.ts:249-252`), and the worker posts it as
soon as `endpoint.connect()` returns (`host/iroh-endpoint.cjs:101-103`). Taking
`listen()` as success would therefore report a declined engine as fine, and the
first turn would fail with a stream error — the case this design exists to
remove. So the background work behind `PUT` does one more step:

```
listen()                            -> the loopback proxy address
POST {proxy}/hello { contractVersion }
  an answer                          -> status = 'ok'
  closed with reason 'no grant'      -> status = 'refused'
  connect failed, or the connection
    died with any other reason       -> status = 'unreachable'
```

`POST /hello` is on the contract router `hearthd` serves over iroh
(`server.rs:19`), so the probe is the handshake the platform already speaks and
adds no route anywhere. For the platform to tell `refused` from `unreachable`
the worker must carry the close reason: `host/iroh-endpoint.cjs`'s `dial-failed`
message and its stream errors gain the peer's close code and reason, and that
file is listed as changed in slice 6 for this reason as well as for its ALPN
narrowing.

**A chosen engine that cannot be dialed stays chosen.** The `try { … } catch
{ }` at `boot.ts:159-188`, whose comment reads "No remote-engine config; the
loopback engine is used", is deleted: it turns a failed dial into a silent
switch to this computer, which is rule 3's "fallback branch keeping an old
design alive" and makes §5.2's per-turn disclosure a lie. After this plan, only
a genuinely absent `inference.json` means this computer's engine. A present
record that will not dial leaves `status: 'unreachable'` and a turn fails with
the named error.

**A switch during a running turn is refused.** `PUT /inference/engine` answers
409 while any session has a turn in flight, because `attach()` clears the
resolved model set and the two machines need not carry the same model ids.
Nothing is queued and nothing is migrated; the person presses again when the
turn ends.

**Returning to This computer closes the dialer.** `PUT` with `null` deletes the
engine record, attaches the loopback provider, and closes the `IrohDialer` and
its worker. The endpoint unbinds, so the machine stops publishing to
`dns.iroh.link` — which is what makes the §1 canon line below true in both
directions.

**E4. `InferencePlane` becomes swappable, and every capture of the provider
goes.** `attach(provider, providerId)` replaces the provider, clears the
resolved model set and re-probes; `provider` becomes a getter so that no caller
can hold a stale one. There are two captures at HEAD and **both** are replaced
by a read through the plane:

- `packages/platform/src/server.ts:286` — `const engine =
  options.inference.provider.baseUrl;` is read once at server construction, and
  the `relay()` closure at `287-299` serves `/inference/*`, `GET /v1/models`
  and `POST /v1/chat/completions` from it. The relay must read the base URL
  **per request**, or a swapped engine leaves the model list and the
  OpenAI-compatible endpoint disagreeing with the running provider.
- `packages/platform/src/apps.ts:1014` — the app supervisor captures the
  provider into the `create_image` core tool.

`providerId` becomes the resolved id, in the vocabulary plan 01 fixes for every
provider: `hearthd:device` for this computer's engine and
`hearthd:remote/<endpointId8>` for another computer's (plan 01, line 502-505).
§5.2's per-turn disclosure is then true. This plan mints no id spelling of its
own; plan 01 owns `inference.ts` and the id table.

**The client half moves too.** `Shell.tsx:323` fetches
`http://127.0.0.1:${LOOPBACK_PORT}/control/bundle` on the local daemon
directly, so the chat header's model chip would name this computer's bundle
while the turn ran elsewhere. It reads the platform relay instead
(`GET /inference/models`), on the one authenticated boundary the renderer
already uses, so a single engine change moves every surface at once.

**E5. The picker lives on the Providers page**, which today is read-only. It
gains exactly one control — which computer runs inference — listing **This
computer** and the account's `kind: 'inference'` rows. **The local row folds
from `GET /inference/engine`**, which answers `localEndpointId` (E3): a
directory row whose endpoint id matches it is shown as "This computer" rather
than twice. The client makes no second call to the loopback daemon and needs no
knowledge of `LOOPBACK_PORT` — the platform already owns that connection
through its relay, and a second client-to-daemon call would be a second auth
story on the same page. This is not a model picker: §1's "they do not pick
models" is untouched, and no model, quantization or context size is exposed.

**The fold is a picker rule, and the route stays honest.**
`PUT /inference/engine` accepts this machine's own endpoint id like any other
and dials it over iroh; only the list the person reads collapses the two into one
row. That is why the route needs no special case, and why slice 6 can be
verified on one machine by calling `PUT` by hand with the local `hearthd`'s id.

**E6. `hearthd` keeps its own linking client and links itself as
`kind: 'inference'`.** §11 says the client "moves from `hearthd/link.rs` into
`hearthp`", and that sentence cannot hold: the device token is bound to the key
that signed for it, and a GPU box that runs only the server app has no
`hearthp` to link on its behalf. `link.rs` already works and was verified
against a local api. The changes there are two lines: send `kind: 'inference'`,
and read the api base from `HEARTHSCALE_API` over one constant that slice 7
sets. **`StoredToken.apiBase` stays**, because A4 makes its shape the rule for
both programs: `hearthd` already presents its token to `stored.api_base` rather
than to the current environment (`link.rs:128,142`), which is exactly the
behaviour `hearthp` copies.

**Its token stays in a file beside `device.key`, and the reason is the key, not
the keychain.** The earlier reason — that the inference daemon has no keychain
dependency — is not true after plan 01: its slice 3 mints a bearer token for
`hearthd`'s own planes "into the OS keychain (`hearthscale` /
`inference-token`)" (plan 01, lines 495-497), and this plan names that slice as
landing before its slice 4. The true reason is simpler and survives that: the
identity the token is bound to is `device.key`, 32 raw bytes in the inference
data root (`paths.rs:33-35`), and a credential and the key it is bound to belong
in one place, with one backup story and one deletion story. Two secrets in two
stores would be two answers to "is this machine linked". A box with no Secret
Service is a real case for `hearthd` too, and `SOMEDAY.md` already carries it as
one entry covering `device.key` and the device token together.

**The headless box gets the CLI verbs that make that reason true.** `hearthd`'s
CLI is `run, id, grant, revoke, grants, hello, chat` (`main.rs:53-93`) — there
is no `link`, `link()` calls `open::that` on the approval URL (`link.rs:82`),
which does nothing without a browser, and the only linking surface named
anywhere is the Tauri dashboard, which a headless box does not run. So `hearthd
account`, `hearthd link` and `hearthd unlink` land beside them, the mirror of
C2's three platform verbs: `link` prints the approval URL, polls, and reports;
`open::that` becomes best-effort beside the printed URL, not the only path. A
person opens the printed URL in a browser on any machine.

**E7. What is deleted in this plan.**

- `inference.json`'s `remote` shape, with `relayUrl`, `directAddresses` and
  `alpn`. Replaced by `engine`.
- `DIAL_ALPN`'s fallback in `packages/platform/host/iroh-endpoint.cjs:44`. The
  ALPN becomes a required input of `IrohDialer`; a missing one is an error, not
  a guess.
- **The accept surface of a dial-mode worker.** In `mode: 'dial'` the builder
  takes an empty ALPN list, so `hearthscale/1` and `hearthscale-pair/1` are
  never advertised, and the `for (;;) acceptNext()` loop after the guard is
  unreachable from that mode. What remains bound is a dialer.
- **The silent loopback fallback** at `boot.ts:159-188` — the `catch { }` whose
  comment reads "No remote-engine config; the loopback engine is used". A
  missing file and a failed dial stop being the same thing.
- The single-request read of `options.inference.provider.baseUrl` at
  `server.ts:286`, and the `/inference/:what` map and its 404 at `305-309`.
- `IrohDialer`'s baked-in failure sentence (`iroh.ts:260`). The dialer throws a
  named error and each caller words its own card, because the platform's
  "pair again" text is wrong for an engine.
- `InferencePlane.providerId` as a constant.
- **Every `linked_device` row**, in the same migration that adds `kind` (B2).
  Each one names an origin that no longer resolves, so nothing is carried
  forward and `kind` needs no default.
- `Shell.tsx:323`'s direct loopback fetch of `/control/bundle`.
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
  with one extra row until the whole account is deleted. Open question 8 carries
  it, because the alternative widens the device token.
- **Unlink does not change the engine.** The account never authorised that
  connection — `hearthd`'s standing grant did — so removing the account must
  not silently move where inference runs. The Providers page keeps showing the
  chosen computer by the name recorded at pick time. Revoking the connection is
  done where it was granted: on the inference machine.
- **Unlink does not touch pairings, grants, sessions or connectors.** Nothing
  local depends on an account.
- **A 401 on the directory read means the row was revoked elsewhere.** The
  platform forgets the token and returns to unlinked. That is T3 Code's rule
  (c): a credential that cannot be used falls through to a fresh login and
  never dead-ends.

### G. Interfaces with the other plans

**This plan assumes:**

- The **api origin exists and is deployed** from a branch that carries these
  changes. Today `apps/api` deploys from `main` and this branch never merges.
  Verification runs against a local api and a local Postgres; the live deploy
  is the launch step and is Simon's decision (open question 2).
- The **landing plan** removes the dead `app.hearthscale.com` links and the
  download page's signed-out branch. This plan supplies the sign-in destination
  those links need.
- The **distribution plan (10)** proves the packaged installer carries
  `@number0/iroh` and its N-API binary. **The wiring itself is slice 6's**, not
  plan 10's, because slice 6 cannot be verified without it: today
  `apps/desktop/package.json` has no `@number0/iroh`,
  `electron.vite.config.ts:19` externalizes only `@napi-rs/keyring` and
  `@anthropic-ai/sandbox-runtime`, and `main/index.ts:73` passes no
  `irohWorkerPath`, so `IrohDialer`'s default resolves the worker out of the
  bundled main and `createRequire`s a package that is not there.
- The **inference plan (01)** owns `hearthd`'s two planes in full: its slice 3
  replaces `CorsLayer::permissive()` with an allowlist of the dashboard's own
  origin **and** puts a bearer token from the keychain on every route. **This
  plan builds no part of that lock** — a plan that refused any request carrying
  an `Origin` would refuse the dashboard itself, which is the surface slice 4
  verifies through (`daemon.rs:28-34`; `App.tsx:17,64,70`). Plan 01's slice 3
  lands before this plan's slice 4.
- The **inference plan (01)** also owns `packages/platform/src/inference.ts`,
  which it rewrites around a catalog subscription, the Compute page, and a real
  per-turn provider id; and it deletes `/control/bundle`, which is why E4 moves
  the chat header onto the platform relay. Slice 6 adds `attach()` and the
  engine record **on top of** that rewrite — it does not compete with it.
- The **cloud-subscriptions plan (02)** adds a Subscriptions row with a Sign
  out control to the same settings page and proposes it becomes read-write.
  Three plans write one page (see open question 5), and the page's final name —
  `Providers` or plan 01's `Compute` — is decided there, not here.

**This plan provides:**

- A linked account and a device directory, which unblocks the **account-wide
  memory app** (§13 records it as blocked on accounts).
- **Two sign-in surfaces on the api origin, and no more.** The approval page
  (`GET /api/link/:id`), reachable only from a device that already has the
  client, and `GET /api/signin?next=` for a signed-out visitor (B4). The
  **download gate** needs the second one, because
  `apps/api/src/routes/downloads.ts:21-22` answers 401 to a visitor with no
  session and a first-time visitor holds no link id. This plan supplies the
  destination; the download page's own button and copy belong to whoever owns
  that page. There is no separate account site, and the deleted web app is not
  replaced.
- The "your computers" listing that a later **pair-by-ticket** flow uses to
  offer a device instead of a hand-copied ticket (§4.2).
- A resolved `providerId`, which the **per-turn disclosure** in the chat header
  needs to stop lying when an engine is remote.
- The one hosted per-account record, which is where a paid plan would attach if
  one is ever decided. Nothing is built for it.

---

## Build order

**Slice 1 — Confirm the key math and the bare-id dial. [agent]**
*Goal:* prove the two facts the whole design rests on before anything is
written.
*What changes:* nothing in the repository. Two checks at the console: (a) print
one endpoint id from `@number0/iroh` and confirm it is 64 lowercase hex
characters and that `node:crypto` derives the same id from the same 32-byte
secret; (b) dial a running `hearthd` from Node by endpoint id alone, with no
relay URL and no direct addresses, on ALPN `hearthscale/contract/0`.
*Verified:* the printed id matches the derived id character for character, and
the dial reaches `hearthd`'s `/hello`. If (b) fails, the directory row must
carry a relay URL and the design changes here, before any code.

**Slice 2a — The database column and the directory response. [agent]**
*Goal:* the server half's data is complete, with no browser in the loop.
*What changes:* `packages/db/src/schema.ts` (`kind` on `linkedDevice`) and a
Drizzle migration that clears `linked_device` and then adds
`kind text not null` with no default and no backfill (B2);
`apps/api/src/routes/link.ts` (accept, validate and store `kind` on `start`);
`apps/api/src/routes/directory.ts` (`kind` in each row, `account: { name }`
joined from `user.name`).
*The prerequisites are environment, not Simon.* `hasAuth()` is all-or-nothing
(`config.ts:70-74`), and `resolveUserId` answers null without it, so the api
needs `DATABASE_URL`, a `BETTER_AUTH_SECRET` of at least 32 characters, and
`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` set to any non-empty placeholder —
no Google round trip happens in this slice.
*Verified:* run the api and Postgres locally; seed the approving session with
`pnpm dev:session` in `apps/api`, which writes the same `user` and `session`
rows Better Auth writes after a real OAuth round trip and prints the signed
cookie (`apps/api/scripts/dev-session.mjs`; it refuses any non-local database).
Then `POST /api/link/start` by hand with a real endpoint id, approve with that
cookie, complete the link with a real signature from slice 1's key, and read
the device back from `GET /api/directory/devices` with `kind` and the account
name present. Nothing is bypassed: the api still verifies the cookie through
Better Auth.

**Slice 2b — The approval page and the sign-in page. [needs Simon: questions 4
and 10]**
*Goal:* a person signs in with Google and approves, on pages rendered from
`packages/ui`.
*What changes:* `apps/api/package.json` gains `@hearthscale/ui`, `react` and
`react-dom`; `apps/api/src/app.ts` gains one static mount — resolve
`@hearthscale/ui/ui.css`, serve the folder it sits in, ahead of the SPA
fallback, so `ui.css` and its `fonts/` keep their relative link (B4);
`apps/api/src/routes/link.ts`'s `page()` (`215-237`) becomes a
`renderToStaticMarkup` of `ThemeRoot`, `Card`, `Mark`, `PageTitle` and `Button`
from `@hearthscale/ui`, its signed-out branch becomes the Continue-with-Google
button with the small inline script of B4 and `callbackURL` back to
`/api/link/{id}`, and the hand-written palette is deleted; a new
`GET /api/signin?next=` in the same file's router renders the same page with
`callbackURL` set to `next`, accepted only as a path on this origin.
*Needs Simon, before a single line:*
- A Google OAuth client, with `http://localhost:3001/api/auth/callback/google`
  registered as a redirect URI in the Google Cloud console for local
  verification. Only Simon can make that change.
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, a `BETTER_AUTH_SECRET` of at
  least 32 characters and `DATABASE_URL` in the environment: `hasAuth()`
  (`config.ts:73-74`) fails soft otherwise and the page has no sign-in at all.
- `PUBLIC_URL` set to the api's own local origin. It defaults to
  `http://localhost:5173` while the api serves 3001, so Better Auth would build
  a callback to an origin that does not serve `/api/link/:id`. `trustedOrigins`
  is derived from `PUBLIC_URL` and `SITE_DOMAIN` (`config.ts:59-62`).
- The page's visual pass is taste, and §14 keeps the design pass blocked on a
  human. Question 4 decides the button set.
*Verified on Simon's machine:* open the approval URL from slice 2a in the real
browser, sign in with a real Google account, return to the page already signed
in, approve, and see the device complete. Then, signed out again, open
`/api/signin?next=/download` and confirm the same button returns to `/download`
with a session. Read the page in both colour schemes and confirm the button, the
card and the mark look like `packages/ui`, not like plain HTML.

**Slice 3 — The platform's account routes and the CLI. [agent]**
*Goal:* `hearthp` can link, list, cancel and unlink, with no client involved.
*What changes:* a new `packages/platform/src/account.ts` (the link client of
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
`HEARTHSCALE_API` and verified against a local api. The constant appears once,
in slice 7, after question 1 is answered — guessing one here would be rule 3's
"invented default hiding a missing input", and would be redone in slice 7.
*Verified:* run `hearthscale account link` against the local api, approve in the
browser, see `linked`, read `hearthscale account` and the directory listing,
then `hearthscale account unlink` and confirm the row is gone from the api and
the keychain item is gone from Credential Manager. Run `link` again and cancel
it, and confirm the poll stops. Pull the network during a directory read and
confirm the linked-and-unreachable answer. Confirm `authority.jsonl` has both
lines and that `account.linked` carries the account name as its label.
*Deferred verification, with its trigger:* the `secret-store-unavailable` answer
needs a machine whose keychain refuses a write. Simon's machine cannot show it.
**Trigger: a Linux box with no Secret Service daemon** — the same box the
`SOMEDAY.md` keychain entry waits for.

**Slice 4 — `hearthd` links as an inference device. [needs Simon: question 6]**
*Goal:* a GPU box, or this machine's engine, appears in the directory.
*Depends on:* plan 01's slice 3, which locks `hearthd`'s local plane with a
bearer token and an origin allowlist. **This slice builds no part of that
lock**: a router that refused every request carrying an `Origin` would refuse
the Tauri dashboard, which is the only surface this slice verifies through
(`daemon.rs:28-34`; `App.tsx:17,64,70`).
*What changes:* `apps/inference/hearthd/src/link.rs` (send `kind: 'inference'`;
the api base comes from `HEARTHSCALE_API` over a constant that slice 7 sets;
`StoredToken` keeps `api_base`, which is the shape A4 makes the rule for both
programs); `apps/inference/hearthd/src/main.rs` (the
`account`, `link` and `unlink` verbs, printing the approval URL);
`apps/inference/shell/ui/src/App.tsx:486` (the false sentence is replaced).
*Needs Simon:* question 6 decides whether `hearthd` keeps its own linking
client at all. §11 today says the client "moves into `hearthp`", so this slice
amends canon and cannot start on an agent's judgement.
*Verified:* press "Sign in & link" in the server app's dashboard, approve in
the browser, then confirm the row appears with `kind: 'inference'` in
`hearthscale account` on the platform side. Then the headless path: from a
terminal with no dashboard running, `hearthd link`, open the printed URL in a
browser, approve, and see the same row.

**Slice 5 — The profile mark and the account menu. [needs Simon: questions 3,
10 and 11]**
*Goal:* the ask, end to end, through the real UI.
*What changes:* `apps/desktop/src/renderer/src/shell/TitleBar.tsx` (the Profile
button gets its `onClick` and an `active` state);
`apps/desktop/src/renderer/src/shell/Shell.tsx` (the menu's anchor state and
its `MenuSurface`, in the vocabulary already used there); a new account menu
component built from `packages/ui`; five calls added to
`apps/desktop/src/renderer/src/api.ts`, typed from `@hearthscale/contract`. No
new icon is drawn: `PersonGlyph` already names `user-3-fill`.
*Needs Simon:* question 3 decides menu or settings page; question 10 decides
whether onboarding offers this at all; question 11 decides whether the menu
also links the local engine.
*Verified:* press the profile mark on a clean profile, press "Sign in and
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

**Slice 6 — The engine choice. [needs Simon: questions 5 and 9]**
*Goal:* pick which of your computers runs inference, with no address typed
anywhere.
*Depends on:* plan 01's `inference.ts` rewrite, which this slice grows on top
of rather than competing with.
*What changes:*
- `packages/platform/src/server.ts` — `GET`/`PUT /inference/engine`;
  `/inference/:what` and its 404 map replaced by `/inference/health` and
  `/inference/models` only, `/inference/usage` going with plan 01's strike from
  §6.3; the captured `engine` base URL at `:286` read per request instead; the
  `PUT` probe of E3 (`POST /hello` through the proxy) that sets `status`.
- `packages/platform/src/boot.ts` — `inference.json` reshaped to
  `{ engine: { endpointId, name } }`, and the `catch { }` at `159-188` deleted
  so a failed dial is not a silent switch to this computer.
- `packages/platform/src/inference.ts` — `attach()`, the `provider` getter and
  a resolved `providerId`.
- `packages/platform/src/apps.ts:1014` — the captured provider replaced by a
  read through the plane.
- `packages/platform/src/iroh.ts` and `packages/platform/host/iroh-endpoint.cjs`
  — the `DIAL_ALPN` fallback and the baked-in failure sentence deleted; the
  dial-mode builder given an empty ALPN list so it advertises nothing; and the
  peer's close code and reason carried on `dial-failed` and on stream errors, so
  the platform can tell `refused` from `unreachable` (E3).
- `packages/platform/src/boot.ts` — `localEndpointId` read once at boot from
  `http://127.0.0.1:7283/control/endpoint`, never through the plane (E3).
- `packages/contract/src/platform.ts` — `EngineChoice`.
- `apps/desktop/package.json` (`@number0/iroh`),
  `apps/desktop/electron.vite.config.ts` (the rollup external),
  `apps/desktop/src/main/index.ts` (`irohWorkerPath` from
  `@hearthscale/platform/host/iroh-endpoint.cjs?asset`) — without these the
  desktop cannot dial at all, and this slice cannot be verified through the
  real UI. This closes item 3 of `hs-verify/slice6/DEFERRED.md`.
- `apps/desktop/src/renderer/src/shell/Shell.tsx:323` — the chat header's model
  read moves onto the platform relay.
- The Providers page gains the one control.
*Needs Simon:* question 5 (the page stops being read-only, against plan 01's
rename and plan 02's read-write proposal); question 9 (what picking a remote
engine publishes to `dns.iroh.link`).
*Verified, with no development-only code anywhere.* The fold is a picker rule,
not a route rule (E5), so the iroh path is driven by calling the shipped route by
hand: `PUT /inference/engine { endpointId: <this machine's hearthd id>, name:
<this machine's name> }`, read from `GET /control/endpoint` on loopback. Watch
`hearthd`'s consent dialog appear, approve it, then run a turn and read the
resolved provider id in the composer and in the `assistant` entry. Decline the
consent once and confirm the `refused` wording; stop `hearthd` and confirm the
`unreachable` wording, and that the turn fails with the named error rather than
quietly running here. Then drive every visible outcome through the real UI: open
the Providers page and confirm the local machine shows as **This computer** with
the remote engine attached — one row, not two, and not the remote machine's name
— press **This computer**, and run another turn. **No environment override
ships.** A variable that no product surface writes or reads is a branch nothing
calls, and a development-only path that is meant to be deleted later is exactly
the stopgap `AGENTS.md` refuses.
*Still deferred:* NAT traversal and relay behaviour, which one machine cannot
exercise (`hs-verify/slice6/DEFERRED.md`).

**Slice 7 — The live origin. [blocked: the domain decision, the Google OAuth
client and its verified consent screen, the privacy and terms URLs, and a
deploy path for `apps/api` that carries `packages/ui/dist`]**
*Goal:* the flow runs against the deployed api, from an installed build.
*What changes:* the api base constant in `hearthp` and in `link.rs` — the only
place either one appears; the Better Auth `baseURL` and the Google redirect
URI; the deploy that carries `packages/ui/dist` to the api container.
*Blocked on Google, not only on us:* a published external consent screen needs
a verified brand plus a privacy policy URL and a terms URL. Without
verification the flow is capped and shows a warning screen to every new user.
Those two URLs are legal, which §14 keeps open and this plan must not invent
(question 12).
*The release script needs no new line:* `docs/PLATFORM.md:2158-2161` already
carries "link this computer to an account → the approval page, then the device
listed in `GET /account/directory`; unlink → gone from both".
*Verified:* the whole of slice 5 again, against the live origin, on a scratch
profile (§15 rule 16).

---

## Open questions for Simon

1. **Which origin hosts the api and the approval page?** §14 keeps the domain
   "blocked on a human" and `link.rs` still points at the deleted
   `app.hearthscale.com`. *Recommended default:* `https://hearthscale.com`, the
   apex the api and the site already share; `app.` and `admin.` stay deleted.
   *If otherwise:* the one constant in slice 7 changes, and the Google OAuth
   redirect URI must be re-registered in the Google Cloud console
   (`https://<origin>/api/auth/callback/google`), which is a change only Simon
   can make. **Blocks: slice 7.** Slices 3 and 4 land no origin constant at
   all, so nothing before slice 7 waits on this.

2. **How does `apps/api` reach a deployed state, given this branch never
   merges — and how does `packages/ui/dist` reach the container?**
   *Recommended default:* verify everything against a local api and a local
   Postgres now, and at launch deploy the api **from this branch** to the same
   container, with the workspace `packages/ui` build carried in the image
   (there is no `Dockerfile` at HEAD). *If otherwise:* the api and
   `packages/db` changes must be cherry-picked onto `main`, which splits the
   product across two histories. **Blocks: slice 7.**

3. **Is the account a menu under the profile mark, or a page in settings?**
   *Recommended default:* a menu under the mark. It is where the ask puts it,
   it is one click, and it gives the inert control a destination.
   *If otherwise:* a settings page needs a new `UiIconName` role, a
   `.design-sync/config.json` entry, a `CLASSES.md` row and a nav slot, and
   D1's named sections gain a member. **Blocks: slice 5.**

4. **Google only, as built, or Google plus Apple plus email?** *Recommended
   default:* Google only. It is deployed, canon names it, and it is one
   provider to keep correct. *If otherwise:* each provider is another client
   registration, another set of redirect URIs and another consent screen, and
   the approval page grows a provider list. **Blocks: slice 2b.**

5. **Which plan owns the settings page that names the engine, and does it stop
   being read-only?** Three plans write it. `DESKTOP.md` slice 2 says "The
   `Providers` page stays read-only"; plan 01 renames it **Compute** and keeps
   it read-only; plan 02 proposes the decision **"the Providers page is
   read-write"** for providers, keys and role defaults; this plan adds one
   control to it. (Named by title, not by number: `DESKTOP.md` ends at D18 and
   several plans each mint a D19.) *Recommended default:* plan 01's
   rename stands, plan 02 owns the page's read-write shape, and this plan
   contributes exactly one row to it — which computer runs inference — landing
   after both. No model, quantization or context control ever comes from this
   plan. *If otherwise:* the engine choice moves into the account menu, which
   mixes discovery with a runtime setting. **Blocks: slice 6.**

6. **Does `hearthd` keep its own linking client?** §11 says the client "moves
   into `hearthp`". *Recommended default:* it keeps it, because a device token
   is bound to the key that signed for it and a GPU box has no `hearthp`; §11's
   sentence is amended. *If otherwise:* a machine that runs only the server app
   can never appear in the directory, and the ask's cross-machine half cannot
   work. **Blocks: slice 4.**

7. **Free iroh relays, Pro relays at $19/month, or self-hosted relays?** n0
   states in writing that the public relays are for development and testing.
   A relay problem looks to a user like "the platform is not reachable".
   *Recommended default:* the free public relays for launch, with the decision
   revisited the first time a real remote engine is slow or refused. *If
   otherwise:* Pro adds a project API secret to carry into both daemons;
   self-hosting adds a host, a DNS name and an uptime duty. **Blocks: nothing
   in this plan** — the free relays are what the N0 preset already uses.

8. **Does a linked device ever expire, and what removes a row whose machine
   cannot?** §11 drops `lastSeenAt` as telemetry, so a row stays until a person
   removes it, and a person can only remove it from the machine it names. **The
   case that makes this a real question:** the row is named by the endpoint id
   derived from the keychain item `iroh-secret` (or from `device.key` on the
   inference side), so a reinstall onto a fresh data root, a wiped keychain or a
   lost `device.key` **orphans that row for good** — nothing anywhere can ever
   remove it, and the default below makes that permanent. *Recommended default:*
   accept it for launch. No expiry, no pruning from another computer; one row
   per lost identity is a list a person can read past, and the alternative
   widens the only credential the product hands out. *If otherwise:* one route
   on the api — `DELETE /api/directory/device/:endpointId` for a row on the
   caller's own account — which amends §11's "unlinking itself" and is a canon
   change this plan would then have to state. An expiry column plus a re-link
   prompt would land in the api and in both daemons. **Blocks: nothing in this
   plan** — the default is what §11 and `directory.ts` already do.

9. **Does launch accept n0's default DNS publication, or narrow it now?** Once
   the platform dials an engine, the N0 preset publishes a signed packet with
   this machine's relay URL and its direct IP addresses to `dns.iroh.link`
   every five minutes with a 30-second TTL, resolvable by anyone holding the
   endpoint id — and the directory hands that id to every device on the
   account. §1 says "Nothing leaves the machine unless the user made it so. No
   telemetry, ever." *Recommended default:* accept it for launch, because
   picking a remote engine **is** the user act that starts it and the platform
   publishes nothing until then; state it in §1 and say it in the Providers
   control's one line of fact. *If otherwise:* the Minimal preset with the
   addresses carried in the directory row, which puts us back in the addressing
   business the ask removes, or a self-hosted `iroh-dns-server`. **Blocks:
   slice 6.**

10. **Does onboarding offer "Sign in and link", or is it settings only?** §3.5
    lists the first-run steps and §1 makes linking optional, so the default
    must not look required. *Recommended default:* settings only — onboarding
    never asks for an account, and the profile mark is the whole surface. *If
    otherwise:* onboarding gains a step that must be skippable without a
    penalty, and the skip must not read as a warning. **Blocks: slices 2b and
    5.**

11. **On one machine with both daemons, who links the engine?** Simon's own
    machine runs `hearthp` and `hearthd`, which are two rows and two separate
    browser sign-ins. *Recommended default:* the desktop links the platform
    only; the engine links from its own dashboard or its own CLI. It keeps one
    program to one identity, which is what a device token already is. *If
    otherwise:* the account menu gains a second control that calls `hearthd`'s
    `/local/link`, which makes the desktop a client of two servers with two
    auth stories on one card. **Blocks: slice 5.**

12. **What are the privacy policy and terms URLs?** Google's external consent
    screen needs both before it is verified, and an unverified screen caps the
    flow and warns every new user. *Recommended default:* they come from the
    landing and legal plan and this plan links them, unchanged. Legal is open
    (§14) and this plan invents nothing. **Blocks: slice 7.**

---

## Canon changes

Every line below is written back into canon with the date it is decided
(`AGENTS.md:210-215`). Nothing here may be applied silently.

### `docs/PLATFORM.md` §1 — what leaves the machine

§1 promises "Nothing leaves the machine unless the user made it so. No
telemetry, ever." Picking a computer to run inference starts a publication that
promise must name, so it is written down rather than left to the code.

- **Add**, beside that sentence: "**Picking a computer to run inference is the
  act that starts publication.** From that moment iroh's default lookup
  publishes a signed packet holding this machine's relay URL and its direct IP
  addresses to `dns.iroh.link` every five minutes with a thirty-second TTL,
  resolvable by anyone holding the endpoint id — and the directory hands that id
  to every device on the account. It carries no conversation, no file, no key
  and no usage: an address, so two of your computers can meet. **Before that
  act the platform publishes nothing**: no listener binds, no packet is sent,
  and an install that never picks a remote engine never appears in n0's DNS.
  Unlinking the account does not stop it; returning the engine to This computer
  does."
- The Providers control repeats that in one line of fact where the choice is
  made, and the residual exposure is open question 9.

### `docs/PLATFORM.md` §11 — the directory service

- **Amend.** Replace "The linking client moves from `hearthd/link.rs` into
  `hearthp`. The device token moves into the keychain under a `core:` prefix
  and the JSON file is deleted." with: "**Each program links its own
  identity.** A device token is bound to the key that signed for it, and a
  machine that runs only the server app has no `hearthp` to link on its behalf,
  so `hearthp` links its `kind: 'platform'` key from the Account card and
  `hearthd` links its `kind: 'inference'` key from its dashboard. **Both store
  the same record, `{ token, api }` — the token and the origin that minted it —
  and both present the token only to that origin.** `hearthp` keeps it in the
  keychain under `core:device-token`; `hearthd` keeps it beside `device.key`,
  because a credential and the key it is bound to belong in one place, with one
  backup story and one deletion story. A change of api base reads as unlinked;
  unlink revokes against the stored origin."
- **Add.** "`kind` is `'platform' | 'inference'` and is chosen by the program
  that links, never by the user."
- **Add.** "`GET /api/directory/devices` also answers the account's display
  name, so the Account card needs no second route and **no device ever stores
  the name**. Linked with the api unreachable shows 'Linked' and no name."
- **Add.** "**The api origin carries the whole sign-in, on two pages.** The
  approval page (`GET /api/link/:id`), signed out, offers one
  Continue-with-Google button that returns to itself; `GET /api/signin?next=`
  offers the same button to a visitor who has no device yet, and returns to a
  path on the same origin — the download gate is what needs it. Both are
  rendered from `packages/ui` on the server. There is no separate account site;
  the deleted web app is not replaced."
- **Add.** "Linking and unlinking are lines in `authority.jsonl`
  (`account.linked`, `account.unlinked`). Linking grants nothing, and it
  publishes the machine's public key to a server we host, which is exactly what
  that log records."
- **Strike, when slice 7 is done and dated.** "It has never run against the
  deployed api…".

### `docs/PLATFORM.md` §4.3 — the authority log

- **Amend.** The sentence listing what the log holds gains "account linked and
  unlinked" beside "pairing, unpairing, grant, revoke, skip set…".

### `docs/PLATFORM.md` §6.3 — routes

- **Add** to the Inference group: `GET /inference/engine`, `PUT
  /inference/engine` — "which of the account's computers runs inference; the
  record is `<data>/inference.json`."
- **Add** to the Account group: `DELETE /account/link` — "cancels a link in
  flight; it mints nothing and leaves the api's link id to expire." The row
  today is exactly `GET /account`, `POST /account/link`, `POST /account/unlink`,
  `GET /account/directory` (`docs/PLATFORM.md:769`), and a fifth route that is
  in neither canon plan is not decided.
- **Strike** `/account/*` from the "not built yet" coda when slice 3 lands.
- **Note.** `GET /inference/usage` is struck by plan 01, which owns
  `hearthd`'s routes; this plan does not re-add it.

### `docs/PLATFORM.md` §10 — inference

- **Amend** the remote-engine bullet: "The choice is a click on the Providers
  page, from the account's `kind: 'inference'` devices. The platform dials by
  endpoint id alone — iroh's default lookup makes an id a dialable address —
  and records `{ endpointId, name }`, the name being what the user was shown.
  `hearthd`'s consent knock and its standing grant still gate the connection."
- **Add.** "The resolved provider id is `hearthd:device` for this computer's
  engine and `hearthd:remote/<endpointId8>` for another computer's" — the
  spelling plan 01 fixes for the whole provider table.

### `docs/PLATFORM.md` §13 — build status

- **Move** "The §11 directory service and accounts" from deferred to built,
  dated, keeping the one honest exception: cross-machine engine use is verified
  only when a second machine exists.
- **Amend** "iroh remote surfaces are turned off" with the sentence A2 argues
  for, not a shorter one the code would make false: "**The engine dialer binds
  an endpoint with an empty ALPN list.** It advertises neither the platform ALPN
  nor the pairing ALPN and accepts nothing, so no remote surface can reach this
  machine." Writing "the listener stays unbound" instead would be a note that
  contradicts its code — `host/iroh-endpoint.cjs:59-77` binds and calls
  `online()` before the `mode === 'dial'` guard, so a dialer **is** a bound
  endpoint — and §15 rules 20 and 22 forbid that.
- **Amend** §2 rule 14 with the same sentence. It reads "`hearthp` binds no
  iroh listener…" today; after this plan the true form is that `hearthp` binds
  no iroh **listener** — an endpoint that advertises nothing and accepts nothing
  is not one — and the rule's condition, a written threat model for a
  full-authority remote surface, is untouched because nothing can be dialed to.
- **Add** to the release script: "link this computer to an account → the
  approval page, then the device listed in `GET /account/directory`; unlink →
  gone from both."

### `docs/PLATFORM.md` §14 — open

- **Strike** "The domain: registry lock and CAA" once question 1 is answered,
  and record the answer in §11.
- **Keep open:** relay hosting, directory hosting, the operator console,
  pricing, legal and the enterprise rate. This plan assumes none of them.

### `docs/DESKTOP.md` §1 — new decisions

**The numbers are assigned when the amendment lands, not here.** `DESKTOP.md`
ends at D18 and several launch plans each mint a D19 and a D20 — plan 02's are
"the Providers page is read-write" and "the model chip lists everything the
device can reach". Whichever plan lands second would otherwise write a number
that already means something else. So these two decisions are named by title,
and take the next free numbers in landing order.

- **"The profile mark owns the account."** "The profile mark in the title bar
  opens the account menu: unlinked, one Sign in and link row; linking, the
  waiting line with the approval URL and Cancel; linked, the account name, the
  account's other computers with their kind, and Unlink; linked with the api
  unreachable, 'Linked' with no name and one line saying the list is not
  available. The browser opens outside the app; nothing about an account is
  embedded. Everything local works unlinked, and the menu says so once."
- **"Which computer runs inference is one row on the Providers page."** "That
  page carries one row for the engine: **This computer**, or a linked computer
  from the account's `kind: 'inference'` directory. No model, quantization or
  context control ever appears in that row. A directory row whose endpoint id
  equals the local engine's folds into This computer, in the list only — the
  route accepts the local id like any other. The rest of the page's shape is
  decided elsewhere and this decision says nothing about it."

### `docs/DESKTOP.md` §4 — not built

- **Amend** the "Project memory" row: the account-wide memory app is no longer
  blocked on accounts once slice 3 lands; its own plan decides the rest.

### `docs/SOMEDAY.md` — new entries with triggers

- **Signed directory reads.** "Replace the long-lived bearer device token with
  a per-read ed25519 signature, as Syncthing's global discovery does, so the
  account system holds no long-lived secret at all. *Trigger:* a leaked device
  token, or the first hardening pass on the api."
- **Linked-device expiry.** "Tailscale re-authenticates a node every 180 days;
  Hearthscale lists a device until a person removes it. *Trigger:* a user
  reporting a device list they cannot explain."
- **`hearthd`'s secrets in the OS keychain.** "`device.key` and the device
  token are plain files in the inference data root. *Trigger:* a hardening pass
  that also answers what a headless Linux box with no Secret Service daemon
  does."
- **Our own iroh relays and DNS origin.** "Both daemons publish a signed packet
  with their relay URL and direct addresses to `dns.iroh.link` every five
  minutes whenever iroh is bound. The alternatives are a self-hosted
  `iroh-dns-server`, n0's paid custom DNS, or the Minimal preset with addresses
  carried in the directory. *Trigger:* the privacy statement being written, or
  a relay rate limit reached."

`SOMEDAY.md` entries this plan **fires:** none. It **retires:** none. "A native
phone client" and "Backup, export and delete-everything" stay where they are;
the second fires at launch through another plan.

---

## Deferred

| Left out | Trigger that brings it back |
| --- | --- |
| **Paid plans, entitlements, seats and billing.** The directory is the only hosted per-account state, so it is the only natural gate. Nothing is built for it, and no column, route or flag anticipates it. §14 keeps every number open and §17 records that `entitlement` was deleted and "licensing returns as an install-time gate when pricing is decided". | Pricing and the legal terms being decided. |
| **Pairing a second desktop as a remote surface** — the QR, the fingerprint confirm, the platform picker, the desktop's own surface key and where it lives, and binding the iroh listener. §2 rule 14 and §13 keep the listener off; this plan does not turn it on. | A second machine that must drive this platform, and the desktop pair-by-ticket UI in the remote-surface plan. |
| **The directory offering a ticket** — "your computers" as a pairing shortcut (§4.2). | Remote surfaces shipping. |
| **`GET /surface/pair` and the surface list in the client**, and the missing live-connection close on `DELETE /surface/:id`. | The remote-surface plan, which owns those defects. |
| **An operator console over other people's accounts.** §14 keeps the question open; `apps/api/src/routes/admin.ts` stays as it is, accounts and roles only. | A support case that cannot be answered without it, and a legal answer. |
| **Cross-machine verification of the remote engine.** Slice 6 verifies the whole path by dialing this machine's own `hearthd` over iroh; NAT traversal and relay behaviour are not exercised. | A second machine or a GPU box (`hs-verify/slice6/DEFERRED.md`). |
| **Persisting a link in flight across a restart, on either side.** At the api they live in process memory (`link.ts:34-36`); on the platform `linking` is process state beside the poll loop (§C). A restart on either side means "start again", which both sides state rather than hide. | A second api replica, or a deploy that interrupts real users. |
| **An account avatar, an account page, or anything about the person beyond a name.** §11 asks for a name and a device list. | A decision that the product needs more than a name. |
