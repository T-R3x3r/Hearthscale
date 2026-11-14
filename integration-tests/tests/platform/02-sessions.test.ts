/**
 * Sessions through the session API: create with and without a first
 * message, under a title, a project and a named agent, with no copy of the
 * budget its agent declares; the list and its filters; get; patch and its
 * refusals; delete and delete-all with the files and assets they remove;
 * the entries of the leaf path; moving the leaf and the stale-leaf answer;
 * fork; the harness view against what the model receives; attached
 * folders and files; the events each change emits; and the refusals for
 * sessions and apps that do not exist.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import {
  NONCE,
  Recorder,
  SHORT_ID,
  UUID,
  appWith,
  contentOf,
  exchange,
  kinds,
  ofType,
  only,
  pathHash,
  refused,
  requestsWith,
  shownPath,
  textOf,
  tokensOf,
  turnsDone,
  types,
  until,
  type EntryOf,
} from '../../lib/sessions.ts';
import type { Entry, Session } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let model: ScriptedModel;
let card: string;
let rec: Recorder;
let workspace: string;

const NOTES = {
  id: 'notes',
  agent: {
    name: 'Notes agent',
    model: { kind: 'chat', tools: true },
    prompt: ['prompt.md'],
    tools: ['read', 'write', 'bash'],
    roots: ['workspace'],
    projects: true,
  },
  agents: {
    reviewer: {
      name: 'Reviewer',
      description: 'Reads a change and lists its mistakes.',
      model: { kind: 'chat' },
      prompt: ['review.md'],
    },
  },
};

before(async () => {
  ({ daemon, model, card } = await startWithModel());
  rec = await Recorder.open(daemon);
  await appWith(daemon, NOTES, {
    'prompt.md': 'You are the notes agent.',
    'review.md': 'You review changes and list their mistakes.',
  });
  await appWith(
    daemon,
    {
      id: 'other',
      agent: {
        name: 'Other agent',
        model: { kind: 'chat', tools: true },
        prompt: ['prompt.md'],
        projects: true,
      },
    },
    { 'prompt.md': 'You are the other agent.' },
  );
  await appWith(
    daemon,
    {
      id: 'capped',
      agent: {
        name: 'Capped agent',
        model: { kind: 'chat' },
        prompt: ['prompt.md'],
        budget: { tokens: 50_000, rounds: 7 },
      },
    },
    { 'prompt.md': 'You are the capped agent.' },
  );
  workspace = join(daemon.dataRoot, 'workspace', 'notes');
});

after(async () => {
  await rec?.close();
  await daemon?.stop();
});

const client = () => daemon.client;

/** A titled session of an app with one finished exchange per text; the
 *  title keeps the title step out of its log. */
async function withExchanges(app: string, texts: string[]): Promise<Session> {
  const s = await client().sessions.create({ app, title: 'Exchanges' });
  for (const [i, text] of texts.entries()) {
    model.queue({ text: `answer ${i + 1} to ${text}` });
    await exchange(daemon, s.id, text);
  }
  return client().sessions.get(s.id);
}

test('a session created without a message holds its creation entry and runs nothing', async () => {
  const requests = model.requests.length;
  const mark = await rec.sync();
  const s = await client().sessions.create({ app: 'notes' });
  assert.match(s.id, UUID);
  assert.deepEqual(s, {
    id: s.id,
    app: 'notes',
    appVersion: '1.0.0',
    agent: 'agent',
    agentName: 'Notes agent',
    title: 'New conversation',
    preview: '',
    createdAt: s.createdAt,
    updatedAt: s.createdAt,
    status: 'idle',
    leaf: null,
    entries: 1,
    bytes: s.bytes,
    pinned: false,
    archived: false,
    rank: Date.parse(s.createdAt),
    authoritySession: s.id,
    spent: { tokens: 0, rounds: 0 },
    roots: [],
    cells: [],
    processes: [],
    effective: { card, source: 'role' },
  });
  const entries = await client().sessions.entries(s.id);
  assert.equal(entries.length, 1);
  const created = entries[0]!;
  assert.deepEqual(created, {
    type: 'session.created',
    seq: created.seq,
    id: created.id,
    at: s.createdAt,
    session: s.id,
    by: { kind: 'surface', id: daemon.surfaceId },
    origin: 'user',
    app: 'notes',
    appVersion: '1.0.0',
    agent: 'agent',
    authoritySession: s.id,
  });
  assert.match(created.id, SHORT_ID);
  const file = join(daemon.dataRoot, 'sessions', s.id, 'session.jsonl');
  assert.equal(await readFile(file, 'utf8'), `${JSON.stringify(created)}\n`);
  assert.equal((await stat(file)).size, s.bytes);
  await rec.waitFor((e) => e.type === 'session.changed' && e.session === s.id, mark);
  assert.deepEqual(kinds(rec.about(s.id, mark)), ['session.changed']);
  assert.equal(model.requests.length, requests, 'no model request was made');
  assert.deepEqual(await client().sessions.get(s.id), s);
});

test('a first message in the create body is logged and starts a turn at once', async () => {
  model.queue({ text: 'Created and answered.' });
  const mark = await rec.sync();
  const s = await client().sessions.create({
    app: 'notes',
    message: { parts: [{ kind: 'text', text: 'Hello from the create body.' }] },
  });
  const entries = await turnsDone(daemon, s.id);
  const user = only(entries, 'user.message');
  assert.deepEqual(user.parts, [{ kind: 'text', text: 'Hello from the create body.' }]);
  assert.equal(user.parent, null);
  assert.deepEqual(user.by, { kind: 'surface', id: daemon.surfaceId });
  assert.equal(user.origin, 'user');
  const started = only(entries, 'turn.started');
  const reply = only(entries, 'agent.message');
  const finished = only(entries, 'turn.finished');
  assert.equal(reply.parent, user.id);
  assert.equal(textOf(reply), 'Created and answered.');
  assert.equal(reply.turn, started.turn);
  assert.equal(finished.turn, started.turn);
  assert.equal(finished.stopReason, 'end_turn');
  const order = types(entries);
  assert.ok(order.indexOf('user.message') < order.indexOf('turn.started'));
  assert.ok(order.indexOf('turn.started') < order.indexOf('agent.message'));
  assert.ok(order.indexOf('agent.message') < order.indexOf('turn.finished'));
  const summary = await client().sessions.get(s.id);
  assert.equal(summary.preview, 'Hello from the create body.');
  assert.equal(summary.leaf, reply.id);
  assert.equal(summary.status, 'idle');
  assert.equal(summary.stopReason, 'end_turn');
  assert.deepEqual(summary.lastTurn, { id: started.turn, stopReason: 'end_turn' });
  assert.deepEqual(summary.spent, { tokens: 110, rounds: 1 });
  const requests = requestsWith(model, 'Hello from the create body.');
  assert.equal(requests.length, 1);
  assert.ok(contentOf(requests[0]!.messages.at(-1)!).startsWith('Hello from the create body.'));
  await rec.waitFor(
    (e) => e.type === 'entry' && e.entry.session === s.id && e.entry.type === 'turn.finished',
    mark,
  );
  const seen = kinds(rec.about(s.id, mark));
  for (const kind of [
    'entry:user.message',
    'entry:turn.started',
    'entry:agent.message',
    'entry:turn.finished',
    'session.changed',
  ]) {
    assert.ok(seen.includes(kind), `the stream carried ${kind}; it carried ${seen.join(', ')}`);
  }
});

