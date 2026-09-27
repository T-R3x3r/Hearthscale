/**
 * Discovery that answers definitions: a search leaves the start of the
 * prompt and the tools the model is offered as they were, and a program
 * calls a tool on the bus by its name; the harness view lists the tools a
 * conversation found, also after a restart; and a listing too large for
 * whole definitions is one line per tool with its signature and its
 * result type.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { dirname } from 'node:path';
import { forgetSecrets, startDaemon, type Daemon } from '../../lib/daemon.ts';
import { ScriptedModel } from '../../lib/model.ts';
import { appWith, contentOf, exchange, ofType, until } from '../../lib/sessions.ts';

let model: ScriptedModel;
let daemon: Daemon;
let dataRoot: string;
let card: string;

const MANY = 40;
const LONG =
  'Counts the words of a text and answers the count, for a text of any length and in any language, with every word counted once where it appears.';

before(async () => {
  model = await new ScriptedModel().start();
  daemon = await startDaemon();
  dataRoot = daemon.dataRoot;
  const provider = await daemon.client.providers.create({
    kind: 'openai-compatible',
    label: 'Scripted',
    baseUrl: model.url,
    tools: true,
    contextTokens: 32_768,
  });
  const models = await until(
    () => daemon.client.models.list(),
    (m) => m.cards.some((c) => c.provider === provider.id && c.state !== 'unavailable'),
    'the scripted provider listing its model',
  );
  card = models.cards.find((c) => c.provider === provider.id)!.id;
  await daemon.client.models.setRole('chat', card);
  await appWith(
    daemon,
    {
      id: 'lookup',
      environment: { kind: 'process' },
      agent: { name: 'Lookup agent', model: { kind: 'chat' }, prompt: ['prompt.md'] },
      tools: [
        {
          name: 'meaning',
          title: 'Find a word',
          description: 'Finds the meaning of one word in the glossary.',
          input: {
            type: 'object',
            properties: { word: { type: 'string' } },
            required: ['word'],
          },
          output: {
            type: 'object',
            properties: { meaning: { type: 'string' } },
            required: ['meaning'],
          },
          mutating: false,
          outbound: false,
        },
      ],
      capabilities: { tools: ['meaning'] },
    },
    {
      'prompt.md': 'You look words up.',
      'backend.js':
        "module.exports = { tools: { meaning(input) { return { meaning: input.word + ' means something' }; } } };\n",
    },
  );
  await appWith(
    daemon,
    {
      id: 'finder',
      agent: {
        name: 'Finder',
        model: { kind: 'chat', tools: true },
        prompt: ['prompt.md'],
        tools: ['tool_search', 'tool_call', 'exec'],
      },
    },
    { 'prompt.md': 'You find tools.' },
  );
});

after(async () => {
  await daemon?.stop();
  await model?.close();
  if (dataRoot && existsSync(dirname(dataRoot))) {
    forgetSecrets(dataRoot);
    await rm(dirname(dataRoot), { recursive: true, force: true });
  }
});

test('a search keeps the prompt and the offered tools as they were, and a program calls the tool it found', async () => {
  model.queue(
    { toolCalls: [{ name: 'tool_search', arguments: { queries: ['meaning of a word'] } }] },
    {
      toolCalls: [
        {
          name: 'exec',
          arguments: {
            code: "const r = await tools['lookup_meaning']({ word: 'kiln' });\ntext(r.meaning);",
          },
        },
      ],
    },
    { text: 'Kiln means something.' },
  );
  const before = model.turnRequests.length;
  const { id } = await daemon.client.sessions.create({ app: 'finder' });
  const entries = await exchange(daemon, id, 'What does kiln mean?');
  const requests = model.turnRequests.slice(before);
  assert.equal(requests.length, 3);
  const system = contentOf(requests[0]!.messages[0]!);
  const tools = JSON.stringify(requests[0]!.tools);
  for (const request of requests.slice(1)) {
    assert.equal(contentOf(request.messages[0]!), system, 'the system prompt stays the same');
    assert.equal(JSON.stringify(request.tools), tools, 'the offered tools stay the same');
  }
  const exec = ofType(entries, 'agent.message')[1]!.toolCalls![0]!;
  const answer = ofType(entries, 'tool.result').find((r) => r.callId === exec.id)!;
  assert.match(
    (answer.content[0] as { text: string }).text,
    /^Program finished in \d+\.\d s\.\nkiln means something$/,
  );
  const nested = ofType(entries, 'call.prepared').find((p) => p.name === 'lookup_meaning')!;
  assert.equal(nested.under, exec.id);
});

test('the harness view lists the tools a conversation found, also after a restart', async () => {
  model.queue(
    { toolCalls: [{ name: 'tool_search', arguments: { queries: ['lookup_meaning'] } }] },
    { text: 'Found it.' },
  );
  const { id } = await daemon.client.sessions.create({ app: 'finder' });
  await exchange(daemon, id, 'Find the word tool.');
  assert.deepEqual((await daemon.client.sessions.harness(id)).deferred.found, ['lookup_meaning']);
  await daemon.stop({ keep: true });
  daemon = await startDaemon({ dataRoot });
  assert.deepEqual((await daemon.client.sessions.harness(id)).deferred.found, ['lookup_meaning']);
  await until(
    () => daemon.client.models.list(),
    (m) => m.cards.some((c) => c.id === card && c.state !== 'unavailable'),
    'the scripted card being listed',
  );
});

test('a listing too large for whole definitions is one line per tool with its signature and result type', async () => {
  const tools = Array.from({ length: MANY }, (_, i) => ({
    name: `count${String(i + 1).padStart(2, '0')}`,
    title: `Count ${i + 1}`,
    description: LONG,
    input: {
      type: 'object',
      properties: { text: { type: 'string', description: LONG } },
      required: ['text'],
    },
    output: {
      type: 'object',
      properties: { n: { type: 'number' } },
      required: ['n'],
    },
    mutating: false,
    outbound: false,
  }));
  await appWith(
    daemon,
    {
      id: 'counters',
      environment: { kind: 'process' },
      agent: { name: 'Counters agent', model: { kind: 'chat' }, prompt: ['prompt.md'] },
      tools,
      capabilities: { tools: tools.map((t) => t.name) },
    },
    {
      'prompt.md': 'You count.',
      'backend.js': `module.exports = { tools: { ${tools
        .map((t) => `${t.name}(input) { return { n: input.text.split(' ').length }; }`)
        .join(', ')} } };\n`,
    },
  );
  model.queue({ text: 'Listed.' });
  const before = model.turnRequests.length;
  const { id } = await daemon.client.sessions.create({ app: 'finder' });
  await exchange(daemon, id, 'What can you call?');
  const system = contentOf(model.turnRequests[before]!.messages[0]!);
  assert.ok(
    system.includes(
      "Tools you can find and call through the bridge: tool_search answers each one's whole definition, and tool_call calls it.",
    ),
    system,
  );
  const lines = system.split('\n');
  assert.ok(lines.includes('counters:'), 'grouped by source');
  assert.ok(
    lines.some((l) =>
      l.startsWith('- counters_count01(text: string) → { n: number }: Counts the words'),
    ),
    lines.filter((l) => l.includes('counters_count01')).join('\n'),
  );
  assert.ok(!system.includes('counters_count01(input: {'), 'no whole definition');
});
