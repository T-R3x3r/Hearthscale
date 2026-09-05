# Account login and device discovery — external research digest

Research date: 2026-09-05. Topic: `auth-discovery`.

This digest has two halves.

- **Auth.** How a desktop application signs a person in through the system browser, and where it keeps the credential.
- **Discovery.** How two daemons on two machines find each other through that account.

The companion digest `codebase-pairing-account.md` records what Hearthscale has today. This digest records what the outside world offers, what it costs, and what its licence permits.

**Sources.** The IETF specs (RFC 8252, 8628, 7636, 9700). Vendor documents and price pages, read 2026-09-05. The iroh, Tailscale and Syncthing documents. Two local code trees: the **iroh 1.0.3 Rust source** in the cargo registry (ground truth, quoted below) and **T3 Code** at `C:\Users\Bebob\AppData\Local\t3code-src` — an Electron plus Node-daemon product with the same shape as Hearthscale, which uses Clerk.

"Verified" means I read the file, the spec text or the price page. "Inferred" means I reasoned from those facts.

---

## Part A — Account login from a desktop application

### A.1 The rules: RFC 8252, "OAuth 2.0 for Native Apps"

RFC 8252 is a Best Current Practice (BCP 212). Its rules control any plan that says "OAuth from the desktop". Verified quotations:

- **No embedded webviews.** §8.12: "*This best current practice requires that native apps MUST NOT use embedded user-agents to perform authorization requests*". The application can read what the user types into a webview, and the user cannot check the address bar. The permitted alternative is the external user-agent: the system browser, or an in-application browser tab that shares the browser cookie jar.
- **Public client, PKCE always.** §8.1: "*Public native app clients MUST implement the Proof Key for Code Exchange (PKCE [RFC7636]) extension to OAuth*". A secret in a downloadable installer is not a secret.
- **Three permitted redirect types** (§7):
  1. **Private-use URI scheme**, for example `com.hearthscale.app:/cb`. §7.1: "*When choosing a URI scheme to associate with the app, apps MUST use a URI scheme based on a domain name under their control*". Weakness: another application on the machine can claim the same scheme. PKCE is what stops the interception.
  2. **Loopback IP redirect**, `http://127.0.0.1:{port}/cb`. §7.3: "*The authorization server MUST allow any port to be specified at the time of the request for loopback IP redirect URIs*". §8.3: "*Specifying a redirect URI with the loopback IP literal rather than localhost avoids inadvertently listening on network interfaces other than the loopback interface*".
  3. **Claimed HTTPS scheme** (universal links, app links). The strongest, but it needs OS association files and a domain. Too heavy for a first launch.
- **RFC 9700** (the current OAuth security BCP) adds: match redirect URIs by exact string, except the loopback port; use `S256` only, never `plain`; keep `state` for CSRF even with PKCE.

**What this means for Electron.** Electron supports both permitted redirect types. `shell.openExternal(url)` opens the system browser. Hearthscale already calls it for connector OAuth (`apps/desktop/src/main/index.ts:390`).

A private-use scheme on Windows and Linux needs the single-instance lock. The OS starts a **second** process for the `hearthscale://…` URL; `app.requestSingleInstanceLock()` plus the `second-instance` event forwards `process.argv` to the running instance. T3 Code records this problem in `apps/desktop/src/app/DesktopClerk.ts:120-126`:

> "The SDK bridge holds Electron's single-instance lock (acquired at bridge creation) so OAuth deep-link callbacks on Windows/Linux are forwarded to the running app. In a secondary instance the bridge has already begun quitting the app; app.quit() is asynchronous, so stop bootstrap here before whenReady can fire."

On macOS the `open-url` event does the same job with no second process. A loopback redirect avoids all of this.

### A.2 The PKCE flow, step by step

This shape is verified against T3 Code (`apps/server/src/cloud/CliTokenManager.ts:265-280` and `packages/shared/src/connectAuth.ts:104-121`).

