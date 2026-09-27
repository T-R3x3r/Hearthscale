/**
 * Helpers and typed results against a scripted model that answers each
 * conversation by its instructions: `spawn_agent` on a named agent that
 * sees only its task, `wait_agents` with the helper's result, `finish`
 * checked against the agent's `result` schema, the reminder and the
 * `no_result` stop, `message_agent` and `stop_agent`, the four open
 * helpers, the Stop of a parent reaching its helpers, and a conversation
 * an app's backend starts answering its result through `sessions.wait`.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ChatRequest, Reply, ScriptedModel } from '../../lib/model.ts';
import {
  appWith,
  contentOf,
  exchange,
  ofType,
  only,
  textOf,
  turnsDone,
  type EntryOf,
} from '../../lib/sessions.ts';
import type { Entry, Session } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let model: ScriptedModel;

const RESULT = {
  type: 'object',
  properties: {
    topic: { type: 'string' },
    facts: { type: 'array', items: { type: 'string' }, minItems: 1 },
  },
  required: ['topic', 'facts'],
  additionalProperties: false,
};

const BACKEND = `'use strict';
let ctx;
module.exports = {
  activate(context) { ctx = context; },
  tools: {
    async ask_researcher(input) {
      const { id } = await ctx.sessions.create({ agent: 'researcher', title: 'Asked', message: input.topic });
      const end = await ctx.sessions.wait(id);
      return { session: id, stopReason: end.stopReason, result: end.result ?? null };
    },
  },
};
`;

before(async () => {
  ({ daemon, model } = await startWithModel());
  await appWith(
    daemon,
    {
      id: 'crew',
      environment: { kind: 'process' },
      uses: ['sessions'],
      agent: {
        name: 'Lead',
        model: { kind: 'chat', tools: true },
        prompt: ['lead.md'],
        tools: ['spawn_agent', 'message_agent', 'wait_agents', 'stop_agent', 'ask_researcher'],
      },
      agents: {
        researcher: {
          name: 'Researcher',
          description: 'Finds facts.',
          model: { kind: 'chat', tools: true },
          prompt: ['researcher.md'],
          result: RESULT,
        },
        writer: {
          name: 'Writer',
          description: 'Writes lines.',
          model: { kind: 'chat', tools: true },
          prompt: ['writer.md'],
          tools: ['spawn_agent', 'wait_agents'],
        },
      },
      tools: [
        {
          name: 'ask_researcher',
          title: 'Ask the researcher',
          description: 'Starts a researcher on a topic and answers its result.',
          input: {
            type: 'object',
            properties: { topic: { type: 'string' } },
            required: ['topic'],
          },
          mutating: true,
          outbound: false,
        },
      ],
    },
    {
      'lead.md': 'You lead the work.',
      'researcher.md': 'You research facts.',
      'writer.md': 'You write lines.',
      'backend.js': BACKEND,
    },
  );
  await daemon.client.levels.set('crew', 'skip');
});

after(async () => {
  model.respond(null);
  await daemon?.stop();
});

/** The tool results a request carries, as the model reads them. */
const resultsOf = (r: ChatRequest) => r.messages.filter((m) => m.role === 'tool').map(contentOf);
/** The first and the newest user message of a request. */
const firstUser = (r: ChatRequest) => contentOf(r.messages.find((m) => m.role === 'user')!);
const lastUser = (r: ChatRequest) => contentOf(r.messages.filter((m) => m.role === 'user').at(-1)!);
/** The helper id a `spawn_agent` answer names. */
const spawned = (text: string) => /Started helper (\S+) /.exec(text)![1]!;

/** What the lead does for a request, by its task and its step. */
type Script = (r: ChatRequest, results: string[]) => Reply;

/** Answers every conversation of the crew by its instructions. */
function play(scripts: { lead: Script; researcher?: Script; writer?: Script }): void {
  model.respond((r) => {
    if (r.response_format) return undefined;
    const system = contentOf(r.messages[0]!);
    const script = system.includes('You lead the work.')
      ? scripts.lead
      : system.includes('You research facts.')
        ? scripts.researcher
        : system.includes('You write lines.')
          ? scripts.writer
          : undefined;
    return script?.(r, resultsOf(r));
  });
}

