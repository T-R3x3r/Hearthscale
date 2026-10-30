/**
 * Durability across restarts on one data root: the format file, the lock
 * and the discovery file; what a person set up (sessions and their
 * entries, apps, projects, levels, grants, providers, roles, memory)
 * surviving a clean restart; the authority log and the sequence going
 * on; a dev-link waiting while the daemon runs without `--dev`; a turn cut
 * by a killed daemon and one parked on a card, each recovered at the next
 * boot; the models waiting to become an app's own, settled by the first
 * list after the boot; `fsck` on the stopped root; and the refusal of a
 * folder of another format.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  addScriptedProvider,
  forgetSecrets,
  keyring,
  platformService,
  startDaemon,
  type Daemon,
  type StartOptions,
} from '../../lib/daemon.ts';
import { ScriptedModel } from '../../lib/model.ts';
import { answerAsk, chatApp, linkApp, writeApp } from '../../lib/fixtures.ts';
import { authorityFile, bootstrapOf, discoveryFile, exited, logLines } from '../../lib/attach.ts';
import { runCli } from '../../lib/cli.ts';
import { ofType, textOf, until } from '../../lib/sessions.ts';
import {
  PLATFORM_API,
  type Entry,
  type ProviderSummary,
  type ReplyDraft,
} from '../../../packages/contract/src/index.ts';

let model: ScriptedModel;
let daemon: Daemon;
let dataRoot: string;
let card: string;
let providerId: string;

/** What the first boot set up, read back after each restart. */
const kept: {
  sessions?: unknown;
  archived?: unknown;
  entries?: Record<string, Entry[]>;
  app?: unknown;
  projects?: unknown;
  levels?: unknown;
  grants?: unknown;
  providers?: ProviderSummary[];
  roles?: unknown;
  memory?: boolean;
  authority?: number;
} = {};
let talk: string;
let shelved: string;

async function readyCard(d: Daemon): Promise<void> {
  await until(
    () => d.client.models.list(),
    (m) => m.cards.some((c) => c.id === card && c.state !== 'unavailable'),
    'the scripted card being listed',
  );
}

async function restart(options: StartOptions = {}): Promise<void> {
  await daemon.stop({ keep: true });
  daemon = await startDaemon({ ...options, dataRoot });
}

/** `serve` on a data root, run to its end: a daemon that is refused
 *  exits before it listens. */
function serveAlone(root: string) {
  return runCli(['serve', '--data-root', root, '--port', '0', '--dev'], { dataRoot: root });
}

function sessionLog(id: string): string {
  return join(dataRoot, 'sessions', id, 'session.jsonl');
}

before(async () => {
  model = await new ScriptedModel().start();
  daemon = await startDaemon();
  dataRoot = daemon.dataRoot;
  ({ provider: providerId, card } = await addScriptedProvider(daemon, model, 'chat'));
});

after(async () => {
  await daemon?.stop();
  await model?.close();
  if (dataRoot && existsSync(dirname(dataRoot))) {
    forgetSecrets(dataRoot);
    await rm(dirname(dataRoot), { recursive: true, force: true });
  }
});

test('a fresh data root holds its format file, and the discovery file names the daemon without a token', async () => {
  assert.equal(readFileSync(join(dataRoot, 'format.json'), 'utf8'), '{\n  "api": 3\n}\n');
  assert.ok(existsSync(join(dataRoot, 'hearthp.lock')), 'the lock is held through a file');
  const discovery = discoveryFile(dataRoot);
  assert.ok(discovery, 'hearthp.json is written at boot');
  const hello = await daemon.client.hello();
  assert.deepEqual(discovery.parsed, {
    pid: daemon.process.pid,
    port: daemon.port,
    instanceId: hello.instanceId,
    api: PLATFORM_API,
  });
  assert.ok(!discovery.text.includes(bootstrapOf(dataRoot)), 'no bootstrap token in it');
  assert.ok(!discovery.text.includes(daemon.token), 'no attachment token in it');
  assert.ok(
    logLines(dataRoot).some((l) =>
      l.endsWith(`[boot] listening on 127.0.0.1:${daemon.port} as ${hello.instanceId}`),
    ),
  );
});

