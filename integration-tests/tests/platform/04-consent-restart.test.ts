/**
 * A card is durable: one open when the daemon stops is restored on the
 * next start under its own id and its absolute deadline, the turn waits on
 * it again, and its answer runs the call with no second card.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { addScriptedProvider, startDaemon, type Daemon } from '../../lib/daemon.ts';
import { ScriptedModel } from '../../lib/model.ts';
import { chatApp } from '../../lib/fixtures.ts';
import { folderWith, onlyCall, openAsk, startTurn, textOf } from '../../lib/consent.ts';
import { ofType, turnsDone } from '../../lib/sessions.ts';

let model: ScriptedModel;
let daemon: Daemon | undefined;

before(async () => {
  model = await new ScriptedModel().start();
  daemon = await startDaemon();
  await addScriptedProvider(daemon, model, 'chat');
  await chatApp(daemon, 'restart-app', { tools: ['read'], roots: ['workspace'] });
});

after(async () => {
  await daemon?.stop();
  await model?.close();
});

test('an open card survives a restart under its id, and its answer runs the call', async () => {
  const first = daemon!;
  const { file } = await folderWith(first, 'restart', 'kept across the restart');
  const session = await startTurn(first, model, 'restart-app', [
    { name: 'read', arguments: { root: 'workspace', path: file } },
  ]);
  const ask = await openAsk(first, (a) => a.session === session);
  const dataRoot = first.dataRoot;
  await first.stop({ keep: true });
  daemon = undefined;

  const second = await startDaemon({ dataRoot });
  daemon = second;
  const restored = await openAsk(second, (a) => a.id === ask.id, 60_000);
  assert.deepEqual(restored, ask, 'the same card, with the same deadline');
  assert.equal((await second.client.sessions.get(session)).status, 'requires_action');

  await second.client.asks.answer(ask.id, { allow: true, option: 'once' });
  const entries = await turnsDone(second, session);
  assert.equal(ofType(entries, 'ask.opened').length, 1, 'no second card');
  const closed = ofType(entries, 'ask.closed');
  assert.equal(closed.length, 1);
  assert.equal(closed[0]!.ask, ask.id);
  assert.equal(closed[0]!.outcome, 'answered');
  assert.deepEqual(closed[0]!.answeredBy, { kind: 'surface', id: second.surfaceId });
  const call = onlyCall(entries);
  assert.deepEqual(
    call.decisions.map((d) => [d.decision, d.decidedBy, d.ask]),
    [['run', 'person', ask.id]],
  );
  assert.equal(call.result.outcome, 'completed');
  assert.equal(textOf(call.result.content), '1|kept across the restart');
  assert.equal(ofType(entries, 'turn.finished').at(-1)!.stopReason, 'end_turn');
});
