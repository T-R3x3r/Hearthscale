/**
 * Supervised, the level that asks: a file or a folder outside the
 * session's roots raises a `root` card with the facts the core found, a
 * write into a read-only root raises a `tool` card, and a fenced command
 * that trips the fence raises a `sandbox.violation` card. Each answer is
 * followed through the log (`ask.opened`, `ask.closed`,
 * `consent.decision`, the result), the grants and the authority log:
 * allow once, deny, for this conversation, always, a card covered by a grant,
 * a card closed by an interrupt, and the refusals of a bad answer. The
 * level of a call is the level of its conversation's app.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import { chatApp } from '../../lib/fixtures.ts';
import {
  ASK_DEADLINE_MS,
  calls,
  folderWith,
  nextTurn,
  onlyCall,
  openAsk,
  posix,
  runTurn,
  startTurn,
  textOf,
  toolMessages,
} from '../../lib/consent.ts';
import { ofType, refused, turnsDone } from '../../lib/sessions.ts';
import { authorityMark, authoritySince } from '../../lib/attach.ts';
import type { Ask, AskOption, Entry, Grant } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let model: ScriptedModel;

const APP = 'sup';
const principal = { kind: 'app' as const, id: APP };
const NOT_ALLOWED = 'The person did not allow this call.';

/** How bash names itself in a refusal, and the words the system gives a
 *  write the fence blocked: the shipped bash and the container's missing
 *  right on Windows, the system's bash and its read-only binding on
 *  Linux, and the sandbox's refusal on macOS. */
const [BASH, BLOCKED_WRITE] =
  process.platform === 'win32'
    ? ['/usr/bin/bash', 'Permission denied']
    : process.platform === 'linux'
      ? ['/bin/bash', 'Read-only file system']
      : ['/bin/bash', 'Operation not permitted'];

before(async () => {
  ({ daemon, model } = await startWithModel());
  await chatApp(daemon, APP, { tools: ['read', 'write', 'find', 'bash'], roots: ['workspace'] });
  await chatApp(daemon, 'other', { tools: ['read'], roots: ['workspace'] });
});

after(async () => {
  await daemon?.stop();
});

const surface = () => ({ kind: 'surface' as const, id: daemon.surfaceId });

/** The options a `root` card offers for a folder, by the right it asks. */
function rootOptions(folder: string, right: 'fs.read' | 'fs.write', app = APP): AskOption[] {
  const verb = right === 'fs.read' ? 'read' : 'read and write';
  const who = { kind: 'app' as const, id: app };
  return [
    { id: 'once', label: 'Allow once' },
    {
      id: 'session',
      label: `${verb[0]!.toUpperCase()}${verb.slice(1)} ${folder} for this conversation`,
      grant: { principal: who, right, subject: folder, scope: 'session' },
    },
    {
      id: 'always',
      label: `Always ${verb} ${folder}`,
      grant: { principal: who, right, subject: folder, scope: 'always' },
    },
  ];
}

/** Asserts the entries are in this order in the log. */
function inOrder(entries: Entry[], ...ids: string[]): void {
  const seqs = ids.map((id) => entries.find((e) => e.id === id)?.seq ?? -1);
  assert.ok(
    seqs.every((s, i) => s > 0 && (i === 0 || s > seqs[i - 1]!)),
    `in order: ${seqs.join(' < ')}`,
  );
}

/** Denies every card still open for the session and waits for its turns
 *  to end, so a failed test leaves no card and no running turn behind. */
async function closeCards(session: string): Promise<void> {
  for (const ask of await daemon.client.asks.list()) {
    if (ask.session === session) await daemon.client.asks.answer(ask.id, { allow: false });
  }
  await daemon.waitFor(
    session,
    (entries) => ofType(entries, 'turn.finished').length === ofType(entries, 'turn.started').length,
  );
}

/** Revokes every grant on a path under this folder. */
async function revokeUnder(folder: string): Promise<void> {
  for (const grant of await daemon.client.grants.list()) {
    if (grant.subject.startsWith(folder)) await daemon.client.grants.revoke(grant);
  }
}

/** Denies the card the session raises and waits for its turn to end. */
async function denyNext(session: string, turns = 1): Promise<Ask> {
  const ask = await openAsk(daemon, (a) => a.session === session);
  await daemon.client.asks.answer(ask.id, { allow: false });
  await turnsDone(daemon, session, turns);
  return ask;
}

