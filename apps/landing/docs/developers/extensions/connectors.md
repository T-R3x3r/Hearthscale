---
title: Build an MCP connector
description: Package a tool server that Hearthscale runs on its own Node, or connect a remote one.
---

Use MCP when your tools should run as an independent server that other MCP clients can use too. Use a [Hearthscale plugin](/docs/developers/extensions/plugins) when the tools should live in Hearthscale's app lifecycle and use its backend API.

Hearthscale runs a **stdio** server from a folder it copies, on its own Node, in an environment that reaches only the hosts the folder declares; and it connects to a remote **Streamable HTTP** server by address. It uses their tools; resources and prompts are not used.

## Build a stdio connector

A connector folder holds `connector.json` and the JavaScript entry it names:

```text
scratch-echo/
  connector.json
  server.mjs
```

```json title="connector.json"
{
  "id": "scratch-echo",
  "name": "Scratch echo",
  "description": "An echo tool and a shout tool.",
  "version": "1.0.0",
  "entry": "server.mjs",
  "endpoints": ["example.com"]
}
```

| Field                 | Value                                                                                                                                                      |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                  | Lowercase letters, digits and dashes.                                                                                                                      |
| `name`                | The name people see, in Settings and in the transcript.                                                                                                    |
| `description`         | One or two sentences about the connector.                                                                                                                  |
| `version`             | Your version string; a release tag must match it.                                                                                                          |
| `entry`               | A JavaScript file the platform runs on its own Node.                                                                                                       |
| `endpoints`           | The only hosts the server may reach. Absent, none.                                                                                                         |
| `env`                 | The secrets the person supplies at install, one environment variable each, `["API_KEY"]`.                                                                  |
| `icon`                | `icon.svg`, `icon.png` or a file under `assets/`, or `{ light, dark }` with one per colour scheme. Settings shows it beside the name; absent, a plug mark. |
| `homepage`, `license` | Listing details.                                                                                                                                           |

The entry imports only `@modelcontextprotocol/sdk`, `zod` and Node's own modules; bundle anything else into it. It starts no program of its own, so it never names `child_process`, `npx` or `uvx`. The Marketplace scan refuses an entry that does.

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

The official [MCP server guide](https://modelcontextprotocol.io/docs/develop/build-server) explains server construction and the other SDKs. With stdio, stdout carries the protocol, so write your own messages to stderr.

## Install it

Open **Settings → Connectors**. Under **Install a connector**, set **Connect to** to **A folder on this computer**, choose the folder, and give the value of a secret its `env` names, by the variable's name. Hearthscale copies the folder into its own connectors folder, keeps the secret in the keychain, and starts the entry. The connector appears under its `name`, with its icon and its tools; attach it to an app under **Apps** on the connector's page.

:::figure{caption="The Install a connector section: a server address, or a folder on this computer."}
![Settings, Connectors: the Install a connector section with the kind Server address (http), an id field, an address field and an Install button.](/docs/images/dev-mcp-install.jpg)
:::

Hearthscale never runs a command line from a form: a stdio connector is always a folder with a `connector.json`.

## Connect an HTTP server

Under the same form, set **Connect to** to **A server address**, and enter a **Name** and the server's MCP endpoint, including its path, as the **Address**. The name is what people see, and the connector's id is made from it. If the server uses OAuth, choose **Sign in** on the connector's page and finish in the browser; the token stays in the keychain. A server that needs a registered client and offers no way to register one says so. A server on this computer or the local network may name sign-in addresses there, over plain http as well; the sign-in of a server anywhere else never reaches this computer or the local network, whatever its metadata names. Every other sign-in address, the token and revocation endpoints included, must be https, or the sign-in is refused before it starts. Never put an access token in the address.

## Tool changes need review

Attaching a connector to an app accepts the tools it lists then, and Hearthscale remembers each tool's description for that app. A new tool, or a changed one, waits until each attached app takes it, at that app's permission level: **Full access** takes it at once, **Auto** sends the change to the review and keeps the old tools when the review refuses, and **Supervised** asks the person, naming the connector and the app. Until an app takes the change, the changed tools are refused to its agent in words. The person can also switch a tool off on the connector's page.

An app reaches an attached connector's tools through the [capability bus](/docs/developers/apps/capabilities): its agent searches, describes and calls them. A connector's tool always reaches a server, so under **Supervised** each call asks, and **Always allow** on the card lets that tool run without asking until it changes. MCP's `readOnlyHint` marks a tool as changing nothing; a tool without it is reviewed under **Auto**.

## Publish it

A repository's `connectors/<id>/` folders are packed and listed with its apps; see [Package an extension](/docs/developers/publish/packaging#several). A listed connector installs from the Marketplace with one click.

## If it does not connect

Hearthscale keeps the connector's log: `hearthscale logs` follows the daemon's log, where each line the server wrote to stderr carries `[connector:<id>]`. After three quick failed starts the connector shows **failed**. Hearthscale runs its own copy of a folder, so fix the folder and install it again from **A folder on this computer**, which replaces the copy; for a server address, fix the server and choose **Reconnect**.

If it connects but an app does not use it, check that it is attached on the connector's page and not switched off for that app. A connector switched off for an app stays attached, and the app's agent sees none of its tools until the person switches it on again. A connector whose tools do not fit the model's context window is left out of that turn.