test("a second daemon on a busy data root is refused with the holder's words", async () => {
  const before = discoveryFile(dataRoot)!.text;
  const second = await serveAlone(dataRoot);
  assert.equal(second.code, 1);
  assert.equal(
    second.stderr,
    `refused: another hearthp (pid ${daemon.process.pid}, port ${daemon.port}) holds ${dataRoot}\n`,
  );
  assert.equal(second.stdout, '', 'it never listened');
  assert.equal(discoveryFile(dataRoot)!.text, before, 'the holder keeps its discovery file');
  assert.equal((await daemon.client.hello()).api, PLATFORM_API, 'the holder still answers');
});

test('what a person set up survives a clean restart', async () => {
  await chatApp(daemon, 'keeper', { tools: ['write'], roots: ['workspace'], projects: true }, {});
  const project = await daemon.client.projects.create('keeper', 'Kept project');
  await daemon.client.projects.patch(project.id, { instructions: 'Answer in one line.' });
  model.queue({ text: 'Remembered, every word.' });
  const first = await daemon.client.sessions.create({
    app: 'keeper',
    project: project.id,
    message: { parts: [{ kind: 'text', text: 'Remember this conversation.' }] },
  });
  talk = first.id;
  await daemon.waitFor(talk, (es) => es.some((e) => e.type === 'session.title'));
  await daemon.client.sessions.patch(talk, { title: 'Kept conversation', pinned: true });
  const second = await daemon.client.sessions.create({ app: 'keeper', title: 'Shelved' });
  shelved = second.id;
  await daemon.client.sessions.patch(shelved, { archived: true });
  await daemon.client.levels.set(undefined, 'auto');
  await daemon.client.levels.set('keeper', 'skip');
  await daemon.client.grants.add({
    principal: { kind: 'app', id: 'keeper' },
    right: 'net.host',
    subject: 'example.com',
    label: 'Reach example.com',
  });
  await daemon.client.models.setRole('utility', card);
  await daemon.client.memory.setEnabled(false);

  kept.sessions = await daemon.client.sessions.list({ app: 'keeper' });
  kept.archived = await daemon.client.sessions.list({ app: 'keeper', archived: true });
  kept.entries = {
    [talk]: await daemon.client.sessions.entries(talk),
    [shelved]: await daemon.client.sessions.entries(shelved),
  };
  kept.app = await daemon.client.apps.get('keeper');
  kept.projects = await daemon.client.projects.list('keeper');
  kept.levels = await daemon.client.levels.get();
  kept.grants = await daemon.client.grants.list();
  kept.providers = await daemon.client.providers.list();
  kept.roles = (await daemon.client.models.list()).roles;
  kept.memory = (await daemon.client.memory.get()).enabled;
  assert.equal(kept.memory, false);
  assert.deepEqual(kept.roles, { chat: card, utility: card });

  const firstInstance = (await daemon.client.hello()).instanceId;
  const oldToken = daemon.token;
  const oldBootstrap = bootstrapOf(dataRoot);
  const lastSeq = Math.max(...kept.entries[talk]!.map((e) => e.seq));
  await daemon.stop({ keep: true });
  assert.equal(
    existsSync(join(dataRoot, 'hearthp.json')),
    false,
    'the discovery file goes at close',
  );
  kept.authority = authorityFile(dataRoot).at(-1)!.seq;

  daemon = await startDaemon({ dataRoot });
  await readyCard(daemon);
  const hello = await daemon.client.hello();
  assert.notEqual(hello.instanceId, firstInstance, 'a new boot is a new instance');
  assert.equal(bootstrapOf(dataRoot), oldBootstrap, 'the bootstrap token is kept');
  assert.deepEqual(discoveryFile(dataRoot)!.parsed, {
    pid: daemon.process.pid,
    port: daemon.port,
    instanceId: hello.instanceId,
    api: PLATFORM_API,
  });
  const refused = await daemon.raw('GET', '/levels', undefined, oldToken);
  assert.equal(refused.status, 401, 'a token of the last boot names nothing');

  assert.deepEqual(await daemon.client.sessions.list({ app: 'keeper' }), kept.sessions);
  assert.deepEqual(
    await daemon.client.sessions.list({ app: 'keeper', archived: true }),
    kept.archived,
  );
  for (const id of [talk, shelved]) {
    assert.deepEqual(await daemon.client.sessions.entries(id), kept.entries[id], id);
  }
  assert.deepEqual(await daemon.client.apps.get('keeper'), kept.app);
  assert.deepEqual(await daemon.client.projects.list('keeper'), kept.projects);
  assert.deepEqual(await daemon.client.levels.get(), kept.levels);
  assert.deepEqual(await daemon.client.grants.list(), kept.grants);
  const providers = await until(
    () => daemon.client.providers.list(),
    (list) => list.find((p) => p.id === providerId)?.status === 'ready',
    'the scripted provider being ready again',
  );
  // The time, status and message are what this boot's probe found; the
  // rest is the record that was kept.
  const durable = (list: ProviderSummary[]) =>
    list
      .map(({ checkedAt: _checked, status: _status, message: _message, ...rest }) => rest)
      .sort((a, b) => a.id.localeCompare(b.id));
  assert.deepEqual(durable(providers), durable(kept.providers!));
  assert.deepEqual((await daemon.client.models.list()).roles, kept.roles);
  assert.equal((await daemon.client.memory.get()).enabled, false);

  // The conversation goes on where it stopped, with numbers after the old.
  assert.ok(hello.seq >= lastSeq, 'the sequence never goes back');
  model.queue({ text: 'Still here.' });
  await daemon.client.sessions.post(talk, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Do you remember?' }],
  });
  const entries = await daemon.waitFor(
    talk,
    (es) => es.filter((e) => e.type === 'turn.finished').length === 2,
  );
  const fresh = entries.slice(kept.entries[talk]!.length);
  assert.ok(fresh.length > 0);
  assert.ok(
    fresh.every((e) => e.seq > lastSeq),
    'every new entry numbers after the old ones',
  );
  const request = model.turnRequests.at(-1)!;
  const said = JSON.stringify(request.messages);
  assert.ok(said.includes('Remember this conversation.'), 'the model gets the old message');
  assert.ok(said.includes('Remembered, every word.'), 'and the old answer');
  assert.ok(said.includes('Answer in one line.'), "and the project's instructions");
});