test('a read and a write inside the roots the app may write run silently, with no card and no decision', async () => {
  const target = join(daemon.dataRoot, 'workspace', APP, 'silent.txt');
  const { entries } = await runTurn(daemon, model, APP, [
    { name: 'write', arguments: { root: 'workspace', path: 'silent.txt', content: 'quiet' } },
    { name: 'read', arguments: { root: 'workspace', path: 'silent.txt' } },
  ]);
  assert.deepEqual(ofType(entries, 'ask.opened'), []);
  assert.deepEqual(ofType(entries, 'consent.decision'), [], 'silent calls leave no decision');
  const [write, read] = calls(entries);
  assert.equal(write!.result.outcome, 'completed');
  assert.deepEqual(write!.result.wrote, [target]);
  assert.equal(await readFile(target, 'utf8'), 'quiet');
  assert.ok(read!.dispatched);
  assert.equal(textOf(read!.result.content), '1|quiet');
});

test('a file outside the roots raises a root card with the facts, and allow once runs that call only', async () => {
  const { folder, file } = await folderWith(daemon, 'once', 'outside text');
  const seq = await authorityMark(daemon);
  let session = '';
  let ask: Ask | undefined;
  const events = await daemon.collectEvents(async () => {
    session = await startTurn(
      daemon,
      model,
      APP,
      [{ name: 'read', arguments: { root: 'workspace', path: file } }],
      'Read the outside note.',
    );
    ask = await openAsk(daemon, (a) => a.session === session);
  });
  assert.ok(ask);
  const open = await daemon.client.sessions.entries(session);
  const prepared = ofType(open, 'call.prepared');
  assert.equal(prepared.length, 1);
  const turn = ofType(open, 'turn.started')[0]!;
  assert.deepEqual(ask, {
    id: ask.id,
    kind: 'root',
    principal,
    chain: [principal],
    session,
    authoritySession: session,
    turn: turn.turn,
    callId: prepared[0]!.callId,
    facts: {
      tool: 'read',
      title: 'Read a file',
      arguments: JSON.stringify({ root: 'workspace', path: file }),
      path: file,
      shape: 'file',
    },
    options: rootOptions(folder, 'fs.read'),
    openedAt: ask.openedAt,
    deadline: ask.deadline,
  });
  assert.equal(Date.parse(ask.deadline!) - Date.parse(ask.openedAt), ASK_DEADLINE_MS);
  assert.equal((await daemon.client.sessions.get(session)).status, 'requires_action');
  const opened = ofType(open, 'ask.opened');
  assert.equal(opened.length, 1);
  assert.deepEqual(opened[0]!.ask, ask);
  assert.deepEqual(opened[0]!.by, { kind: 'core' });
  assert.deepEqual(ofType(open, 'call.dispatched'), [], 'nothing runs while the card is open');
  assert.ok(
    events.some(
      (e) => e.type === 'entry' && e.entry.type === 'ask.opened' && e.entry.ask.id === ask!.id,
    ),
    'the event stream carries the card',
  );

  await daemon.client.asks.answer(ask.id, { allow: true, option: 'once' });
  const entries = await turnsDone(daemon, session);
  const closed = ofType(entries, 'ask.closed');
  assert.equal(closed.length, 1);
  assert.deepEqual(
    { ...closed[0]!, seq: 0, id: '', at: '' },
    {
      type: 'ask.closed',
      ask: ask.id,
      outcome: 'answered',
      answeredBy: surface(),
      option: 'once',
      allow: true,
      seq: 0,
      id: '',
      at: '',
      session,
      by: surface(),
      origin: 'user',
    },
  );
  const call = onlyCall(entries);
  assert.equal(call.decisions.length, 1);
  const decision = call.decisions[0]!;
  assert.equal(decision.decision, 'run');
  assert.equal(decision.decidedBy, 'person');
  assert.equal(decision.ask, ask.id);
  assert.equal(decision.grant, undefined, 'allow once grants nothing');
  assert.equal(decision.reason, undefined);
  assert.deepEqual(decision.by, surface(), 'the decision is the person’s');
  assert.ok(call.dispatched, 'the call ran');
  assert.equal(call.result.outcome, 'completed');
  assert.equal(textOf(call.result.content), '1|outside text');
  assert.deepEqual(call.result.read, [file]);
  inOrder(entries, opened[0]!.id, closed[0]!.id, decision.id, call.dispatched.id, call.result.id);
  assert.deepEqual(await daemon.client.asks.list(), []);
  assert.deepEqual(await daemon.client.grants.list(), []);
  const answered = (await authoritySince(daemon, seq)).filter((e) => e.type === 'ask.answered');
  assert.equal(answered.length, 1);
  assert.deepEqual(
    { ...answered[0]!, seq: 0, at: '' },
    {
      seq: 0,
      at: '',
      by: surface(),
      type: 'ask.answered',
      ask: ask.id,
      kind: 'root',
      option: 'once',
      allow: true,
    },
  );

  await nextTurn(daemon, model, session, [
    { name: 'read', arguments: { root: 'workspace', path: file } },
  ]);
  const again = await denyNext(session, 2);
  assert.notEqual(again.id, ask.id, 'the next call asks again');
  assert.equal(again.facts.path, file);
});

