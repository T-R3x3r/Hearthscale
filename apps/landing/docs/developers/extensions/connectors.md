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

| Field                 | Value                                                                                                                                                                                             |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                  | Lowercase letters, digits and dashes, starting with a letter or a digit.                                                                                                                          |
| `name`                | The name people see, in Settings and in the transcript.                                                                                                                                           |
| `description`         | One or two sentences about the connector.                                                                                                                                                         |
| `version`             | Your version string; a release tag must match it.                                                                                                                                                 |
| `entry`               | A JavaScript file the platform runs on its own Node.                                                                                                                                              |
| `endpoints`           | The only hosts the server may reach. Absent, none.                                                                                                                                                |
| `env`                 | The secrets the person supplies at install, one environment variable each, in capital letters, digits and underscores: `["API_KEY"]`. See [Install it](#install-it).                              |
| `icon`                | `icon.svg`, `icon.png` or a file under `assets/`, or `{ light, dark }` with one per colour scheme. Settings shows it beside the name; absent, a plug mark.                                        |
| `homepage`, `license` | The Marketplace listing's homepage and licence. Without them, the listing shows the repository's address and the licence GitHub finds in its `LICENSE` file, which a listed repository must have. |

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

Open **Settings → Connectors**. Under **Install a connector**, set **Connect to** to **A folder on this computer** and choose the folder. When its `env` names a secret, enter the variable's name as **Secret name** and its value as **Secret value**; the form takes one secret. Hearthscale copies the folder into its own connectors folder, keeps the secret in the keychain, and starts the entry. The connector appears under its `name`, with its icon and its tools; attach it to an app under **Apps** on the connector's page.

Hearthscale never runs a command line from a form: a stdio connector is always a folder with a `connector.json`.

## Connect an HTTP server

Under the same form, set **Connect to** to **A server address**, and enter a **Name** and the server's MCP endpoint, including its path, as the **Address**. The name is what people see, and the connector's id is made from it. If the server uses OAuth, choose **Sign in** on the connector's page and finish in the browser; the token stays in the keychain. A server that needs a registered client and offers no way to register one says so. A server on this computer or the local network may name sign-in addresses there, over plain http as well; the sign-in of a server anywhere else never reaches this computer or the local network, whatever its metadata names. Every other sign-in address, the token and revocation endpoints included, must be https, or the sign-in is refused before it starts. Never put an access token in the address.

## Tool changes need review

Attaching a connector to an app accepts the tools it lists then, and Hearthscale remembers each tool's description and its input and output schemas for that app. A new tool, or a changed one, waits until each attached app takes it, at that app's permission level: **Full access** takes it at once, **Auto** sends the change to the review, and **Supervised** asks the person, naming the connector and the app. Until the app takes the change, its agent is refused the new and changed tools in words, and its other tools keep working; a refusing review, or a card the person does not accept, leaves it so. The person can also switch a tool off on the connector's page.

An app reaches an attached connector's tools through the [capability bus](/docs/developers/apps/capabilities): its agent searches, describes and calls them. A connector's tool always reaches a server, so under **Supervised** each call asks, and **Always allow** on the card lets that tool run without asking until it changes. MCP's `readOnlyHint` marks a tool as changing nothing; a tool without it is reviewed under **Auto**.

## Publish it

A repository's `connectors/<id>/` folders are packed and listed with its apps; see [Package an extension](/docs/developers/publish/packaging#several). A listed connector installs from the Marketplace with one click. That install asks for no secret, so a connector whose `env` names one does not start after it: the connector shows **failed** with the words that the secret is not in the keychain.

## If it does not connect

Hearthscale keeps the connector's log: `hearthscale logs` follows the daemon's log, where each line the server wrote to stderr carries `[connector:<id>]`. After three quick failed starts the connector shows **failed**. Hearthscale runs its own copy of a folder, so fix the folder and install it again from **A folder on this computer**, which copies the folder over that copy. A file you deleted from the folder stays in the copy until you remove the connector and install it again. For a server address, fix the server and choose **Reconnect**.

If it connects but an app does not use it, check that it is attached, under **Apps** on the connector's page, and not switched off for that app, with the switch beside it under **Connectors** on the app's settings page or in the composer's **+** menu. A connector switched off for an app stays attached, and the app's agent sees none of its tools until the person switches it on again. When the tools an agent can call do not fit a small share of the model's context window, it sees each one as a short line, then only their names, then a count per source, and reads a tool's whole definition with `tool_search`.