test('the authority log goes on across the restart, and the bootstrap token is not minted again', async () => {
  const log = authorityFile(dataRoot);
  assert.deepEqual(
    log.map((e) => e.seq),
    log.map((_, i) => i + 1),
    'one numbering across both boots',
  );
  const firstBoot = log.filter((e) => e.seq <= kept.authority!);
  const minted = log.filter((e) => e.type === 'token.minted' && e.kind === 'bootstrap');
  assert.equal(minted.length, 1, 'minted once, at the first boot');
  assert.equal(minted[0]!.seq, 1);
  const restarted = firstBoot.filter(
    (e) => e.type === 'surface.detached' && e.reason === 'restart',
  );
  assert.ok(restarted.length >= 1, 'the first boot ended its attachments with the restart');
  const next = log.find((e) => e.seq === kept.authority! + 1);
  assert.equal(next?.type, 'surface.registered', 'the new boot starts with its attachment');
  assert.deepEqual(next?.by, { kind: 'surface', id: daemon.surfaceId });
  assert.deepEqual(await daemon.client.authority(0), log.slice(0, 500));
  const kinds = new Set(log.map((e) => e.type));
  for (const type of [
    'app.dev-linked',
    'level.set',
    'grant.added',
    'memory.switched',
    'ask.answered',
  ]) {
    assert.ok(kinds.has(type as never), `the log kept ${type}`);
  }
});

