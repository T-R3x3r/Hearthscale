/**
 * The dispatcher's rules for a call made inside another: a tool body's
 * `ctx.capabilities.call` runs under the call that made it, in its
 * conversation, and is recorded there; its input is checked against the
 * tool's schema and its answer against the tool's output; content outside
 * the closed union is refused; calls nest three deep at most; and a
 * nested call ends with the call it runs under, or earlier on its signal.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import { appWith, exchange, ofType, only, turnsDone, until } from '../../lib/sessions.ts';
import type { Entry } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let model: ScriptedModel;

const SAID = {
  type: 'object',
  properties: { said: { type: 'string' } },
  required: ['said'],
};

const INNER = `'use strict';
let ctx;
const sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
  });
module.exports = {
  activate(context) { ctx = context; },
  tools: {
    echo(input) { return { said: input.text }; },
    badshape() { return { said: 5 }; },
    noshape() { return 'plain words'; },
    oddpart() { return [{ kind: 'json', json: { a: 1 } }]; },
    async slow(input, run) { await sleep(input.ms, run.signal); return 'slept'; },
    async deep(input, run) {
      try {
        const below = await ctx.capabilities.call('inner_deep', {}, { signal: run.signal });
        return { levels: below.structured.levels + 1, refused: below.structured.refused };
      } catch (e) {
        return { levels: 1, refused: e.message };
      }
    },
  },
};
`;

const OUTER = `'use strict';
let ctx;
module.exports = {
  activate(context) { ctx = context; },
  tools: {
    async relay(input, run) {
      const signal = input.abortMs
        ? AbortSignal.any([run.signal, AbortSignal.timeout(input.abortMs)])
        : run.signal;
      try {
        return { ok: await ctx.capabilities.call(input.name, input.input ?? {}, { signal }) };
      } catch (e) {
        return { error: e.message };
      }
    },
  },
};
`;

const offered = (name: string, input: Record<string, unknown>, output?: object) => ({
  name,
  title: name,
  description: `The ${name} tool.`,
  input: { type: 'object', properties: input, required: Object.keys(input) },
  ...(output && { output }),
  mutating: false,
  outbound: false,
});

before(async () => {
  ({ daemon, model } = await startWithModel());
  await appWith(
    daemon,
    {
      id: 'inner',
      environment: { kind: 'process' },
      uses: ['catalogue'],
      agent: { name: 'Inner agent', model: { kind: 'chat' }, prompt: ['prompt.md'] },
      tools: [
        offered('echo', { text: { type: 'string' } }, SAID),
        offered('badshape', {}, SAID),
        offered('noshape', {}, SAID),
        offered('oddpart', {}),
        offered('slow', { ms: { type: 'number' } }),
        offered('deep', {}),
      ],
      capabilities: { tools: ['echo', 'badshape', 'noshape', 'oddpart', 'slow', 'deep'] },
    },
    { 'prompt.md': 'You are inner.', 'backend.js': INNER },
  );
  await appWith(
    daemon,
    {
      id: 'outer',
      environment: { kind: 'process' },
      uses: ['catalogue'],
      agent: {
        name: 'Outer agent',
        model: { kind: 'chat', tools: true },
        prompt: ['prompt.md'],
        tools: ['relay'],
      },
      tools: [
        {
          ...offered('relay', { name: { type: 'string' } }),
          input: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              input: { type: 'object' },
              abortMs: { type: 'number' },
            },
            required: ['name'],
          },
        },
      ],
    },
    { 'prompt.md': 'You relay.', 'backend.js': OUTER },
  );
  await daemon.client.levels.set('outer', 'skip');
});

after(async () => {
  await daemon?.stop();
});

/** One turn of a new conversation whose model calls `relay` once. */
async function relay(args: Record<string, unknown>): Promise<{
  session: string;
  entries: Entry[];
  relayId: string;
  answer: { ok?: Record<string, unknown>; error?: string };
}> {
  model.queue({ toolCalls: [{ name: 'relay', arguments: args }] }, { text: 'Relayed.' });
  const { id } = await daemon.client.sessions.create({ app: 'outer' });
  const entries = await exchange(daemon, id, 'Relay it.');
  const relayId = ofType(entries, 'agent.message')[0]!.toolCalls![0]!.id;
  const result = ofType(entries, 'tool.result').find((r) => r.callId === relayId)!;
  return {
    session: id,
    entries,
    relayId,
    answer: result.structured as { ok?: Record<string, unknown>; error?: string },
  };
}

