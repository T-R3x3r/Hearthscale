---
title: MCP servers
description: Bring an MCP server with your app, bundled in the package or remote, and use its tools, views and resources as the app's own.
---

An app can bring MCP servers beside, or instead of, a backend of its own. Their tools become the app's tools, their `ui://` views its views, and their resources what its views read. An app built for ChatGPT is mostly this: an MCP server with views, which `hearthscale import` turns into an app; see [Port an OpenAI app](/docs/developers/start/port).

```json title="app.json"
"environment": { "kind": "process", "network": ["api.example.com"] },
"mcp": [{ "entry": "dist/server.mjs" }]
```

Hearthscale starts the app's servers when the app is enabled, keeps them while it is, and starts them again when the app is updated. A server has 30 seconds to start.

## A bundled server {#bundled}

`{ "entry": "dist/server.mjs" }` names a JavaScript file of the package that speaks MCP over its standard streams, as any stdio server does. Its kind is read as Node reads it: a `.mjs` file is an ES module and a `.cjs` file a CommonJS script, and a `.js` file is whatever the `type` of the nearest `package.json` above it says, else CommonJS. The package carries the folder that holds the entry, such as `dist/`, so the files the server reads beside it, such as the documents of its `ui://` views, come along, and it carries that `package.json` too. An entry at the package's root is carried with no folder.

The server runs in Hearthscale's own JavaScript engine, in the app's environment, with a confined part of Node, so a server built for ChatGPT runs unchanged:

| Node part           | What the server gets                                                                                                                                                                            |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `process`           | Its standard streams, `process.env`, `process.argv`, `process.platform`, `process.cwd()`, `process.nextTick` and `process.exit`.                                                                |
| `Buffer`, `path`    | As in Node. `path` is POSIX.                                                                                                                                                                    |
| `os`                | `os.homedir()` alone.                                                                                                                                                                           |
| `crypto`            | `createHash` with `sha1`, `sha256`, `sha512` or `md5`, and the web's `crypto.getRandomValues` and `crypto.randomUUID`.                                                                          |
| `fs`, `fs/promises` | `readFile`, `writeFile`, `appendFile`, `mkdir`, `rename`, `rm`, `unlink`, `rmdir`, `stat`, `lstat`, `readdir`, `access` and `existsSync`, in their sync and promise forms, and `promises.open`. |
| The web             | `fetch`, `URL`, `URLSearchParams`, `Headers`, `Request`, `Response`, timers, `TextEncoder`, `TextDecoder`, `AbortController`.                                                                   |

The server sees two folders and no other path: `/app`, its package, which it reads, and `/home`, its app's data folder, which it reads and writes and which is its home and its working folder. Read your own files relative to the entry, with `new URL('./app.html', import.meta.url)`, not relative to the working folder. A path elsewhere fails with `EACCES`.

Any other Node module is refused in words that name it, such as `a bundled MCP server cannot load node:child_process`: the server starts no program, opens no socket of its own and loads no native addon. `hearthscale pack` and the Marketplace scan refuse an entry that imports one, or requires it by name, in the same words. An import of a name the table does not list, such as `import { networkInterfaces } from 'node:os'`, fails when the module loads, with `The requested module 'node:os' does not provide an export named 'networkInterfaces'`, and `pack` and the scan refuse it in the same words. `fetch` reaches only the hosts of `environment.network`, through Hearthscale's relay, and sends `user-agent: Hearthscale` when the request names none. Not supported: package imports such as `#x`, `require` of an ES module, the callback forms of `fs`, file streams, `fs.watch`, `performance` and `setImmediate`.

Bundle the server and everything it imports, the MCP SDK and `zod` included, into the one entry file, with esbuild for `platform: "node"` or with the build your server already has. The Marketplace scan refuses an app's server that imports anything but the Node modules above: Hearthscale lends the MCP SDK and `zod` only to a [connector](/docs/developers/extensions/connectors)'s server.

```sh
npx esbuild src/server.mjs --bundle --platform=node --format=esm --outfile=dist/server.mjs
```