test('a dev-link waits unlisted while the daemon runs without --dev, and returns with it', async () => {
  const record = await daemon.client.apps.get('keeper');
  assert.equal(record.dev, true);
  await restart({ dev: false });
  await readyCard(daemon);
  assert.ok(!(await daemon.client.apps.list()).some((a) => a.id === 'keeper'), 'unlisted');
  const state = JSON.parse(readFileSync(join(dataRoot, 'apps.json'), 'utf8')) as Record<
    string,
    { dev?: { path: string } }
  >;
  assert.equal(state.keeper?.dev?.path, record.devPath, 'the record waits in apps.json');
  const refused = await daemon.raw('POST', `/sessions/${talk}/events`, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Anyone there?' }],
  });
  assert.equal(refused.status, 403);
  assert.deepEqual(refused.body, { error: 'refused', message: 'no app "keeper"' });
  const linking = await daemon.raw('POST', '/apps/dev', { path: record.devPath });
  assert.equal(linking.status, 403);
  assert.deepEqual(linking.body, {
    error: 'refused',
    message: 'the daemon was not started with --dev',
  });

  await restart();
  await readyCard(daemon);
  const back = await daemon.client.apps.get('keeper');
  assert.deepEqual(back, record, 'the same link, state and revision');
});

test('a turn cut off mid-stream by a killed daemon ends interrupted at the next boot', async () => {
  const story = 'The story goes on and on, one careful sentence after another. '.repeat(20);
  model.queue({ text: story, chunkDelayMs: 25 });
  const session = await daemon.client.sessions.create({ app: 'keeper', title: 'Cut short' });
  await daemon.client.sessions.post(session.id, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Tell me a long story.' }],
  });
  await until(
    () => daemon.client.sessions.reply(session.id),
    (r) => r !== null,
    'the kept reply',
  );
  process.kill(daemon.process.pid!);
  await exited(daemon.process);

  const onDisk = readFileSync(sessionLog(session.id), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Entry);
  assert.ok(!onDisk.some((e) => e.type === 'turn.finished'), 'the kill cut the turn');
  const started = onDisk.find((e) => e.type === 'turn.started');
  assert.ok(started?.type === 'turn.started');
  const replyFile = join(dirname(sessionLog(session.id)), 'reply.json');
  const kept = JSON.parse(readFileSync(replyFile, 'utf8')) as ReplyDraft;
  assert.equal(kept.turn, started.turn);
  assert.ok(
    kept.text.length > 0 && kept.text.length < story.length,
    'a part of the story was kept',
  );
  assert.ok(story.startsWith(kept.text));
  const leaf = onDisk.filter((e) => 'parent' in e).at(-1)!;

  const left = discoveryFile(dataRoot);
  assert.ok(left, 'a killed daemon leaves its discovery file');
  const doctor = await runCli(['doctor'], { dataRoot });
  assert.equal(doctor.code, 1);
  assert.equal(
    doctor.stderr,
    `no daemon is running on ${dataRoot}; start one with \`hearthscale serve\`\n`,
    'a dead pid in the discovery file counts as no daemon',
  );

  await daemon.stop({ keep: true });
  daemon = await startDaemon({ dataRoot });
  assert.equal(discoveryFile(dataRoot)!.parsed.pid, daemon.process.pid);
  const entries = await daemon.client.sessions.entries(session.id);
  const repaired = entries.slice(onDisk.length);
  assert.deepEqual(
    repaired.map(({ seq: _s, id: _i, at: _a, ...rest }) => rest),
    [
      {
        type: 'agent.message',
        session: session.id,
        parent: leaf.id,
        turn: started.turn,
        parts: [{ kind: 'text', text: kept.text }],
        stop: 'interrupted',
        model: started.model,
        provider: started.provider,
        by: { kind: 'core' },
        origin: 'user',
      },
      {
        type: 'turn.finished',
        session: session.id,
        turn: started.turn,
        stopReason: 'interrupted',
        by: { kind: 'core' },
        origin: 'user',
      },
    ],
  );
  assert.deepEqual(entries.slice(0, onDisk.length), onDisk, 'nothing before it changed');
  assert.ok(!existsSync(replyFile), 'the kept reply goes once it is logged');
  const summary = await daemon.client.sessions.get(session.id);
  assert.equal(summary.status, 'idle');
  assert.equal(summary.stopReason, 'interrupted');
  assert.deepEqual((await daemon.client.hello()).running, []);
  assert.ok(
    logLines(dataRoot).some((l) =>
      l.endsWith(`[recovery] session ${session.id}: the open turn ended interrupted`),
    ),
  );

  await readyCard(daemon);
  model.queue({ text: 'Where was I?' });
  await daemon.client.sessions.post(session.id, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Go on.' }],
  });
  await daemon.waitFor(
    session.id,
    (es) => es.filter((e) => e.type === 'turn.finished').length === 2,
  );
  const said = model.turnRequests.at(-1)!.messages;
  assert.ok(
    said.some(
      (m) => m.role === 'assistant' && JSON.stringify(m.content).includes(kept.text.slice(0, 60)),
    ),
    'the next turn reads the kept text as the answer so far',
  );
});

