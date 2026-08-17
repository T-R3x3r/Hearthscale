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
import { fileTools } from '../src/tools/files.ts';
import { bashTool } from '../src/tools/shell.ts';
import { imageTool } from '../src/tools/image.ts';
import { connectMcpServers } from '../src/mcp.ts';
import { FolderGrants } from '../src/grants.ts';
import { PluginHost } from '../src/plugins.ts';
import { filePolicy } from '../src/policy.ts';
import { LoopbackProvider } from '../src/provider.ts';
import { startServer } from '../src/server.ts';
import type { Harness } from '../src/types.ts';

const provider = new LoopbackProvider();
await provider.hello();

const dataDir = join(process.env.LOCALAPPDATA ?? '.', 'Hearthscale', 'desktop');
await mkdir(dataDir, { recursive: true });

const mcp = await connectMcpServers(join(dataDir, 'mcp.json'));

const harness: Harness = {
  id: 'dev',
  systemPrompt:
    'You are Hearthscale, a private assistant running entirely on this computer. Answer briefly.',
  tools: [...fileTools(homedir()), bashTool(homedir()), imageTool(provider, join(dataDir, 'images')), ...mcp.tools],
};
const grants = new FolderGrants(join(dataDir, 'grants.json'));
await grants.load();

const plugins = new PluginHost(join(dataDir, '..', 'shared'), {
  provider,
  controlUrl: provider.baseUrl,
});
await plugins.init();

const server = await startServer({
  harnesses: [harness],
  plugins,
  provider,
  policy: filePolicy(grants),
  grants,
  model: 'qwen3-4b',
  summaryModel: 'qwen3-0.6b',
  // Shrinkable from the environment so compaction can be exercised without
  // filling a real 16k context first.
  contextTokens: Number(process.env.HEARTHSCALE_CTX ?? 16384),
  dataDir,
  port: 7301,
  token: 'dev',
});
console.log(`session server on http://127.0.0.1:${server.port} (token: dev)`);
console.log(`data in ${dataDir}`);
