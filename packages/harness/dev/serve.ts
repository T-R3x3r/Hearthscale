/**
 * Development runner: the session server on a fixed port with a fixed
 * token, for driving the API by hand. The desktop app binds an ephemeral
 * port with a random token instead.
 *
 * Run from the package: pnpm serve
 */
import { homedir } from 'node:os';
import { join } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { piTools } from '../src/tools/pi.ts';
import { imageTool } from '../src/tools/image.ts';
import { connectMcpServers } from '../src/mcp.ts';
import { FolderGrants } from '../src/grants.ts';
import { filePolicy } from '../src/policy.ts';
import { LoopbackProvider } from '../src/provider.ts';
import { startServer } from '../src/server.ts';
import type { Harness, Tool } from '../src/types.ts';

const localTime: Tool = {
  definition: {
    name: 'local_time',
    description: "Reads this computer's current date and time.",
    parameters: { type: 'object', properties: {} },
  },
  mutating: false,
  execute: async () => new Date().toString(),
};

const provider = new LoopbackProvider();
await provider.hello();

const dataDir = join(process.env.LOCALAPPDATA ?? '.', 'Hearthscale', 'desktop');
await mkdir(dataDir, { recursive: true });

const mcp = await connectMcpServers(join(dataDir, 'mcp.json'));

const harness: Harness = {
  id: 'dev',
  systemPrompt:
    'You are Hearthscale, a private assistant running entirely on this computer. Answer briefly.',
  tools: [localTime, ...piTools(homedir()), imageTool(provider, join(dataDir, 'images')), ...mcp.tools],
};
const grants = new FolderGrants(join(dataDir, 'grants.json'));
await grants.load();

const server = await startServer({
  harness,
  provider,
  policy: filePolicy(grants),
  grants,
  model: 'qwen3-4b',
  dataDir,
  port: 7301,
  token: 'dev',
});
console.log(`session server on http://127.0.0.1:${server.port} (token: dev)`);
console.log(`data in ${dataDir}`);