test('a turn parked on a card at shutdown resumes on the same card after the restart', async () => {
  await daemon.client.levels.set('keeper', 'manual');
  const target = join(daemon.scratch, 'parked', 'note.txt');
  model.queue(
    {
      toolCalls: [
        { name: 'write', arguments: { root: 'workspace', path: target, content: 'kept' } },
      ],
    },
    { text: 'Written after the restart.' },
  );
  const session = await daemon.client.sessions.create({ app: 'keeper', title: 'Parked' });
  await daemon.client.sessions.post(session.id, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Write the note.' }],
  });
  const asks = await until(
    () => daemon.client.asks.list(),
    (list) => list.some((a) => a.session === session.id),
    'the card opening',
  );
  const card = asks.find((a) => a.session === session.id)!;
  assert.equal(card.kind, 'root');
  assert.equal((await daemon.client.sessions.get(session.id)).status, 'requires_action');
  const requests = model.turnRequests.length;

  await restart();
  const reopened = await until(
    () => daemon.client.asks.list(),
    (list) => list.some((a) => a.session === session.id),
    'the card being open again',
  );
  assert.deepEqual(
    reopened.filter((a) => a.session === session.id),
    [card],
    'the same card, with its id, facts and deadline',
  );
  assert.ok(
    logLines(dataRoot).some((l) =>
      new RegExp(`\\[recovery\\] session ${session.id}: turn \\w+ resumes at its calls$`).test(l),
    ),
  );
  const before = await daemon.client.sessions.entries(session.id);
  assert.equal(before.filter((e) => e.type === 'ask.opened').length, 1, 'no second card');
  assert.equal(before.filter((e) => e.type === 'turn.started').length, 1, 'the same turn');
  await readyCard(daemon);
  await answerAsk(daemon, (a) => a.id === card.id, { allow: true, option: 'once' });
  const entries = await daemon.waitFor(session.id, (es) =>
    es.some((e) => e.type === 'turn.finished'),
  );
  const result = entries.find((e) => e.type === 'tool.result');
  assert.ok(result?.type === 'tool.result');
  assert.equal(result.outcome, 'completed');
  assert.equal(readFileSync(target, 'utf8'), 'kept');
  const end = entries.find((e) => e.type === 'turn.finished');
  assert.equal(end?.type === 'turn.finished' && end.stopReason, 'end_turn');
  const reply = ofType(entries, 'agent.message').at(-1);
  assert.ok(reply, 'an agent message');
  assert.equal(textOf(reply), 'Written after the restart.');
  assert.equal(
    model.turnRequests.length,
    requests + 1,
    'the model is asked once more, after the card',
  );
  await daemon.client.levels.set('keeper', 'skip');
});