test('create files a session under a title and a project, with no copy of the budget its agent declares', async () => {
  const project = await client().projects.create('notes', 'Launch');
  assert.equal(project.folder, join(workspace, 'Launch'));
  const mark = await rec.sync();
  const s = await client().sessions.create({
    app: 'notes',
    title: '  Launch plan  ',
    project: project.id,
  });
  assert.equal(s.title, 'Launch plan');
  assert.equal(s.project, project.id);
  const entries = await client().sessions.entries(s.id);
  assert.deepEqual(types(entries), ['session.created', 'session.title']);
  const [created, title] = entries as [EntryOf<'session.created'>, EntryOf<'session.title'>];
  assert.equal(created.project, project.id);
  assert.equal(title.title, 'Launch plan');
  assert.deepEqual(title.by, { kind: 'surface', id: daemon.surfaceId });
  assert.equal(title.origin, 'user');
  await rec.waitFor((e) => e.type === 'session.changed' && e.session === s.id, mark);
  assert.deepEqual(kinds(rec.about(s.id, mark)), ['entry:session.title', 'session.changed']);
  const harness = await client().sessions.harness(s.id);
  assert.deepEqual(
    harness.roots.find((r) => r.handle === 'project'),
    { handle: 'project', path: project.folder, mode: 'read-write', kind: 'project' },
  );
  const long = await client().sessions.create({ app: 'notes', title: 'x'.repeat(250) });
  assert.equal(long.title, 'x'.repeat(200));

  const capped = await client().sessions.create({ app: 'capped' });
  assert.deepEqual(
    types(await client().sessions.entries(capped.id)),
    ['session.created'],
    'each turn reads the budget from the manifest',
  );
});

test('create runs a named agent of an app that declares agents', async () => {
  const s = await client().sessions.create({ app: 'notes', agent: 'reviewer' });
  assert.equal(s.agent, 'reviewer');
  assert.equal(s.agentName, 'Reviewer');
  const created = (await client().sessions.entries(s.id))[0]!;
  assert.equal(created.type === 'session.created' && created.agent, 'reviewer');
  const harness = await client().sessions.harness(s.id);
  assert.deepEqual(
    harness.layers.map((l) => l.name),
    ['core', 'app'],
  );
  assert.equal(harness.layers[1]!.text, 'You review changes and list their mistakes.');
  assert.ok(!harness.layers[0]!.text.includes('File tools take a root handle'));
  assert.deepEqual(harness.tools, []);
  model.queue({ text: 'No mistakes found.' });
  await exchange(daemon, s.id, 'Review this change, reviewer.');
  const [request] = requestsWith(model, 'Review this change, reviewer.');
  assert.ok(request);
  const system = contentOf(request.messages[0]!);
  assert.ok(system.includes('You review changes and list their mistakes.'));
  assert.ok(!system.includes('You are the notes agent.'));
  assert.equal(request.tools, undefined, 'the reviewer names no tools');
});

test('create refuses a missing or unknown app, agent or project with its code', async () => {
  const sessions = client().sessions;
  const other = await client().projects.create('other', 'Elsewhere');
  await refused(sessions.create({} as never), 400, 'invalid', 'app is required');
  await refused(sessions.create({ app: 'nope' }), 403, 'refused', 'no app "nope"');
  await refused(
    sessions.create({ app: 'notes', agent: '' }),
    400,
    'invalid',
    'agent names one of the app’s agents',
  );
  await refused(
    sessions.create({ app: 'notes', agent: 'ghost' }),
    403,
    'refused',
    'Test notes declares no agent named "ghost"',
  );
  await refused(
    sessions.create({ app: 'notes', project: '' }),
    400,
    'invalid',
    'project names one of the app’s projects',
  );
  await refused(
    sessions.create({ app: 'notes', project: 'no-such-project' }),
    404,
    'not-found',
    'no such project in this app',
  );
  await refused(
    sessions.create({ app: 'notes', project: other.id }),
    404,
    'not-found',
    'no such project in this app',
  );
});

test('a create whose first message is refused leaves no session behind', async () => {
  const listed = async () =>
    [
      ...(await client().sessions.list({ app: 'other' })),
      ...(await client().sessions.list({ app: 'other', archived: true })),
    ].map((s) => s.id);
  const before = await listed();
  await refused(
    client().sessions.create({ app: 'other', message: { parts: [] } }),
    400,
    'invalid',
    'parts is required',
  );
  await refused(
    client().sessions.create({
      app: 'other',
      message: { parts: [{ kind: 'text', text: '   ' }] },
    }),
    400,
    'invalid',
    'the message has no text, no attachment, no file and no skill',
  );
  await refused(
    client().sessions.create({
      app: 'other',
      message: { parts: [{ kind: 'image' } as never] },
    }),
    400,
    'invalid',
    /^a part is /,
  );
  assert.deepEqual(await listed(), before, 'a refused create adds no session');
});

test('the list shows top-level sessions pinned first then by rank, and filters by archive and helper', async () => {
  await appWith(
    daemon,
    {
      id: 'lists',
      agent: {
        name: 'Lists agent',
        model: { kind: 'chat', tools: true },
        prompt: ['prompt.md'],
        tools: ['spawn_agent'],
      },
    },
    { 'prompt.md': 'You are the lists agent.' },
  );
  const a = await client().sessions.create({ app: 'lists' });
  const b = await client().sessions.create({ app: 'lists' });
  const c = await client().sessions.create({ app: 'lists' });
  model.queue(
    {
      toolCalls: [
        { name: 'spawn_agent', arguments: { task: 'Count the notes.', title: 'Helper count' } },
      ],
    },
    { text: 'Started.' },
    { text: 'Seven notes.' },
  );
  const d = await client().sessions.create({
    app: 'lists',
    message: { parts: [{ kind: 'text', text: 'Hand the count to a helper.' }] },
  });
  const parentEntries = await turnsDone(daemon, d.id);
  const spawned = ofType(parentEntries, 'agent.message')[0]!;
  const callId = spawned.toolCalls![0]!.id;
  await client().sessions.patch(b.id, { archived: true });
  await client().sessions.patch(c.id, { pinned: true });
  const ids = async (options: Parameters<Daemon['client']['sessions']['list']>[0]) =>
    (await client().sessions.list(options)).map((s) => s.id);
  assert.deepEqual(await ids({ app: 'lists' }), [c.id, d.id, a.id]);
  assert.deepEqual(await ids({ app: 'lists', archived: true }), [b.id]);
  const helpers = await client().sessions.list({ spawnedBy: d.id });
  assert.equal(helpers.length, 1);
  const helper = helpers[0]!;
  await turnsDone(daemon, helper.id);
  assert.equal(helper.app, 'lists');
  assert.equal(helper.spawnedBy, d.id);
  assert.equal(helper.spawnedByCall, callId);
  assert.equal(helper.authoritySession, d.id);
  assert.equal(helper.title, 'Helper count');
  assert.ok(
    (await ids({ spawnedBy: null })).includes(helper.id),
    'an empty spawnedBy lists every helper',
  );
  assert.deepEqual(await ids({ spawnedBy: a.id }), []);
  const everything = await ids({});
  assert.ok(everything.includes(a.id) && everything.includes(d.id));
  assert.ok(!everything.includes(b.id) && !everything.includes(helper.id));
  assert.ok(
    (await client().sessions.list()).some((s) => s.app === 'notes'),
    'the list without an app spans every app',
  );
  await client().sessions.patch(a.id, { rank: Date.parse(d.createdAt) + 1_000_000 });
  assert.deepEqual(await ids({ app: 'lists' }), [c.id, a.id, d.id]);
});