test('a folder outside the roots is asked about as a folder, and a denial refuses the call', async () => {
  const { folder } = await folderWith(daemon, 'deny', 'x');
  const seq = await authorityMark(daemon);
  const session = await startTurn(daemon, model, APP, [
    { name: 'find', arguments: { root: 'workspace', query: 'note', path: folder } },
  ]);
  const ask = await openAsk(daemon, (a) => a.session === session);
  assert.equal(ask.kind, 'root');
  assert.deepEqual(ask.facts, {
    tool: 'find',
    title: 'Find files',
    arguments: JSON.stringify({ root: 'workspace', query: 'note', path: folder }),
    path: folder,
    shape: 'folder',
  });
  assert.deepEqual(ask.options, rootOptions(folder, 'fs.read'));

  await daemon.client.asks.answer(ask.id, { allow: false });
  const entries = await turnsDone(daemon, session);
  const closed = ofType(entries, 'ask.closed')[0]!;
  assert.equal(closed.outcome, 'answered');
  assert.equal(closed.allow, false);
  assert.equal(closed.option, undefined);
  assert.equal(closed.grant, undefined);
  assert.deepEqual(closed.answeredBy, surface());
  const call = onlyCall(entries);
  assert.equal(call.decisions.length, 1);
  assert.deepEqual(
    {
      decision: call.decisions[0]!.decision,
      decidedBy: call.decisions[0]!.decidedBy,
      ask: call.decisions[0]!.ask,
      reason: call.decisions[0]!.reason,
      grant: call.decisions[0]!.grant,
      by: call.decisions[0]!.by,
    },
    {
      decision: 'refused',
      decidedBy: 'person',
      ask: ask.id,
      reason: NOT_ALLOWED,
      grant: undefined,
      by: { kind: 'core' },
    },
  );
  assert.equal(call.dispatched, undefined, 'a refused call is never dispatched');
  assert.equal(call.result.outcome, 'failed');
  assert.equal(call.result.isError, true);
  assert.equal(textOf(call.result.content), NOT_ALLOWED);
  assert.ok(toolMessages(model).includes(NOT_ALLOWED), 'the model reads the refusal');
  const answered = (await authoritySince(daemon, seq)).find((e) => e.type === 'ask.answered');
  assert.ok(answered && answered.type === 'ask.answered');
  assert.equal(answered.option, 'no');
  assert.equal(answered.allow, false);
  assert.equal(answered.kind, 'root');
  assert.deepEqual(await daemon.client.grants.list(), []);
});

