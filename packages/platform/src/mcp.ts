/**
 * Local MCP servers, joined into the tool set. Servers come from a
 * user-owned config file — connecting one is a local act of authority,
 * like a folder grant. Integration credentials stay inside each server
 * process on this machine; the platform only speaks the tool protocol.
 *
 * Config shape (`mcp.json` in the platform data root):
 *   { "servers": { "<name>": { "command": "npx", "args": [...], "env": {...} } } }
 */
import { readFile } from 'node:fs/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import {
  StdioClientTransport,
  getDefaultEnvironment,
} from '@modelcontextprotocol/sdk/client/stdio.js';
import type { Tool } from '@hearthscale/agent';

/** Cap on what one MCP result feeds the model; a server is outside the
 *  process and can answer with anything. */
const RESULT_BYTES = 50_000;

interface McpConfig {
  servers?: Record<string, { command: string; args?: string[]; env?: Record<string, string> }>;
}

export interface McpConnections {
  tools: Tool[];
  close(): Promise<void>;
}

/** No config file means no servers; a present-but-broken config or a
 *  server that fails to start throws, loudly — the caller decides how to
 *  surface it. */
export async function connectMcpServers(configPath: string): Promise<McpConnections> {
  let raw: string;
  try {
    raw = await readFile(configPath, 'utf8');
  } catch {
    return { tools: [], close: async () => {} };
  }
  const config = JSON.parse(raw) as McpConfig;

  const clients: Client[] = [];
  const tools: Tool[] = [];
  for (const [serverName, server] of Object.entries(config.servers ?? {})) {
    const transport = new StdioClientTransport({
      command: server.command,
      args: server.args ?? [],
      env: server.env ? { ...getDefaultEnvironment(), ...server.env } : undefined,
    });
    const client = new Client({ name: 'hearthscale-platform', version: '0.1.0' });
    await client.connect(transport);
    clients.push(client);

    for (const t of (await client.listTools()).tools) {
      tools.push({
        definition: {
          // Prefixed so two servers with the same tool name cannot collide.
          name: `${serverName}_${t.name}`,
          description: t.description ?? `${t.name} on the ${serverName} MCP server`,
          parameters: (t.inputSchema as Record<string, unknown>) ?? {
            type: 'object',
            properties: {},
          },
        },
        // Only the server's own read-only declaration lowers `mutating`;
        // every MCP call leaves the process, so all of them are outbound
        // and none runs silently.
        mutating: t.annotations?.readOnlyHint !== true,
        outbound: true,
        async execute(args, run) {
          const result = await client.callTool(
            { name: t.name, arguments: (args ?? {}) as Record<string, unknown> },
            undefined,
            { signal: run.signal },
          );
          const content = (result.content ?? []) as { type: string; text?: string }[];
          let text = content
            .map((c) => (c.type === 'text' ? (c.text ?? '') : `[${c.type} content]`))
            .join('\n');
          if (text.length > RESULT_BYTES) {
            text =
              text.slice(0, RESULT_BYTES) +
              `\n\n[MCP result truncated: showing ${RESULT_BYTES} of ${text.length} characters. Narrow the call to see the rest.]`;
          }
          if (result.isError) throw new Error(text || 'the MCP tool reported an error');
          return text || '(no output)';
        },
      });
    }
  }

  return {
    tools,
    close: async () => {
      await Promise.all(clients.map((c) => c.close().catch(() => {})));
    },
  };
}