test('get answers the listed session, and every route refuses a session that does not exist', async () => {
  const s = await client().sessions.create({ app: 'notes' });
  const listed = (await client().sessions.list({ app: 'notes' })).find((x) => x.id === s.id);
  assert.deepEqual(await client().sessions.get(s.id), listed);
  const ghost = '01a0e000-0000-7000-8000-000000000000';
  const sessions = client().sessions;
  const missing = 'no such session';
  await refused(sessions.get(ghost), 404, 'not-found', missing);
  await refused(sessions.entries(ghost), 404, 'not-found', missing);
  await refused(sessions.harness(ghost), 404, 'not-found', missing);
  await refused(sessions.fork(ghost), 404, 'not-found', missing);
  await refused(sessions.patch(ghost, { title: 'x' }), 404, 'not-found', missing);
  await refused(sessions.delete(ghost), 404, 'not-found', missing);
  await refused(sessions.leaf(ghost, { to: null }), 404, 'not-found', missing);
  await refused(sessions.compact(ghost), 404, 'not-found', missing);
  await refused(sessions.attachRoot(ghost, daemon.scratch, 'read'), 404, 'not-found', missing);
  await refused(sessions.attachFile(ghost, join(daemon.scratch, 'x')), 404, 'not-found', missing);
  await refused(
    sessions.post(ghost, { type: 'user.message', parts: [{ kind: 'text', text: 'hi' }] }),
    404,
    'not-found',
    missing,
  );
  for (const path of ['/sessions/not-a-uuid', '/sessions/not-a-uuid/entries']) {
    const answer = await daemon.raw('GET', path);
    assert.equal(answer.status, 404, path);
    assert.deepEqual(answer.body, { error: 'not-found', message: missing });
  }
  const forged = await daemon.raw('GET', `/sessions/${s.id}`, undefined, 'not-a-token');
  assert.equal(forged.status, 401);
  assert.equal((forged.body as { error: string }).error, 'unauthorized');
});

test('patch appends one entry per change and answers the changed session', async () => {
  const s = await client().sessions.create({ app: 'notes' });
  const project = await client().projects.create('notes', 'Filing');
  const by = { kind: 'surface', id: daemon.surfaceId };
  let mark = await rec.sync();
  let patched = await client().sessions.patch(s.id, { title: '  Renamed  ' });
  assert.equal(patched.title, 'Renamed');
  let last = (await client().sessions.entries(s.id)).at(-1)!;
  assert.equal(last.type, 'session.title');
  assert.equal(last.type === 'session.title' && last.title, 'Renamed');
  assert.deepEqual(last.by, by);
  await rec.waitFor((e) => e.type === 'session.changed' && e.session === s.id, mark);
  assert.deepEqual(kinds(rec.about(s.id, mark)), ['entry:session.title', 'session.changed']);

  patched = await client().sessions.patch(s.id, { model: card });
  assert.equal(patched.model, card);
  assert.deepEqual(patched.effective, { card, source: 'session' });
  last = (await client().sessions.entries(s.id)).at(-1)!;
  assert.deepEqual(last.type === 'session.settings' && last.model, card);
  patched = await client().sessions.patch(s.id, { model: null });
  assert.equal(patched.model, undefined);
  assert.deepEqual(patched.effective, { card, source: 'role' });
  last = (await client().sessions.entries(s.id)).at(-1)!;
  assert.equal(last.type === 'session.settings' && last.model, null);

  mark = await rec.sync();
  patched = await client().sessions.patch(s.id, { pinned: true });
  assert.equal(patched.pinned, true);
  last = (await client().sessions.entries(s.id)).at(-1)!;
  assert.equal(last.type, 'session.filing');
  const rank = Date.parse(s.createdAt);
  assert.deepEqual(
    last.type === 'session.filing' && {
      project: last.project,
      pinned: last.pinned,
      archived: last.archived,
      rank: last.rank,
    },
    { project: null, pinned: true, archived: false, rank },
  );
  await rec.waitFor((e) => e.type === 'session.changed' && e.session === s.id, mark);
  assert.deepEqual(kinds(rec.about(s.id, mark)), ['entry:session.filing', 'session.changed']);

  patched = await client().sessions.patch(s.id, { project: project.id });
  assert.equal(patched.project, project.id);
  assert.equal(patched.pinned, true, 'a filing entry keeps the fields it was not given');
  assert.ok(
    (await client().sessions.harness(s.id)).roots.some(
      (r) => r.handle === 'project' && r.path === project.folder,
    ),
  );
  patched = await client().sessions.patch(s.id, { project: null, rank: 42 });
  assert.equal(patched.project, undefined);
  assert.equal(patched.rank, 42);
  assert.ok(!(await client().sessions.harness(s.id)).roots.some((r) => r.handle === 'project'));

  patched = await client().sessions.patch(s.id, { archived: true });
  assert.equal(patched.archived, true);
  assert.ok(!(await client().sessions.list({ app: 'notes' })).some((x) => x.id === s.id));
  assert.ok(
    (await client().sessions.list({ app: 'notes', archived: true })).some((x) => x.id === s.id),
  );
  patched = await client().sessions.patch(s.id, { archived: false });
  assert.ok((await client().sessions.list({ app: 'notes' })).some((x) => x.id === s.id));
});

