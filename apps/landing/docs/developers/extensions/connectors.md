---
title: Build an MCP connector
description: Expose an independent tool server and connect it to Hearthscale.
---

Use MCP when your tools should run as an independent server, potentially usable by other MCP clients too. Use a [Hearthscale plugin](/docs/developers/extensions/plugins) when the tools should live in Hearthscale's app lifecycle and use its SDK.

Hearthscale connects to local **stdio** servers and remote **Streamable HTTP** servers.

## Build a small stdio server

The example below uses the TypeScript MCP SDK generation installed in the Hearthscale checkout. It runs as an ES module, so the file uses the **.mjs** extension.

Create **mcp-example/server.mjs** inside the checkout. Keeping it there allows Node to resolve the checkout's installed dependencies.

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

The official [MCP server guide](https://modelcontextprotocol.io/docs/develop/build-server) explains server construction and supported SDKs. With stdio, keep diagnostic logs on **stderr**: stdout carries protocol messages.

## Connect it in Hearthscale

Open **Settings → Connectors**. Enter a connector ID such as **greeting-example** and select **command (stdio)**. Enter Node followed by the server file's absolute path:

```text
node C:/dev/Hearthscale/mcp-example/server.mjs
```

Replace the example path with yours. Node must be available to Hearthscale's process. The current command field splits on whitespace; use executable and script paths without spaces instead of relying on shell quoting.

Choose **Install**, inspect the discovered tool, then attach the connector to Ash in Ash's settings. Ask Ash to greet a name with it.

## Connect an HTTP server

Choose the HTTP transport and enter the server's Streamable HTTP endpoint, including its required path. Use the MCP endpoint rather than the service's website home page.

If the server requires supported OAuth authentication, use **Sign in** and complete the browser flow. A server requiring client registration that is not available will report that requirement. Do not put an access token in the URL.

For a local stdio server, the connector form can store a secret environment variable for the process.

## Tool changes need review

Hearthscale tracks accepted tool names and descriptions. Added or changed tools can require review before they are offered to an agent. Treat a description change as a change people need to understand.

MCP's read-only annotation contributes to how a tool's effects are classified. It does not replace connector attachment or the app's permissions.

## Diagnose a connection

If the connector fails, check the executable, absolute path, dependencies and stderr output. If it connects but the tool is absent, inspect accepted tools, the app attachment and the conversation's connector switch.

A server's advertised resources and prompts are not automatically Hearthscale app panels or skills. This guide covers the tool connector.
