/**
 * Programs: `exec` runs JavaScript that calls the agent's tools through
 * the dispatcher, each call recorded under the `exec` call; a typed
 * result's fields stand beside its text; a program that runs past
 * `yield_s` answers its cell and `exec_wait` collects it; the tools a
 * program never calls are refused in words; calls that change something
 * run in the order the code made them; a card pauses the program's clock;
 * `store` and `load` keep values between programs; a cell outlives its
 * turn, and a call it makes between turns runs under the next one; the
 * row's Stop, the conversation's Stop and the limit of four cells.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import {
  appWith,
  exchange,
  ofType,
  only,
  turnsDone,
  until,
  type EntryOf,
} from '../../lib/sessions.ts';
import type { Entry } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let model: ScriptedModel;

const BACKEND = `'use strict';
const seen = [];
const sleep = (ms, signal) =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
  });
module.exports = {
  tools: {
    measure(input) { return { length: input.words.length }; },
    async slow(input, run) { await sleep(input.ms, run.signal); return 'slept ' + input.ms; },
    async append(input, run) {
      await sleep(input.wait, run.signal);
      seen.push(input.v);
      return { seen: seen.slice() };
    },
    stamp() { return 'stamped'; },
  },
};
`;

const tool = (
  name: string,
  properties: Record<string, unknown>,
  extra: Record<string, unknown> = {},
) => ({
  name,
  title: name,
  description: `The ${name} tool.`,
  input: { type: 'object', properties, required: Object.keys(properties) },
  mutating: false,
  outbound: false,
  ...extra,
});

before(async () => {
  ({ daemon, model } = await startWithModel());
  await appWith(
    daemon,
    {
      id: 'coder',
      environment: { kind: 'process' },
      agent: {
        name: 'Coder',
        model: { kind: 'chat', tools: true },
        prompt: ['prompt.md'],
        tools: ['exec', 'exec_wait', 'measure', 'slow', 'append', 'stamp'],
        roots: ['workspace'],
      },
      tools: [
        tool(
          'measure',
          { words: { type: 'string' } },
          {
            output: {
              type: 'object',
              properties: { length: { type: 'number' } },
              required: ['length'],
            },
          },
        ),
        tool('slow', { ms: { type: 'number' } }),
        tool('append', { v: { type: 'number' }, wait: { type: 'number' } }, { mutating: true }),
        tool('stamp', {}, { mutating: true }),
      ],
    },
    { 'prompt.md': 'You write programs.', 'backend.js': BACKEND },
  );
  await daemon.client.levels.set('coder', 'skip');
});

after(async () => {
  await daemon?.stop();
});

const exec = (code: string, extra: Record<string, unknown> = {}) => ({
  toolCalls: [{ name: 'exec', arguments: { code, ...extra } }],
});

/** The text a call answered, by the call's id. */
function answerOf(entries: Entry[], callId: string): string {
  const result = ofType(entries, 'tool.result').find((r) => r.callId === callId)!;
  return (result.content as { kind: string; text?: string }[]).map((p) => p.text ?? '').join('');
}

/** The ids of the calls of a tool the model made, in order. */
function callsOf(entries: Entry[], name: string): string[] {
  return ofType(entries, 'agent.message').flatMap((m) =>
    (m.toolCalls ?? []).filter((c) => c.name === name).map((c) => c.id),
  );
}

/** The calls a program made, as their prepared entries. */
function under(entries: Entry[], callId: string): EntryOf<'call.prepared'>[] {
  return ofType(entries, 'call.prepared').filter((p) => p.under === callId);
}

async function run(...replies: Parameters<ScriptedModel['queue']>): Promise<{
  session: string;
  entries: Entry[];
}> {
  model.queue(...replies);
  const { id } = await daemon.client.sessions.create({ app: 'coder' });
  const entries = await exchange(daemon, id, 'Run a program.');
  return { session: id, entries };
}

test("exec runs a program that calls the agent's tools and answers only what it writes", async () => {
  const { entries } = await run(
    exec(
      "const m = await tools.measure({ words: 'otters' });\n" +
        "text('length ' + m.length + ' ' + m.structured.length + ' ' + m.text);",
    ),
    { text: 'Six.' },
  );
  const [id] = callsOf(entries, 'exec');
  assert.match(
    answerOf(entries, id!),
    /^Program finished in \d+\.\d s\.\nlength 6 6 \{"length":6\}$/,
  );
  const [measured] = under(entries, id!);
  assert.equal(measured?.name, 'measure');
  const result = ofType(entries, 'tool.result').find((r) => r.callId === measured!.callId)!;
  assert.deepEqual(result.structured, { length: 6 });
  assert.equal(result.under, id);
  assert.deepEqual(ofType(entries, 'cell.started'), [], 'a program that ends in time never yields');
  const ended = only(entries, 'cell.ended');
  assert.deepEqual([ended.cell, ended.callId, ended.outcome], [1, id, 'finished']);
});

