/**
 * The agent's question: `ask` opens a card of kind `question` at every
 * level, with the agent's choices and no deadline; a choice, the person's
 * own words or Cancel answers it, grants nothing and goes back to the
 * model in words; a bad answer leaves it open; Stop ends the wait; a
 * conversation an app's backend started gets the answer that nobody can
 * answer at once; and a question waiting when the daemon is killed comes
 * back under its id at the next boot, where its answer resumes the turn.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { dirname } from 'node:path';
import { forgetSecrets, startDaemon, type Daemon } from '../../lib/daemon.ts';
import { ScriptedModel } from '../../lib/model.ts';
import { appWith, ofType, only, textOf, turnsDone, until } from '../../lib/sessions.ts';
import type { Ask, Entry } from '../../../packages/contract/src/index.ts';

let model: ScriptedModel;
let daemon: Daemon;
let dataRoot: string;
let card: string;

const QUESTION = {
  name: 'ask',
  arguments: { question: 'Which season do you like best?', choices: ['Spring', 'Autumn'] },
};

const STARTER = `'use strict';
let ctx;
module.exports = {
  activate(context) { ctx = context; },
  tools: {
    async start_quiet() {
      const { id } = await ctx.sessions.create({ title: 'Quiet', message: 'Find out my favourite season.' });
      return { session: id, ...(await ctx.sessions.wait(id)) };
    },
  },
};
`;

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
      id: 'asker',
      environment: { kind: 'process' },
      uses: ['sessions'],
      agent: {
        name: 'Asker',
        model: { kind: 'chat', tools: true },
        prompt: ['prompt.md'],
        tools: ['ask', 'start_quiet'],
      },
      tools: [
        {
          name: 'start_quiet',
          title: 'Start a quiet conversation',
          description: 'Starts a conversation of this app and waits for its end.',
          input: { type: 'object', properties: {} },
          mutating: true,
          outbound: false,
        },
      ],
    },
    { 'prompt.md': 'You ask the person.', 'backend.js': STARTER },
  );
  await daemon.client.levels.set('asker', 'skip');
});

after(async () => {
  await daemon?.stop();
  await model?.close();
  if (dataRoot && existsSync(dirname(dataRoot))) {
    forgetSecrets(dataRoot);
    await rm(dirname(dataRoot), { recursive: true, force: true });
  }
});

/** Starts a turn of a new conversation that asks the question. */
async function asking(): Promise<{ session: string; ask: Ask }> {
  model.queue({ toolCalls: [QUESTION] });
  const { id } = await daemon.client.sessions.create({
    app: 'asker',
    message: { parts: [{ kind: 'text', text: 'Ask me about seasons.' }] },
  });
  const ask = await until(
    () => daemon.client.asks.list(),
    (asks) => asks.some((a) => a.session === id),
    'the question card',
  );
  return { session: id, ask: ask.find((a) => a.session === id)! };
}

/** The words the `ask` call answered the model. */
function answerOf(entries: Entry[]): string {
  const [result] = ofType(entries, 'tool.result');
  return (result!.content as { kind: string; text?: string }[]).map((p) => p.text).join('');
}

test('a question opens at every level with its choices and no deadline, and a choice answers it', async () => {
  const grants = (await daemon.client.grants.list()).length;
  const { session, ask } = await asking();
  assert.equal(ask.kind, 'question');
  assert.deepEqual(ask.facts, { question: 'Which season do you like best?' });
  assert.deepEqual(ask.options, [
    { id: '1', label: 'Spring' },
    { id: '2', label: 'Autumn' },
  ]);
  assert.equal(ask.deadline, undefined, 'a question never expires');
  assert.deepEqual(ask.principal, { kind: 'app', id: 'asker' });
  assert.equal((await daemon.client.levels.get()).apps.asker, 'skip', 'at Full access');
  model.queue({ text: 'Autumn it is.' });
  await daemon.client.asks.answer(ask.id, { allow: true, option: '2' });
  const entries = await turnsDone(daemon, session);
  assert.equal(answerOf(entries), 'The person chose: Autumn');
  const closed = only(entries, 'ask.closed');
  assert.deepEqual([closed.ask, closed.outcome, closed.option], [ask.id, 'answered', '2']);
  assert.equal(only(entries, 'turn.finished').stopReason, 'end_turn');
  assert.equal((await daemon.client.grants.list()).length, grants, 'an answer grants nothing');
});

