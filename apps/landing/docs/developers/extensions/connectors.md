---
title: Build a connector
description: Package one MCP server, bundled or reached by address, that the user attaches to apps.
---

A connector packages one MCP server. Users install it and attach it to apps whose agents should use its tools. Use a [headless app](/docs/developers/extensions/headless) for tools built with Hearthscale's backend API, or [bundle MCP servers in an app](/docs/developers/apps/mcp) for that app alone.

## Build a bundled connector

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
  "api": 7,
  "description": "An echo tool.",
  "environment": { "kind": "process" },
  "mcp": [{ "entry": "server.mjs" }]
}
```

A connector declares exactly one `mcp` entry, identity and listing fields, and optionally `environment` and `$schema`. Adding other fields makes it an app. See [manifest fields](/docs/developers/apps/manifest).

| Field                 | Value                                                                                                                                                                                                                                                           |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mcp`                 | `[{ "entry": "server.mjs" }]`: a JavaScript file of the package that Hearthscale runs. Add `"env": ["API_KEY"]` for the secrets the user supplies, one environment variable each. A name has capital letters, digits and underscores, and starts with a letter. |
| `environment.network` | The only hosts the server can reach. Without it, none.                                                                                                                                                                                                          |
| `icon`                | `icon.svg`, `icon.png` or a file under `assets/`, or `{ light, dark }` with one for each colour scheme. Settings shows it beside the name.                                                                                                                      |

The entry can import `@modelcontextprotocol/sdk`, `zod` and Hearthscale's [supported Node modules](/docs/developers/apps/mcp#bundled). Bundle other dependencies. Imports such as `child_process` and `net` are rejected: bundled servers cannot start programs or open sockets.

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

Keep stdout for MCP messages and write logs to stderr. See the [MCP server guide](https://modelcontextprotocol.io/docs/develop/build-server) for more examples.

## Install a connector from a folder {#install-it}

1. Open **Settings → Connectors → Install a connector**.
2. Set **Connect to** to **A folder on this computer** and choose the package folder.
3. Click **Install**. The connector's page opens.
4. If the server declares `env`, enter a value for each name under **Secrets**, then click **Save secrets**.
5. Use **Apps** on the connector's page to attach it.

Hearthscale copies the package, stores each secret in the keychain and starts the server again with them. Bundled connectors require a folder with `app.json`; the form accepts no command lines.

## Connect a remote server {#a-remote-server}

```json title="app.json"
{
  "id": "issues",
  "name": "Issues",
  "version": "1.0.0",
  "api": 7,
  "description": "Search and file issues.",
  "mcp": [{ "url": "https://mcp.example.com/mcp" }]
}
```

Use HTTPS, or HTTP for a server on this computer. Remote connectors use Streamable HTTP and declare no `environment`.

To connect without a package, choose **A server address** in the installation form. Enter a name and the full MCP endpoint, including its path, then **Install**.

## Sign in to a server with OAuth

Choose **Sign in** on the connector's page and finish in your browser within ten minutes. **Cancel sign-in** stops the wait for the browser. Tokens stay in the keychain. If a server requires client registration but offers no way to register, sign-in fails with an explanation.

- Local servers may use local or private-network sign-in endpoints, including HTTP.
- Remote servers cannot use local or private-network sign-in endpoints.
- All other sign-in, token and revocation endpoints require HTTPS.

Never put tokens in the URL. Without a desktop window, use [`hearthscale connector login`](/docs/developers/reference/cli#connector-login).

A server that publishes no OAuth metadata, such as one behind a service's own sign-in, signs in with what its package names: the public client the service issued, its endpoints and the scopes to ask for. With a `device` endpoint the user types a code at the service; without one the browser comes back to this computer through `authorization`.

```json title="app.json"
"mcp": [
  {
    "url": "https://mcp.example.com/mcp",
    "oauth": {
      "clientId": "Iv1.0123456789abcdef",
      "endpoints": {
        "device": "https://example.com/login/device/code",
        "token": "https://example.com/login/oauth/access_token"
      },
      "scopes": ["repo", "read:org"]
    }
  }
]
```

## Tool changes need review

An app accepts a connector's tool list when attached, or its first list if none has arrived yet, including an empty list. Hearthscale records descriptions and input/output schemas per app.

New or changed tools follow that app's permission level: **Supervised** asks the user, **Auto** reviews the change, and **Full access** or **Bypass all permissions** accepts it. Until approved, affected calls fail; other tools keep working. Use **Review new tools** to retry approval, or switch individual tools off on the connector's page.

## How apps call a connector's tools

Agents find tools with `tool_search` and call them with `tool_call`. See [shared tools](/docs/developers/apps/capabilities). On an app's settings page, **Always load** under a connector puts its tools in every request of the app's agent, beside the bridge, where the model calls them by name; each one takes room in the model's context.

Every connector call sends a request to a server, including tools marked `readOnlyHint`. Without a lasting grant, **Supervised** asks and **Auto** reviews. **Always allow** grants a tool until its definition changes.

## Publish a connector {#publish-it}

Follow [Package an app](/docs/developers/publish/packaging). An installed connector takes a new version from the Marketplace automatically, as an app does; its new or changed tools then wait for review. A version that asks for more than the installed one, such as another network address, waits until the user chooses **Update**. Marketplace installation does not collect secrets: the user enters them under **Secrets** on the connector's page. Until then, a connector whose `env` secret isn't stored shows **Failed** with `secret connector:<id>/<NAME> is not in the keychain`.

## If the connector does not connect {#if-it-does-not-connect}

Run `hearthscale logs`; server stderr appears under `[connector:<id>]`. **Failed** appears after three failed starts or ten failed reconnection attempts.

- **Bundled:** fix the source and reinstall it. Reinstalling overwrites files but leaves deleted source files in the copy; remove and reinstall the connector to clear those.
- **Remote:** fix the server and choose **Reconnect**.
- **Connected but unused:** check its app attachment and the switch under the app's **Connectors** settings or composer's **+** menu.

Large tool lists are shortened to fit the prompt budget. `tool_search` retrieves full definitions.