test('a program without a top-level await runs the calls of its un-awaited main to their end', async () => {
  const { entries } = await run(
    exec(
      'async function main() {\n' +
        "  const a = await tools.measure({ words: 'ab' });\n" +
        "  const b = await tools.measure({ words: 'abc' });\n" +
        "  text(a.length + ' ' + b.length);\n" +
        '}\n' +
        'main();',
    ),
    { text: 'Two and three.' },
  );
  const [id] = callsOf(entries, 'exec');
  assert.match(answerOf(entries, id!), /^Program finished in \d+\.\d s\.\n2 3$/);
});

test('a program that runs past yield_s answers its cell, and exec_wait collects its end', async () => {
  const { session, entries } = await run(
    exec("text('before');\nawait tools.slow({ ms: 3000 });\ntext('after');", { yield_s: 1 }),
    { toolCalls: [{ name: 'exec_wait', arguments: { cell: 1, yield_s: 20 } }] },
    { text: 'Collected.' },
  );
  const [id] = callsOf(entries, 'exec');
  const [wait] = callsOf(entries, 'exec_wait');
  assert.match(
    answerOf(entries, id!),
    /^Program running as cell 1, \d+\.\d s so far; collect it with exec_wait\.\nbefore$/,
  );
  assert.match(answerOf(entries, wait!), /^Program finished in \d+\.\d s\.\nafter$/);
  const started = only(entries, 'cell.started');
  assert.deepEqual([started.cell, started.callId], [1, id]);
  assert.equal(only(entries, 'cell.ended').outcome, 'finished');
  assert.deepEqual((await daemon.client.sessions.get(session)).cells, []);
});

test('a program never calls exec, ask, finish or the bridge, and a refused call rejects inside it', async () => {
  const { entries } = await run(
    exec(
      "for (const name of ['exec', 'ask', 'tool_search', 'nothing']) {\n" +
        '  try { await tools[name]({}); } catch (e) { text(e.message); }\n' +
        '}',
    ),
    { text: 'Refused.' },
  );
  const [id] = callsOf(entries, 'exec');
  const lines = answerOf(entries, id!).split('\n').slice(1);
  assert.deepEqual(lines, [
    'refused: a program cannot call exec; it calls a tool by its own name, as tools["<name>"]',
    'refused: a program cannot call ask; it calls a tool by its own name, as tools["<name>"]',
    'refused: a program cannot call tool_search; it calls a tool by its own name, as tools["<name>"]',
    'refused: there is no tool named "nothing"',
  ]);
});

test('calls that change something run in the order the program made them', async () => {
  const { entries } = await run(
    exec(
      'const all = await Promise.all([\n' +
        '  tools.append({ v: 1, wait: 400 }),\n' +
        '  tools.append({ v: 2, wait: 200 }),\n' +
        '  tools.append({ v: 3, wait: 0 }),\n' +
        ']);\n' +
        'text(JSON.stringify(all.map((a) => a.seen)));',
    ),
    { text: 'Ordered.' },
  );
  const [id] = callsOf(entries, 'exec');
  assert.equal(answerOf(entries, id!).split('\n')[1], '[[1],[1,2],[1,2,3]]');
});

test("a card of a program's call stops its clock until the person answers", async () => {
  await daemon.client.levels.set('coder', 'manual');
  try {
    model.queue(exec('text(await tools.stamp({}).then((r) => r.text));', { yield_s: 1 }), {
      text: 'Stamped.',
    });
    const { id } = await daemon.client.sessions.create({ app: 'coder' });
    await daemon.client.sessions.post(id, {
      type: 'user.message',
      parts: [{ kind: 'text', text: 'Stamp it.' }],
    });
    const asks = await until(
      () => daemon.client.asks.list(),
      (list) => list.some((a) => a.session === id),
      "the card of the program's call",
    );
    await new Promise((r) => setTimeout(r, 2_500));
    await daemon.client.asks.answer(asks.find((a) => a.session === id)!.id, {
      allow: true,
      option: 'once',
    });
    const entries = await turnsDone(daemon, id);
    const [call] = callsOf(entries, 'exec');
    assert.match(answerOf(entries, call!), /^Program finished in \d+\.\d s\.\nstamped$/);
    assert.deepEqual(ofType(entries, 'cell.started'), [], 'the wait for the card does not count');
  } finally {
    await daemon.client.levels.set('coder', 'skip');
  }
});

