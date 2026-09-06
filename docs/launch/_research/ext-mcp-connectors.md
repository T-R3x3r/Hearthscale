# Default MCP connectors: GitHub and Slack

Research digest for the Hearthscale launch plan. Date: 2026-09-05.
Question: how does a desktop product ship GitHub and Slack as default MCP
connectors, with the fewest moving parts?

Everything marked **verified** was fetched live on 2026-09-05 (raw HTTP probes
are quoted). Everything marked **inferred** is reasoning that a planner should
re-check before it becomes a build dependency.

---

## 0. What Hearthscale already has

Read at `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale`.

### The connector config shape

`packages/contract/src/platform.ts:476`:

```ts
export interface ConnectorConfig {
  id: string;
  transport:
    | { kind: 'stdio'; command: string; args?: string[] }
    | { kind: 'http'; url: string }
    | { kind: 'app'; app: string };
  enabled: boolean;
  timeouts?: { connectMs?: number; callMs?: number };
  envSecrets?: Record<string, string>;   // env var -> `connector:<own id>/...`
  endpoints?: string[];                  // hosts a stdio server may reach
  clientId?: string;                     // a pre-registered OAuth client id
}
```

`ConnectorState = 'disabled' | 'connecting' | 'connected' | 'needs_auth' |
'needs_client_registration' | 'failed'`.

**There is no `headers` field on an `http` transport.** That matters below.

### The OAuth client

`packages/platform/src/oauth.ts` (415 lines) already implements the MCP
authorization flow:

- `discover()` (line 265): RFC 9728 at
  `<origin>/.well-known/oauth-protected-resource<pathname>`, then at the root,
  then RFC 8414 at `<issuer-origin>/.well-known/oauth-authorization-server<path>`,
  then OIDC at `<issuer><path>/.well-known/openid-configuration`.
- `startLogin()` (line 137): loopback redirect only
  (`http://127.0.0.1:<port>` / `http://localhost:<port>`), client identity
  order `config.clientId` → RFC 7591 DCR → throw `needs_client_registration`,
  PKCE S256, `state`, `resource=<config.transport.url>`.
- `finishLogin()` (line 202): validates `state` and the `iss` origin, then
  posts `grant_type=authorization_code, code, redirect_uri, client_id,
  code_verifier, resource`. **No `client_secret` is ever sent.** Hearthscale is
  a public client, full stop.
- Tokens go to the keychain at `connector:<id>/token` with `issuer`,
  `tokenEndpoint`, `clientId`, `resource`.

`docs/archive/PLATFORM.md` §8 already decides the identity ladder: "pre-registered
`clientId` → the hosted Client ID Metadata Document → dynamic registration →
`needs_client_registration`", with the hosted document not yet deployed
(dated 2026-09-02).

### The Windows stdio situation

Already resolved (`docs/archive/PLATFORM.md` §8, commit 2c77219): the sandbox account
on Windows cannot execute a command binary outside its working tree, so
`sandbox.canFenceConnectors()` returns false there and a stdio connector runs
as an ordinary child process with the user's permissions. It is **not** a
blocker to shipping a stdio connector — but it *is* the argument for
preferring an `http` connector, which spawns no process at all.

---

## 1. GitHub

### 1.1 The remote server — verified

Repository <https://github.com/github/github-mcp-server> (MIT, Go).
Docs <https://github.com/github/github-mcp-server/blob/main/docs/remote-server.md>.

Probe (verified):

```
POST https://api.githubcopilot.com/mcp   (no token)
HTTP/1.1 401 Unauthorized
www-authenticate: Bearer error="invalid_request",
  error_description="No access token was provided in this request",
  resource_metadata="https://api.githubcopilot.com/.well-known/oauth-protected-resource/mcp"
```

```
GET https://api.githubcopilot.com/.well-known/oauth-protected-resource/mcp
200 {"resource":"https://api.githubcopilot.com/mcp",
     "authorization_servers":["https://github.com/login/oauth"],
     "scopes_supported":["repo","delete_repo","read:org","admin:org",
       "read:enterprise","admin:enterprise","read:user","user:email",
       "read:packages","write:packages","read:project","project","gist",
       "notifications","workflow","codespace"],
     "bearer_methods_supported":["header"],
     "resource_name":"GitHub MCP Server"}
```