test('the models waiting to become an app’s own outlive a restart and settle by the lists after the boot: a ready one becomes the model of an app that names its kind, and of a disabled app once it is enabled again; one its provider no longer lists goes; one whose provider listed nothing since the yes waits until the app’s leftovers go', async () => {
  await chatApp(daemon, 'adopter');
  await chatApp(daemon, 'sleeper');
  await daemon.client.apps.disable('sleeper');
  await linkApp(
    daemon,
    await writeApp(daemon, {
      id: 'painter',
      name: 'Painter',
      version: '1.0.0',
      description: 'An app that names only an image model.',
      models: { image: { required: false } },
    }),
  );
  const sleeping = { card, app: 'sleeper', at: 1 };
  // This computer's Server does not run in this suite, so it lists nothing.
  const unlisted = { card: 'hearthd/owner/model', app: 'adopter', at: 1 };
  await daemon.stop({ keep: true });
  const file = join(dataRoot, 'providers.json');
  const adopting = async () =>
    (JSON.parse(await readFile(file, 'utf8')) as { adopting: unknown }).adopting;
  const stored = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>;
  assert.deepEqual(stored.adopting, [], 'nothing waits before the test writes it');
  // What the file holds when the platform quit while these models were on
  // their way for the apps.
  await writeFile(
    file,
    JSON.stringify(
      {
        ...stored,
        adopting: [
          { card, app: 'adopter', at: 1 },
          sleeping,
          { card, app: 'painter', at: 1 },
          { card: `${providerId}/gone`, app: 'adopter', at: 1 },
          unlisted,
        ],
      },
      null,
      2,
    ),
  );
  daemon = await startDaemon({ dataRoot });
  const models = await until(
    () => daemon.client.models.list(),
    (m) => m.apps.adopter?.chat === card,
    'the ready model to become the chat model of the app',
  );
  assert.equal(models.apps.painter, undefined, 'an app that names no chat model gets none');
  assert.equal(models.apps.sleeper, undefined, 'a disabled app gets none yet');
  assert.deepEqual(
    await adopting(),
    [sleeping, unlisted],
    'the model of the disabled app and the one no list came for wait; the one its provider no longer lists goes',
  );

  await daemon.client.apps.enable(await daemon.client.apps.get('sleeper'));
  await until(
    () => daemon.client.models.list(),
    (m) => m.apps.sleeper?.chat === card,
    'the app enabled again to take its ready model',
  );
  assert.deepEqual(await adopting(), [unlisted]);

  await daemon.client.apps.remove('adopter');
  await daemon.client.apps.removeLeftover('adopter');
  assert.deepEqual(await adopting(), [], 'and the last goes with what its app left');
});

test('fsck checks and repairs a stopped data root, and the next boot reads the repair', async () => {
  const gone = join(daemon.scratch, 'gone-folder');
  await mkdir(gone, { recursive: true });
  await daemon.client.sessions.attachRoot(shelved, gone, 'read');
  const listed = await daemon.client.sessions.list({ app: 'keeper' });
  const pid = daemon.process.pid;
  const port = daemon.port;
  const busy = await runCli(['fsck'], { dataRoot });
  assert.equal(busy.code, 1);
  assert.equal(
    busy.stderr,
    `another hearthp (pid ${pid}, port ${port}) holds ${dataRoot}; stop it before fsck runs\n`,
  );
  assert.equal(busy.stdout, '');
  await daemon.stop({ keep: true });

  const sessionsDir = join(dataRoot, 'sessions');
  const ids = readdirSync(sessionsDir);
  const lines = ids
    .map((id) => readFileSync(sessionLog(id), 'utf8').split('\n').filter(Boolean).length)
    .reduce((a, b) => a + b, 0);
  const summary = `fsck: ${ids.length} sessions, ${lines} entries, 0 assets, root ${dataRoot}`;
  const clean = await runCli(['fsck'], { dataRoot });
  assert.deepEqual(clean, {
    code: 0,
    stdout: `${summary}\nREPAIRED index.db rebuilt for ${ids.length} sessions\nclean\n`,
    stderr: '',
  });

  const whole = await readFile(sessionLog(talk), 'utf8');
  await appendFile(sessionLog(talk), '{"type":"agent.message","turn":"torn');
  const deleting = `${randomUUID()}.deleting`;
  await mkdir(join(sessionsDir, deleting), { recursive: true });
  await writeFile(join(sessionsDir, deleting, 'session.jsonl'), '{}\n');
  await rm(gone, { recursive: true, force: true });
  const orphan = `ab${'0'.repeat(62)}`;
  await mkdir(join(dataRoot, 'assets', 'ab'), { recursive: true });
  await writeFile(join(dataRoot, 'assets', 'ab', orphan), 'bytes with no row');
  const seqFile = join(dataRoot, 'seq');
  const ceiling = await readFile(seqFile, 'utf8');
  await writeFile(seqFile, '1');
  const highest = Math.max(
    ...ids.flatMap((id) =>
      readFileSync(sessionLog(id), 'utf8')
        .split('\n')
        .filter((l) => l.endsWith('}'))
        .map((l) => (JSON.parse(l) as Entry).seq),
    ),
  );

  const broken = await runCli(['fsck'], { dataRoot });
  await writeFile(seqFile, ceiling);
  assert.equal(broken.code, 1);
  assert.equal(broken.stderr, '');
  const out = broken.stdout.split('\n').filter(Boolean);
  assert.equal(out[0], summary, 'the torn line is not counted');
  assert.deepEqual(
    out.filter((l) => l.startsWith('REPAIRED')).sort(),
    [
      `REPAIRED ${deleting}: an interrupted delete finished`,
      `REPAIRED ${talk}: a torn last line was cut`,
      `REPAIRED index.db rebuilt for ${ids.length} sessions`,
    ].sort(),
  );
  assert.deepEqual(
    out.filter((l) => l.startsWith('PROBLEM')),
    [
      `PROBLEM ${shelved}: the attached folder ${gone} is gone`,
      `PROBLEM asset ${orphan}: the bytes have no row; the next boot removes them`,
      `PROBLEM the seq file's ceiling 1 is below the highest entry seq ${highest}`,
    ],
  );
  assert.ok(!out.includes('clean'));
  assert.equal(await readFile(sessionLog(talk), 'utf8'), whole, 'cut back to the last whole line');
  assert.equal(existsSync(join(sessionsDir, deleting)), false, 'the interrupted delete finished');
  assert.ok(existsSync(join(dataRoot, 'index.db')));
  assert.ok(
    existsSync(join(dataRoot, 'assets', 'ab', orphan)),
    'fsck reports the bytes and never sweeps them',
  );

  daemon = await startDaemon({ dataRoot });
  await readyCard(daemon);
  assert.deepEqual(await daemon.client.sessions.list({ app: 'keeper' }), listed);
  assert.equal(
    existsSync(join(dataRoot, 'assets', 'ab', orphan)),
    false,
    'the boot removes bytes with no row',
  );
  const again = await daemon.client.sessions.get(shelved);
  assert.deepEqual(
    again.roots.map((r) => r.path),
    [gone],
    'a gone folder is reported, not detached',
  );
});