test('patch refuses bad values with invalid and appends nothing', async () => {
  const s = await client().sessions.create({ app: 'notes' });
  const count = (await client().sessions.entries(s.id)).length;
  const patch = (body: unknown) => client().sessions.patch(s.id, body as never);
  const wrongType = 'project, pinned, archived or rank has the wrong type';
  await refused(patch({}), 400, 'invalid', 'nothing to change');
  await refused(patch({ title: '' }), 400, 'invalid', 'title is a non-empty string');
  await refused(patch({ title: '   ' }), 400, 'invalid', 'title is a non-empty string');
  await refused(patch({ title: 5 }), 400, 'invalid', 'title is a non-empty string');
  await refused(
    patch({ model: 'nope/none' }),
    400,
    'invalid',
    'no model "nope/none" in the catalogue',
  );
  await refused(patch({ pinned: 'yes' }), 400, 'invalid', wrongType);
  await refused(patch({ archived: null }), 400, 'invalid', wrongType);
  await refused(patch({ rank: 'high' }), 400, 'invalid', wrongType);
  await refused(patch({ project: 7 }), 400, 'invalid', wrongType);
  assert.equal((await client().sessions.entries(s.id)).length, count);
});

test('a refused patch changes nothing, not even the fields before the bad one', async () => {
  const s = await client().sessions.create({ app: 'notes', title: 'Kept title' });
  const count = (await client().sessions.entries(s.id)).length;
  await refused(
    client().sessions.patch(s.id, { title: 'Half applied', rank: 'x' } as never),
    400,
    'invalid',
    'project, pinned, archived or rank has the wrong type',
  );
  assert.equal((await client().sessions.get(s.id)).title, 'Kept title');
  assert.equal((await client().sessions.entries(s.id)).length, count);
});

test('patch refuses to file a session into a project of another app or one that does not exist', async () => {
  const s = await client().sessions.create({ app: 'notes' });
  const foreign = await client().projects.create('other', 'Foreign');
  await refused(
    client().sessions.patch(s.id, { project: foreign.id }),
    404,
    'not-found',
    'no such project in this app',
  );
  await refused(
    client().sessions.patch(s.id, { project: 'no-such-project' }),
    404,
    'not-found',
    'no such project in this app',
  );
  const harness = await client().sessions.harness(s.id);
  assert.ok(
    !harness.roots.some((r) => r.path === foreign.folder),
    "another app's project folder never becomes a root of this session",
  );
});

test('delete removes the session, its log and the assets only it held', async () => {
  model.queue({ text: 'Soon gone.' });
  const s = await client().sessions.create({
    app: 'notes',
    message: { parts: [{ kind: 'text', text: 'A session to delete.' }] },
  });
  await turnsDone(daemon, s.id);
  const keeper = await client().sessions.create({ app: 'notes' });
  const lonely = new TextEncoder().encode('bytes only the doomed session holds');
  const shared = new TextEncoder().encode('bytes two sessions hold');
  const own = await client().assets.upload(s.id, 'own.txt', 'text/plain', lonely);
  const both = await client().assets.upload(s.id, 'shared.txt', 'text/plain', shared);
  await client().assets.upload(keeper.id, 'shared.txt', 'text/plain', shared);
  assert.equal(own.id, createHash('sha256').update(lonely).digest('hex'));
  assert.deepEqual(own.references, [{ owner: { kind: 'session', id: s.id }, name: 'own.txt' }]);
  const assetFile = (id: string) => join(daemon.dataRoot, 'assets', id.slice(0, 2), id);
  assert.ok(existsSync(assetFile(own.id)));
  const folder = join(daemon.dataRoot, 'sessions', s.id);
  assert.ok(existsSync(folder));

  const mark = await rec.sync();
  await client().sessions.delete(s.id);
  await rec.waitFor((e) => e.type === 'session.deleted' && e.id === s.id, mark);
  await refused(client().sessions.get(s.id), 404, 'not-found', 'no such session');
  await refused(client().sessions.entries(s.id), 404, 'not-found', 'no such session');
  assert.ok(!existsSync(folder), 'the session folder is gone');
  assert.ok(
    !(await readdir(join(daemon.dataRoot, 'sessions'))).some((n) => n.endsWith('.deleting')),
  );
  assert.ok(!(await client().sessions.list({ app: 'notes' })).some((x) => x.id === s.id));
  assert.ok(!existsSync(assetFile(own.id)), 'the asset only it held is gone from disk');
  const gone = await daemon.raw('GET', `/assets/${own.id}`);
  assert.equal(gone.status, 404);
  assert.deepEqual(gone.body, { error: 'not-found', message: 'no such asset' });
  assert.ok(existsSync(assetFile(both.id)), 'an asset another session holds stays');
  const kept = await client().assets.bytes(both.id, new AbortController().signal);
  assert.equal(new TextDecoder().decode(kept), 'bytes two sessions hold');
});

test('delete-all removes every session of one app, archived ones too, and nothing else', async () => {
  await appWith(
    daemon,
    {
      id: 'dall',
      agent: { name: 'Doomed agent', model: { kind: 'chat', tools: true }, prompt: ['prompt.md'] },
    },
    { 'prompt.md': 'You are doomed.' },
  );
  const doomed = [
    await client().sessions.create({ app: 'dall' }),
    await client().sessions.create({ app: 'dall' }),
    await client().sessions.create({ app: 'dall' }),
  ];
  await client().sessions.patch(doomed[2]!.id, { archived: true });
  const bystander = await client().sessions.create({ app: 'notes' });
  const mark = await rec.sync();
  assert.equal(await client().sessions.deleteAll('dall'), 3);
  for (const s of doomed) {
    await rec.waitFor((e) => e.type === 'session.deleted' && e.id === s.id, mark);
    assert.ok(!existsSync(join(daemon.dataRoot, 'sessions', s.id)));
  }
  assert.deepEqual(await client().sessions.list({ app: 'dall' }), []);
  assert.deepEqual(await client().sessions.list({ app: 'dall', archived: true }), []);
  assert.equal((await client().sessions.get(bystander.id)).id, bystander.id);
  assert.equal(await client().sessions.deleteAll('dall'), 0);
  const noApp = await daemon.raw('DELETE', '/sessions');
  assert.equal(noApp.status, 400);
  assert.deepEqual(noApp.body, { error: 'invalid', message: 'app is required' });
});

test('entries narrow to the leaf path', async () => {
  const s = await withExchanges('notes', ['first leaf question', 'second leaf question']);
  const all = await client().sessions.entries(s.id);
  const [u1, u2] = ofType(all, 'user.message');
  const [a1] = ofType(all, 'agent.message');
  await client().sessions.leaf(s.id, { to: a1!.id });
  model.queue({ text: 'answer on the branch' });
  await exchange(daemon, s.id, 'third leaf question');
  const full = await client().sessions.entries(s.id);
  const u3 = ofType(full, 'user.message')[2]!;
  const a3 = ofType(full, 'agent.message')[2]!;
  const leafPath = await client().sessions.entries(s.id, { path: 'leaf' });
  assert.deepEqual(
    leafPath.map((e) => e.id),
    [u1!.id, a1!.id, u3.id, a3.id],
  );
  for (const entry of leafPath) {
    assert.deepEqual(
      entry,
      full.find((e) => e.id === entry.id),
      'a leaf entry is the logged one',
    );
  }
  assert.ok(!leafPath.some((e) => e.id === u2!.id), 'the other branch is not on the path');
});