test('allow for this conversation grants the folder to that conversation only, until it is deleted', async () => {
  const { folder, file } = await folderWith(daemon, 'session', 'session text');
  const seq = await authorityMark(daemon);
  const session = await startTurn(daemon, model, APP, [
    { name: 'read', arguments: { root: 'workspace', path: file } },
  ]);
  const ask = await openAsk(daemon, (a) => a.session === session);
  await daemon.client.asks.answer(ask.id, { allow: true, option: 'session' });
  const entries = await turnsDone(daemon, session);

  const grants = await daemon.client.grants.list();
  assert.equal(grants.length, 1);
  const grant = grants[0]!;
  assert.deepEqual(grant, {
    principal,
    right: 'fs.read',
    subject: folder,
    label: `Read ${folder} for this conversation`,
    createdAt: grant.createdAt,
    session,
  });
  const closed = ofType(entries, 'ask.closed')[0]!;
  assert.equal(closed.option, 'session');
  assert.deepEqual(closed.grant, grant);
  const call = onlyCall(entries);
  assert.equal(call.decisions[0]!.decidedBy, 'person');
  assert.deepEqual(call.decisions[0]!.grant, grant);
  assert.equal(call.result.outcome, 'completed');
  const acts = await authoritySince(daemon, seq);
  const added = acts.filter((e) => e.type === 'grant.added');
  assert.equal(added.length, 1);
  assert.deepEqual(added[0]!.type === 'grant.added' && added[0]!.grant, grant);
  assert.deepEqual(added[0]!.by, surface());
  assert.ok(
    acts.findIndex((e) => e.type === 'grant.added') <
      acts.findIndex((e) => e.type === 'ask.answered'),
    'the grant is recorded before the answer',
  );

  await nextTurn(daemon, model, session, [
    { name: 'read', arguments: { root: 'workspace', path: file } },
  ]);
  const second = await turnsDone(daemon, session, 2);
  assert.equal(ofType(second, 'ask.opened').length, 1, 'the same conversation does not ask again');
  const again = calls(second)[1]!;
  assert.deepEqual(again.decisions, [], 'a read inside a granted folder is silent');
  assert.equal(again.result.outcome, 'completed');
  assert.equal(textOf(again.result.content), '1|session text');

  const elsewhere = await startTurn(daemon, model, APP, [
    { name: 'read', arguments: { root: 'workspace', path: file } },
  ]);
  const card = await denyNext(elsewhere);
  assert.equal(card.facts.path, file, 'another conversation of the app asks');

  await daemon.client.sessions.delete(session);
  try {
    assert.deepEqual(
      await daemon.client.grants.list(),
      [],
      'a session grant ends with its conversation',
    );
  } finally {
    await revokeUnder(folder);
  }
});

test('always read and write grants the folder for good, and the next write is decided by the grant', async () => {
  const folder = join(daemon.scratch, 'always');
  await mkdir(folder, { recursive: true });
  const first = join(folder, 'first.txt');
  const session = await startTurn(daemon, model, APP, [
    { name: 'write', arguments: { root: 'workspace', path: first, content: 'first' } },
  ]);
  const ask = await openAsk(daemon, (a) => a.session === session);
  assert.equal(ask.kind, 'root');
  assert.deepEqual(ask.facts, {
    tool: 'write',
    title: 'Write a file',
    arguments: JSON.stringify({ root: 'workspace', path: first, content: 'first' }),
    path: first,
    shape: 'file',
  });
  assert.deepEqual(ask.options, rootOptions(folder, 'fs.write'));
  await daemon.client.asks.answer(ask.id, { allow: true, option: 'always' });
  const entries = await turnsDone(daemon, session);
  const grant = (await daemon.client.grants.list()).find((g) => g.subject === folder);
  assert.ok(grant);
  assert.deepEqual(grant, {
    principal,
    right: 'fs.write',
    subject: folder,
    label: `Always read and write ${folder}`,
    createdAt: grant.createdAt,
  });
  const call = onlyCall(entries);
  assert.equal(call.decisions[0]!.decision, 'run');
  assert.equal(call.decisions[0]!.decidedBy, 'person');
  assert.deepEqual(call.decisions[0]!.grant, grant);
  assert.equal(call.result.outcome, 'completed');
  assert.equal(await readFile(first, 'utf8'), 'first');

  const second = join(folder, 'second.txt');
  const later = await runTurn(daemon, model, APP, [
    { name: 'write', arguments: { root: 'workspace', path: second, content: 'second' } },
    { name: 'read', arguments: { root: 'workspace', path: first } },
  ]);
  assert.deepEqual(ofType(later.entries, 'ask.opened'), [], 'another conversation does not ask');
  const [write, read] = calls(later.entries);
  assert.equal(write!.decisions.length, 1);
  assert.equal(write!.decisions[0]!.decision, 'run');
  assert.equal(write!.decisions[0]!.decidedBy, 'grant');
  assert.equal(write!.decisions[0]!.ask, undefined);
  assert.equal(write!.result.outcome, 'completed');
  assert.equal(await readFile(second, 'utf8'), 'second');
  assert.deepEqual(read!.decisions, []);
  assert.equal(textOf(read!.result.content), '1|first');
  await daemon.client.grants.revoke(grant);
});