An uncaught error ends the server, and so does `process.exit`; Hearthscale starts it again, waiting longer after each failure, up to a minute. A server that fails its first three starts, or ten starts in a row after it has run, stays down until the app is updated, switched off and on again, or Hearthscale restarts.

### Secrets

`env` names the environment variables the server reads, each a secret of the app, named in capitals, digits and underscores and starting with a capital:

```json title="app.json"
"mcp": [{ "entry": "dist/server.mjs", "env": ["API_KEY"] }],
"uses": ["secrets"]
```

Hearthscale reads each one from the app's secrets in the system keychain when the server starts, and the server sees it in `process.env`. A secret that is not set keeps the server from starting. Your backend keeps the value with [`ctx.secrets.set`](/docs/developers/apps/storage#store-secrets), for example from a field of your view that calls a tool of yours; a connector's secret is entered on its install form instead.

## A remote server

`{ "url": "https://mcp.example.com/mcp" }` names a server Hearthscale reaches over Streamable HTTP: an `https:` address, or `http:` on this computer. The address is a consent fact on the enable card. A remote server of an app is reached with no sign-in and no headers of your own; for a server that needs a sign-in, publish it as a [connector](/docs/developers/extensions/connectors#a-remote-server), which the person signs in to.

## Tools

Every tool a server lists is a tool of the app. An agent calls it by a name that model APIs accept: the app's id, an underscore, and the tool's name with each character other than a letter, a digit, `_` or `-` as an underscore, so `cad.library` is `bits-and-bolts_cad_library`. A name past 64 characters, or one that meets another tool's name that way, is cut and ends in eight characters of a hash of the tool's own name. The server still receives `cad.library`. A server's tool with the name of a tool your manifest declares is hidden.

Hearthscale reads a tool's effects from its MCP annotations: a tool changes something unless `readOnlyHint` is `true`, and reaches out unless `openWorldHint` is `false`. These decide what asks, at each [permission level](/docs/developers/apps/permissions#levels), as a declared tool's `mutating` and `outbound` do. `_meta.ui.visibility` says who may call it: `["model"]` for the agents alone, `["app"]` for the app's own views alone, both when absent.

Your app's own agent finds the server's tools with `tool_search` and calls them with `tool_call`. Other apps' agents reach only the ones you offer, as with a tool you declare: list each under `capabilities.tools` by the name the server gives it, such as `"capabilities": { "tools": ["cad.library"] }`. Each offer is a consent fact on the enable card; see [the capability bus](/docs/developers/apps/capabilities). `agent.tools` names only core tools and the tools your manifest declares. A click inside your app's own view that fills a tab runs a tool of your bundled server at every level, inside the environment the person accepted for the app.

A call may run for 120 seconds; progress the server reports starts the clock again. A text part longer than 50,000 characters is cut, with the whole text kept as an asset, and so is a structured result read as JSON. A server's form elicitation, `elicitation/create` or `openai/elicitation/create`, shows as a card for the person to fill; see [Forms](/docs/developers/apps/permissions#forms).

## Views and resources

A tool whose `_meta.ui.resourceUri` names a `ui://` resource renders its result in that view, under the call, as any [result's view](/docs/developers/views/display#result) does. A surface whose `entry` is a `ui://` address opens that view in the rail or a tab:

```json title="app.json"
"surfaces": [
  { "id": "library", "kind": "view", "title": "Library", "entry": "ui://bits/app", "tool": "cad.library", "placements": ["rail"] }
]
```

A `ui://` view comes as the server writes it: Hearthscale adds no kit, and the view wears the person's look through the MCP Apps host context. Its network is the hosts of its own `_meta.ui.csp` that the app's `environment.network` covers. A view's `resources/read` of any address that is not an asset or an opened file goes to the app's servers.

## The log

A line the server writes that starts with `{`, on either stream, is read as an MCP message. Every other line goes to the daemon's log as a line of the app, `[app:<id>]`, so keep log lines from starting with `{`. `hearthscale logs <app id>` follows them.
