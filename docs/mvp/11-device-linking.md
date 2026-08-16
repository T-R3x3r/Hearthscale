# Device linking and the directory service

Status: **designed and wired 2026-08-16 on `feat/greenfield`; goes live with
the next deploy from `main`.** This fills in the directory-service heading
from [`08-product-vision.md`](08-product-vision.md) and reuses the webapp-era
auth stack (Better Auth sessions, Google OAuth) as decided in conversation —
what worked is copied, not rebuilt.

## What the directory is, and is not

The directory maps a Hearthscale account to its devices' iroh public keys so
that surfaces can offer "your devices" instead of hand-copied endpoint ids.
It is **discovery only**: possession of the directory listing grants nothing.
Every connection still passes the device-side grant check, and first contact
still raises a consent card on the serving device. The server cannot mint
access — the invariant from 07/08 is untouched. Linking is **optional**:
no local capability ever requires an account (the offline guarantee).

## The linking flow

Loopback-free, poll-based (the shape of RFC 8628), bound to the device key:

```text
hearthd                         api (app.hearthscale.com)          browser
   │ POST /api/link/start          │                                  │
   │  {endpointId, name,           │                                  │
   │   codeChallenge}              │                                  │
   │◄─ {linkId, nonce} ────────────│                                  │
   │ opens browser ─────────────────────────────────────────────────► │
   │                               │◄─ GET /api/link/:id (HTML page) ─│
   │                               │   session? shows device name +   │
   │                               │   key fingerprint + Approve      │
   │                               │◄─ POST /api/link/:id/approve ────│
   │ POST /api/link/complete       │   (session cookie, same-origin)  │
   │  {linkId, codeVerifier,       │                                  │
   │   signature}                  │                                  │
   │◄─ {deviceToken} ──────────────│                                  │
```

Security properties, each load-bearing:

- **The link id proves nothing.** It travels in a URL; anyone who sees it can
  open the page. Completion requires the `codeVerifier` (never leaves the
  device; SHA-256 matches the challenge from `start`) *and* an ed25519
  signature over `hearthscale-link:{linkId}:{nonce}` by the device key — so
  the api stores only keys whose possession was proven, and a leaked URL
  cannot bind an attacker's key.
- **Approval requires a signed-in session** on the api's own origin
  (Better Auth cookie, same-origin form post). The page shows the device
  name and key fingerprint so the person approves a specific device.
- Link ids are single-use, expire in 10 minutes, and burn on any failed
  completion attempt. `start` is rate-limited per IP.
- **The device token is bearer, device-scoped, hashed at rest** (SHA-256;
  the plaintext exists only on the device). It authorizes exactly: listing
  the account's devices and unlinking itself. Re-linking rotates it.
  Client-side it lives in `%LOCALAPPDATA%\Hearthscale\device-token.json`;
  moving it into the OS keychain is release work, noted, not blocking.

## Pieces

- **`packages/db`**: new `linked_device` table — id, userId, endpointId
  (unique), name, tokenHash, createdAt, lastSeenAt, revokedAt. The
  relay-era `device`/`pairingCode`/`conversation`/`message` tables are
  untouched here; they die in the webapp-rewiring prune
  ([`10-inference-plane.md`](10-inference-plane.md) decision 1).
- **`apps/api`**: `routes/link.ts` (start / page / approve / complete) and
  `routes/directory.ts` (Bearer device-token: list devices, unlink self).
  Ed25519 verification via `node:crypto` (JWK import), no new dependencies.
  The approval page is api-served minimal HTML in brand colors — an interim
  surface; the rewired webapp replaces it with a design-system page.
- **`hearthd`**: `link.rs` — starts the flow, signs with the device key,
  opens the browser, polls to completion, stores the token. Local routes
  for the shell: `GET /local/account`, `POST /local/link`,
  `POST /local/unlink`, `GET /local/directory`. Api base defaults to the
  production origin, overridable with `HEARTHSCALE_API` for local testing.
- **`shell` UI**: an Account card — unlinked: one "Sign in & link" button;
  linked: account name, the account's other devices from the directory,
  and Unlink.

## Untested, deliberately

`apps/api` deploys from `main`, which this branch does not touch during the
trial. Everything here compiles and typechecks; the api boots locally and
mounts the routes; the full browser round-trip waits for the first deploy.
The daemon and UI treat "api unreachable" as the normal unlinked state.