test('store and load keep values between the programs of a conversation', async () => {
  const { entries } = await run(
    exec("await store('count', { n: 3 });\ntext('kept');"),
    exec("text(JSON.stringify(await load('count')) + ' ' + JSON.stringify(await load('none')));"),
    { text: 'Loaded.' },
  );
  const [first, second] = callsOf(entries, 'exec');
  assert.equal(answerOf(entries, first!).split('\n')[1], 'kept');
  assert.equal(answerOf(entries, second!).split('\n')[1], '{"n":3} null');
});

test('a program outlives its turn, and a call it makes between turns runs under the next turn', async () => {
  const { session, entries } = await run(
    exec(
      "text('a');\nawait tools.slow({ ms: 1500 });\n" +
        "const m = await tools.measure({ words: 'xy' });\ntext('b ' + m.length);",
      { yield_s: 0.5 },
    ),
    { text: 'It runs on.' },
  );
  const [id] = callsOf(entries, 'exec');
  const first = only(entries, 'turn.started').turn;
  assert.deepEqual((await daemon.client.sessions.get(session)).cells, [{ cell: 1, callId: id }]);
  await new Promise((r) => setTimeout(r, 2_500));
  const waiting = await daemon.client.sessions.entries(session);
  assert.equal(
    under(waiting, id!).filter((p) => p.name === 'measure').length,
    0,
    'the call waits for a turn',
  );
  model.queue(
    { toolCalls: [{ name: 'exec_wait', arguments: { cell: 1, yield_s: 20 } }] },
    {
      text: 'Done.',
    },
  );
  const next = await exchange(daemon, session, 'Go on.');
  const second = ofType(next, 'turn.started').at(-1)!.turn;
  const measure = under(next, id!).find((p) => p.name === 'measure')!;
  assert.equal(measure.turn, second);
  assert.notEqual(second, first);
  const [wait] = callsOf(next, 'exec_wait');
  assert.match(answerOf(next, wait!), /^Program finished in \d+\.\d s\.\nb 2$/);
});

test("the row's Stop ends one program, the conversation's Stop ends the rest, and a fifth program is refused", async () => {
  const long = (n: number) =>
    exec(`await tools.slow({ ms: ${60_000 + n} });`, { yield_s: 0.3 }).toolCalls[0]!;
  const { session, entries } = await run(
    { toolCalls: [1, 2, 3, 4, 5].map(long) },
    { text: 'Four run.' },
  );
  const answers = callsOf(entries, 'exec').map((id) => answerOf(entries, id));
  assert.equal(answers.filter((a) => a.startsWith('Program running as cell')).length, 4);
  assert.deepEqual(
    answers.filter((a) => !a.startsWith('Program running as cell')),
    [
      'refused: 4 programs already run in this conversation; collect one with exec_wait, or stop one',
    ],
  );
  const cells = (await daemon.client.sessions.get(session)).cells;
  assert.equal(cells.length, 4);
  await daemon.client.sessions.stopCell(session, cells[0]!.cell);
  const stopped = await daemon.waitFor(session, (es) =>
    ofType(es, 'cell.ended').some((e) => e.cell === cells[0]!.cell),
  );
  const one = ofType(stopped, 'cell.ended').find((e) => e.cell === cells[0]!.cell)!;
  assert.deepEqual([one.outcome, one.error], ['stopped', 'stopped by the person']);
  const again = await daemon.raw('POST', `/sessions/${session}/cells/${cells[0]!.cell}/stop`);
  assert.deepEqual(
    [again.status, again.body],
    [404, { error: 'not-found', message: 'no such program runs in this conversation' }],
  );
  assert.deepEqual(await daemon.client.sessions.post(session, { type: 'user.interrupt' }), {
    interrupted: true,
  });
  const all = await daemon.waitFor(session, (es) => ofType(es, 'cell.ended').length === 4);
  assert.deepEqual(
    ofType(all, 'cell.ended').map((e) => e.outcome),
    ['stopped', 'stopped', 'stopped', 'stopped'],
  );
  assert.deepEqual((await daemon.client.sessions.get(session)).cells, []);
});