```
verifier  = base64url(random 32 bytes)          // 43 characters; stays in the process
challenge = base64url(sha256(utf8(verifier)))
state     = base64url(random 16 bytes)

GET {authorization_endpoint}
  ?client_id={public client id}
  &redirect_uri=http://127.0.0.1:{port}/callback
  &response_type=code
  &scope=openid profile email
  &state={state}
  &code_challenge={challenge}
  &code_challenge_method=S256
```

The browser then opens `http://127.0.0.1:{port}/callback?code=…&state=…`. The local server compares `state`, answers a short HTML page, and exchanges the code:

```
POST {token_endpoint}          Content-Type: application/x-www-form-urlencoded
  grant_type=authorization_code
  code={code}
  redirect_uri=http://127.0.0.1:{port}/callback
  client_id={client id}
  code_verifier={verifier}

→ 200 { "access_token": "...", "refresh_token": "...", "id_token": "...",
        "expires_in": 3600, "token_type": "Bearer" }
```

**Edge cases the reference implementation solves.** Copy these; each one is a real failure that was found and fixed.

| Edge case | What T3 Code does (file:line) |
| --- | --- |
| The machine has no browser (SSH, headless GPU box) | The user presses `H` for out-of-band mode. He opens the URL on another machine and pastes back a `code.state` blob. `CliTokenManager.ts:44-114`, `outOfBandOAuthLogin` at `:280-330`. |
| The user does not complete the login | A 10-minute limit: `CLOUD_CLI_OAUTH_CALLBACK_TIMEOUT = Duration.minutes(10)` (`:42`), because "*Clerk authorization codes expire on this horizon anyway*". |
| The access token expires during work | Refresh 5 minutes early: `CLOUD_CLI_OAUTH_REFRESH_EARLY_MS = 5 min` (`:43`), applied at `:435-443`. |
| Two commands refresh at the same time | One semaphore with one permit around every read, refresh and store (`:445-470`). |
| The stored token is bad or the grant is revoked | Fall through to a new login: "*A stored credential that can't be read or refreshed (corrupt, revoked, expired grant) must fall through to a fresh login rather than dead-end the command*" (`:459-462`). |
| The browser is signed out and loses the authorize parameters | T3 Code does **not** send the browser to the identity provider `/oauth/authorize` directly. It sends it to a page on its own origin (`/connect`), which waits for a session and then forwards, because "*a signed-out browser sent straight to /oauth/authorize goes through Clerk's sign-in redirect, which does not reliably preserve the authorize query parameters (state, response_type, code_challenge)*" (`connectAuth.ts:39-46`, Clerk issue #5051). **This is the most valuable single finding in the reference implementation.** The fix is one static page on your own origin. |
| `state` and `challenge` in server or CDN logs | They travel in the URL **fragment**, not the query: "*`state` and `code_challenge` ride the fragment so they never reach the hosted app's server or CDN logs*" (`connectAuth.ts:35-37`). |
| Fixed or ephemeral loopback port | T3 Code pins one port: `CLOUD_CLI_OAUTH_LOOPBACK_PORT = 34338` (`publicConfig.ts:22`). A fixed port lets a provider that ignores RFC 8252 §7.3 match the redirect URI exactly. The cost is a hard failure if the port is in use. |

### A.3 Where the refresh token goes

- **`@napi-rs/keyring`.** Hearthscale already uses it (`packages/platform/src/secrets.ts`). It is the Rust `keyring-rs` crate behind an N-API binding, with prebuilt binaries for Windows (Credential Manager), macOS (Keychain) and Linux (Secret Service). MIT. **No new dependency is necessary — only one more account name in the existing store.**
- **`keytar` is dead.** GitHub archived `atom/node-keytar` on 2022-12-15; the last release is 7.9.0. VS Code and Element both moved off it. Do not add it.
- **Electron `safeStorage`** (added in Electron 15) is the other built-in option. It uses DPAPI on Windows, a Keychain-derived key on macOS, and `kwallet`/`libsecret` on Linux, and gives you ciphertext that you store in your own file. It is per-user and per-machine. Any process that runs as the same user can decrypt it, exactly as it can read a keychain item on Windows. The practical difference from the keychain is small. `KeychainSecretStore` wins because it exists.
- **Linux without a Secret Service daemon** is the failure case. A headless GPU box often has no `libsecret` daemon, and `keyring-rs` returns an error. The design needs a named error, not a crash. (Inferred from the `keyring-rs` platform notes; not tested on a headless box.)
- **What T3 Code does is different, and it is instructive.** Its daemon stores the token in a **file**, not the keychain: `ServerSecretStore` takes `FileSystem`, `Path` and `Crypto` and writes through a temporary path (`apps/server/src/auth/ServerSecretStore.ts`). The reason is that the same daemon must run on a headless Linux box over SSH. Only the Electron half uses the SDK store, `storage({ path: stateDir })` (`DesktopClerk.ts:77`).
- **The stored shape** (`CliTokenManager.ts:117-123`) is a good minimum:

  ```ts
  { accessToken: string; refreshToken: string; expiresAtEpochMs: number; identity?: string }
  ```

  `identity` is the `email` claim, read from the `id_token` payload **without verification**, and used only to show which account is linked (`idTokenIdentity`, `:145-160`): "*Only used to show the operator which account they linked, so a malformed token degrades to 'no identity' rather than an error.*" This gives the "account name" that `PLATFORM.md` §11 wants on the Account card, with no extra API route.

### A.4 The device authorization grant (RFC 8628)

RFC 8628 is the standard answer for a daemon with no browser and no trustworthy loopback.

```
POST /device_authorization      client_id=…&scope=…
→ { "device_code": "...", "user_code": "WDJB-MJHT",
    "verification_uri": "https://example.com/device",
    "verification_uri_complete": "https://example.com/device?user_code=WDJB-MJHT",
    "expires_in": 1800, "interval": 5 }

then poll:
POST /token   grant_type=urn:ietf:params:oauth:grant-type:device_code
              &device_code=…&client_id=…
→ 400 { "error": "authorization_pending" }   keep polling at `interval`
→ 400 { "error": "slow_down" }               add 5 s to the interval (§3.5)
→ 400 { "error": "expired_token" } or { "error": "access_denied" }
→ 200 { "access_token": …, "refresh_token": … }
```

Normative points to carry into the plan, all verified in the RFC text:

- §3.2: "*If no value is provided, clients MUST use 5 as the default*" polling interval, in seconds.
- §3.5: on `slow_down`, "*the interval MUST be increased by 5 seconds for this and all subsequent requests*". The four defined errors are `authorization_pending`, `slow_down`, `access_denied` and `expired_token`.
- §5.1: the user code "*SHOULD have enough entropy that, when combined with rate-limiting and other mitigations, a brute-force attack becomes infeasible*".
- §5.4 (remote phishing): "*inform the user that they are authorizing a device during the user-interaction step and to confirm that the device is in their possession*".

**Where Hearthscale already stands.** `PLATFORM.md` §11 chose "RFC 8628's shape", not RFC 8628 itself. Instead of a user code, the device opens `GET /api/link/{linkId}` in the browser, and completion is bound to the device ed25519 key. That is **stronger** than RFC 8628: `complete` needs the PKCE verifier **and** a signature over `hearthscale-link:{linkId}:{nonce}` by the endpoint key (`apps/api/src/routes/link.ts:149-190`). It is hand-written, but it is small and it needs no identity provider that supports the device grant.

### A.5 The managed providers, compared for this product

Prices read 2026-09-05. Confirm them before you sign anything.

| Provider | Free tier | Licence / self-host | Desktop OAuth support | Note |
| --- | --- | --- | --- | --- |
| **Clerk** | **50,000 MRU** free (raised 2026-02-05). Pro $25/month, Business $300/month. It bills *monthly retained users*: a person who signs in once and does not return is never billed. | Proprietary service. The SDKs are MIT on GitHub; the service is not self-hostable. | The best support. `@clerk/electron` gives `createClerkBridge({ storage, passkeys, renderer: { scheme, host } })`, which owns the deep-link callback and the single-instance lock. Clerk **OAuth Applications** register a public client for a CLI or daemon (T3 Code uses `T3CODE_CLERK_CLI_OAUTH_CLIENT_ID=hzxSgY2cH10sDU2r`) with PKCE `S256`. Metadata is at `/.well-known/oauth-authorization-server` on the Frontend API host; the endpoints are `/oauth/authorize` and `/oauth/token`. Dynamic client registration and CIMD are supported. Scopes include `openid`, `profile`, `email`, `offline_access`. | Proven for this exact shape by T3 Code: one Clerk instance serves an Electron application, a Node daemon and a CLI. Known defect: the signed-out `/oauth/authorize` parameter loss (#5051), which needs the bounce page. The documents do not mention the device grant. |
| **WorkOS AuthKit** | **1,000,000 MAU free**, then $2,500/month for each further million. Enterprise SSO and Directory Sync are billed per connection ($125/month each for the first 15). | Proprietary service. | Standard OAuth and OIDC with hosted pages. No first-party Electron bridge. | The most generous free tier by a large factor. The cost starts only when you sell to enterprises. |
| **Auth0** | 25,000 MAU free. Essentials $35–150/month, Professional $240–800/month. | Proprietary service (Okta). | The reference RFC 8252 implementation: device grant, any loopback port, private-use schemes. | Correct, but the paid steps are large and the free tier is the smallest of the three managed options. |
| **Supabase Auth** | 50,000 MAU on the free plan. Pro $25/month includes 100,000 MAU, then $0.00325 per user. | **Apache 2.0** (`supabase/auth`). Self-hostable with Docker. | PKCE is supported in `supabase-js` (`flowType: 'pkce'`). No native desktop bridge; you drive the browser. | Interesting only if you also want its Postgres. Hearthscale already has Postgres and Drizzle in `packages/db`. |
| **Better Auth** | Free. It is a library, not a service. You pay only for your database. | **MIT** (verified: `node_modules/.pnpm/better-auth@1.6.25/.../LICENSE`, "The MIT License (MIT), Copyright (c) 2024 - present, Bereket Engida"). | Version 1.7 (released 2026-08-17) adds `@better-auth/oauth-provider` (an OAuth 2.1 provider), a **device authorization plugin that implements RFC 8628**, `@better-auth/mcp` and `@better-auth/cimd`. | **Hearthscale already runs Better Auth 1.6.25 in `apps/api`** (`apps/api/package.json:21`, Google only, `apps/api/src/auth/auth.ts`). |
| **Ory** (Kratos, Hydra) | Ory Network has a free developer tier. The OSS is free. | **Apache 2.0** for Kratos, Hydra, Keto and Oathkeeper. The Ory Enterprise Licence is a separate paid product for B2B, multi-tenancy, SAML, SCIM and CVE-patched builds. | Hydra is a certified OAuth 2.0 and OIDC provider with the device grant. Kratos is identity. | Correct and heavy: two services, a database, and a self-service UI you must write. Wrong size for a solo launch. |

**Better Auth plugin detail, because it removes work Hearthscale has not yet done.**

`deviceAuthorization` (in `better-auth/plugins`) adds five endpoints — `POST /device/code`, `POST /device/token`, `GET /device`, `POST /device/approve`, `POST /device/deny` — and one table, `deviceCode`. Its options are `verificationUri` (default `/device`), `expiresIn` (default `30m`), `interval` (default `5s`), `userCodeLength` (8), `deviceCodeLength` (40), `generateDeviceCode`, `generateUserCode`, `validateClient` and `onDeviceAuthRequest`. It returns the RFC 8628 errors `authorization_pending`, `slow_down`, `expired_token`, `access_denied` and `invalid_grant`.

`@better-auth/oauth-provider` adds `/.well-known/openid-configuration`, `/.well-known/oauth-authorization-server`, `/oauth2/authorize`, `/oauth2/token`, `/oauth2/register`, `/oauth2/consent`, `/oauth2/userinfo`, `/oauth2/introspect`, `/oauth2/revoke` and `/oauth2/end-session`, and five tables (`oauthClient`, `oauthAccessToken`, `oauthRefreshToken`, `oauthConsent`, `oauthClientAssertion`). It requires PKCE for public clients and accepts "*an http loopback URI on exactly localhost, 127.0.0.1, or [::1] with any port*" — RFC 8252 §7.3 exactly.

---

## Part B — Discovery: how the machines find each other

### B.1 What iroh already gives you, verified in the source

iroh 1.0.3 is in this repository twice: the Rust crate for `hearthd` (`apps/inference/Cargo.lock`, `iroh 1.0.3`) and the Node binding `@number0/iroh` 1.1.0 for `hearthp`. Both bind with the **N0 preset**: `Endpoint::builder(iroh::endpoint::presets::N0)` (`apps/inference/hearthd/src/iroh_srv.rs:40`) and `iroh.presetN0(builder)` (`packages/platform/host/iroh-endpoint.cjs:61`).

The N0 preset is defined in `iroh-1.0.3/src/endpoint/presets.rs:107-115`:

> "This is equivalent to adding a [`PkarrPublisher`], a [`PkarrResolver`], and (outside browsers) a [`DnsAddressLookup`], all configured to use the n0.computer dns server."

**So both daemons publish today.** Verified constants:

| Constant | Value | File |
| --- | --- | --- |
| Publish endpoint (pkarr relay) | `https://dns.iroh.link/pkarr` | `iroh-1.0.3/src/address_lookup/pkarr.rs:127` |
| Resolve origin (DNS) | `dns.iroh.link.` | `iroh-dns-1.0.3/src/dns.rs:45` |
| Staging pair | `https://staging-dns.iroh.link/pkarr`, `staging-dns.iroh.link.` | same files |
| Record name | `_iroh.<z32-endpoint-id>.<origin-domain>  TXT` | `iroh-dns-1.0.3/src/attrs.rs:5` |
| TTL of the published packet | **30 seconds** (`DEFAULT_PKARR_TTL`) | `pkarr.rs:143` |
| Republish interval | **5 minutes** (`DEFAULT_REPUBLISH_INTERVAL`) | `pkarr.rs:145-146` |
| DNS query timeout | 3 seconds | `iroh-dns-1.0.3/src/dns.rs:42` |

The TXT record holds `relay=<url>` and `addr=<ip:port> <ip:port>`, signed by the endpoint secret key.

**Two encodings of the same key, and this matters.** `impl Display for PublicKey` is `data_encoding::HEXLOWER` (`iroh-base-1.0.3/src/key.rs:221-225`), so `.to_string()` gives **64 lowercase hex characters** on both sides. The DNS label uses **z-base-32**, 52 characters (`EndpointId::to_z32`). The api regex `/^[0-9a-f]{64}$/` (`apps/api/src/routes/link.ts:23`) and `Buffer.from(endpointId, 'hex')` in `verifyDeviceSignature` are therefore correct. Two documentation comments are stale and should be corrected: `SurfaceRecord.peerKey` says "base32" (`packages/contract/src/platform.ts:63`), and the Node type declarations say `EndpointId.toString()` gives a "Base32 string form" (`@number0/iroh@1.1.0/index.d.ts:159-166`) although the binding wraps the same Rust `Display`. **Confirm the Node string with one print before the plan depends on it.**

**The design consequence.** Because DNS and pkarr lookup are on by default, an **endpoint id alone is a dialable address**. `hearthd` already relies on this: `client.rs:32` calls `endpoint.connect(id, IROH_ALPN)` with no relay URL and no direct addresses. A directory row of `{ endpointId, kind, name }` is therefore sufficient. No relay URL, no IP, no port, no timestamp. That is the smallest row and it leaks the least.

**The privacy fact, stated plainly.** Both Hearthscale daemons already send a signed packet with the machine's relay URL and its direct IP addresses to a server that n0 runs, every 5 minutes, whenever iroh is bound. Anybody who knows an endpoint id can resolve it. Nobody can connect with it, because the peer-key gate and `hearthd`'s grants still apply. The published set can be narrowed in three ways: run your own `iroh-dns-server` (the crate is published; the origin domain is configurable), use `presets::Minimal` and carry addresses in the directory instead, or accept the default. This is a product decision for a product whose promise is "nothing leaves the machine unless the user made it so".

**The relay warning, which affects the launch.** n0's own document says: "*The public relays are for development and testing. We recommend that you do not use the public relays for production workloads.*" The `iroh.computer/pricing` page gives:

- **Free / Community, $0**: public relays in US, EU and Singapore, "*No auth, public only*", "*Rate-limited traffic*", "*No uptime guarantees*", 7-day metrics.
- **Pro, $19/month**: authenticated relays, 10,000 concurrent connections, 5 MB/s rate limit, 100 GB egress then $0.09/GB, 30-day metrics.
- **Dedicated, $199/month/region** (an add-on to Pro): 60,000 concurrent connections, no rate limit, custom regions, **custom DNS**, version locking, 250 GB egress then $0.09/GB.
- **Enterprise**: custom, with BYOC/on-prem and SLAs.

Authenticated relays work by a token the client mints locally from the project API secret: "*Your API secret never leaves your process. The preset uses it to derive a relay-scoped token, and that derived token is what travels to the relay.*" The token carries the API key identity, the endpoint public key, the permissions and an expiry (30 days by default), and it travels as `Authorization: Bearer`. "*A leaked token enables connections, but not impersonations.*" Revocation is by rotating or deleting the API key.

Self-hosting is the third path: run the `iroh-relay` binary on a host with a public IP and DNS name; ACME TLS is built in; each relay accepts up to 60,000 concurrent connections; relays are stateless, so clients fail over between the relays in their list. iroh is dual-licensed **Apache-2.0 OR MIT**, so self-hosting and vendoring are both permitted with attribution only.

### B.2 Tailscale, and why its model is the wrong size

Tailscale's coordination server is the control plane. It holds each node's **public key**, its advertised endpoints, its DERP home region and the ACL policy, and it sends each client a **network map**: every peer in the tailnet with keys, addresses and capabilities. "*the private key never leaves its node*", and the coordination server relays no traffic. DERP servers forward already-encrypted packets and address peers by public key.

The only idea Hearthscale needs from this is the network map: "sign in, receive the list of your own machines and their public keys". Everything else — ACLs, MagicDNS, subnet routes, exit nodes, tailnet lock — is a different product. **Headscale** (BSD-3-Clause, `juanfont/headscale`) is the open re-implementation of the control server if the coordination model itself were ever wanted; it is a large Go service with a Postgres, far past "simplest wins".

One idea is worth taking: **key expiry with re-authentication**. A Tailscale node's authorization expires (180 days by default) and the machine must sign in again. Hearthscale's `linkedDevice` row has no expiry, and §11 removes `lastSeenAt` because a timestamp that leaves the machine is telemetry. Together those two decisions mean a linked device stays in the list until a person removes it. That is defensible for a directory that grants nothing, but the plan must say it.

### B.3 Syncthing, the closest precedent

Syncthing's discovery is explicitly not authorization, which is Hearthscale's exact position.

- A device announces to the global discovery servers **every 30 minutes**, over HTTPS, with `POST /v2/` and this body:

  ```json
  { "addresses": ["tcp://192.0.2.45:22000", "tcp://:22202", "relay://192.0.2.99:22028"] }
  ```

- **The device ID is not in the body.** "*The device ID of the announcing device is not part of the announcement. Instead, the server requires that the client perform certificate authentication.*" The server takes the identity from the TLS client certificate, so nobody can announce addresses for another device's ID.
- Lookup is `GET /v2/?device=<device-id>`. Anybody may look up any ID.
- Discovery grants nothing: each side must already hold the other's device ID. This is `PLATFORM.md` §4.2's "possession of the listing grants nothing; the ticket still pairs".
- The server (`stdiscosrv`) is one Go binary you can self-host. Syncthing is **MPL-2.0**: you may use and distribute it, and you must publish changes to its own files, but it does not affect your other code.

The transferable rule: **take the identity from the connection, never from a field in the payload.** Hearthscale does this for `POST /api/link/complete` (an ed25519 signature over the nonce) but not for the directory read, which uses a bearer device token. A signed directory read would remove the only long-lived secret in the whole account system. (Inferred, and worth a decision.)

### B.4 The directory service, sized for this product

All of the above reduces to a small service. Most of it is already in `apps/api`.

```
POST   /api/link/start    { endpointId, kind, name, codeChallenge } → { linkId, nonce, expiresInSeconds }
GET    /api/link/:id      → HTML approval page (needs a signed-in session)
POST   /api/link/:id/approve
POST   /api/link/complete { linkId, codeVerifier, signature }       → { status: 'linked', deviceToken }
GET    /api/directory/devices   (Bearer deviceToken) → { devices: [{ endpointId, kind, name, self }] }
DELETE /api/directory/device    (Bearer deviceToken) → 204
```

The only schema change canon asks for is `kind: 'platform' | 'inference'` on `linkedDevice`. §A.3 shows the account display name can come from an `id_token` claim instead of a new route, if sign-in ever becomes OIDC.

**The device-side state machine** (poll-based, no loopback, browser opened by the surface):

```
UNLINKED  --POST /account/link-->  STARTING
STARTING  --start 200-->  AWAITING_APPROVAL      (surface opens {api}/api/link/{linkId})
AWAITING_APPROVAL --poll complete every 2 s, max 300 times (10 min)-->
      { status: 'pending' }   stay
      403 proof failed        FAILED  (the link is burned; start again)
      410 unknown or expired  FAILED
      { status: 'linked' }    LINKED  (put deviceToken in the keychain)
LINKED  --GET /account/directory answers 401-->  UNLINKED (forget the token)
LINKED  --POST /account/unlink-->  UNLINKED
```

The cadence and the cap are what `apps/inference/hearthd/src/link.rs:53-119` already does: every 2 seconds, up to 300 attempts.

---

## Recommendation for Hearthscale

The simplest option is first.

- **Add no new authentication vendor.** Keep **Better Auth 1.6.25 (MIT) in `apps/api`, Google only**, and keep §11's key-bound linking flow. It is written, it is stronger than RFC 8628 (PKCE verifier **and** an ed25519 signature over the nonce), and it needs no provider feature. The launch work is only: `kind` on `linkedDevice`; move the linking client from `hearthd/link.rs` into `hearthp` with the device token in the keychain under `core:`; a real sign-in page on the live origin; and the desktop Account card.
- **Store only `{ endpointId, kind, name }` in the directory.** Verified above: the N0 preset publishes each endpoint to `dns.iroh.link` every 5 minutes with a 30-second TTL, so a bare endpoint id is dialable. The first slice must print one endpoint id from the **Node** binding to confirm it is 64-character hex, and must dial a bare id from Node once (Rust already does this in `client.rs:32`).
- **The end-to-end flow, profile button to both daemons connected.** Click the profile mark → Account card → "Sign in and link" calls `POST /account/link` on `hearthp` → `hearthp` reads or mints its `iroh-secret`, calls `start`, and returns the approval URL → the desktop calls `shell.openExternal` → the person signs in with Google and approves → `hearthp` polls `complete`, receives the device token, and writes it to the keychain → the Account card lists the account's devices → the person selects a `kind: 'inference'` row, which writes the remote engine target and reconnects the inference plane → `hearthd` shows its consent dialog on the inference machine once, and the standing grant makes each later connection silent. **Two human acts, each on the machine that changes.**
- **If the desktop itself ever needs a browser login** (not the daemon), use a **loopback redirect on `127.0.0.1:0`** with PKCE `S256`, and copy four details from T3 Code: put `state` and `challenge` in the URL fragment; bounce through a page on your own origin so a signed-out browser does not lose the authorize parameters; set a 10-minute limit; refresh 5 minutes early behind a one-permit lock. Prefer loopback to a private-use scheme: no OS registration and no single-instance dance on Windows.
- **Decide the relay position before launch, because n0 says the free relays are not for production.** The three options are: accept the free public relays and their rate limits and absent uptime guarantee; pay **$19/month** for Pro authenticated relays; or self-host `iroh-relay` (Apache-2.0 OR MIT, ACME TLS built in, stateless, 60,000 connections each). A relay failure looks to the user like "the platform is not reachable on this network", which is a support cost, not only a technical one.
- **Keep discovery and authority separate in the code and in the copy.** Syncthing is the precedent: announce in public, grant nothing. Correct the line that already ships in `apps/inference/shell/ui/src/App.tsx:486` — "*A Hearthscale account will pair your devices automatically*" — because the account makes devices **visible**; it does not pair them.
- **Left open for a paid plan, on purpose.** The directory is the only hosted per-account state, so it is the only natural gate. Candidates that need no redesign: a limit on linked devices; hosted relays with a higher rate limit; a private DNS origin; an organisation account with more than one member. Build none of them now. The point is that the seam exists and costs nothing to keep.

## Open questions

1. **Does Hearthscale keep publishing to n0's public `iroh-dns`?** Today both daemons do, every 5 minutes, with their relay URL and direct IP addresses. The alternatives are a self-hosted `iroh-dns-server`, n0's Dedicated plan ("custom DNS", $199/month/region), or `presets::Minimal` with addresses carried in the directory. This is a privacy statement, not a technical detail.
2. **Free relays, Pro relays at $19/month, or self-hosted relays?** n0 states in writing that the free relays are for development and testing only.
3. **One managed identity vendor, or none?** Better Auth (MIT, already deployed, 1.7 adds RFC 8628) means no vendor and no MAU meter, but you own every edge case. Clerk (50,000 MRU free) is proven for this exact Electron-plus-daemon shape by T3 Code, but it puts a proprietary service in the sign-in path. WorkOS (1,000,000 MAU free) is the cheapest managed option at any plausible scale.
4. **Does a linked device ever expire?** Tailscale re-authenticates every 180 days. §11 removes `lastSeenAt` as telemetry, so today a device stays listed until a person removes it.
5. **Does the directory read stay a bearer device token, or become a signed request?** Syncthing's model removes the only long-lived secret in the account system, at the cost of a signature on each read.
6. **Is "Sign in and link" offered during onboarding, or only in settings?** §1 says linking is optional and that "api unreachable" is the normal unlinked state. The default must not look required.
7. **Which sign-in methods — Google only, as built, or Google plus Apple plus email?** "Google only" excludes some buyers.
8. **Where does a headless GPU box with no Secret Service daemon put its device token?** Keychain-or-error, or a permission-restricted file, as T3 Code's `ServerSecretStore` does.

## Sources

- [RFC 8252 — OAuth 2.0 for Native Apps](https://datatracker.ietf.org/doc/html/rfc8252)
- [RFC 8628 — OAuth 2.0 Device Authorization Grant](https://datatracker.ietf.org/doc/html/rfc8628)
- [iroh — Discovery](https://docs.iroh.computer/concepts/discovery) · [Dial by NodeID](https://www.iroh.computer/blog/iroh-dns) · [Use your own relay](https://docs.iroh.computer/add-a-relay) · [Pricing](https://www.iroh.computer/pricing) · [Protect your relays](https://www.iroh.computer/blog/authenticated-relays) · [n0-computer/iroh](https://github.com/n0-computer/iroh)
- [Syncthing Global Discovery v3](https://docs.syncthing.net/specs/globaldisco-v3.html) · [Security principles](https://docs.syncthing.net/users/security.html)
- [Tailscale — Control and data planes](https://tailscale.com/docs/concepts/control-data-planes) · [How Tailscale works](https://tailscale.com/blog/how-tailscale-works)
- [Better Auth 1.7](https://better-auth.com/blog/1-7) · [Device Authorization plugin](https://better-auth.com/docs/plugins/device-authorization) · [OAuth 2.1 Provider plugin](https://better-auth.com/docs/plugins/oauth-provider)
- [Clerk — How Clerk implements OAuth](https://clerk.com/docs/guides/configure/auth-strategies/oauth/how-clerk-implements-oauth) · [Clerk pricing](https://clerk.com/pricing)
- [WorkOS pricing](https://workos.com/pricing) · [Auth0 pricing](https://auth0.com/pricing) · [Supabase pricing](https://supabase.com/pricing) · [Ory open source](https://www.ory.com/open-source) · [ory/kratos](https://github.com/ory/kratos)
- [Brooooooklyn/keyring-node (`@napi-rs/keyring`)](https://github.com/Brooooooklyn/keyring-node) · [atom/node-keytar (archived)](https://github.com/atom/node-keytar)
