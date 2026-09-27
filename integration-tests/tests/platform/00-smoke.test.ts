/**
 * The harness itself, end to end: a daemon on a fresh data root answers
 * `/hello`, a linked chat app runs one turn on the scripted model, and the
 * log holds the message, the streamed answer and the finished turn.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import { chatApp } from '../../lib/fixtures.ts';
import { PLATFORM_API } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let model: ScriptedModel;

before(async () => {
  ({ daemon, model } = await startWithModel());
});

after(async () => {
  await daemon?.stop();
});

test('the daemon answers /hello with its api and instance', async () => {
  const hello = await daemon.client.hello();
  assert.equal(typeof hello.instanceId, 'string');
  assert.equal(hello.api, PLATFORM_API);
});

test('a linked chat app runs one turn on the chat card', async () => {
  const app = await chatApp(daemon, 'smoke');
  assert.equal(app.state, 'enabled');
  model.queue({ text: 'Hello from the scripted model.' });
  const session = await daemon.client.sessions.create({
    app: 'smoke',
    message: { parts: [{ kind: 'text', text: 'Say hello.' }] },
  });
  const entries = await daemon.waitFor(session.id, (es) =>
    es.some((e) => e.type === 'turn.finished'),
  );
  const user = entries.find((e) => e.type === 'user.message');
  assert.ok(user, 'the message is logged');
  const answer = entries.find((e) => e.type === 'agent.message');
  assert.ok(answer && answer.type === 'agent.message');
  const text = answer.parts
    .filter((p) => p.kind === 'text')
    .map((p) => (p as { text: string }).text)
    .join('');
  assert.equal(text, 'Hello from the scripted model.');
  const finished = entries.find((e) => e.type === 'turn.finished');
  assert.equal(finished?.type === 'turn.finished' && finished.stopReason, 'end_turn');
  const request = model.turnRequests.at(-1)!;
  assert.ok(
    request.messages.some(
      (m) => m.role === 'user' && JSON.stringify(m.content).includes('Say hello.'),
    ),
    'the model got the message',
  );
  assert.equal(
    typeof request.max_tokens,
    'number',
    'a local provider gets the reserved reply as max_tokens',
  );
});