test('the leaf moves to an entry, a stale expected leaf is refused with the real one, and the next message continues there', async () => {
  const s = await withExchanges('notes', ['alpha question', 'beta question']);
  const entries = await client().sessions.entries(s.id);
  const [u1, u2] = ofType(entries, 'user.message');
  const [a1, a2] = ofType(entries, 'agent.message');
  assert.equal(s.leaf, a2!.id);

  let mark = await rec.sync();
  assert.deepEqual(await client().sessions.leaf(s.id, { to: a1!.id, expectedLeaf: a2!.id }), {
    leaf: a1!.id,
  });
  const moved = (await client().sessions.entries(s.id)).at(-1)!;
  assert.equal(moved.type, 'session.leaf');
  assert.equal(moved.type === 'session.leaf' && moved.to, a1!.id);
  assert.deepEqual(moved.by, { kind: 'surface', id: daemon.surfaceId });
  assert.equal((await client().sessions.get(s.id)).leaf, a1!.id);
  await rec.waitFor((e) => e.type === 'session.changed' && e.session === s.id, mark);
  assert.deepEqual(kinds(rec.about(s.id, mark)), ['entry:session.leaf', 'session.changed']);

  const stale = await refused(
    client().sessions.leaf(s.id, { to: u1!.id, expectedLeaf: a2!.id }),
    409,
    'stale-leaf',
    'the branch moved',
  );
  assert.equal(stale.body.leaf, a1!.id);
  await refused(
    client().sessions.leaf(s.id, { to: 'deadbeef' }),
    404,
    'not-found',
    'no such entry',
  );
  await refused(
    client().sessions.leaf(s.id, { to: 5 } as never),
    400,
    'invalid',
    'to is an entry id or null',
  );
  await refused(
    client().sessions.leaf(s.id, {} as never),
    400,
    'invalid',
    'to is an entry id or null',
  );
  const count = (await client().sessions.entries(s.id)).length;
  const staleMessage = await refused(
    client().sessions.post(s.id, {
      type: 'user.message',
      parts: [{ kind: 'text', text: 'gamma question' }],
      expectedLeaf: a2!.id,
    }),
    409,
    'stale-leaf',
    'the branch moved',
  );
  assert.equal(staleMessage.body.leaf, a1!.id);
  assert.equal(
    (await client().sessions.entries(s.id)).length,
    count,
    'a stale post appends nothing',
  );

  model.queue({ text: 'gamma answer' });
  assert.deepEqual(
    await client().sessions.post(s.id, {
      type: 'user.message',
      parts: [{ kind: 'text', text: 'gamma question' }],
      expectedLeaf: a1!.id,
    }),
    { started: true },
  );
  const after = await turnsDone(daemon, s.id, 3);
  const u3 = ofType(after, 'user.message')[2]!;
  assert.equal(u3.parent, a1!.id);
  const [request] = requestsWith(model, 'gamma question');
  const sent = request!.messages.map((m) => `${m.role}:${contentOf(m).split('\n')[0]}`);
  assert.deepEqual(sent.slice(1), [
    'user:alpha question',
    'assistant:answer 1 to alpha question',
    'user:gamma question',
  ]);
  assert.ok(!JSON.stringify(request!.messages).includes('beta question'));
  assert.ok(u2);

  mark = await rec.sync();
  assert.deepEqual(await client().sessions.leaf(s.id, { to: null }), { leaf: null });
  assert.equal((await client().sessions.get(s.id)).leaf, null);
  model.queue({ text: 'fresh answer' });
  await exchange(daemon, s.id, 'delta question from the root');
  const u4 = ofType(await client().sessions.entries(s.id), 'user.message')[3]!;
  assert.equal(u4.parent, null);
  const [rootRequest] = requestsWith(model, 'delta question from the root');
  assert.deepEqual(
    rootRequest!.messages.map((m) => m.role),
    ['system', 'user'],
  );
});

test('the leaf cannot move while a turn runs', async () => {
  const s = await client().sessions.create({ app: 'notes' });
  model.queue({ text: 'a slow answer that streams for a while', chunkDelayMs: 150 });
  await client().sessions.post(s.id, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Take your time.' }],
  });
  await daemon.waitFor(s.id, (es) => es.some((e) => e.type === 'turn.started'));
  await refused(
    client().sessions.leaf(s.id, { to: null }),
    409,
    'turn-running',
    'a turn is running',
  );
  await turnsDone(daemon, s.id);
});