test('fsck refuses a folder that is not a data root', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'hs-it-notroot-'));
  try {
    const answer = await runCli(['fsck'], { dataRoot: folder });
    assert.deepEqual(answer, {
      code: 1,
      stdout: '',
      stderr: `${folder} is not a Hearthscale data root\n`,
    });
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test('a folder of another format, or with files and no format, is refused at boot and left as it was', async () => {
  const base = await mkdtemp(join(tmpdir(), 'hs-it-format-'));
  const noFormat = (root: string) =>
    `${root} holds files but no readable format.json: it is the data of an earlier Hearthscale or of another program. Move the folder to another place or delete it, then start Hearthscale again.`;
  const cases: {
    name: string;
    files: Record<string, string>;
    message: (root: string) => string;
  }[] = [
    { name: 'no-format', files: { 'notes.txt': 'mine' }, message: noFormat },
    { name: 'unreadable-format', files: { 'format.json': '{ api: 2' }, message: noFormat },
    {
      name: 'old-format',
      files: { 'format.json': '{"api":1}\n', 'sessions/x.jsonl': '{}\n' },
      message: (root) =>
        `${root} is a data root of format 1, and this daemon reads format 3. Nothing is migrated: move the folder to another place or delete it, then start Hearthscale again.`,
    },
  ];
  try {
    for (const { name, files, message } of cases) {
      const root = join(base, name);
      for (const [file, text] of Object.entries(files)) {
        await mkdir(dirname(join(root, file)), { recursive: true });
        await writeFile(join(root, file), text);
      }
      const before = readdirSync(root, { recursive: true }).map(String).sort();
      const answer = await serveAlone(root);
      assert.equal(answer.code, 1, name);
      assert.equal(answer.stdout, '', `${name} never listened`);
      assert.equal(answer.stderr, `${message(root)}\n`, name);
      assert.deepEqual(readdirSync(root, { recursive: true }).map(String).sort(), before, name);
      assert.deepEqual(keyring.findCredentials(platformService(root)), [], `${name}: no secret`);
    }
  } finally {
    for (const { name } of cases) forgetSecrets(join(base, name));
    await rm(base, { recursive: true, force: true });
  }
});
