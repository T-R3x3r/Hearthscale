---
title: Build an MCP connector
description: Expose an independent tool server and connect it to Hearthscale.
---

Use MCP when your tools should run as an independent server that other MCP clients can use too. Use a [Hearthscale plugin](/docs/developers/extensions/plugins) when the tools should live in Hearthscale's app lifecycle and use its SDK.

Hearthscale connects to local **stdio** servers and remote **Streamable HTTP** servers. It uses their tools; resources and prompts are not used.

## Build a small stdio server

This example uses the TypeScript MCP SDK that the checkout already installs. Create `mcp-example/server.mjs` inside your checkout, so that Node finds those packages:

```javascript title="mcp-example/server.mjs"
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const server = new McpServer({
  name: 'greeting-example',
  version: '0.1.0',
});

server.registerTool(
  'greet',
  {
    description: 'Compose a greeting for a name.',
    inputSchema: { name: z.string().min(1) },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      openWorldHint: false,
    },
  },
  async ({ name }) => ({
    content: [{ type: 'text', text: 'Hello, ' + name + '!' }],
  }),
);

await server.connect(new StdioServerTransport());
```

The official [MCP server guide](https://modelcontextprotocol.io/docs/develop/build-server) explains server construction and the other SDKs. With stdio, stdout carries the protocol, so write your own messages to stderr.

## Connect it in Hearthscale

Open **Settings → Connectors**. Under **Install a connector**, enter an ID such as `greeting-example`, keep **command (stdio)**, and enter `node` followed by the server file's absolute path. Choose **Install**.

:::figure{caption="Installing a local server. The command field splits on spaces, so use paths without spaces."}
![The Install a connector form with the ID greeting-example, command (stdio), and node C:/dev/Hearthscale/mcp-example/server.mjs, above an Install button.](/docs/images/dev-mcp-install.jpg)
:::

The connector appears under **Installed by you** with its tool. Attach it to an app on the app's settings page, and ask the app to greet someone.

For a server that needs a key, fill in **secret env** and its value: the value goes to the system keychain and reaches the process as that environment variable.

## Connect an HTTP server

Choose **url (http)** and enter the server's MCP endpoint, including its path; the service's home page will not work. If the server uses OAuth, choose **Sign in** on the connector's page and finish in the browser. A server that needs a registered client and offers no way to register one says so. Never put an access token in the URL.

## Tool changes need review

Hearthscale accepts a connector's tools the first time it lists them, and remembers each tool's description. A new tool, or a changed description, waits for the person to review it before any agent sees it.

Every connector tool counts as sending data out, so under **Supervised** the first call from each app asks. MCP's `readOnlyHint` marks a tool as changing nothing; it does not replace that first yes.

## If it does not connect

Hearthscale does not keep a stdio server's output. When a server fails, run its command yourself in a terminal to see the error, and check the path and its dependencies. After three quick failed starts the connector shows **failed**; fix it and choose **Connect**.

If it connects but an app does not use it, check that it is attached on the app's settings page and switched on in the composer's **Connectors** menu. A connector whose tools do not fit the model's context window is left out of that turn.

On Windows a local server runs as an ordinary program. On macOS and Linux it runs in Hearthscale's sandbox, without network access.
