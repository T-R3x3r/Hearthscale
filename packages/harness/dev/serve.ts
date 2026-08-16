/**
 * Development runner: the session server on a fixed port with a fixed
 * token, for driving the API by hand. The desktop app binds an ephemeral
 * port with a random token instead.
 *
 * Run from the package: pnpm serve
 */
import { join } from 'node:path';
import { LoopbackProvider } from '../src/provider.ts';
import { startServer } from '../src/server.ts';
import type { Harness, PermissionPolicy, Tool } from '../src/types.ts';

const localTime: Tool = {
  definition: {
    name: 'local_time',
    description: "Reads this computer's current date and time.",
    parameters: { type: 'object', properties: {} },
  },
  mutating: false,
  execute: async () => new Date().toString(),
};

const harness: Harness = {
  id: 'dev',
  systemPrompt:
    'You are Hearthscale, a private assistant running entirely on this computer. Answer briefly.',
  tools: [localTime],
};

const allowReads: PermissionPolicy = {
  decide: async () => 'allow',
};

const provider = new LoopbackProvider();
await provider.hello();

const dataDir = join(
  process.env.LOCALAPPDATA ?? '.',
  'Hearthscale',
  'desktop',
  'sessions',
);
const server = await startServer({
  harness,
  provider,
  policy: allowReads,
  model: 'qwen3-4b',
  dataDir,
  port: 7301,
  token: 'dev',
});
console.log(`session server on http://127.0.0.1:${server.port} (token: dev)`);
console.log(`sessions in ${dataDir}`);