async function lead(text: string): Promise<{ session: Session; entries: Entry[] }> {
  const session = await daemon.client.sessions.create({ app: 'crew' });
  const entries = await exchange(daemon, session.id, text);
  return { session, entries };
}

function resultOf(entries: Entry[], callId: string): EntryOf<'tool.result'> {
  return ofType(entries, 'tool.result').find((r) => r.callId === callId)!;
}

function callsOf(entries: Entry[], name: string): { id: string; arguments: string }[] {
  return ofType(entries, 'agent.message').flatMap((m) =>
    (m.toolCalls ?? []).filter((c) => c.name === name),
  );
}

async function helpersOf(parent: string): Promise<Session[]> {
  return daemon.client.sessions.list({ spawnedBy: parent });
}

test('spawn_agent starts a helper on a named agent that sees only its task, and wait_agents answers its result', async () => {
  const facts = { topic: 'otters', facts: ['Otters hold hands.', 'Otters use stones.'] };
  play({
    lead: (_r, results) =>
      results.length === 0
        ? {
            toolCalls: [
              {
                name: 'spawn_agent',
                arguments: {
                  agent: 'researcher',
                  task: 'Find facts about otters.',
                  title: 'Otter facts',
                },
              },
            ],
          }
        : results.length === 1
          ? {
              toolCalls: [
                { name: 'wait_agents', arguments: { ids: [spawned(results[0]!)], timeout_s: 30 } },
              ],
            }
          : { text: 'The researcher answered.' },
    researcher: () => ({ toolCalls: [{ name: 'finish', arguments: facts }] }),
  });
  const { session, entries } = await lead('Hand the otter research to a helper.');
  assert.equal(only(entries, 'turn.finished').stopReason, 'end_turn');
  const [spawn] = callsOf(entries, 'spawn_agent');
  const [wait] = callsOf(entries, 'wait_agents');
  const [helper] = await helpersOf(session.id);
  assert.ok(spawn && wait && helper);
  assert.deepEqual(resultOf(entries, spawn.id).structured, { id: helper.id, title: 'Otter facts' });
  assert.equal(helper.app, 'crew');
  assert.equal(helper.agent, 'researcher');
  assert.equal(helper.agentName, 'Researcher');
  assert.equal(helper.title, 'Otter facts');
  assert.equal(helper.spawnedBy, session.id);
  assert.equal(helper.spawnedByCall, spawn.id);
  assert.equal(helper.authoritySession, session.id);

  const log = await turnsDone(daemon, helper.id);
  assert.deepEqual(only(log, 'session.result').result, facts);
  assert.equal(only(log, 'turn.finished').stopReason, 'end_turn');
  assert.equal(textOf(only(log, 'user.message')), 'Find facts about otters.');

  const waited = resultOf(entries, wait.id);
  const [answer] = (waited.structured as { helpers: Record<string, unknown>[] }).helpers;
  assert.equal(answer!.id, helper.id);
  assert.equal(answer!.title, 'Otter facts');
  assert.equal(answer!.state, 'finished');
  assert.deepEqual(answer!.result, facts);
  assert.ok(
    textOf({ parts: waited.content as { kind: string; text?: string }[] }).includes(
      `Its result: ${JSON.stringify(facts)}`,
    ),
  );

  const helperRequest = model.turnRequests.find(
    (r) =>
      contentOf(r.messages[0]!).includes('You research facts.') &&
      firstUser(r).includes('Find facts about otters.'),
  )!;
  assert.deepEqual(
    helperRequest.messages.map((m) => m.role),
    ['system', 'user'],
    'a helper sees its task and nothing of its parent',
  );
  assert.ok(!JSON.stringify(helperRequest.messages).includes('Hand the otter research'));
  assert.deepEqual(
    (helperRequest.tools ?? []).map((t) => t.function.name),
    ['finish'],
  );
  assert.deepEqual(helperRequest.tools![0]!.function.parameters, RESULT);

  const leadRequest = model.turnRequests.find((r) =>
    firstUser(r).includes('Hand the otter research'),
  )!;
  const offered = (leadRequest.tools ?? []).map((t) => t.function.name).sort();
  assert.deepEqual(offered, [
    'ask_researcher',
    'message_agent',
    'spawn_agent',
    'stop_agent',
    'wait_agents',
  ]);
  const agent = (
    leadRequest.tools!.find((t) => t.function.name === 'spawn_agent')!.function.parameters as {
      properties: { agent: { enum: string[]; description: string } };
    }
  ).properties.agent;
  assert.deepEqual(agent.enum, ['researcher', 'writer']);
  assert.ok(agent.description.includes('- researcher: Researcher. Finds facts.'));
});