```
GET https://github.com/.well-known/oauth-authorization-server/login/oauth
200 {"issuer":"https://github.com/login/oauth",
     "authorization_endpoint":"https://github.com/login/oauth/authorize",
     "token_endpoint":"https://github.com/login/oauth/access_token",
     "response_types_supported":["code"],
     "grant_types_supported":["authorization_code","refresh_token",
       "urn:ietf:params:oauth:grant-type:device_code"],
     "code_challenge_methods_supported":["S256"],
     "device_authorization_endpoint":"https://github.com/login/device/code",
     "authorization_response_iss_parameter_supported":true,
     "scopes_supported":["offline_access"]}
```

Three things fall out of that metadata:

1. **No `registration_endpoint`** → no dynamic client registration. Confirmed
   by open issues [#1404](https://github.com/github/github-mcp-server/issues/1404)
   and [#2344](https://github.com/github/github-mcp-server/issues/2344), and by
   third-party clients that cannot use the endpoint at all
   ([mark3labs/kit#4](https://github.com/mark3labs/kit/issues/4)).
2. **No `client_id_metadata_document_supported`** → the hosted client document
   Hearthscale plans will not help with GitHub either.
3. `code_challenge_methods_supported: ["S256"]` → PKCE is available, and
   Hearthscale's discovery path already lands on this document unchanged.

**Every toolset URL has its own protected-resource document, and its
`resource` equals the URL exactly** (verified):

```
GET https://api.githubcopilot.com/.well-known/oauth-protected-resource/mcp/x/repos
200 {"resource":"https://api.githubcopilot.com/mcp/x/repos", ...}
GET .../oauth-protected-resource/mcp/x/repos/readonly
200 {"resource":"https://api.githubcopilot.com/mcp/x/repos/readonly", ...}
```

So `resource = config.transport.url` — what Hearthscale already sends — is
exactly right for GitHub, **as long as the URL carries no trailing slash**
(`.../mcp`, not `.../mcp/`).

### 1.2 Toolset URLs

| Toolset | URL suffix |
| --- | --- |
| default | `/mcp` |
| all | `/mcp/x/all` |
| repos, issues, pull_requests | `/mcp/x/repos`, `/mcp/x/issues`, `/mcp/x/pull_requests` |
| actions, discussions, notifications, gists, git, labels | `/mcp/x/<name>` |
| orgs, projects, users, stargazers, governance | `/mcp/x/<name>` |
| code_security, code_quality, secret_protection, security_advisories, dependabot | `/mcp/x/<name>` |
| copilot, copilot_spaces (remote only) | `/mcp/x/copilot`, `/mcp/x/copilot_spaces` |
| github_support_docs_search (remote only) | `/mcp/x/github_support_docs_search` |

Append `/readonly` to any of them for read tools only.

The header alternative — which Hearthscale **cannot use today**, because
`transport: {kind:'http'}` has no `headers` — is GitHub's documented form:

```json
{ "type": "http", "url": "https://api.githubcopilot.com/mcp/",
  "headers": { "X-MCP-Toolsets": "repos,issues",
               "X-MCP-Readonly": "true",
               "X-MCP-Lockdown": "false" } }
```

Other headers: `X-MCP-Tools` (individual tool names), `X-MCP-Insiders`.
`X-MCP-Lockdown` hides public issue detail written by users without push
access — a prompt-injection defence worth having, and an argument for adding a
`headers` field rather than relying on path selection.

Availability: "The GitHub MCP server is available to all GitHub users
regardless of plan type"; only Copilot-cloud-agent tools need a paid Copilot
licence.

### 1.3 The GitHub auth problem, and the way round it

**GitHub still requires `client_secret` at the token endpoint for the
authorization-code flow.** GitHub staff, 15 July 2025, on
[community discussion #15752](https://github.com/orgs/community/discussions/15752):

> "For the client secret, yes, our implementation always requires the client
> secret as we don't yet distinguish between public clients and confidential
> clients."

PKCE was added on 14 July 2025 ("PKCE ... is now supported and recommended for
user authentication in OAuth and GitHub Apps", S256 only, not enforced) but it
does **not** remove the secret. So Hearthscale's `finishLogin()` — which sends
no secret — will fail against GitHub as written.

Three ways out, cheapest first:

**(a) Device authorization grant.** The metadata advertises
`device_authorization_endpoint` and the `device_code` grant, and **the device
flow needs no client secret — only the client id**. This is what `gh` and
`cli/oauth` do. The flow:

```
POST https://github.com/login/device/code
Accept: application/json
client_id=<hearthscale>&scope=repo%20read:org%20read:user
-> 200 { "device_code": "3584d83...", "user_code": "WDJB-MJHT",
         "verification_uri": "https://github.com/login/device",
         "expires_in": 900, "interval": 5 }

(show user_code on a card; open verification_uri in the browser)

POST https://github.com/login/oauth/access_token
Accept: application/json
client_id=<hearthscale>&device_code=3584d83...
  &grant_type=urn:ietf:params:oauth:grant-type:device_code
-> 200 { "error": "authorization_pending" }   // poll every `interval` s
-> 200 { "error": "slow_down", "interval": 10 }
-> 200 { "access_token": "gho_...", "token_type": "bearer", "scope": "repo,read:org" }
```

Terminal errors: `expired_token`, `access_denied`, `incorrect_device_code`.
The device flow must be **manually enabled** on the app's settings page
(GitHub disabled it by default in 2022 to reduce phishing).

Cost in Hearthscale: one extra branch in `OAuthRelay` — a `startDeviceLogin()`
that returns `{ loginId, userCode, verificationUri, interval, expiresIn }` and
a poller writing into the same keychain record. No loopback listener, so the
surface does less work, not more. The existing consent card ("connector,
issuer, port") becomes ("connector, issuer, user code").

**(b) Ship a client secret in the desktop build.** What GitHub Desktop and the
official `github-mcp-server` binaries do — its
[`docs/oauth-login.md`](https://github.com/github/github-mcp-server/blob/main/docs/oauth-login.md)
exposes `--oauth-client-secret` / `GITHUB_OAUTH_CLIENT_SECRET` alongside
`--oauth-client-id`, and states the official binaries "include a
pre-configured OAuth application for github.com". A secret in a shipped binary
is not secret; it is a phishing lever and a rotation liability. It also
conflicts with the current `ConnectorConfig`, which has no place to put one.

**(c) Personal access token.** The remote server accepts a PAT in the
`Authorization` header. Simplest to build (an `envSecrets`-style keychain entry
plus a `headers` field), worst UX for a default connector.

**OAuth App or GitHub App?** An OAuth App's `repo` scope is all-or-nothing:
full read/write on every private repository. A GitHub App gives fine-grained,
per-repository, user-selected permissions, supports the device flow, and its
user-to-server tokens expire in 8 hours with a refresh token. For a
local-first product whose whole pitch is restraint, the GitHub App is the
better consent story. **Inferred, verify:** that `api.githubcopilot.com`
accepts GitHub App user-to-server tokens — `oauth-login.md` says the local
server "supports both OAuth Apps and GitHub Apps", which is strong but
indirect evidence.

### 1.4 The local server, as a fallback

- A **single static Go binary** per platform on the releases page, plus
  `ghcr.io/github/github-mcp-server`. Not node — the Windows sandbox
  "cannot execute node" limitation does not apply.
- Auth: `GITHUB_PERSONAL_ACCESS_TOKEN`, or its own OAuth login (loopback +
  PKCE, device-code fallback, credentials in memory only).
- Flags: `--toolsets repos,issues,...`, `--read-only`, `--dynamic-toolsets`.
- MIT, so Hearthscale may vendor the binary in the installer.

This is the shape to fall back to if the remote endpoint's auth turns out to
be unworkable: a stdio connector with `command: <bundled hearth-github-mcp.exe>`,
`endpoints: ["api.github.com"]`, and a PAT in `envSecrets`.

---

## 2. Slack

### 2.1 The official remote server — verified

Docs <https://docs.slack.dev/ai/slack-mcp-server/>. Endpoint
**`https://mcp.slack.com/mcp`** (Streamable HTTP). GA since 17 February 2026.

Probe (verified):

```
POST https://mcp.slack.com/mcp   (no token)
HTTP/1.1 401 Unauthorized
www-authenticate: Bearer resource_metadata="https://mcp.slack.com/.well-known/oauth-protected-resource"
```

```
GET https://mcp.slack.com/.well-known/oauth-protected-resource
200 {"resource":"https://mcp.slack.com",
     "authorization_servers":["https://mcp.slack.com"],
     "bearer_methods_supported":["header","form"],
     "scopes_supported":["canvases:read","canvases:write","channels:history",
       "channels:read","channels:write","chat:write","emoji:read","files:read",
       "files:write","groups:history","groups:read","groups:write",
       "im:history","im:read","im:write","lists:read","lists:write",
       "mpim:history","mpim:read","mpim:write","reactions:read",
       "reactions:write","search:read.files","search:read.im",
       "search:read.mpim","search:read.private","search:read.public",
       "search:read.users","users:read","users:read.email"],
     "resource_name":"Slack API"}
```

```
GET https://mcp.slack.com/.well-known/oauth-authorization-server
200 {"issuer":"https://mcp.slack.com",
     "authorization_endpoint":"https://slack.com/oauth/v2_user/authorize",
     "token_endpoint":"https://slack.com/api/oauth.v2.user.access",
     "grant_types_supported":["authorization_code","refresh_token",
       "urn:ietf:params:oauth:grant-type:jwt-bearer"],
     "token_endpoint_auth_methods_supported":["client_secret_post"],
     "code_challenge_methods_supported":["S256"],
     "scopes_supported":[... same 30 ...],
     "authorization_grant_profiles_supported":["urn:ietf:params:oauth:grant-profile:id-jag"]}
```

Note `https://mcp.slack.com/.well-known/oauth-protected-resource/mcp` answers
**302** (not 404), so Hearthscale's path-suffixed probe falls through to the
root only because `res.json()` throws on the redirect body. That is luck, not
design.

### 2.2 Four blockers, all verified

1. **`token_endpoint_auth_methods_supported: ["client_secret_post"]`.** `none`
   is not offered. A public client cannot redeem the code. The docs say it
   plainly: "Slack supports confidential OAuth for MCP clients. You'll need to
   use your app's `client_id` and `client_secret`."
2. **No `registration_endpoint`, no `client_id_metadata_document_supported`.**
   The docs: "We do not support SSE-based connections or Dynamic Client
   Registration at this time." Neither of Hearthscale's automatic identity
   paths applies.
3. **"Only directory-published apps or internal apps may use MCP."** An
   unlisted Slack app is refused. Shipping a Slack default therefore requires
   a Slack Marketplace submission and review before it works for anyone
   outside a single workspace, plus workspace-admin approval per install.
4. **`resource` mismatch.** The PRM says `resource: "https://mcp.slack.com"`,
   but Hearthscale sends `resource = config.transport.url =
   "https://mcp.slack.com/mcp"`. Hearthscale must take `resource` from the PRM
   document, not from the configured URL. (GitHub happens to make them equal;
   Slack proves that is not general.)

There is a fifth, softer problem: the 401 challenge carries **no `scope`
parameter**, so the MCP spec's fallback tells a client to request all of
`scopes_supported` — all thirty, including `channels:write`, `files:write` and
`chat:write`. That is a consent screen no cautious user will accept, and it
contradicts Hearthscale's whole posture. Hearthscale would have to hard-code a
narrower scope set per connector, which the spec permits but does not describe.

### 2.3 Community Slack servers

**`korotovsky/slack-mcp-server`** — <https://github.com/korotovsky/slack-mcp-server>

- **MIT**, written in Go, shipped as prebuilt binaries and via an `npx`
  wrapper. A vendored binary avoids the node question entirely.
- Sells itself on "no permission requirements, Apps support, GovSlack, DMs,
  Group DMs and smart history fetch logic"; "does not require any permissions
  or bots being created or approved by Workspace admins".
- Auth modes: `SLACK_MCP_XOXC_TOKEN` + `SLACK_MCP_XOXD_TOKEN` (tokens lifted
  from a logged-in browser session), `SLACK_MCP_XOXP_TOKEN` (user token),
  `SLACK_MCP_XOXB_TOKEN` (bot token).
- stdio and SSE transports; `SLACK_MCP_ADD_MESSAGE_TOOL` gates posting;
  `SLACK_MCP_TOOLS` selects a subset.

The xoxc/xoxd mode is what makes it popular and what makes it unshippable as a
first-party default: it impersonates the user's browser session, it bypasses
the admin approval Slack deliberately built, and it will break whenever Slack
changes its web tokens. As a *user-installed* connector it is fine. As a
Hearthscale default it is a support and trust liability.

The `modelcontextprotocol/servers` Slack server is archived / reference only.

---

## 3. MCP OAuth 2.1 — what a client must implement

Spec: <https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization>
(the current revision; the 2025-06-18 revision introduced RFC 9728 + RFC 8707).

State machine a client must run:

```
unauthenticated
  -> POST /mcp with no token
  -> 401 + WWW-Authenticate: Bearer resource_metadata="...", scope="..."
       (client MUST parse the header; if absent, MUST probe
        /.well-known/oauth-protected-resource/<path> then /.well-known/oauth-protected-resource)
  -> GET PRM -> authorization_servers[], scopes_supported[], resource
  -> GET AS metadata, in priority order:
       issuer with a path:  /.well-known/oauth-authorization-server/<path>
                            /.well-known/openid-configuration/<path>
                            <path>/.well-known/openid-configuration
       issuer without:      /.well-known/oauth-authorization-server
                            /.well-known/openid-configuration
     (client MUST support both mechanisms)
  -> if code_challenge_methods_supported is absent: MUST refuse to proceed
  -> client identity, in this priority order:
       1. pre-registered client information
       2. Client ID Metadata Document, if client_id_metadata_document_supported
       3. RFC 7591 dynamic registration, if registration_endpoint
       4. prompt the user for client details
  -> authorize: response_type=code, client_id, redirect_uri (loopback or https),
       code_challenge (S256), state, resource=<canonical MCP server URI>, scope
  -> token: grant_type=authorization_code, code, redirect_uri, client_id,
       code_verifier, resource
  -> Authorization: Bearer <token> on EVERY request; never in the query string
authorized
  -> 403 + WWW-Authenticate: error="insufficient_scope", scope="a b c"
  -> step-up re-authorization with the wider scope set, with a retry limit
```

Scope strategy: the `scope` from the challenge is authoritative; if absent,
use every `scopes_supported` from the PRM; if that is undefined, omit `scope`.

`resource` must be the canonical URI — no fragment, scheme required, and the
form without a trailing slash is preferred. "MCP clients **MUST** send this
parameter regardless of whether authorization servers support it."

### Client ID Metadata Documents (CIMD) — the direction of travel

DCR is now the *fallback* ("included for backwards compatibility"). The
recommended answer for a client with no prior relationship is CIMD: the
`client_id` **is** an HTTPS URL that serves the client's own metadata.

```json
{
  "client_id": "https://app.example.com/oauth/client-metadata.json",
  "client_name": "Example MCP Client",
  "client_uri": "https://app.example.com",
  "logo_uri": "https://app.example.com/logo.png",
  "redirect_uris": ["http://127.0.0.1:3000/callback",
                    "http://localhost:3000/callback"],
  "grant_types": ["authorization_code"],
  "response_types": ["code"],
  "token_endpoint_auth_method": "none"
}
```

Rules: https with a path component; `client_id`, `client_name`,
`redirect_uris` required; `client_id` must equal the document URL exactly.
Servers advertise support with `"client_id_metadata_document_supported": true`.
The spec also warns that CIMD cannot stop localhost impersonation on its own.

This is already Hearthscale canon (`PLATFORM.md` §8, "the hosted client
document ... one static JSON at an HTTPS URL we control ... its hash is pinned
in the shipped build"). **Neither GitHub nor Slack advertises it today**, so
it buys nothing for these two connectors — but it is what makes the *third*
and *fourth* connectors free.

### Gaps in `packages/platform/src/oauth.ts` against the spec

| Gap | Effect |
| --- | --- |
| No `WWW-Authenticate` parsing | Works by probing, but ignores the server's own pointer and its `scope` hint |
| No `code_challenge_methods_supported` check | Off-spec; would proceed against a non-PKCE server |
| No `scope` parameter at all | GitHub would issue a token with no scopes; Slack would refuse |
| `resource` taken from the config URL, not the PRM | Wrong for Slack (`/mcp` vs origin) |
| No CIMD | Decided but not built |
| No `403 insufficient_scope` step-up | A scope-widening server dead-ends |
| No `client_secret` support | Slack impossible, GitHub code-flow impossible |
| No device-code flow | The one path that makes GitHub work without a secret |

Adding **`scope`** and **`resource`-from-PRM** is the minimum for any real
remote connector. Everything else is per-target.

---

## 4. How other products ship defaults

**Claude Desktop.** Remote servers are added under Settings → Connectors → Add
custom connector: paste a URL, Streamable HTTP + OAuth, no config file. The
curated **Connector Directory** at `claude.com/connectors` had ~369 entries
across 11 categories by June 2026, and the in-app catalogue plus community and
desktop-extension entries reaches roughly 1,600; submission is a vendor review
process. Local servers use `claude_desktop_config.json` with the familiar
`{ "mcpServers": { "<name>": { "command": ..., "args": [...], "env": {...} } } }`.

**MCPB / desktop extensions.** <https://github.com/modelcontextprotocol/mcpb>
(MIT for existing code, Apache-2.0 for new contributions). A `.mcpb` file is a
zip holding a whole MCP server plus `manifest.json` — "spiritually similar to
Chrome extensions (.crx) or VS Code extensions (.vsix)". Server types: Node.js,
Python, or a compiled binary. Crucially: **"Node.js ships with Claude for
macOS and Windows, which means your bundle will work out-of-the-box for users
without requiring them to install additional runtimes."** CLI: `mcpb init`,
`mcpb pack`. Anthropic's own guidance is that desktop extensions are for local
files and sensitive data, remote MCP for internet-hosted services and public
APIs. Claude Desktop's MCPB support is gated to Team and Enterprise plans.

The lesson for Hearthscale: the industry answer to "the host cannot run
node" is *the host ships node*. Hearthscale is an Electron app; it already
contains a Node runtime. Using `process.execPath` with `ELECTRON_RUN_AS_NODE=1`
as the `command` for a bundled JS MCP server removes the dependency on a
system node entirely — and the memory note `desktop-e2e-drive-recipe` shows
this pattern is already understood in the repo.

**Cursor.** `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (global),
picked up without a restart. One-click installs are deep links:
`cursor://anysphere.cursor-deeplink/mcp/install?name=$NAME&config=$BASE64_ENCODED_CONFIG`
where the config is `JSON.stringify` of e.g. `{"type":"http","url":"..."}` then
base64. Docs: <https://cursor.com/docs/mcp/install-links>. VS Code has the
equivalent `vscode:mcp/install?...`.

**Zed.** `~/.config/zed/settings.json` (`%APPDATA%\Zed\settings.json` on
Windows) under a `context_servers` object, where each entry nests
`{"command": {"path": ..., "args": [...]}, "env": {...}, "source": "custom"}`.
Zed's native `context_servers` was stdio-only as of early 2026. Popular servers
are instead packaged as **Zed extensions** that bundle a context server, so the
user installs from the extension marketplace and no JSON is edited.

**The official MCP Registry.** <https://registry.modelcontextprotocol.io>,
repo <https://github.com/modelcontextprotocol/registry>. It defines
`server.json` (current schema
`https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json`)
covering server identity, packages, runtime configuration and capabilities,
plus a Registry API spec that private sub-registries can implement. If
Hearthscale ever wants a connector *directory* rather than two hard-coded
defaults, this is the catalogue to read rather than to invent.

The common shape across all four: **a small curated set of first-party
defaults, each one remote-HTTP-with-OAuth, plus an "add custom" escape hatch,
plus a directory for discovery.** Nobody hand-rolls per-vendor auth.

---

## 5. Remote HTTP versus bundled stdio, for Hearthscale specifically

| | Remote HTTP | Bundled stdio binary |
| --- | --- | --- |
| Process spawned | none | one per enabled connector |
| Windows sandbox | not applicable | unfenced (`canFenceConnectors()` is false) |
| Credentials | keychain token, refreshed by the daemon | keychain → env var, held by a third-party process |
| Install size | zero | ~15–30 MB per Go binary, per platform |
| Updates | vendor's, silent | Hearthscale's release cadence |
| Offline | dead | dead anyway (both call a cloud API) |
| Auth work | OAuth per vendor | a token the server handles |
| Prompt-injection surface | vendor-controlled tool descriptions, same either way | same |

Neither GitHub nor Slack works offline, so "local-first" is not an argument for
the bundled binary here. The decisive factors are *no process on Windows* and
*no shipped binaries to update* — both favour remote HTTP. The bundled binary
wins only if the vendor's auth is unusable by a public client, which is exactly
Slack's situation.

---

## Recommendation for Hearthscale

- **Ship GitHub only. One `http` connector at
  `https://api.githubcopilot.com/mcp/x/repos,issues,pull_requests` — pick the
  narrow toolset URLs, no trailing slash — authorised by the GitHub
  device-code flow with a shipped `clientId`.** This is the least new code:
  `ConnectorConfig` already carries `clientId`, discovery already lands on
  GitHub's metadata, and the device flow removes the client-secret blocker and
  the loopback listener at the same time. Register a **GitHub App** (not an
  OAuth App) so the user chooses which repositories, and turn on the device
  flow in its settings.
- **Add two small things to the OAuth relay before anything else: send `scope`,
  and take `resource` from the protected-resource document rather than from
  the configured URL.** Without `scope` GitHub issues a useless token; without
  the PRM `resource` no second vendor will work. Both are a few lines in
  `packages/platform/src/oauth.ts`.
- **Add `headers?: Record<string,string>` to the `http` transport** if
  `X-MCP-Lockdown: true` is wanted — it hides issue text written by strangers,
  which is a real prompt-injection defence for a product that pipes tool output
  into a 7–14B local model.
- **Do not ship a Slack default at launch.** It needs a Marketplace-published
  Slack app, a confidential client (`client_secret_post` only), a
  Hearthscale-hosted token-exchange endpoint to hold that secret, and a
  hard-coded scope subset to avoid a thirty-scope consent screen. That is four
  moving parts for one connector, and one of them puts a server between the
  user and their workspace — against the product's whole posture.
- **Instead, make "add a custom HTTP connector by URL" excellent**, the way
  Claude Desktop does, and let Slack arrive that way. `korotovsky/slack-mcp-server`
  (MIT, Go binary, `xoxp`/`xoxb` token) is a good *documented* recipe for users
  who want Slack now; it is not a good default.
- **Defer the hosted Client ID Metadata Document.** It is already decided in
  `PLATFORM.md` §8, but neither GitHub nor Slack advertises
  `client_id_metadata_document_supported`, so it buys nothing for the two
  launch connectors. Build it when the third connector arrives.

## Open questions

- **Is Hearthscale willing to register and maintain a GitHub App** (name,
  logo, privacy policy, verified publisher, device flow enabled) as part of
  launch, and to own the incident path if the client id is abused?
- **GitHub App or OAuth App?** The GitHub App gives per-repository consent and
  8-hour tokens; the OAuth App is simpler but its `repo` scope grants
  read/write on every private repository the user has. Which consent screen
  does the product want a first-time user to see?
- **Which GitHub toolsets are on by default**, and is the default read-only
  (`/readonly` suffix) with write as an explicit second step? This decides the
  first thing a new user can do, and the tool-definition token budget §8 warns
  about.
- **Slack at all?** If yes, the product owner must accept a Slack Marketplace
  submission (review lead time, ongoing compliance) *and* a Hearthscale-hosted
  token-exchange endpoint holding a client secret — a cloud dependency in a
  local-first product. If no, is a documented "bring your own Slack MCP server"
  recipe an acceptable launch answer?
- **Does the launch need a connector directory at all**, or do two defaults
  plus "add by URL" carry it? A directory means consuming
  `registry.modelcontextprotocol.io` and curating what appears, which is an
  ongoing editorial job, not a one-off build.
- **Is a shipped client secret ever acceptable?** GitHub's own binaries do it.
  Saying no here forces the device flow for GitHub and rules Slack out
  entirely; saying yes opens both but puts a rotatable credential in every
  installer.
