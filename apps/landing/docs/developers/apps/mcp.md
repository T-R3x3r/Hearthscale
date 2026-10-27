---
title: Add an MCP server
description: Bundle an MCP server in your app or connect a remote one, and use its tools, views and resources as your app's.
---

Bundle an MCP server or connect a remote one. Its tools, MCP Apps views and
resources become part of your app, with or without a backend.
To import an existing package, see [Port an OpenAI app](/docs/developers/start/port).

```json title="app.json"
"environment": { "kind": "process", "network": ["api.example.com"] },
"mcp": [{ "entry": "dist/server.mjs" }]
```

Servers run while the app is enabled and restart on updates. Bundled servers
have 30 seconds to start, followed by a separate 30-second MCP handshake timeout.

## Bundle a server in the package {#bundled}

Set `entry` to a packaged JavaScript file that speaks MCP over stdio:

- `.mjs`: ES module.
- `.cjs`: CommonJS.
- `.js`: follows the nearest parent `package.json`'s `type`; otherwise CommonJS.

Packaging includes the entry's folder and that `package.json`, including
view documents beside the entry. A root-level entry is included without a folder.
The server runs only on computers where Hearthscale can enforce its network limits.

### Node APIs a bundled server can use

Bundled servers run in Hearthscale's JavaScript engine with these APIs:

| Node API            | What the server gets                                                                                                                                                                            |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `process`           | The standard streams, `process.env`, `process.argv`, `process.platform`, `process.cwd()`, `process.nextTick`, `process.exit` and `process.exitCode`.                                            |
| `Buffer`, `path`    | Node-compatible `Buffer` and POSIX path operations. `path.win32` also uses POSIX semantics. `node:path/posix` and `node:path/win32` cannot be loaded.                                           |
| `os`                | Only `os.homedir()`.                                                                                                                                                                            |
| `crypto`            | `node:crypto` exports only `createHash`, with `sha1`, `sha256`, `sha512` or `md5`. The global `crypto` has `getRandomValues` and `randomUUID`.                                                  |
| `fs`, `fs/promises` | `readFile`, `writeFile`, `appendFile`, `mkdir`, `rename`, `rm`, `unlink`, `rmdir`, `stat`, `lstat`, `readdir`, `access` and `existsSync`, in their sync and promise forms, and `promises.open`. |
| Web APIs            | `fetch`, `URL`, `URLSearchParams`, `Headers`, `Request`, `Response`, timers, `TextEncoder`, `TextDecoder`, `AbortController`.                                                                   |

The server can read `/app` (its package) and read or write `/home` (its data,
home and working folder). Other paths fail with `EACCES`. Read package files
relative to the entry, using `new URL('./app.html', import.meta.url)`.

Other Node modules and unlisted exports are rejected at load time, during
packaging and by the Marketplace scan. Servers cannot start programs, open
sockets or load native addons.

`fetch` uses Hearthscale's relay and reaches only `environment.network`
hosts. It adds `user-agent: Hearthscale` unless the request sets one.

Unsupported: package imports such as `#x`, `require` of ES modules, callback
`fs` APIs, file streams, `fs.watch`, `performance` and `setImmediate`.

### Bundle the server into one file

Bundle all dependencies, including the MCP SDK and `zod`, into the entry:

```sh
npx esbuild src/server.mjs --bundle --platform=node --format=esm --outfile=dist/server.mjs
```

Only the listed Node modules may remain external. Hearthscale supplies the
MCP SDK and `zod` directly only to [connector](/docs/developers/extensions/connectors) servers.

### Restarts after a crash

An uncaught error, unhandled rejection, `process.exit`, or idle server that
stops reading stdin ends the server. Hearthscale retries every 2 seconds
until the first successful start. Later failures use a 1-second delay,
doubling up to a minute.

After three failed initial starts or ten consecutive later failures, retries
stop until the app is updated, disabled and enabled again, or Hearthscale restarts.

### Pass secrets to the server {#secrets}

```json title="app.json"
"mcp": [{ "entry": "dist/server.mjs", "env": ["API_KEY"] }],
"uses": ["secrets"]
```