test('fork copies the path to the leaf or to an earlier entry, with its settings, roots and assets', async () => {
  const s = await client().sessions.create({ app: 'notes' });
  const folder = join(daemon.scratch, 'fork-root');
  await mkdir(folder, { recursive: true });
  await client().sessions.attachRoot(s.id, folder, 'read-write');
  await client().sessions.patch(s.id, { title: 'Fork source', model: card });
  const bytes = new TextEncoder().encode('the facts of the fork test');
  const asset = await client().assets.upload(s.id, 'facts.txt', 'text/plain', bytes);
  model.queue({ text: 'I read the facts.' });
  await client().sessions.post(s.id, {
    type: 'user.message',
    parts: [
      { kind: 'text', text: 'Read the facts.' },
      { kind: 'asset', asset: asset.id, name: 'facts.txt', mediaType: 'text/plain' },
    ],
  });
  await turnsDone(daemon, s.id);
  model.queue({ text: 'Second answer.' });
  await exchange(daemon, s.id, 'Second question.');
  const source = await client().sessions.entries(s.id);
  const sourceSummary = await client().sessions.get(s.id);
  const tree = source.filter((e) => 'parent' in e);
  assert.deepEqual(types(tree), ['user.message', 'agent.message', 'user.message', 'agent.message']);
  const [u1, a1] = tree;

  const mark = await rec.sync();
  const f = await client().sessions.fork(s.id);
  assert.match(f.id, UUID);
  assert.notEqual(f.id, s.id);
  assert.equal(f.forkedFrom, s.id);
  assert.equal(f.app, 'notes');
  assert.equal(f.agent, 'agent');
  assert.equal(f.title, 'Fork source', 'a fork shows the source title until it names itself');
  assert.equal(f.model, card);
  assert.deepEqual(f.roots, sourceSummary.roots);
  const forked = await client().sessions.entries(f.id);
  assert.deepEqual(types(forked), [
    'session.created',
    'session.settings',
    'session.roots',
    'user.message',
    'agent.message',
    'user.message',
    'agent.message',
  ]);
  const created = forked[0] as EntryOf<'session.created'>;
  assert.deepEqual(created.forkedFrom, { session: s.id, leaf: tree.at(-1)!.id });
  assert.deepEqual(created.by, { kind: 'surface', id: daemon.surfaceId });
  assert.equal(created.authoritySession, f.id);
  assert.equal((forked[1] as EntryOf<'session.settings'>).model, card);
  assert.deepEqual((forked[2] as EntryOf<'session.roots'>).attached, sourceSummary.roots);
  const copies = forked.slice(3) as (Entry & { parent: string | null })[];
  const strip = (e: Entry) => {
    const {
      seq: _s,
      id: _i,
      at: _a,
      session: _n,
      parent: _p,
      ...rest
    } = e as Entry & {
      parent?: string | null;
    };
    return rest;
  };
  copies.forEach((copy, i) => {
    const original = tree[i]!;
    assert.notEqual(copy.id, original.id, 'a copy has a fresh id');
    assert.equal(copy.session, f.id);
    assert.deepEqual(strip(copy), strip(original), 'a copy carries the same content');
    assert.equal(copy.parent, i === 0 ? null : copies[i - 1]!.id, 'the parents are remapped');
  });
  assert.equal(f.leaf, copies.at(-1)!.id);
  assert.deepEqual(await client().sessions.entries(s.id), source, 'the source is untouched');
  await rec.waitFor((e) => e.type === 'session.changed' && e.session === f.id, mark);
  const acts = await client().authority();
  assert.ok(
    acts.some((a) => a.type === 'root.attached' && a.session === f.id && a.path === folder),
    'the fork records the folder it carries as attached',
  );

  const g = await client().sessions.fork(s.id, a1!.id);
  const early = await client().sessions.entries(g.id);
  assert.deepEqual(
    early.filter((e) => 'parent' in e).map((e) => strip(e)),
    [u1!, a1!].map((e) => strip(e)),
  );
  assert.deepEqual((early[0] as EntryOf<'session.created'>).forkedFrom, {
    session: s.id,
    leaf: a1!.id,
  });

  await refused(
    client().sessions.fork(s.id, 'deadbeef'),
    400,
    'invalid',
    'no entry deadbeef in this session',
  );
  const empty = await daemon.raw('POST', `/sessions/${s.id}/fork`, { leaf: '' });
  assert.equal(empty.status, 400);
  assert.deepEqual(empty.body, { error: 'invalid', message: 'leaf names an entry' });

  model.respond((r) =>
    r.response_format?.json_schema?.name === 'title' &&
    contentOf(r.messages[1]!).includes('Continue from the fork.')
      ? { text: JSON.stringify({ title: 'Forked idea' }) }
      : undefined,
  );
  try {
    model.queue({ text: 'Continuing on the fork.' });
    await exchange(daemon, g.id, 'Continue from the fork.');
    const [request] = requestsWith(model, 'Continue from the fork.');
    const sent = request!.messages.slice(1).map((m) => `${m.role}:${contentOf(m)}`);
    assert.equal(sent.length, 3);
    assert.equal(
      sent[0],
      `user:Read the facts.\n[attachment "facts.txt" (text/plain), asset ${asset.id}: read it with read { root: "asset", path: "${asset.id}" }]`,
    );
    assert.equal(sent[1], 'assistant:I read the facts.');
    assert.ok(sent[2]!.startsWith('user:Continue from the fork.'));
    const named = await until(
      () => client().sessions.get(g.id),
      (x) => x.title === 'Forked idea',
      'the fork to name itself',
    );
    assert.equal(named.title, 'Forked idea');
    const titleRequest = model.requests.find(
      (r) =>
        r.response_format?.json_schema?.name === 'title' &&
        contentOf(r.messages[1]!).includes('Continue from the fork.'),
    );
    assert.equal(
      contentOf(titleRequest!.messages[1]!),
      'Message: Continue from the fork.\n\nReply: Continuing on the fork.',
      'a fork is named from the first exchange after the fork point',
    );
    assert.equal((await client().sessions.get(s.id)).title, 'Fork source');
  } finally {
    model.respond(null);
  }

  const probe = await client().sessions.create({ app: 'notes' });
  const held = await client().assets.upload(probe.id, 'facts.txt', 'text/plain', bytes);
  const owners = held.references.map((r) => r.owner.id).sort();
  assert.deepEqual(owners, [s.id, f.id, g.id, probe.id].sort(), 'each fork holds the asset');
  await client().sessions.delete(s.id);
  await client().sessions.delete(probe.id);
  const bytesAfter = await client().assets.bytes(asset.id, new AbortController().signal);
  assert.equal(new TextDecoder().decode(bytesAfter), 'the facts of the fork test');
  await client().sessions.delete(f.id);
  await client().sessions.delete(g.id);
  assert.equal((await daemon.raw('GET', `/assets/${asset.id}`)).status, 404);
});