/** A session of the app with a read-only folder attached as a root. */
async function readOnlyRoot(
  name: string,
): Promise<{ session: string; folder: string; handle: string }> {
  const folder = join(daemon.scratch, name);
  await mkdir(folder, { recursive: true });
  model.queue({ text: 'Ready.' });
  const created = await daemon.client.sessions.create({
    app: APP,
    message: { parts: [{ kind: 'text', text: 'Hello.' }] },
  });
  await turnsDone(daemon, created.id);
  const attached = await daemon.client.sessions.attachRoot(created.id, folder, 'read');
  const root = attached.roots.find((r) => r.path === folder);
  assert.ok(root, 'the folder is a root of the session');
  assert.equal(root.mode, 'read');
  assert.equal(root.kind, 'folder');
  return { session: created.id, folder, handle: root.handle };
}

test('a write into a read-only root raises a tool card, and allow once writes that file', async () => {
  const { session, folder, handle } = await readOnlyRoot('read-only-once');
  await nextTurn(daemon, model, session, [
    { name: 'write', arguments: { root: handle, path: 'made.txt', content: 'made once' } },
  ]);
  const ask = await openAsk(daemon, (a) => a.session === session);
  const target = join(folder, 'made.txt');
  assert.equal(ask.kind, 'tool');
  assert.deepEqual(ask.principal, principal);
  assert.deepEqual(ask.chain, [principal]);
  assert.deepEqual(ask.facts, {
    tool: 'write',
    title: 'Write a file',
    arguments: JSON.stringify({ root: handle, path: 'made.txt', content: 'made once' }),
    path: target,
  });
  assert.deepEqual(
    ask.options.map((o) => [o.id, o.grant?.right, o.grant?.scope]),
    [
      ['once', undefined, undefined],
      ['session', 'fs.write', 'session'],
      ['always', 'fs.write', 'always'],
    ],
  );
  await daemon.client.asks.answer(ask.id, { allow: true, option: 'once' });
  const entries = await turnsDone(daemon, session, 2);
  const call = calls(entries).at(-1)!;
  assert.equal(call.decisions[0]!.decidedBy, 'person');
  assert.equal(call.decisions[0]!.grant, undefined);
  assert.equal(call.result.outcome, 'completed', textOf(call.result.content));
  assert.equal(await readFile(target, 'utf8'), 'made once');
  assert.deepEqual(
    (await daemon.client.grants.list()).filter((g) => g.subject.startsWith(folder)),
    [],
  );
});

test('the lasting answers of a read-only root’s tool card grant the folder that holds the file', async () => {
  const { session, folder, handle } = await readOnlyRoot('read-only-always');
  try {
    await lastingAnswers(session, folder, handle);
  } finally {
    await closeCards(session);
    await revokeUnder(folder);
  }
});

async function lastingAnswers(session: string, folder: string, handle: string): Promise<void> {
  await nextTurn(daemon, model, session, [
    { name: 'write', arguments: { root: handle, path: 'one.txt', content: 'one' } },
  ]);
  const ask = await openAsk(daemon, (a) => a.session === session);
  assert.deepEqual(ask.options, [
    { id: 'once', label: 'Allow once' },
    {
      id: 'session',
      label: `Read and write ${folder} for this conversation`,
      grant: { principal, right: 'fs.write', subject: folder, scope: 'session' },
    },
    {
      id: 'always',
      label: `Always read and write ${folder}`,
      grant: { principal, right: 'fs.write', subject: folder, scope: 'always' },
    },
  ]);
  await daemon.client.asks.answer(ask.id, { allow: true, option: 'always' });
  await turnsDone(daemon, session, 2);
  await nextTurn(daemon, model, session, [
    { name: 'write', arguments: { root: handle, path: 'two.txt', content: 'two' } },
  ]);
  const entries = await turnsDone(daemon, session, 3);
  assert.equal(ofType(entries, 'ask.opened').length, 1, 'the second file does not ask');
  const two = calls(entries).at(-1)!;
  assert.equal(two.decisions[0]!.decidedBy, 'grant');
  assert.equal(await readFile(join(folder, 'two.txt'), 'utf8'), 'two');
}

