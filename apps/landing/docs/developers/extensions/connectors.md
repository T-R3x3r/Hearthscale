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

| Field                         | Value                                                                                     |
| ----------------------------- | ----------------------------------------------------------------------------------------- |
| `id`                          | Lowercase letters, digits and dashes.                                                     |
| `entry`                       | A JavaScript file the platform runs on its own Node.                                      |
| `endpoints`                   | The only hosts the server may reach. Absent, none.                                        |
| `env`                         | The secrets the person supplies at install, one environment variable each, `["API_KEY"]`. |
| `homepage`, `license`, `icon` | Listing details.                                                                          |

The entry requires only `@modelcontextprotocol/sdk` and Node's own modules; bundle anything else into it. The Marketplace scan refuses an entry that requires more.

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

Open **Settings → Connectors** and, under the form at the foot of the list, choose the folder. Hearthscale copies it into its own connectors folder, asks for the values of any `env` names, keeps them in the keychain, and starts the entry. The connector appears with its tools; attach it to an app on the connector's page.

:::figure{caption="The Install a connector section: a server address, or a folder on this computer."}
![Settings, Connectors: the Install a connector section with the kind Server address (http), an id field, an address field and an Install button.](/docs/images/dev-mcp-install.jpg)
:::

Hearthscale never runs a command line from a form: a stdio connector is always a folder with a `connector.json`.

## Connect an HTTP server

Under the same form, enter the server's MCP endpoint, including its path, and an id you will recognise. If the server uses OAuth, choose **Sign in** on the connector's page and finish in the browser; the token stays in the keychain. A server that needs a registered client and offers no way to register one says so. Never put an access token in the address.

## Tool changes need review

Hearthscale accepts a connector's tools the first time it lists them, and remembers each tool's description and schema. A new tool, or a changed one, waits for the person to review it before any agent sees it.

An app reaches an attached connector's tools through the [capability bus](/docs/developers/apps/capabilities): its agent searches, describes and calls them. Under **Supervised** the first call of a tool that changes something asks. MCP's `readOnlyHint` marks a tool as changing nothing; a tool without it asks.

## Publish it

A repository's `connectors/<id>/` folders are packed and listed with its apps; see [Package an extension](/docs/developers/publish/packaging#several). A listed connector installs from the Marketplace with one click.

## If it does not connect

Hearthscale keeps the connector's log: `hearthscale logs <id>` shows what the server wrote to stderr. After three quick failed starts the connector shows **failed**; fix it and choose **Reconnect**.

If it connects but an app does not use it, check that it is attached on the connector's page and not switched off for that app. A connector switched off for an app stays attached, and the app's agent sees none of its tools until the person switches it on again. A connector whose tools do not fit the model's context window is left out of that turn.