test('the harness view is the prompt the next turn sends, layer by layer', async () => {
  const app = await appWith(
    daemon,
    {
      id: 'harn',
      agent: {
        name: 'Harness agent',
        model: { kind: 'chat', tools: true },
        prompt: ['prompt/system.md', 'prompt/style.md'],
        tools: ['read', 'write', 'bash'],
        roots: ['workspace'],
        skills: ['skills'],
      },
    },
    {
      'prompt/system.md': '  You keep the harness honest.  \n',
      'prompt/style.md': 'Answer in one sentence.',
      'skills/summarise-notes/SKILL.md':
        '---\nname: summarise-notes\ndescription: Summarises notes into bullets. Use it for long notes.\n---\n\nRead the notes and write bullets.\n',
    },
  );
  const ws = join(daemon.dataRoot, 'workspace', 'harn');
  const personFile = join(daemon.dataRoot, 'prompt', '10-person.md');
  await writeFile(personFile, 'Always answer in British English.\n');
  await writeFile(join(ws, 'AGENTS.md'), 'Run the tests before you answer.\n');
  try {
    const s = await client().sessions.create({ app: 'harn' });
    const h = await client().sessions.harness(s.id);
    const skillPath = join(app.devPath!, 'skills', 'summarise-notes');
    const skillHandle = `skill-${pathHash(skillPath)}`;
    assert.equal(h.model, card);
    assert.equal(h.contextTokens, 32_768);
    assert.deepEqual(
      h.layers.map((l) => l.name),
      ['core', 'app', 'skills', 'roots', 'person', 'project'],
    );
    const layer = (name: string) => h.layers.find((l) => l.name === name)!.text;
    assert.ok(
      layer('core').startsWith(
        'You are an agent running inside Hearthscale on the person’s own computer.',
      ),
    );
    assert.ok(layer('core').includes('File tools take a root handle and a path inside it;'));
    assert.equal(layer('app'), 'You keep the harness honest.\n\nAnswer in one sentence.');
    assert.equal(
      layer('roots'),
      `The folders your file tools reach, each by the root handle you pass as "root":\n- workspace: your private scratch folder at ${shownPath(ws)} (read and write). The person does not see it. Your bash commands start here.`,
    );
    assert.equal(
      layer('skills'),
      `Skills you can use. Read one with the read tool, root as given and path SKILL.md; its references/ and scripts/ sit beside it in that root.\n- summarise-notes (root ${skillHandle}): Summarises notes into bullets. Use it for long notes.`,
    );
    assert.equal(layer('person'), 'Always answer in British English.');
    assert.match(
      layer('project'),
      /^<untrusted nonce="[0-9a-f]{12}" source="project instructions, written by the person or found in AGENTS\.md">\nRun the tests before you answer\.\n<\/untrusted nonce="[0-9a-f]{12}">$/,
    );
    for (const l of h.layers) {
      assert.equal(l.tokens, tokensOf(l.text), `the cost of the ${l.name} layer`);
      assert.equal(l.cut, false);
    }
    assert.deepEqual(
      h.tools.map((t) => t.name),
      ['read', 'write', 'bash'],
    );
    assert.deepEqual(h.roots, [
      { handle: 'workspace', path: ws, mode: 'read-write', kind: 'workspace' },
      { handle: skillHandle, path: skillPath, mode: 'read', kind: 'skill' },
    ]);
    const prompt =
      h.layers.reduce((n, l) => n + l.tokens, 0) + h.tools.reduce((n, t) => n + t.tokens, 0);
    const usable = 32_768 - 4_915 - prompt;
    assert.deepEqual(h.estimate, {
      prompt,
      history: 0,
      reserve: 4_915,
      fold: Math.floor(usable * 0.8),
    });
    const now = new Date();
    const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
      .map((part) => String(part).padStart(2, '0'))
      .join('-');
    const NOW_BLOCK =
      /^\n\n<turn nonce="[0-9a-f]{12}">\nToday is \d{4}-\d{2}-\d{2} \(\w+\)\. The time is \d{2}:\d{2}(?: in the time zone [\w/+-]+)?\.\n<\/turn>$/;
    assert.match(h.turnBlock, NOW_BLOCK);
    assert.ok(h.turnBlock.includes(`Today is ${today} (`));
    assert.deepEqual(h.spent, { tokens: 0, rounds: 0 });
    assert.deepEqual(h.deferred, { found: [] });

    model.queue({ text: 'The harness is honest.' });
    await exchange(daemon, s.id, 'Check the harness.');
    const [request] = requestsWith(model, 'Check the harness.');
    assert.ok(request);
    const system = request.messages[0]!;
    assert.equal(system.role, 'system');
    const joined = h.layers.map((l) => l.text).join('\n\n');
    assert.equal(
      contentOf(system).replace(NONCE, 'nonce=""'),
      joined.replace(NONCE, 'nonce=""'),
      'the model receives the layers the view showed',
    );
    const definitions = request.tools!.map((t) => ({
      name: t.function.name,
      description: t.function.description,
      parameters: t.function.parameters,
    }));
    assert.deepEqual(
      definitions.map((d) => d.name),
      h.tools.map((t) => t.name),
    );
    definitions.forEach((d, i) => {
      assert.equal(h.tools[i]!.tokens, tokensOf(JSON.stringify(d)), `the cost of ${d.name}`);
    });
    const newest = contentOf(request.messages.at(-1)!);
    assert.match(
      newest,
      /^Check the harness\.\n\n<turn nonce="[0-9a-f]{12}">\nToday is .+\.\n<\/turn>$/,
    );
    assert.equal(request.max_tokens, h.estimate.reserve);

    const next = await client().sessions.harness(s.id);
    assert.equal(
      next.layers.map((l) => l.text).join('\n\n'),
      contentOf(system),
      'after a turn the view shows the prefix that turn sent',
    );
    assert.equal(
      next.prefixHash,
      createHash('sha256')
        .update(contentOf(system))
        .update('\0')
        .update(JSON.stringify(definitions))
        .digest('hex'),
    );
    assert.deepEqual(next.spent, { tokens: 110, rounds: 1 });
    assert.match(next.turnBlock, NOW_BLOCK, 'every turn tells the date and the time');

    const extra = join(daemon.scratch, 'harness-extra');
    await mkdir(join(extra, 'drafts'), { recursive: true });
    await writeFile(join(extra, 'plan.md'), 'plan\n');
    await writeFile(join(extra, '.hidden'), 'hidden\n');
    await client().sessions.attachRoot(s.id, extra, 'read');
    const widened = await client().sessions.harness(s.id);
    assert.deepEqual(widened.layers, next.layers, 'the conversation keeps its prefix');
    assert.equal(widened.prefixHash, next.prefixHash);
    assert.ok(
      widened.turnBlock.includes(
        `Part of your instructions changed since this conversation began, and this replaces what they say on it:\nThe folders your file tools reach, each by the root handle you pass as "root":\n- folder-${pathHash(extra)}: the folder "harness-extra" at ${shownPath(extra)} (read only). The person attached it to this conversation: their files are here.\n- workspace: your private scratch folder at ${shownPath(ws)} (read and write). The person does not see it. Your bash commands start here.`,
      ),
      widened.turnBlock,
    );
    const handle = `folder-${pathHash(extra)}`;
    assert.match(
      widened.turnBlock,
      new RegExp(
        `\\nThe folder "harness-extra" \\(${handle}\\) holds:\\n<untrusted nonce="([0-9a-f]{12})" source="folder ${handle}">\\ndrafts/\\nplan\\.md\\n</untrusted nonce="\\1">\\n`,
      ),
      'the names of the folder’s entries reach the model fenced',
    );
  } finally {
    await rm(personFile, { force: true });
  }
});

test('attachRoot adds a folder the person picked, replaces it by handle, and refuses what may not be granted', async () => {
  const s = await client().sessions.create({ app: 'notes' });
  const folder = join(daemon.scratch, 'picked');
  await mkdir(folder, { recursive: true });
  const handle = `folder-${pathHash(folder)}`;
  const mark = await rec.sync();
  let answer = await client().sessions.attachRoot(s.id, folder, 'read-write');
  assert.deepEqual(answer.roots, [{ handle, path: folder, mode: 'read-write', kind: 'folder' }]);
  const entry = (await client().sessions.entries(s.id)).at(-1)!;
  assert.equal(entry.type, 'session.roots');
  assert.deepEqual(entry.type === 'session.roots' && entry.attached, answer.roots);
  assert.deepEqual(entry.by, { kind: 'surface', id: daemon.surfaceId });
  await rec.waitFor((e) => e.type === 'session.changed' && e.session === s.id, mark);
  assert.deepEqual(kinds(rec.about(s.id, mark)), ['entry:session.roots', 'session.changed']);
  const acts = await client().authority();
  const act = acts.find((a) => a.type === 'root.attached' && a.session === s.id);
  assert.ok(act && act.type === 'root.attached');
  assert.equal(act.path, folder);
  assert.deepEqual(act.by, { kind: 'surface', id: daemon.surfaceId });
  assert.ok(
    (await client().sessions.harness(s.id)).roots.some(
      (r) => r.handle === handle && r.mode === 'read-write',
    ),
  );

  answer = await client().sessions.attachRoot(s.id, folder, 'read');
  assert.deepEqual(answer.roots, [{ handle, path: folder, mode: 'read', kind: 'folder' }]);
  await refused(
    client().sessions.attachRoot(s.id, folder, 'sideways' as never),
    400,
    'invalid',
    'mode is read or read-write',
  );

  const file = join(folder, 'a.txt');
  await writeFile(file, 'a file');
  const attach = (path: string) => client().sessions.attachRoot(s.id, path, 'read');
  await refused(attach(''), 400, 'invalid', 'path is required');
  await refused(attach(file), 400, 'invalid', `${file} is not a folder`);
  await refused(
    attach(join(folder, 'missing')),
    400,
    'invalid',
    `${join(folder, 'missing')} is not a folder`,
  );
  const base = dirname(daemon.dataRoot);
  await refused(attach(base), 403, 'refused', `${base} contains the Hearthscale data root`);
  const sessions = join(daemon.dataRoot, 'sessions');
  await refused(
    attach(sessions),
    403,
    'refused',
    `${sessions} is inside a folder that holds credentials or a browser profile`,
  );
  assert.equal((await client().sessions.get(s.id)).roots.length, 1);
});