test('a helper that ends without its result is reminded once and then stops with no_result', async () => {
  play({
    lead: (_r, results) =>
      results.length === 0
        ? {
            toolCalls: [
              {
                name: 'spawn_agent',
                arguments: {
                  agent: 'researcher',
                  task: 'Find facts about stones.',
                  title: 'Stones',
                },
              },
            ],
          }
        : results.length === 1
          ? { toolCalls: [{ name: 'wait_agents', arguments: { ids: [spawned(results[0]!)] } }] }
          : { text: 'It gave no result.' },
    researcher: (r) =>
      lastUser(r).includes('Call finish now with your result.')
        ? { text: 'I still have no facts.' }
        : { text: 'Stones are hard.' },
  });
  const { session, entries } = await lead('Hand the stone research to a helper.');
  const [helper] = await helpersOf(session.id);
  const log = await turnsDone(daemon, helper!.id);
  assert.deepEqual(
    ofType(log, 'user.message').map(textOf),
    ['Find facts about stones.', 'Call finish now with your result.'],
    'the reminder comes once',
  );
  assert.deepEqual(ofType(log, 'agent.message').map(textOf), [
    'Stones are hard.',
    'I still have no facts.',
  ]);
  assert.equal(only(log, 'turn.finished').stopReason, 'no_result');
  assert.deepEqual(ofType(log, 'session.result'), []);
  const [wait] = callsOf(entries, 'wait_agents');
  const [answer] = (resultOf(entries, wait!.id).structured as { helpers: { state: string }[] })
    .helpers;
  assert.equal(answer!.state, 'ended: no_result');
});

test('finish refuses a result its schema does not allow, and the next call records it', async () => {
  play({
    lead: (_r, results) =>
      results.length === 0
        ? {
            toolCalls: [
              {
                name: 'spawn_agent',
                arguments: { agent: 'researcher', task: 'Find facts about owls.', title: 'Owls' },
              },
            ],
          }
        : results.length === 1
          ? { toolCalls: [{ name: 'wait_agents', arguments: { ids: [spawned(results[0]!)] } }] }
          : { text: 'Done.' },
    researcher: (_r, results) =>
      results.length === 0
        ? { toolCalls: [{ name: 'finish', arguments: { topic: 'owls', facts: [] } }] }
        : {
            toolCalls: [
              { name: 'finish', arguments: { topic: 'owls', facts: ['Owls turn their heads.'] } },
            ],
          },
  });
  const { session } = await lead('Hand the owl research to a helper.');
  const [helper] = await helpersOf(session.id);
  const log = await turnsDone(daemon, helper!.id);
  const [refusedCall, recorded] = ofType(log, 'tool.result');
  assert.equal(refusedCall?.isError, true);
  const words = textOf({ parts: refusedCall!.content as { kind: string; text?: string }[] });
  assert.ok(
    words.startsWith(
      'refused: the field "facts" of the input must NOT have fewer than 1 items. Its definition as it is now:',
    ),
    words,
  );
  assert.equal(recorded?.isError, false);
  assert.deepEqual(only(log, 'session.result').result, {
    topic: 'owls',
    facts: ['Owls turn their heads.'],
  });
  assert.equal(only(log, 'turn.finished').stopReason, 'end_turn');
});

