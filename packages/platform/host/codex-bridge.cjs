/**
 * The subscription tool bridge: one MCP server over stdio, started by the
 * `codex app-server` child for one turn, exposing that turn's tool set and
 * nothing else.
 *
 * It holds no tools of its own. `HEARTHSCALE_CODEX_BRIDGE` names the
 * platform's loopback endpoint for the turn and `HEARTHSCALE_CODEX_TOKEN`
 * is the turn's own token, so a listed tool is the set the harness
 * admitted and a call travels back into the platform's consent gate.
 *
 * Plain CommonJS with no imports beyond Node core, as the other host
 * entries are, so it starts unchanged from the bundled daemon, the dev
 * runner and the Electron main process.
 */
'use strict';
const readline = require('node:readline');

const origin = process.env.HEARTHSCALE_CODEX_BRIDGE;
const token = process.env.HEARTHSCALE_CODEX_TOKEN;
if (!origin || !token) {
  process.stderr.write('the tool bridge was started without an endpoint\n');
  process.exit(1);
}
const auth = { authorization: `Bearer ${token}` };

function send(message) {
  process.stdout.write(JSON.stringify(message) + '\n');
}

function reply(id, result) {
  send({ jsonrpc: '2.0', id, result });
}

function fail(id, message) {
  send({ jsonrpc: '2.0', id, error: { code: -32603, message } });
}

async function tools() {
  const response = await fetch(`${origin}/tools`, { headers: auth });
  if (!response.ok) throw new Error(`the tool bridge answered ${response.status}`);
  const body = await response.json();
  return body.tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: tool.parameters,
  }));
}

async function run(params) {
  const response = await fetch(`${origin}/call`, {
    method: 'POST',
    headers: { ...auth, 'content-type': 'application/json' },
    body: JSON.stringify({ name: params.name, arguments: params.arguments ?? {} }),
  });
  if (!response.ok) throw new Error(`the tool bridge answered ${response.status}`);
  const result = await response.json();
  return { content: [{ type: 'text', text: result.text }], isError: result.isError };
}

async function handle(message) {
  switch (message.method) {
    case 'initialize':
      return {
        // The client's own version: this server implements the tool half
        // alone, which every version of the protocol states the same way.
        protocolVersion: message.params.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: 'hearthscale', version: '1' },
      };
    case 'ping':
      return {};
    case 'tools/list':
      return { tools: await tools() };
    case 'tools/call':
      return await run(message.params);
    default:
      throw new Error(`no method ${message.method}`);
  }
}

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return;
  }
  if (message.id === undefined) return;
  handle(message).then(
    (result) => reply(message.id, result),
    (e) => fail(message.id, e instanceof Error ? e.message : String(e)),
  );
});
