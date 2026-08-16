/**
 * Development runner: streams one real turn through a live inference client
 * on loopback. Not product code — the session server supersedes it as the
 * runtime's entry point.
 *
 * Run from the package: pnpm dev [prompt…]
 */
import { LoopbackProvider } from '../src/provider.ts';
import { runTurn } from '../src/loop.ts';
import type { Harness, PermissionPolicy, Tool } from '../src/types.ts';

/** A silent read of the machine's clock, to exercise the tool round trip. */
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
const hello = await provider.hello();
console.log(`[hello] contract ${hello.contractVersion} at ${provider.baseUrl}`);

const prompt = process.argv.slice(2).join(' ') || 'What time is it right now?';
console.log(`[user] ${prompt}\n`);

for await (const event of runTurn({
  harness,
  provider,
  policy: allowReads,
  // No consent surface exists in this runner; a call that asks is refused.
  consent: async () => false,
  model: 'qwen3-4b',
  messages: [{ role: 'user', content: prompt }],
  signal: new AbortController().signal,
})) {
  switch (event.type) {
    case 'delta':
      process.stdout.write(event.text);
      break;
    case 'toolStarted':
      console.log(`\n[tool] ${event.name}(${event.arguments})`);
      break;
    case 'toolFinished':
      console.log(`[tool] -> ${event.result}`);
      break;
    case 'finished':
      console.log(`\n[finished] ${event.reason}${event.error ? `: ${event.error}` : ''}`);
      break;
  }
}