test('message_agent starts a turn of an idle helper, and stop_agent closes it for good', async () => {
  play({
    lead: (_r, results) => {
      const id = results[0] ? spawned(results[0]) : '';
      const steps: Reply[] = [
        {
          toolCalls: [
            {
              name: 'spawn_agent',
              arguments: { agent: 'writer', task: 'Write a line about rain.', title: 'Rain line' },
            },
          ],
        },
        { toolCalls: [{ name: 'wait_agents', arguments: { ids: [id] } }] },
        {
          toolCalls: [
            { name: 'message_agent', arguments: { agent_id: id, message: 'Now make it shorter.' } },
          ],
        },
        { toolCalls: [{ name: 'wait_agents', arguments: { ids: [id] } }] },
        { toolCalls: [{ name: 'stop_agent', arguments: { agent_id: id } }] },
        { toolCalls: [{ name: 'message_agent', arguments: { agent_id: id, message: 'Again.' } }] },
        { text: 'The line is written.' },
      ];
      return steps[results.length]!;
    },
    writer: (r) =>
      lastUser(r).includes('shorter') ? { text: 'Rain.' } : { text: 'Rain falls on the roof.' },
  });
  const { session, entries } = await lead('Have a helper write a line about rain.');
  assert.equal(only(entries, 'turn.finished').stopReason, 'end_turn');
  const [helper] = await helpersOf(session.id);
  const id = helper!.id;
  const [firstWait, secondWait] = callsOf(entries, 'wait_agents');
  const textsOf = (callId: string) =>
    (resultOf(entries, callId).structured as { helpers: { text?: string }[] }).helpers.map(
      (h) => h.text,
    );
  assert.deepEqual(textsOf(firstWait!.id), ['Rain falls on the roof.']);
  assert.deepEqual(textsOf(secondWait!.id), ['Rain.']);
  const [steer, late] = callsOf(entries, 'message_agent');
  assert.deepEqual(resultOf(entries, steer!.id).content, [
    { kind: 'text', text: `Helper ${id} started a turn on the message.` },
  ]);
  const [stop] = callsOf(entries, 'stop_agent');
  assert.deepEqual(resultOf(entries, stop!.id).content, [
    { kind: 'text', text: `Stopped and closed helper ${id}.` },
  ]);
  const refusedLate = resultOf(entries, late!.id);
  assert.equal(refusedLate.isError, true);
  assert.deepEqual(refusedLate.content, [
    { kind: 'text', text: `helper ${id} is closed and takes no more messages` },
  ]);

  const log = await daemon.client.sessions.entries(id);
  assert.deepEqual(ofType(log, 'user.message').map(textOf), [
    'Write a line about rain.',
    'Now make it shorter.',
  ]);
  const closed = only(log, 'session.closed');
  assert.deepEqual([closed.by, closed.origin], [{ kind: 'app', id: 'crew' }, 'agent']);
  const writerRequest = model.turnRequests.find(
    (r) =>
      contentOf(r.messages[0]!).includes('You write lines.') &&
      firstUser(r).includes('Write a line about rain.'),
  )!;
  assert.deepEqual(writerRequest.tools ?? [], [], 'a helper starts no helpers of its own');
});

