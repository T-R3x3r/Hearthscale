---
title: Add an MCP server
description: Bundle an MCP server in your app or connect a remote one, and use its tools, views and resources as your app's.
---

Your app can include MCP servers, with or without its own backend. Their tools become your app's tools, their `ui://` views become its views, and your views can read the servers' resources. An app built for ChatGPT is mostly an MCP server with views, and `hearthscale import` turns it into an app; see [Port an OpenAI app](/docs/developers/start/port).

```json title="app.json"
"environment": { "kind": "process", "network": ["api.example.com"] },
"mcp": [{ "entry": "dist/server.mjs" }]
```

Hearthscale starts your app's servers when the app is enabled, keeps them running while it is enabled, and restarts them when the app is updated. A bundled server has 30 seconds to start. The MCP handshake has a separate 30-second timeout.

## Bundle a server in the package {#bundled}

`{ "entry": "dist/server.mjs" }` names a JavaScript file in the package that speaks MCP over standard input and output, like any stdio server. Hearthscale reads the module type as Node does:

- A `.mjs` file is an ES module.
- A `.cjs` file is a CommonJS script.
- A `.js` file follows the `type` of the nearest `package.json` above it, and is CommonJS without one.

The package includes the entry's folder, such as `dist/`, and that `package.json`. This includes files alongside the entry, such as the HTML documents for its `ui://` views. An entry at the package's root is included without a folder.

A bundled server runs only where Hearthscale can enforce the environment's network limits. On a computer where it cannot, the server does not run.

### Node APIs a bundled server can use

The server runs in Hearthscale's JavaScript engine, in your app's environment, with a limited set of Node APIs. A server built for ChatGPT can run unchanged if it uses only these APIs.

| Node API            | What the server gets                                                                                                                                                                            |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `process`           | The standard streams, `process.env`, `process.argv`, `process.platform`, `process.cwd()`, `process.nextTick`, `process.exit` and `process.exitCode`.                                            |
| `Buffer`, `path`    | Node-compatible `Buffer` and POSIX path operations. `path.win32` also uses POSIX semantics. `node:path/posix` and `node:path/win32` cannot be loaded.                                           |
| `os`                | Only `os.homedir()`.                                                                                                                                                                            |
| `crypto`            | `node:crypto` exports only `createHash`, with `sha1`, `sha256`, `sha512` or `md5`. The global `crypto` has `getRandomValues` and `randomUUID`.                                                  |
| `fs`, `fs/promises` | `readFile`, `writeFile`, `appendFile`, `mkdir`, `rename`, `rm`, `unlink`, `rmdir`, `stat`, `lstat`, `readdir`, `access` and `existsSync`, in their sync and promise forms, and `promises.open`. |
| Web APIs            | `fetch`, `URL`, `URLSearchParams`, `Headers`, `Request`, `Response`, timers, `TextEncoder`, `TextDecoder`, `AbortController`.                                                                   |

The server sees two folders and no other path:

- `/app` is its package. The server can read it.
- `/home` is your app's data folder. The server can read and write it, and it is the server's home and working folder.

A path anywhere else fails with `EACCES`. Read your own files relative to the entry, with `new URL('./app.html', import.meta.url)`, not relative to the working folder.

Any other Node module fails with an error that names it, such as `a bundled MCP server cannot load node:child_process`. The server cannot start a program, open a socket or load a native addon. `hearthscale pack` and the Marketplace scan refuse an entry that imports such a module or requires it by name, with the same error.

An import of a name the table does not list, such as `import { networkInterfaces } from 'node:os'`, fails when the module loads, with `The requested module 'node:os' does not provide an export named 'networkInterfaces'`. `pack` and the scan refuse it with the same error.

`fetch` reaches only the hosts in `environment.network`, through Hearthscale's relay. It sends `user-agent: Hearthscale` if the request sets none.

Not supported: package imports such as `#x`, `require` of an ES module, the callback forms of `fs`, file streams, `fs.watch`, `performance` and `setImmediate`.

### Bundle the server into one file

Bundle the server and everything it imports, including the MCP SDK and `zod`, into the one entry file. Use esbuild with `platform: "node"`, or the build your server already has. The Marketplace scan refuses an app's server that imports anything other than the Node modules above. Hearthscale provides the MCP SDK and `zod` only to a [connector](/docs/developers/extensions/connectors)'s server.

```sh
npx esbuild src/server.mjs --bundle --platform=node --format=esm --outfile=dist/server.mjs
```

### Restarts after a crash

An uncaught error, an unhandled rejection or `process.exit` ends the server. It also ends when it is idle and no longer reads standard input. Hearthscale then starts it again:

- Before the server has started once, Hearthscale waits 2 seconds between tries.
- After that, it waits 1 second and doubles the wait after each failure, up to a minute.

If a server fails its first three starts, or ten starts in a row after it has run, it stays down until one of these:

- the app is updated;
- the app is disabled and enabled again;
- Hearthscale restarts.

### Pass secrets to the server {#secrets}

`env` names the environment variables the server reads. Each one is a secret of your app. A name has capital letters, digits and underscores, and starts with a capital letter.

```json title="app.json"
"mcp": [{ "entry": "dist/server.mjs", "env": ["API_KEY"] }],
"uses": ["secrets"]
```

When the server starts, Hearthscale reads each variable from your app's secrets in the system keychain, and the server gets it in `process.env`. `env` itself needs no entry in `uses`.

Your backend stores the value with [`ctx.secrets.set`](/docs/developers/apps/storage#store-secrets), which needs `secrets` in `uses`, for example from a field in your view that calls one of your tools. A connector's secret is entered on its install form instead.

If a secret is not set, the server does not start, and Hearthscale shows it as unavailable with the reason `the secret API_KEY is not set`. Setting the secret after that failure does not restart the server. The server starts again when the app is updated, disabled and enabled again, or Hearthscale restarts.

## Connect a remote server {#a-remote-server}

`{ "url": "https://mcp.example.com/mcp" }` names a server that Hearthscale reaches over Streamable HTTP. The address is `https:`, or `http:` on this computer. The enable card lists the address under **Would allow**.

Hearthscale connects to your app's remote server with no sign-in and none of your own headers. For a server that needs a sign-in, publish it as a [connector](/docs/developers/extensions/connectors#a-remote-server), which the user signs in to.

## Use the server's tools {#tools}

Every tool a server lists is a tool of your app. An agent calls it by a name that model APIs accept: the app's id, an underscore, and the tool's name with every character other than an ASCII letter, a digit, `_` or `-` changed to an underscore. So `cad.library` is `bits-and-bolts_cad_library`.

- If the name exceeds 64 characters, Hearthscale keeps its first 55 characters and appends `_` plus eight hexadecimal characters from the SHA-256 hash of the original tool name. If replacing characters creates a collision with another tool of the app, the changed name gets the same suffix, with its prefix shortened to at most 55 characters.
- The server still receives `cad.library`.
- If a server's tool has the name of a tool your manifest declares, the server's tool is hidden.

Hearthscale reads a tool's effects from its MCP annotations. Hearthscale treats a tool as mutating unless `readOnlyHint` is `true`, and as outbound unless `openWorldHint` is `false`. These effects determine which calls need approval at each [permission level](/docs/developers/apps/permissions#levels), as `mutating` and `outbound` do for a declared tool. `_meta.ui.visibility` sets who can call the tool: `["model"]` for agents only, `["app"]` for your app's views only, and both if it is absent.

Your app's agent finds the server's tools with `tool_search` and calls them with `tool_call`. `agent.tools` names only core tools and the tools your manifest declares.

Other apps' agents reach only the tools you offer, as for a tool you declare. List each one under `capabilities.tools` by the name the server gives it, such as `"capabilities": { "tools": ["cad.library"] }`. The enable card lists each offer under **Would allow**; see [Share tools with other apps](/docs/developers/apps/capabilities).

A click in one of your app's views outside a conversation, such as a view in a tab or the rail, runs a tool of your bundled server at every level, inside the environment the user accepted for the app.

A call can run for 120 seconds. Each progress report from the server resets the timeout. A text part longer than 50,000 characters is cut, and Hearthscale keeps the whole text as an asset. If the result has no text part, the model reads the structured result as JSON, truncated after 50,000 characters without creating an overflow asset. A form request from the server, `elicitation/create` or `openai/elicitation/create`, shows as a card for the user to fill in; see [Forms](/docs/developers/apps/permissions#forms).

## Show the server's views {#views-and-resources}

```json title="app.json"
"surfaces": [
  { "id": "library", "kind": "view", "title": "Library", "entry": "ui://bits/app", "tool": "cad.library", "placements": ["rail"] }
]
```

If a tool's `_meta.ui.resourceUri` names a `ui://` resource, the tool's result shows in that view under the call, like any [view under a result](/docs/developers/views/display#result). A surface whose `entry` is a `ui://` address opens that view in the rail or a tab, as in the example.

Hearthscale shows a `ui://` view exactly as the server writes it and adds no UI kit. The view gets the user's theme through the MCP Apps host context. The view can reach the hosts in its own `_meta.ui.csp` that `environment.network` covers. A view's `resources/read` of any address that is not an asset or an opened file goes to your app's servers.

## Write to the log {#the-log}

Hearthscale reads each line on standard output that starts with `{` as an MCP message, and drops it if it is not one. Every other line on standard output, and every line on standard error, goes to the daemon's log as a line of your app, marked `[app:<id>]`. Write logs to standard error, or avoid starting log lines on standard output with `{`. `hearthscale logs <app id>` follows these lines.