test('attachRoot refuses a folder that leaves itself through a junction', async () => {
  const s = await client().sessions.create({ app: 'notes' });
  const elsewhere = join(daemon.scratch, 'elsewhere');
  await mkdir(elsewhere, { recursive: true });
  const sneaky = join(daemon.scratch, 'sneaky');
  await symlink(elsewhere, sneaky, 'junction');
  await refused(
    client().sessions.attachRoot(s.id, sneaky, 'read'),
    403,
    'refused',
    /resolves through a link to/,
  );
  const intoData = join(daemon.scratch, 'into-sessions');
  await symlink(join(daemon.dataRoot, 'sessions'), intoData, 'junction');
  await refused(
    client().sessions.attachRoot(s.id, intoData, 'read'),
    403,
    'refused',
    /resolves through a link to/,
  );
  assert.deepEqual((await client().sessions.get(s.id)).roots, []);
});

test('attachFile names a file by the read-write root that holds it, or gives it a root of its own', async () => {
  const s = await client().sessions.create({ app: 'notes' });
  const inWorkspace = join(workspace, 'docs', 'plan.md');
  await mkdir(dirname(inWorkspace), { recursive: true });
  await writeFile(inWorkspace, '# Plan\n');
  let count = (await client().sessions.entries(s.id)).length;
  assert.deepEqual(await client().sessions.attachFile(s.id, inWorkspace), {
    kind: 'file',
    root: 'workspace',
    path: 'docs/plan.md',
  });
  assert.equal((await client().sessions.entries(s.id)).length, count, 'no root is added');

  const rw = join(daemon.scratch, 'rw-folder');
  await mkdir(join(rw, 'sub'), { recursive: true });
  await writeFile(join(rw, 'sub', 'a.txt'), 'a');
  await client().sessions.attachRoot(s.id, rw, 'read-write');
  assert.deepEqual(await client().sessions.attachFile(s.id, join(rw, 'sub', 'a.txt')), {
    kind: 'file',
    root: `folder-${pathHash(rw)}`,
    path: 'sub/a.txt',
  });

  const ro = join(daemon.scratch, 'ro-folder');
  await mkdir(ro, { recursive: true });
  const inReadOnly = join(ro, 'b.txt');
  await writeFile(inReadOnly, 'b');
  await client().sessions.attachRoot(s.id, ro, 'read');
  const fileHandle = `file-${pathHash(inReadOnly)}`;
  count = (await client().sessions.entries(s.id)).length;
  const mark = await rec.sync();
  assert.deepEqual(await client().sessions.attachFile(s.id, inReadOnly), {
    kind: 'file',
    root: fileHandle,
    path: 'b.txt',
  });
  const entries = await client().sessions.entries(s.id);
  assert.equal(entries.length, count + 1);
  const rootsEntry = entries.at(-1)!;
  assert.equal(rootsEntry.type, 'session.roots');
  assert.deepEqual(rootsEntry.type === 'session.roots' && rootsEntry.attached.at(-1), {
    handle: fileHandle,
    path: inReadOnly,
    mode: 'read-write',
    kind: 'file',
  });
  await rec.waitFor((e) => e.type === 'session.changed' && e.session === s.id, mark);
  assert.ok(
    (await client().authority()).some(
      (a) => a.type === 'root.attached' && a.session === s.id && a.path === inReadOnly,
    ),
  );
  await client().sessions.attachFile(s.id, inReadOnly);
  assert.equal(
    (await client().sessions.get(s.id)).roots.filter((r) => r.handle === fileHandle).length,
    1,
    'the same file keeps one root',
  );

  const loose = join(daemon.scratch, 'loose.txt');
  await writeFile(loose, 'loose');
  assert.deepEqual(await client().sessions.attachFile(s.id, loose), {
    kind: 'file',
    root: `file-${pathHash(loose)}`,
    path: 'loose.txt',
  });

  const attach = (path: string) => client().sessions.attachFile(s.id, path);
  await refused(attach('loose.txt'), 400, 'invalid', 'path is the absolute path of a file');
  const missing = join(daemon.scratch, 'missing.txt');
  await refused(attach(missing), 400, 'invalid', `${missing} does not exist`);
  await refused(
    attach(ro),
    400,
    'invalid',
    `${ro} is a folder; a folder is attached to the conversation as a root`,
  );
  const providers = join(daemon.dataRoot, 'providers.json');
  await refused(
    attach(providers),
    403,
    'refused',
    `${providers} is inside a folder that holds credentials or a browser profile`,
  );

  model.queue({ text: 'I will open them.' });
  await client().sessions.post(s.id, {
    type: 'user.message',
    parts: [
      { kind: 'text', text: 'Look at these named files.' },
      { kind: 'file', root: 'workspace', path: 'docs/plan.md' },
      { kind: 'file', root: fileHandle, path: 'b.txt' },
    ],
  });
  await turnsDone(daemon, s.id);
  const [request] = requestsWith(model, 'Look at these named files.');
  assert.match(
    contentOf(request!.messages.at(-1)!),
    new RegExp(
      `^Look at these named files\\.\\nAttached files, to open with the read tool:\\n- root workspace, path docs/plan\\.md\\n- root ${fileHandle}, path b\\.txt\\n\\n<turn nonce=`,
    ),
  );
  const post = (part: Record<string, unknown>) =>
    client().sessions.post(s.id, {
      type: 'user.message',
      parts: [{ kind: 'text', text: 'Named.' }, part as never],
    });
  await refused(
    post({ kind: 'file', root: 'nope', path: 'x.md' }),
    400,
    'invalid',
    /^"nope" is not a root this session reaches \(the roots are: workspace, /,
  );
  await refused(
    post({ kind: 'file', root: 'workspace', path: inWorkspace }),
    400,
    'invalid',
    `the path of a file is relative to its root: ${inWorkspace}`,
  );
  await refused(
    post({ kind: 'file', root: 'workspace', path: 'docs/ghost.md' }),
    400,
    'invalid',
    'nothing is at docs/ghost.md in the root workspace',
  );
  await refused(
    post({ kind: 'skill', name: 'no-such-skill' }),
    400,
    'invalid',
    'this conversation\'s agent carries no skill "no-such-skill"',
  );
});