`env` names app secrets to load into `process.env` at startup. Names use
capital letters, digits and underscores, starting with a capital letter.

The user enters each value under **Secrets** on the app's page in
**Settings**, which starts the servers again with them. Your backend can
also save values with [`ctx.secrets.set`](/docs/developers/apps/storage#store-secrets),
which requires `secrets` in `uses`. `env` itself requires no `uses` entry.
Connector secrets are entered under **Secrets** on the connector's page.

A missing secret prevents startup. A secret your backend sets does not
restart the servers: update the app, disable and enable it, or restart
Hearthscale.

## Connect a remote server {#a-remote-server}

```json title="app.json"
"mcp": [{ "url": "https://mcp.example.com/mcp" }]
```

Remote servers use Streamable HTTP over `https:`, or `http:` on this computer.
Users review the address before enabling. App servers receive no custom
headers.

A server that refuses for want of a sign-in shows **Not signed in** under
**Servers** on the app's settings page, and **Sign in** signs the app in
through its own [sign-ins](/docs/developers/apps/sign-in): the server's
discovery names the issuer and its endpoints, or the entry's `oauth` names
them for a server that publishes none, as a
[connector's](/docs/developers/extensions/connectors#sign-in-to-a-server-with-oauth)
does. The sign-in and its refresh reach only the hosts of those endpoints, and
each request to the server then carries the token.

## Tool changes need review {#tool-review}

The app takes each server's first tool list once it is enabled. A server that
connects later, after a sign-in for example, has its own first list taken
then. A tool a server adds or changes later follows the app's permission
level, as a connector's does: **Supervised** asks, **Auto** reviews the
change, and **Full access** or **Bypass all permissions** takes it. Until then
its calls are refused, and **Review new tools** under **Servers** asks again.

## Use the server's tools {#tools}

Models see tool names prefixed with the app ID. Characters outside ASCII
letters, digits, `_` and `-` become underscores: `cad.library` becomes
`bits-and-bolts_cad_library`. Servers receive the original name.

Names over 64 characters use the first 55 plus `_` and eight hexadecimal
characters from the original name's SHA-256 hash. Collisions get the same
suffix with a prefix of at most 55 characters. Manifest tools take precedence
over server tools with the same name.

MCP annotations determine [permissions](/docs/developers/apps/permissions#levels):

- Tools are mutating unless `readOnlyHint: true`.
- Tools are outbound unless `openWorldHint: false`.
- `_meta.ui.visibility` allows agents with `["model"]`, views with `["app"]`,
  or both when absent.

Your agent discovers server tools with `tool_search` and calls them through
`tool_call`. Do not put server tools in `agent.tools`. To share them with
other apps, list their original names in `capabilities.tools`; see
[Share tools](/docs/developers/apps/capabilities).

A click in a view outside a conversation runs a bundled server's tool at
every level, within the app's accepted environment.

Calls time out after 120 seconds without a progress report. Text parts over
50,000 characters are truncated, with the full text saved as an asset.
Results without text use structured JSON, also truncated at 50,000 characters
but without an overflow asset. `elicitation/create` and
`openai/elicitation/create` show [forms](/docs/developers/apps/permissions#forms).

## Show the server's views {#views-and-resources}

```json title="app.json"
"surfaces": [
  { "id": "library", "kind": "view", "title": "Library", "entry": "ui://bits/app", "tool": "cad.library", "placements": ["rail"] }
]
```

A tool's `_meta.ui.resourceUri` displays a `ui://` view under its result.
Use the same URI as a surface's `entry` to open it in the rail or a tab.

Server views receive the theme through MCP Apps host context; Hearthscale
adds no UI kit. Network hosts must appear in both the view's `_meta.ui.csp`
and `environment.network`. Resource reads go to the app's servers, except
reads of assets or opened files.

## Write to the log {#the-log}

Write logs to stderr. Stdout lines starting with `{` are treated as MCP
messages and discarded if invalid. All other lines reach the daemon's log
under `[app:<id>]`. Follow them with `hearthscale logs <app id>`.