test('a call inside a tool body runs under that call, in its conversation, as the calling app', async () => {
  const { entries, relayId, answer } = await relay({
    name: 'inner_echo',
    input: { text: 'hi' },
  });
  assert.deepEqual(answer.ok, { text: '', structured: { said: 'hi' }, assets: [] });
  const nested = ofType(entries, 'call.prepared').find((p) => p.name === 'inner_echo')!;
  assert.equal(nested.under, relayId);
  assert.equal(nested.turn, only(entries, 'turn.started').turn);
  assert.deepEqual(nested.context.principal, { kind: 'app', id: 'outer' });
  assert.deepEqual(nested.context.chain.at(-1), { kind: 'app', id: 'inner' });
  const result = ofType(entries, 'tool.result').find((r) => r.callId === nested.callId)!;
  assert.deepEqual(
    [result.under, result.structured, result.outcome],
    [relayId, { said: 'hi' }, 'completed'],
  );
  const order = entries
    .filter((e) => 'callId' in e && (e.callId === relayId || e.callId === nested.callId))
    .map((e) => `${e.type}:${(e as { callId: string }).callId === relayId ? 'relay' : 'inner'}`);
  assert.ok(
    order.indexOf('tool.result:inner') < order.indexOf('tool.result:relay'),
    order.join(', '),
  );
});

test("a nested call's input is checked against the tool's schema, and its answer against the tool's output", async () => {
  const misfit = await relay({ name: 'inner_echo', input: { text: 5 } });
  assert.equal(
    misfit.answer.error,
    [
      'refused: the field "text" of the input must be string. Its definition as it is now:',
      '// The echo tool.',
      'inner_echo(input: {',
      '  text: string;',
      '}): {',
      '  said: string;',
      '}',
    ].join('\n'),
  );
  assert.equal(
    (await relay({ name: 'inner_badshape' })).answer.error,
    'refused: Test inner answered a result its schema does not allow: the field "said" of the result must be string',
  );
  assert.equal(
    (await relay({ name: 'inner_noshape' })).answer.error,
    'refused: Test inner answered no structured result, and inner_noshape declares one',
  );
  assert.equal(
    (await relay({ name: 'inner_oddpart' })).answer.error,
    'refused: Test inner answered content part 0, which is not text, an asset or a resource link',
  );
});

test('calls nest three deep at most', async () => {
  const { entries, answer } = await relay({ name: 'inner_deep' });
  assert.deepEqual(answer.ok?.structured, {
    levels: 2,
    refused: 'refused: a call inside other calls stops at depth 3',
  });
  assert.equal(ofType(entries, 'call.prepared').filter((p) => p.name === 'inner_deep').length, 3);
});

test('a nested call ends with the call it runs under, and earlier on its own signal', async () => {
  const early = await relay({ name: 'inner_slow', input: { ms: 30_000 }, abortMs: 300 });
  assert.equal(typeof early.answer.error, 'string');
  const cut = ofType(early.entries, 'call.prepared').find((p) => p.name === 'inner_slow')!;
  const cutResult = ofType(early.entries, 'tool.result').find((r) => r.callId === cut.callId)!;
  assert.equal(cutResult.outcome, 'cancelled');

  model.queue({
    toolCalls: [{ name: 'relay', arguments: { name: 'inner_slow', input: { ms: 30_000 } } }],
  });
  const { id } = await daemon.client.sessions.create({ app: 'outer' });
  await daemon.client.sessions.post(id, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Relay a slow call.' }],
  });
  await until(
    () => daemon.client.sessions.entries(id),
    (es) =>
      es.some((e) => e.type === 'call.dispatched' && e.under !== undefined && e.under !== null),
    'the nested call to be dispatched',
  );
  await daemon.client.sessions.post(id, { type: 'user.interrupt' });
  const entries = await turnsDone(daemon, id);
  assert.equal(only(entries, 'turn.finished').stopReason, 'cancelled');
  const nested = ofType(entries, 'call.prepared').find((p) => p.name === 'inner_slow')!;
  const result = ofType(entries, 'tool.result').find((r) => r.callId === nested.callId)!;
  assert.equal(result.outcome, 'cancelled');
});