test('a card still open when the turn is interrupted closes, and the call is refused', async () => {
  const { file } = await folderWith(daemon, 'interrupted', 'x');
  const session = await startTurn(daemon, model, APP, [
    { name: 'read', arguments: { root: 'workspace', path: file } },
  ]);
  const ask = await openAsk(daemon, (a) => a.session === session);
  assert.deepEqual(await daemon.client.sessions.post(session, { type: 'user.interrupt' }), {
    interrupted: true,
  });
  const entries = await turnsDone(daemon, session);
  const closed = ofType(entries, 'ask.closed');
  assert.equal(closed.length, 1);
  assert.equal(closed[0]!.ask, ask.id);
  assert.equal(closed[0]!.outcome, 'closed');
  assert.equal(closed[0]!.allow, false);
  assert.equal(closed[0]!.answeredBy, undefined);
  assert.equal(closed[0]!.option, undefined);
  assert.deepEqual(closed[0]!.by, { kind: 'core' });
  const call = onlyCall(entries);
  assert.equal(call.decisions.length, 1);
  assert.equal(call.decisions[0]!.decision, 'refused');
  assert.equal(call.decisions[0]!.decidedBy, 'person');
  assert.equal(call.decisions[0]!.ask, ask.id);
  assert.equal(call.decisions[0]!.reason, 'the turn ended before the card was answered');
  assert.equal(call.dispatched, undefined);
  assert.equal(call.result.isError, true);
  assert.equal(textOf(call.result.content), 'the turn ended before the card was answered');
  assert.equal(ofType(entries, 'turn.finished')[0]!.stopReason, 'cancelled');
  assert.deepEqual(
    (await daemon.client.asks.list()).filter((a) => a.id === ask.id),
    [],
  );
  assert.notEqual((await daemon.client.sessions.get(session)).status, 'requires_action');
  await refused(
    daemon.client.asks.answer(ask.id, { allow: true, option: 'once' }),
    404,
    'not-found',
    'no open ask with this id and option',
  );
});

test('a grant added while a card is open covers the card, and the call runs', async () => {
  const { folder, file } = await folderWith(daemon, 'covered', 'covered text');
  const seq = await authorityMark(daemon);
  const session = await startTurn(daemon, model, APP, [
    { name: 'read', arguments: { root: 'workspace', path: file } },
  ]);
  const ask = await openAsk(daemon, (a) => a.session === session);
  const grant = await daemon.client.grants.add({ principal, right: 'fs.read', subject: folder });
  const entries = await turnsDone(daemon, session);
  const closed = ofType(entries, 'ask.closed');
  assert.equal(closed.length, 1);
  assert.equal(closed[0]!.ask, ask.id);
  assert.equal(closed[0]!.outcome, 'covered');
  assert.equal(closed[0]!.allow, true);
  assert.deepEqual(closed[0]!.grant, grant);
  const call = onlyCall(entries);
  assert.equal(call.decisions[0]!.decision, 'run');
  assert.equal(call.decisions[0]!.ask, ask.id);
  assert.deepEqual(call.decisions[0]!.grant, grant);
  assert.equal(call.result.outcome, 'completed');
  assert.equal(textOf(call.result.content), '1|covered text');
  assert.deepEqual(
    (await daemon.client.asks.list()).filter((a) => a.id === ask.id),
    [],
  );
  const acts = await authoritySince(daemon, seq);
  assert.equal(acts.filter((e) => e.type === 'grant.added').length, 1);
  assert.equal(acts.filter((e) => e.type === 'ask.answered').length, 0, 'nobody answered it');
  await daemon.client.grants.revoke(grant);
});

test('a bad answer is refused and leaves the card open', async () => {
  const { file } = await folderWith(daemon, 'bad-answers', 'x');
  const session = await startTurn(daemon, model, APP, [
    { name: 'read', arguments: { root: 'workspace', path: file } },
  ]);
  const ask = await openAsk(daemon, (a) => a.session === session);
  const cases: [unknown, number, string, string][] = [
    [{ allow: 'yes', option: 'once' }, 400, 'invalid', 'allow is a boolean'],
    [{}, 400, 'invalid', 'allow is a boolean'],
    [{ allow: true, option: 3 }, 400, 'invalid', 'option is a string'],
    [{ allow: true, option: 'once', path: 5 }, 400, 'invalid', 'path is a string'],
    [
      { allow: true, option: 'once', path: file },
      400,
      'invalid',
      'a path answers a pick option only',
    ],
    [{ allow: true, option: 'forever' }, 404, 'not-found', 'no open ask with this id and option'],
    [{ allow: true }, 404, 'not-found', 'no open ask with this id and option'],
  ];
  for (const [body, status, error, message] of cases) {
    const answer = await daemon.raw('POST', `/asks/${ask.id}`, body);
    assert.equal(answer.status, status, `${JSON.stringify(body)}: ${answer.text}`);
    assert.deepEqual(answer.body, { error, message }, JSON.stringify(body));
  }
  const unknown = await daemon.raw('POST', '/asks/00000000-0000-4000-8000-000000000000', {
    allow: false,
  });
  assert.equal(unknown.status, 404);
  assert.deepEqual(unknown.body, {
    error: 'not-found',
    message: 'no open ask with this id and option',
  });
  assert.deepEqual(
    (await daemon.client.asks.list()).filter((a) => a.session === session).map((a) => a.id),
    [ask.id],
    'the card is still open',
  );
  const open = await daemon.client.sessions.entries(session);
  assert.deepEqual(ofType(open, 'ask.closed'), []);

  await daemon.client.asks.answer(ask.id, { allow: false });
  await refused(
    daemon.client.asks.answer(ask.id, { allow: true, option: 'once' }),
    404,
    'not-found',
    'no open ask with this id and option',
  );
  const entries = await turnsDone(daemon, session);
  assert.equal(ofType(entries, 'ask.closed').length, 1, 'the first answer wins');
  assert.equal(onlyCall(entries).result.outcome, 'failed');
});

