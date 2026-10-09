---
title: Build a connector
description: Package one MCP server that the person attaches to apps, bundled in the package or reached by address.
---

A connector is a package that holds one MCP server and nothing else. The person installs it once and attaches it to the apps that should use it; each attached app's agent then finds and calls its tools. Use a connector when your tools should be a server that other MCP clients can use too. Use a [headless app](/docs/developers/extensions/headless) when the tools belong in Hearthscale's app lifecycle and use its backend API, and give an app its own [MCP servers](/docs/developers/apps/mcp) when the server serves that app alone.

## Build a bundled connector

A connector's folder holds `app.json` and the JavaScript entry it names:

```text
scratch-echo/
  app.json
  server.mjs
```

```json title="app.json"
{
  "id": "scratch-echo",
  "name": "Scratch echo",
  "version": "1.0.0",
  "api": 6,
  "description": "An echo tool.",
  "environment": { "kind": "process" },
  "mcp": [{ "entry": "server.mjs" }]
}
```

What makes the package a connector is what its manifest holds: one entry in `mcp`, the fields of identity and listing (`id`, `name`, `version`, `api`, `description`, `icon`, `license`, `categories`, `payment`, `author`), `environment` and `$schema`, and nothing else. A manifest with any other field is a headless app, and one with two servers is refused.

| Field                 | Value                                                                                                                                                                                                                                                   |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mcp`                 | `[{ "entry": "server.mjs" }]`: a JavaScript file of the package that Hearthscale runs. Add `"env": ["API_KEY"]` for the secrets the person supplies, one environment variable each, in capital letters, digits and underscores, starting with a letter. |
| `environment.network` | The only hosts the server may reach. Absent, none.                                                                                                                                                                                                      |
| `icon`                | `icon.svg`, `icon.png` or a file under `assets/`, or `{ light, dark }` with one per colour scheme. Settings shows it beside the name.                                                                                                                   |

The entry imports only `@modelcontextprotocol/sdk`, `zod` and the Node modules Hearthscale gives a bundled server; bundle anything else into it. It starts no program and opens no socket of its own, so `hearthscale pack` and the Marketplace scan refuse an entry that imports another Node module, such as `child_process` or `net`. See [the environment of a bundled server](/docs/developers/apps/mcp#bundled) for what it may use.

```javascript title="server.mjs"
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const server = new McpServer({ name: 'scratch-echo', version: '1.0.0' });

server.registerTool(
  'echo',
  {
    title: 'Echo',
    description: 'Answers the given text back unchanged.',
    inputSchema: { text: z.string().describe('The text to echo') },
    annotations: { readOnlyHint: true },
  },
  async ({ text }) => ({ content: [{ type: 'text', text: `echo: ${text}` }] }),
);

await server.connect(new StdioServerTransport());
```

The official [MCP server guide](https://modelcontextprotocol.io/docs/develop/build-server) explains server construction. The server speaks over its standard streams, so stdout carries the protocol: write your own messages to stderr.

## Install it

Open **Settings → Connectors**. Under **Install a connector**, set **Connect to** to **A folder on this computer** and choose the folder. When its `env` names a secret, enter the variable's name as **Secret name** and its value as **Secret value**; the form takes one secret. Hearthscale copies the folder into its own connectors folder, keeps the secret in the keychain, and starts the server. The connector appears under its `name`, with its icon and its tools; attach it to an app under **Apps** on the connector's page.

Hearthscale never runs a command line from a form: a bundled connector is always a folder with an `app.json`.

## A remote server

A connector may name a remote server instead, by its address:

```json title="app.json"
{
  "id": "issues",
  "name": "Issues",
  "version": "1.0.0",
  "api": 6,
  "description": "Search and file issues.",
  "mcp": [{ "url": "https://mcp.example.com/mcp" }]
}
```

The address is `https:`, or `http:` on this computer, and Hearthscale reaches it over Streamable HTTP. Nothing of a remote connector runs on this computer, so its manifest has no `environment`.

The person can also connect any remote server with no package at all: under the same form, set **Connect to** to **A server address**, and enter a **Name** and the server's MCP endpoint, including its path, as the **Address**. The name is what people see, and the connector's id is made from it.

If the server uses OAuth, the person chooses **Sign in** on the connector's page and finishes in the browser; the token stays in the keychain. A server that needs a registered client and offers no way to register one says so. A server on this computer or the local network may name sign-in addresses there, over plain http as well; the sign-in of a server anywhere else never reaches this computer or the local network, whatever its metadata names. Every other sign-in address, the token and revocation endpoints included, must be https, or the sign-in is refused before it starts. Never put an access token in the address. On a computer with no window, [`hearthscale connector login`](/docs/developers/reference/cli#connector-login) signs a connector in from the terminal.

## Tool changes need review

Attaching a connector to an app accepts the tools it lists then, or, when the server has not listed its tools yet, the first list it gives, even an empty one. Hearthscale remembers each tool's description and its input and output schemas for that app. A new tool, or a changed one, waits until each attached app takes it, at that app's permission level: **Full access** and **Bypass all permissions** take it at once, **Auto** sends the change to the review, and **Supervised** asks the person, naming the connector and the app. Until the app takes the change, its agent is refused the new and changed tools in words, and its other tools keep working; a refusing review, or a card the person does not accept, leaves it so. The person can also switch a tool off on the connector's page, and **Review new tools** there raises the card again.

An app reaches an attached connector's tools through the [capability bus](/docs/developers/apps/capabilities): its agent finds them with `tool_search` and calls them with `tool_call`. A connector's tool always reaches a server, so under **Supervised** each call asks, and **Always allow** on the card lets that tool run without asking until it changes. MCP's `readOnlyHint` marks a tool as changing nothing; a tool without it is reviewed under **Auto**.

## Publish it

A connector is packed and listed like any package; see [Package an app](/docs/developers/publish/packaging). A listed connector installs from the Marketplace with one click. That install asks for no secret, so a connector whose `env` names one does not start after it: the connector shows **failed** with the words that the secret is not in the keychain.

## If it does not connect

Hearthscale keeps the connector's log: `hearthscale logs` follows the daemon's log, where each line the server wrote to stderr carries `[connector:<id>]`. After three quick failed starts the connector shows **failed**, and so does one that lost its connection and failed ten reconnects. Hearthscale runs its own copy of a folder, so fix the folder and install it again from **A folder on this computer**, which copies the folder over that copy. A file you deleted from the folder stays in the copy until you remove the connector and install it again. For a server address, fix the server and choose **Reconnect**.

If it connects but an app does not use it, check that it is attached, under **Apps** on the connector's page, and not switched off for that app, with the switch beside it under **Connectors** on the app's settings page or in the composer's **+** menu. A connector switched off for an app stays attached, and the app's agent sees none of its tools until the person switches it on again. When the tools an agent can call do not fit a small share of the model's context window, it sees each one as a short line, then only their names, then a count per source, and reads a tool's whole definition with `tool_search`.