test('a conversation keeps four helpers open, and a fifth is refused', async () => {
  play({
    lead: (_r, results) =>
      results.length === 0
        ? {
            toolCalls: [1, 2, 3, 4, 5].map((n) => ({
              name: 'spawn_agent',
              arguments: { agent: 'writer', task: `Write line ${n}.`, title: `Line ${n}` },
            })),
          }
        : { text: 'Four are at work.' },
    writer: () => ({ text: 'A line.' }),
  });
  const { session, entries } = await lead('Start five writers.');
  const results = callsOf(entries, 'spawn_agent').map((c) => resultOf(entries, c.id));
  assert.equal(results.filter((r) => !r.isError).length, 4);
  const refusedSpawn = results.filter((r) => r.isError);
  assert.equal(refusedSpawn.length, 1);
  assert.deepEqual(refusedSpawn[0]!.content, [
    {
      kind: 'text',
      text: 'refused: this conversation has 4 open helpers, the most it keeps; close one with stop_agent',
    },
  ]);
  const helpers = await helpersOf(session.id);
  assert.equal(helpers.length, 4);
  for (const helper of helpers) await turnsDone(daemon, helper.id);
});

test("the Stop of a conversation stops its helpers' turns, and its next turn hears how they ended", async () => {
  play({
    lead: (r, results) =>
      lastUser(r).includes('What happened?')
        ? { text: 'The helper was stopped.' }
        : results.length === 0
          ? {
              toolCalls: [
                {
                  name: 'spawn_agent',
                  arguments: { agent: 'writer', task: 'Write slowly.', title: 'Slow line' },
                },
              ],
            }
          : { text: 'The helper works on.' },
    writer: () => ({ text: 'Too late.', delayMs: 20_000 }),
  });
  const { session } = await lead('Have a helper write slowly.');
  const [helper] = await helpersOf(session.id);
  await daemon.waitFor(helper!.id, (es) => ofType(es, 'turn.started').length > 0);
  assert.deepEqual(
    await daemon.client.sessions.post(session.id, { type: 'user.interrupt' }),
    { interrupted: true },
    'the parent has no turn, and its Stop still reaches the helper',
  );
  const log = await turnsDone(daemon, helper!.id);
  assert.equal(only(log, 'turn.finished').stopReason, 'cancelled');
  await exchange(daemon, session.id, 'What happened?');
  const asked = model.turnRequests.filter((r) => lastUser(r).includes('What happened?')).at(-1)!;
  assert.ok(
    lastUser(asked).includes(
      `Your helper ${helper!.id} ("Slow line") was stopped since your previous turn; read it with wait_agents.`,
    ),
    lastUser(asked),
  );
});

test("a conversation an app's backend starts on an agent with a result answers it through sessions.wait", async () => {
  const facts = { topic: 'bees', facts: ['Bees dance.'] };
  play({
    lead: (_r, results) =>
      results.length === 0
        ? {
            toolCalls: [{ name: 'ask_researcher', arguments: { topic: 'Find facts about bees.' } }],
          }
        : { text: 'The researcher answered.' },
    researcher: () => ({ toolCalls: [{ name: 'finish', arguments: facts }] }),
  });
  const { entries } = await lead('Ask the researcher about bees.');
  const [call] = callsOf(entries, 'ask_researcher');
  const answer = resultOf(entries, call!.id);
  assert.equal(answer.isError, false);
  const structured = answer.structured as { session: string; stopReason: string; result: unknown };
  assert.equal(structured.stopReason, 'end_turn');
  assert.deepEqual(structured.result, facts);
  const started = await daemon.client.sessions.get(structured.session);
  assert.equal(started.agent, 'researcher');
  assert.deepEqual(started.startedBy, { kind: 'app', id: 'crew' });
  assert.equal(started.spawnedBy, undefined, 'a backend starts a conversation, not a helper');
});

test("a person's own conversation with an agent that declares a result gets no finish", async () => {
  play({
    lead: () => ({ text: 'Unused.' }),
    researcher: () => ({ text: 'Bees dance, I think.' }),
  });
  const session = await daemon.client.sessions.create({ app: 'crew', agent: 'researcher' });
  const entries = await exchange(daemon, session.id, 'Tell me about bees.');
  assert.equal(only(entries, 'turn.finished').stopReason, 'end_turn');
  const request = model.turnRequests.filter((r) =>
    firstUser(r).includes('Tell me about bees.'),
  )[0]!;
  assert.deepEqual(request.tools ?? [], []);
});