test('a command inside the fence runs with no card, decided by the fence', async () => {
  const { entries } = await runTurn(daemon, model, APP, [
    { name: 'bash', arguments: { command: 'pwd && echo fenced-run' } },
  ]);
  const call = onlyCall(entries);
  const seen = `${JSON.stringify(call.decisions)} ${textOf(call.result.content)}`;
  assert.deepEqual(ofType(entries, 'ask.opened'), [], seen);
  assert.equal(call.decisions.length, 1, seen);
  assert.equal(call.decisions[0]!.decision, 'run');
  assert.equal(call.decisions[0]!.decidedBy, 'fence');
  assert.deepEqual(call.decisions[0]!.by, { kind: 'core' });
  assert.equal(call.result.outcome, 'completed', seen);
  const workspace = posix(join(daemon.dataRoot, 'workspace', APP)).replace(
    /^([A-Za-z]):/,
    (_, d) => `/${d.toLowerCase()}`,
  );
  assert.equal(textOf(call.result.content), `${workspace}\nfenced-run\n\nExit code 0.`);
});

test('a fenced write outside the roots raises a sandbox.violation card, and a denial refuses it', async () => {
  const folder = join(daemon.scratch, 'violation-denied');
  await mkdir(folder, { recursive: true });
  const target = join(folder, 'new.txt');
  const command = `echo hi > '${posix(target)}'`;
  const session = await startTurn(daemon, model, APP, [{ name: 'bash', arguments: { command } }]);
  const ask = await openAsk(daemon, (a) => a.session === session, 60_000);
  assert.equal(ask.kind, 'sandbox.violation');
  assert.deepEqual(ask.principal, principal);
  assert.deepEqual(ask.chain, [principal]);
  assert.equal(ask.facts.tool, 'bash');
  assert.equal(ask.facts.command, command);
  assert.deepEqual(ask.facts.paths, [target]);
  assert.equal(ask.facts.hosts, undefined);
  assert.ok((ask.facts.stderr ?? '').includes(`new.txt: ${BLOCKED_WRITE}`), ask.facts.stderr);
  assert.deepEqual(ask.options, [
    { id: 'yes', label: 'Allow' },
    {
      id: 'session',
      label: 'Allow for this conversation',
      grant: { principal, right: 'fs.write', subject: folder, scope: 'session' },
    },
    {
      id: 'always',
      label: 'Always allow',
      grant: { principal, right: 'fs.write', subject: folder, scope: 'always' },
    },
  ]);
  await daemon.client.asks.answer(ask.id, { allow: false });
  const entries = await turnsDone(daemon, session);
  const call = onlyCall(entries);
  assert.deepEqual(
    call.decisions.map((d) => [d.decision, d.decidedBy, d.reason]),
    [
      ['run', 'fence', undefined],
      ['refused', 'person', NOT_ALLOWED],
    ],
  );
  assert.equal(call.result.outcome, 'failed');
  assert.equal(
    textOf(call.result.content),
    `${BASH}: line 1: ${posix(target)}: ${BLOCKED_WRITE}\n\nThe sandbox kept this command from writing to ${target}. It ran to its end, so it may have changed files before that. ${NOT_ALLOWED}\n\nExit code 1.`,
  );
  assert.equal(existsSync(target), false, 'nothing was written');
  assert.equal(call.decisions[1]!.ask, ask.id, 'the decision names the card it came from');
});

