---
title: Build a connector
description: Package one MCP server, bundled or reached by address, that the user attaches to apps.
---

A connector packages one MCP server. Users install it once and attach it to the apps whose agents should use its tools.

- Build a connector to provide tools through a server that other MCP clients can use too.
- Build a [headless app](/docs/developers/extensions/headless) when the tools belong in Hearthscale's app lifecycle and use its backend API.
- Add [MCP servers](/docs/developers/apps/mcp) to an app when the server serves that app alone.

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

A package is a connector when its manifest holds only these fields:

- Exactly one entry in `mcp`.
- Identity and listing fields: `id`, `name`, `version`, `api`, `description`, `icon`, `license`, `categories`, `payment` and `author`.
- `environment` and `$schema`, where needed.

A manifest with additional fields defines an app. It is headless unless it has a surface in the rail or a tab. A connector cannot declare two servers.

| Field                 | Value                                                                                                                                                                                                                                                           |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mcp`                 | `[{ "entry": "server.mjs" }]`: a JavaScript file of the package that Hearthscale runs. Add `"env": ["API_KEY"]` for the secrets the user supplies, one environment variable each. A name has capital letters, digits and underscores, and starts with a letter. |
| `environment.network` | The only hosts the server can reach. Without it, none.                                                                                                                                                                                                          |
| `icon`                | `icon.svg`, `icon.png` or a file under `assets/`, or `{ light, dark }` with one for each colour scheme. Settings shows it beside the name.                                                                                                                      |

The entry can import `@modelcontextprotocol/sdk`, `zod` and the Node modules Hearthscale provides to bundled servers. Bundle any other dependencies into the entry. The server cannot start programs or open sockets, so `hearthscale pack` and the Marketplace scan reject imports such as `child_process` and `net`. See [the environment of a bundled server](/docs/developers/apps/mcp#bundled) for the available APIs.

```javascript title="server.mjs"
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const server = new McpServer({ name: 'scratch-echo', version: '1.0.0' });

server.registerTool(
  'echo',
  {
    title: 'Echo',
    description: 'Returns the text with an echo: prefix.',
    inputSchema: { text: z.string().describe('The text to echo') },
    annotations: { readOnlyHint: true },
  },
  async ({ text }) => ({ content: [{ type: 'text', text: `echo: ${text}` }] }),
);

await server.connect(new StdioServerTransport());
```

The official [MCP server guide](https://modelcontextprotocol.io/docs/develop/build-server) explains how to build a server. The server communicates over its standard streams. Keep stdout for protocol messages and write your own log messages to stderr.

## Install a connector from a folder {#install-it}

1. Open **Settings → Connectors**.
2. Under **Install a connector**, set **Connect to** to **A folder on this computer**, then click **Choose folder** and select your package folder.
3. If the manifest's `env` names a secret, enter the variable's name as **Secret name** and its value as **Secret value**. The form takes one secret.
4. Click **Install**.

Hearthscale copies the package into its connectors folder, stores the secret in the keychain, and starts the server. The connector appears under its `name`, with its icon and tools. To attach it to an app, use **Apps** on the connector's page.

Hearthscale never runs a command line from a form. A bundled connector is always a folder with an `app.json`.

## Connect a remote server {#a-remote-server}

A connector can name a remote server by its address instead:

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

Use an `https:` address, or `http:` for a server on this computer. Hearthscale connects over Streamable HTTP. No part of a remote connector runs locally, so its manifest has no `environment`.

Users can also connect a remote server without a package. In the same form, choose **A server address** under **Connect to**, enter a **Name** and the server's full MCP endpoint as the **Address**, then click **Install**. Include the endpoint's path. Hearthscale displays the name and uses it to generate the connector's ID.

## Sign in to a server with OAuth

If the server uses OAuth, choose **Sign in** on the connector's page and finish signing in through the browser. Hearthscale stores the token in the keychain. If the server requires a registered client but offers no way to register one, sign-in fails with an error explaining this requirement.

- A server on this computer or the local network can use sign-in addresses there, including plain `http` addresses.
- Sign-in for a server outside the local network cannot reach this computer or the local network, regardless of its metadata.
- All other sign-in addresses, including token and revocation endpoints, must use `https`. Otherwise Hearthscale refuses sign-in before it starts.

Never put an access token in the address. On a computer with no window, [`hearthscale connector login`](/docs/developers/reference/cli#connector-login) signs a connector in from the terminal.

## Tool changes need review

When the user attaches a connector to an app, the app accepts the tools the server lists then. If the server has not listed its tools yet, the app accepts the first list it gives, even an empty one. Hearthscale remembers each tool's description and its input and output schemas for that app.

A new or changed tool waits for approval at each attached app's permission level:

- **Full access** and **Bypass all permissions** accept it immediately.
- **Auto** sends the change for automatic review.
- **Supervised** asks the user. The card title starts with **New tools from**, followed by the connector's ID, and the card names the app.

Until the change is approved, calls to new or changed tools return an error. Other tools keep working. A failed review or an unanswered approval card leaves those tools blocked. Users can also switch off individual tools on the connector's page, or choose **Review new tools** to request approval again.

## How apps call a connector's tools

An agent finds an attached connector's tools with `tool_search` and calls them with `tool_call`, just like [tools shared between apps](/docs/developers/apps/capabilities).

A connector tool always sends a request to a server. Unless a lasting grant covers the call, **Supervised** asks for approval and **Auto** reviews it, even when the tool has MCP's `readOnlyHint`. Choose **Always allow** followed by the tool's title on the card to let that tool run without asking or review until its definition changes. `readOnlyHint` marks a tool that changes nothing; the connector's page labels it **Read only.**

## Publish a connector {#publish-it}

Package and list a connector as described in [Package an app](/docs/developers/publish/packaging). A listed connector installs from the Marketplace with one click, but that flow doesn't collect secrets. If its `env` names a secret that isn't already stored, the connector cannot start. It shows **Failed**, with the error `secret connector:<id>/<NAME> is not in the keychain`.

## If the connector does not connect {#if-it-does-not-connect}

Run `hearthscale logs` to follow the daemon's log. Each line the connector server writes to stderr is marked `[connector:<id>]`.

The connector shows **Failed** after three quick failed starts, or after losing its connection and failing to reconnect ten times.

- **A folder.** Hearthscale runs a copy of your package. Fix the source folder and install it again using **A folder on this computer** to overwrite that copy. Files you deleted from the source remain in the installed copy until you remove the connector and install it again.
- **A server address.** Fix the server and choose **Reconnect**.

If the connector connects but an app does not use it, check two things:

- It is attached to the app, under **Apps** on the connector's page.
- It is not switched off for that app. The switch is beside it under **Connectors** on the app's settings page, and in the composer's **+** menu.

A connector switched off for an app stays attached, and the app's agent sees none of its tools until the user switches it on again.

Hearthscale limits the tool list to a small share of the model's context window. If the full definitions don't fit, it shows a short line per tool, then only names, then a count per source. The agent uses `tool_search` to read a tool's full definition.