test("the person's own words answer a question", async () => {
  const { session, ask } = await asking();
  model.queue({ text: 'Winter, then.' });
  await daemon.client.asks.answer(ask.id, { allow: true, text: '  Winter, by far  ' });
  const entries = await turnsDone(daemon, session);
  assert.equal(answerOf(entries), 'The person answered: Winter, by far');
  assert.equal(only(entries, 'ask.closed').text, 'Winter, by far');
});

test('Cancel closes a question without an answer, and a bad answer leaves it open', async () => {
  const { session, ask } = await asking();
  for (const body of [{ allow: true }, { allow: true, option: '9' }, { allow: true, text: '  ' }]) {
    const answer = await daemon.raw('POST', `/asks/${ask.id}`, body);
    assert.equal(answer.status, 404, JSON.stringify(body));
    assert.deepEqual(answer.body, {
      error: 'not-found',
      message: 'no open ask with this id and option',
    });
  }
  assert.ok(
    (await daemon.client.asks.list()).some((a) => a.id === ask.id),
    'still open',
  );
  model.queue({ text: 'I will not ask again.' });
  await daemon.client.asks.answer(ask.id, { allow: false });
  const entries = await turnsDone(daemon, session);
  assert.equal(answerOf(entries), 'The person closed the question without an answer.');
});

test('Stop ends the wait for an answer and closes the card', async () => {
  const { session, ask } = await asking();
  await daemon.client.sessions.post(session, { type: 'user.interrupt' });
  const entries = await turnsDone(daemon, session);
  assert.equal(only(entries, 'turn.finished').stopReason, 'cancelled');
  assert.ok(!(await daemon.client.asks.list()).some((a) => a.id === ask.id));
  assert.equal(only(entries, 'ask.closed').ask, ask.id);
});

test("in a conversation an app's backend started, a question is answered at once that nobody can answer", async () => {
  model.queue(
    { toolCalls: [{ name: 'start_quiet', arguments: {} }] },
    { toolCalls: [QUESTION] },
    { text: 'I picked autumn myself.' },
    { text: 'The quiet conversation ended.' },
  );
  const { id } = await daemon.client.sessions.create({
    app: 'asker',
    message: { parts: [{ kind: 'text', text: 'Start a quiet conversation.' }] },
  });
  const entries = await turnsDone(daemon, id);
  const [started] = ofType(entries, 'tool.result');
  const { session } = started!.structured as { session: string };
  const quiet = await daemon.client.sessions.entries(session);
  assert.equal(
    answerOf(quiet),
    'Nobody can answer now: no person takes part in this conversation. Decide yourself, or end with what you have.',
  );
  assert.deepEqual(ofType(quiet, 'ask.opened'), [], 'no card opens');
  assert.equal(textOf(ofType(quiet, 'agent.message').at(-1)!), 'I picked autumn myself.');
});

test('a question waiting when the daemon is killed comes back under its id, and its answer resumes the turn', async () => {
  const { session, ask } = await asking();
  const exited = new Promise((resolve) => daemon.process.once('exit', resolve));
  process.kill(daemon.process.pid!);
  await exited;
  await daemon.stop({ keep: true });
  daemon = await startDaemon({ dataRoot });
  const back = await until(
    () => daemon.client.asks.list(),
    (asks) => asks.some((a) => a.id === ask.id),
    'the question to come back',
  );
  const restored = back.find((a) => a.id === ask.id)!;
  assert.deepEqual(
    [restored.kind, restored.facts, restored.options, restored.deadline],
    [ask.kind, ask.facts, ask.options, undefined],
  );
  await until(
    () => daemon.client.models.list(),
    (m) => m.cards.some((c) => c.id === card && c.state !== 'unavailable'),
    'the scripted card being listed',
  );
  model.queue({ text: 'Spring it is.' });
  await daemon.client.asks.answer(ask.id, { allow: true, option: '1' });
  const entries = await turnsDone(daemon, session);
  assert.equal(answerOf(entries), 'The person chose: Spring');
  assert.equal(only(entries, 'turn.finished').stopReason, 'end_turn');
  assert.equal(textOf(ofType(entries, 'agent.message').at(-1)!), 'Spring it is.');
});