test('a command runs once: always on its sandbox.violation card grants the folder, and the next command there runs quietly', async () => {
  const folder = join(daemon.scratch, 'violation-always');
  await mkdir(folder, { recursive: true });
  const target = join(folder, 'new.txt');
  const session = await startTurn(daemon, model, APP, [
    { name: 'bash', arguments: { command: `echo hi > '${posix(target)}'` } },
  ]);
  const ask = await openAsk(daemon, (a) => a.session === session, 60_000);
  assert.equal(ask.kind, 'sandbox.violation');
  await daemon.client.asks.answer(ask.id, { allow: true, option: 'always' });
  const entries = await turnsDone(daemon, session);
  const grant = (await daemon.client.grants.list()).find((g) => g.subject === folder) as
    Grant | undefined;
  assert.ok(grant);
  assert.deepEqual(grant, {
    principal,
    right: 'fs.write',
    subject: folder,
    label: 'Always allow',
    createdAt: grant.createdAt,
  });
  const call = onlyCall(entries);
  assert.deepEqual(
    call.decisions.map((d) => [d.decision, d.decidedBy]),
    [
      ['run', 'fence'],
      ['run', 'person'],
    ],
  );
  assert.deepEqual(call.decisions[1]!.grant, grant);
  assert.equal(call.result.outcome, 'failed');
  assert.ok(
    textOf(call.result.content).includes(
      `The person allowed this from now on, in later conversations too: run the command again if it still needs it. ${target} exists now, made empty: do not make it again.`,
    ),
    textOf(call.result.content),
  );
  assert.equal(
    await readFile(target, 'utf8'),
    '',
    'the command ran once, before the answer, which made the file empty',
  );

  const next = join(folder, 'next.txt');
  const later = await runTurn(daemon, model, APP, [
    { name: 'bash', arguments: { command: `echo again > '${posix(next)}'` } },
  ]);
  assert.deepEqual(ofType(later.entries, 'ask.opened'), [], 'the granted folder asks no more');
  const quiet = onlyCall(later.entries);
  assert.deepEqual(
    quiet.decisions.map((d) => [d.decision, d.decidedBy]),
    [['run', 'fence']],
  );
  assert.equal(quiet.result.outcome, 'completed');
  assert.equal(await readFile(next, 'utf8'), 'again\n');
  await daemon.client.grants.revoke(grant);
});

test('a call runs at the level of its conversation’s app, not at another app’s', async () => {
  const { file } = await folderWith(daemon, 'levels', 'level text');
  const read = [{ name: 'read', arguments: { root: 'workspace', path: file } }];
  await daemon.client.levels.set('other', 'skip');
  try {
    const fromOther = await runTurn(daemon, model, 'other', read);
    assert.deepEqual(ofType(fromOther.entries, 'ask.opened'), []);
    const otherCall = onlyCall(fromOther.entries);
    assert.deepEqual(
      otherCall.decisions.map((d) => [d.decision, d.decidedBy]),
      [['run', 'level']],
    );
    assert.equal(textOf(otherCall.result.content), '1|level text');

    const fromSup = await startTurn(daemon, model, APP, read);
    const card = await denyNext(fromSup);
    assert.deepEqual(card.principal, principal, 'Supervised still asks for the other app');

    await daemon.client.levels.set(undefined, 'skip');
    const global = await runTurn(daemon, model, APP, read);
    assert.deepEqual(ofType(global.entries, 'ask.opened'), []);
    assert.deepEqual(
      onlyCall(global.entries).decisions.map((d) => [d.decision, d.decidedBy]),
      [['run', 'level']],
      'an app without a level of its own follows the global one',
    );

    await daemon.client.levels.set(APP, 'manual');
    const own = await startTurn(daemon, model, APP, read);
    await denyNext(own);

    await daemon.client.levels.set(APP, null);
    const cleared = await runTurn(daemon, model, APP, read);
    assert.deepEqual(ofType(cleared.entries, 'ask.opened'), []);
    assert.equal(onlyCall(cleared.entries).decisions[0]!.decidedBy, 'level');
  } finally {
    await daemon.client.levels.set(undefined, 'manual');
    await daemon.client.levels.set('other', null);
    await daemon.client.levels.set(APP, null);
  }
});
