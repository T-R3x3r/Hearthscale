/**
 * The permission levels and the grants through the daemon's API: the
 * global level and an app's own, clearing it, the refusals of what is not
 * a level, Bypass all permissions for one app only (also through the CLI
 * with `--confirm`), Auto's availability, `levels.json`, the authority log
 * and the events; the grants' add, list and revoke with their refusals and
 * the realm scope, a grant's effect on the next call, and `apps.revoke`
 * dropping every grant of one app.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import { chatApp, linkApp, writeApp } from '../../lib/fixtures.ts';
import { hearthpBundle, repo } from '../../lib/repo.ts';
import {
  calls,
  finished,
  folderWith,
  ofType,
  onlyCall,
  openAsk,
  refused,
  runTurn,
  startTurn,
  textOf,
  utilityDown,
} from '../../lib/consent.ts';
import type { AuthorityEntry, Grant, PlatformEvent } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let model: ScriptedModel;

before(async () => {
  ({ daemon, model } = await startWithModel());
  await chatApp(daemon, 'alpha', { tools: ['read', 'write'], roots: ['workspace'] });
  await chatApp(daemon, 'beta', { tools: ['read'], roots: ['workspace'] });
});

after(async () => {
  await daemon?.stop();
});

const surface = () => ({ kind: 'surface' as const, id: daemon.surfaceId });

async function lastSeq(): Promise<number> {
  return (await daemon.client.authority()).at(-1)?.seq ?? 0;
}

async function authoritySince(seq: number): Promise<AuthorityEntry[]> {
  return daemon.client.authority(seq);
}

async function levelsFile(): Promise<unknown> {
  return JSON.parse(await readFile(join(daemon.dataRoot, 'levels.json'), 'utf8'));
}

async function grantsFile(): Promise<Grant[]> {
  return JSON.parse(await readFile(join(daemon.dataRoot, 'grants.json'), 'utf8')) as Grant[];
}

function levelEvents(events: PlatformEvent[]): PlatformEvent[] {
  return events.filter((e) => e.type === 'level.changed');
}

test('every app starts at Supervised, and Auto is available on the chat card', async () => {
  const levels = await daemon.client.levels.get();
  assert.deepEqual(levels, { global: 'manual', apps: {} });
});

test('the global level moves between the three levels and is kept in levels.json', async () => {
  const seq = await lastSeq();
  const events = await daemon.collectEvents(async () => {
    assert.deepEqual(await daemon.client.levels.set(undefined, 'auto'), {
      global: 'auto',
      apps: {},
    });
    assert.deepEqual(await levelsFile(), { global: 'auto', apps: {} });
    assert.deepEqual(await daemon.client.levels.set(undefined, 'skip'), {
      global: 'skip',
      apps: {},
    });
    assert.deepEqual(await levelsFile(), { global: 'skip', apps: {} });
    assert.deepEqual(await daemon.client.levels.set(undefined, 'manual'), {
      global: 'manual',
      apps: {},
    });
  });
  assert.deepEqual(await levelsFile(), { global: 'manual', apps: {} });
  assert.deepEqual(await daemon.client.levels.get(), { global: 'manual', apps: {} });
  assert.equal(levelEvents(events).length, 3, 'one level.changed per change');
  const acts = (await authoritySince(seq)).filter((e) => e.type === 'level.set');
  assert.deepEqual(
    acts.map((e) => ({ by: e.by, type: e.type, level: e.type === 'level.set' && e.level })),
    [
      { by: surface(), type: 'level.set', level: 'auto' },
      { by: surface(), type: 'level.set', level: 'skip' },
      { by: surface(), type: 'level.set', level: 'manual' },
    ],
  );
  assert.deepEqual(
    acts.map((e) => e.type === 'level.set' && [e.label, 'app' in e]),
    [
      ['Auto', false],
      ['Full access', false],
      ['Supervised', false],
    ],
  );
});

test('an app sets its own level over the global one, and clearing it follows the global again', async () => {
  const seq = await lastSeq();
  assert.deepEqual(await daemon.client.levels.set('alpha', 'skip'), {
    global: 'manual',
    apps: { alpha: 'skip' },
  });
  assert.deepEqual(await daemon.client.levels.set('beta', 'auto'), {
    global: 'manual',
    apps: { alpha: 'skip', beta: 'auto' },
  });
  assert.deepEqual(await daemon.client.levels.set('alpha', 'bypass'), {
    global: 'manual',
    apps: { alpha: 'bypass', beta: 'auto' },
  });
  assert.deepEqual(await levelsFile(), {
    global: 'manual',
    apps: { alpha: 'bypass', beta: 'auto' },
  });
  assert.deepEqual(await daemon.client.levels.set('alpha', null), {
    global: 'manual',
    apps: { beta: 'auto' },
  });
  assert.deepEqual(await daemon.client.levels.set('beta', null), { global: 'manual', apps: {} });
  assert.deepEqual(await levelsFile(), { global: 'manual', apps: {} });
  const acts = (await authoritySince(seq)).filter((e) => e.type === 'level.set');
  assert.deepEqual(
    acts.map((e) => (e.type === 'level.set' ? { app: e.app, level: e.level, label: e.label } : e)),
    [
      { app: 'alpha', level: 'skip', label: 'Full access' },
      { app: 'beta', level: 'auto', label: 'Auto' },
      { app: 'alpha', level: 'bypass', label: 'Bypass all permissions' },
      { app: 'alpha', level: null, label: 'Follow the global level' },
      { app: 'beta', level: null, label: 'Follow the global level' },
    ],
  );
  for (const act of acts) assert.deepEqual(act.by, surface());
});

test('the level route refuses what is not a level, the global Bypass, and apps without an agent', async () => {
  const plugin = await writeApp(daemon, {
    id: 'plain-plugin',
    name: 'Plain plugin',
    version: '1.0.0',
    description: 'A plugin with no agent.',
  });
  await linkApp(daemon, plugin);
  const seq = await lastSeq();
  const put = (body: unknown) => daemon.raw('PUT', '/levels', body);
  const cases: [unknown, number, string, string][] = [
    [{ level: 'yolo' }, 400, 'invalid', 'level is manual, auto, skip, bypass, or null for an app'],
    [{}, 400, 'invalid', 'level is manual, auto, skip, bypass, or null for an app'],
    [
      { app: 'alpha', level: 'Full access' },
      400,
      'invalid',
      'level is manual, auto, skip, bypass, or null for an app',
    ],
    [{ level: null }, 400, 'invalid', 'the global level cannot be cleared'],
    [{ level: 'bypass' }, 400, 'invalid', 'Bypass all permissions is set for one app only'],
    [{ app: '', level: 'auto' }, 400, 'invalid', 'app is a string'],
    [{ app: 5, level: 'auto' }, 400, 'invalid', 'app is a string'],
    [{ app: 'nope', level: 'auto' }, 404, 'not-found', 'no app "nope"'],
    [
      { app: 'plain-plugin', level: 'skip' },
      403,
      'refused',
      'Plain plugin has no agent, so it has no level',
    ],
    [
      { app: 'plain-plugin', level: 'bypass' },
      403,
      'refused',
      'Plain plugin has no agent, so it has no level',
    ],
  ];
  for (const [body, status, error, message] of cases) {
    const answer = await put(body);
    assert.equal(answer.status, status, `${JSON.stringify(body)}: ${answer.text}`);
    assert.deepEqual(answer.body, { error, message }, JSON.stringify(body));
  }
  await refused(
    daemon.client.levels.set(undefined, 'bypass'),
    400,
    'invalid',
    'Bypass all permissions is set for one app only',
  );
  assert.deepEqual(await daemon.client.levels.get(), { global: 'manual', apps: {} });
  assert.deepEqual(await levelsFile(), { global: 'manual', apps: {} });
  assert.deepEqual(
    (await authoritySince(seq)).filter((e) => e.type === 'level.set'),
    [],
    'a refused change logs nothing',
  );
});

test('a realm token reaches neither the levels nor the asks', async () => {
  const realm = await daemon.client.tokens.realm('alpha', 'it-consent-levels');
  const refusal = { error: 'scope', message: 'this route is not open to the realm scope' };
  for (const [method, path, body] of [
    ['GET', '/levels', undefined],
    ['PUT', '/levels', { app: 'alpha', level: 'skip' }],
    ['GET', '/asks', undefined],
    ['POST', '/asks/any', { allow: true, option: 'once' }],
  ] as const) {
    const answer = await daemon.raw(method, path, body, realm);
    assert.equal(answer.status, 403, `${method} ${path}`);
    assert.deepEqual(answer.body, refusal, `${method} ${path}`);
  }
  assert.deepEqual(await daemon.client.levels.get(), { global: 'manual', apps: {} });
});

test('Auto is unavailable, with the reason, while no model resolves for the utility role', async () => {
  const utility = await utilityDown(daemon);
  try {
    const levels = await daemon.client.levels.get();
    assert.equal(levels.global, 'manual');
    assert.deepEqual(levels.apps, {});
    assert.match(
      levels.autoUnavailable ?? '',
      /^The utility model, .+, is not available: .+ Pick another one in Settings, Providers\.$/,
    );
  } finally {
    await utility.restore();
  }
  assert.deepEqual(await daemon.client.levels.get(), { global: 'manual', apps: {} });
});

/** Runs the CLI against this daemon's data root. */
function cli(args: string[]): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--no-warnings', hearthpBundle, ...args], {
      cwd: repo,
      env: { ...process.env, HEARTHSCALE_DATA_ROOT: daemon.dataRoot },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (c: Buffer) => (stdout += c.toString('utf8')));
    child.stderr.on('data', (c: Buffer) => (stderr += c.toString('utf8')));
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`the CLI did not end in 60 s: ${stdout}${stderr}`));
    }, 60_000);
    child.once('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

test('the CLI prints the warning and changes nothing for Bypass all permissions without --confirm', async () => {
  const warned = await cli(['level', 'alpha', 'bypass']);
  assert.equal(warned.code, 1, warned.stderr);
  const lines = warned.stdout.replace(/\r\n/g, '\n');
  assert.ok(lines.startsWith('Bypass all permissions for Test alpha?\n\n'), lines);
  assert.ok(
    lines.includes(
      "Test alpha's agent runs every command with no sandbox and no checks. It can read, change and delete any of your files",
    ),
    lines,
  );
  assert.ok(lines.trimEnd().endsWith('Run it again with --confirm to set it.'), lines);
  assert.deepEqual(await daemon.client.levels.get(), { global: 'manual', apps: {} });

  const confirmed = await cli(['level', 'alpha', 'bypass', '--confirm']);
  assert.equal(confirmed.code, 0, confirmed.stderr);
  assert.equal(confirmed.stdout.trim(), 'alpha: Bypass all permissions');
  assert.deepEqual(await daemon.client.levels.get(), {
    global: 'manual',
    apps: { alpha: 'bypass' },
  });

  const cleared = await cli(['level', 'alpha', 'global']);
  assert.equal(cleared.code, 0, cleared.stderr);
  assert.equal(cleared.stdout.trim(), 'alpha: Supervised (the global level)');
  assert.deepEqual(await daemon.client.levels.get(), { global: 'manual', apps: {} });
});

test('a grant is added, listed, kept in grants.json, logged and revoked', async () => {
  const { folder } = await folderWith(daemon, 'granted', 'granted text');
  const seq = await lastSeq();
  let added: Grant | undefined;
  const events = await daemon.collectEvents(async () => {
    added = await daemon.client.grants.add({
      principal: { kind: 'app', id: 'alpha' },
      right: 'fs.read',
      subject: folder,
    });
  });
  assert.ok(added);
  assert.deepEqual(Object.keys(added).sort(), [
    'createdAt',
    'label',
    'principal',
    'right',
    'subject',
  ]);
  assert.deepEqual(added.principal, { kind: 'app', id: 'alpha' });
  assert.equal(added.right, 'fs.read');
  assert.equal(added.subject, folder);
  assert.equal(added.label, `app:alpha fs.read ${folder}`);
  assert.ok(Math.abs(Date.parse(added.createdAt) - Date.now()) < 60_000, added.createdAt);
  assert.ok(
    events.some((e) => e.type === 'grant.changed'),
    'the windows hear of it',
  );
  assert.deepEqual(await daemon.client.grants.list(), [added]);
  assert.deepEqual(await grantsFile(), [added]);

  const again = await daemon.raw('POST', '/grants', {
    principal: { kind: 'app', id: 'alpha' },
    right: 'fs.read',
    subject: folder,
    label: '  Alpha reads the granted folder  ',
  });
  assert.equal(again.status, 201);
  assert.equal((again.body as Grant).label, 'Alpha reads the granted folder');
  assert.deepEqual(await daemon.client.grants.list(), [added], 'an identical grant is kept once');

  const acts = await authoritySince(seq);
  assert.deepEqual(
    acts.filter((e) => e.type === 'grant.added'),
    [{ ...acts.find((e) => e.type === 'grant.added')!, by: surface(), grant: added }],
    'one grant.added, for the grant that was new',
  );

  const revokedEvents = await daemon.collectEvents(async () => {
    await daemon.client.grants.revoke({
      principal: { kind: 'app', id: 'alpha' },
      right: 'fs.read',
      subject: folder,
    });
  });
  assert.ok(revokedEvents.some((e) => e.type === 'grant.changed'));
  assert.deepEqual(await daemon.client.grants.list(), []);
  assert.deepEqual(await grantsFile(), []);
  const revokes = (await authoritySince(seq)).filter((e) => e.type === 'grant.revoked');
  assert.equal(revokes.length, 1);
  assert.deepEqual(revokes[0]!.by, surface());
  assert.deepEqual(revokes[0]!.type === 'grant.revoked' && revokes[0]!.grant, added);

  await refused(
    daemon.client.grants.revoke({
      principal: { kind: 'app', id: 'alpha' },
      right: 'fs.read',
      subject: folder,
    }),
    404,
    'not-found',
    'no such grant',
  );
});

test('the grant routes refuse bad input and folders no grant may cover', async () => {
  const { folder } = await folderWith(daemon, 'refusals', 'x');
  const post = (body: unknown) => daemon.raw('POST', '/grants', body);
  const principal = { kind: 'app', id: 'alpha' };
  const cases: [unknown, number, string, string][] = [
    [{ right: 'fs.read', subject: folder }, 400, 'invalid', 'principal is { kind: "app", id }'],
    [
      { principal: { kind: 'surface', id: 'x' }, right: 'fs.read', subject: folder },
      400,
      'invalid',
      'principal is { kind: "app", id }',
    ],
    [
      { principal: { kind: 'app', id: '' }, right: 'fs.read', subject: folder },
      400,
      'invalid',
      'principal is { kind: "app", id }',
    ],
    [
      { principal, right: 'fs.everything', subject: folder },
      400,
      'invalid',
      'right is one of fs.read, fs.write, net.host, connector, capability, sessions.create, terminal, reader',
    ],
    [{ principal, right: 'fs.read', subject: '  ' }, 400, 'invalid', 'subject is required'],
    [{ principal, right: 'fs.read' }, 400, 'invalid', 'subject is required'],
    [
      { principal, right: 'fs.write', subject: daemon.dataRoot },
      403,
      'refused',
      `${daemon.dataRoot} contains the Hearthscale data root`,
    ],
    [
      { principal, right: 'fs.read', subject: dirname(daemon.dataRoot) },
      403,
      'refused',
      `${dirname(daemon.dataRoot)} contains the Hearthscale data root`,
    ],
    [
      { principal, right: 'fs.read', subject: join(daemon.dataRoot, 'sessions') },
      403,
      'refused',
      `${join(daemon.dataRoot, 'sessions')} is inside a folder that holds credentials or a browser profile`,
    ],
    [
      { principal, right: 'fs.write', subject: join(homedir(), '.ssh') },
      403,
      'refused',
      `${join(homedir(), '.ssh')} is inside a folder that holds credentials or a browser profile`,
    ],
  ];
  for (const [body, status, error, message] of cases) {
    const answer = await post(body);
    assert.equal(answer.status, status, `${JSON.stringify(body)}: ${answer.text}`);
    assert.deepEqual(answer.body, { error, message }, JSON.stringify(body));
  }
  for (const body of [
    { principal, subject: folder },
    { principal, right: 'fs.read' },
  ]) {
    const answer = await daemon.raw('POST', '/grants/revoke', body);
    assert.equal(answer.status, 400);
    assert.deepEqual(answer.body, { error: 'invalid', message: 'right and subject are required' });
  }
  const answer = await daemon.raw('POST', '/grants/revoke', {
    principal: { kind: 'core' },
    right: 'fs.read',
    subject: folder,
  });
  assert.equal(answer.status, 400);
  assert.deepEqual(answer.body, { error: 'invalid', message: 'principal is { kind: "app", id }' });
  assert.deepEqual(await daemon.client.grants.list(), [], 'nothing was granted');
});

test('a realm lists only its own app’s grants and cannot add or revoke one', async () => {
  const a = await folderWith(daemon, 'realm-a', 'a');
  const b = await folderWith(daemon, 'realm-b', 'b');
  const alphaGrant = await daemon.client.grants.add({
    principal: { kind: 'app', id: 'alpha' },
    right: 'fs.read',
    subject: a.folder,
  });
  const betaGrant = await daemon.client.grants.add({
    principal: { kind: 'app', id: 'beta' },
    right: 'fs.read',
    subject: b.folder,
  });
  try {
    const realm = await daemon.client.tokens.realm('alpha', 'it-consent-grants');
    const listed = await daemon.raw('GET', '/grants', undefined, realm);
    assert.equal(listed.status, 200);
    assert.deepEqual(listed.body, [alphaGrant]);
    const refusal = { error: 'scope', message: 'this route is not open to the realm scope' };
    const add = await daemon.raw(
      'POST',
      '/grants',
      { principal: { kind: 'app', id: 'alpha' }, right: 'fs.write', subject: a.folder },
      realm,
    );
    assert.equal(add.status, 403);
    assert.deepEqual(add.body, refusal);
    const revoke = await daemon.raw(
      'POST',
      '/grants/revoke',
      { principal: { kind: 'app', id: 'beta' }, right: 'fs.read', subject: b.folder },
      realm,
    );
    assert.equal(revoke.status, 403);
    assert.deepEqual(revoke.body, refusal);
    assert.deepEqual(await daemon.client.grants.list(), [alphaGrant, betaGrant]);
  } finally {
    for (const grant of [alphaGrant, betaGrant]) await daemon.client.grants.revoke(grant);
  }
});

test('a grant lets the next read run without a card, and revoking it brings the card back', async () => {
  const { folder, file } = await folderWith(daemon, 'reach', 'text inside the granted folder');
  const grant = await daemon.client.grants.add({
    principal: { kind: 'app', id: 'alpha' },
    right: 'fs.read',
    subject: folder,
  });
  const silent = await runTurn(daemon, model, 'alpha', [
    { name: 'read', arguments: { root: 'workspace', path: file } },
  ]);
  assert.deepEqual(ofType(silent.entries, 'ask.opened'), [], 'no card');
  const read = onlyCall(silent.entries);
  assert.deepEqual(read.decisions, [], 'a read inside a granted folder is silent');
  assert.equal(read.result.outcome, 'completed');
  assert.equal(textOf(read.result.content), '1|text inside the granted folder');

  await daemon.client.grants.revoke(grant);
  const session = await startTurn(daemon, model, 'alpha', [
    { name: 'read', arguments: { root: 'workspace', path: file } },
  ]);
  const ask = await openAsk(daemon, (a) => a.session === session);
  assert.equal(ask.kind, 'root');
  assert.equal(ask.facts.path, file);
  await daemon.client.asks.answer(ask.id, { allow: false });
  const entries = await finished(daemon, session);
  const denied = onlyCall(entries);
  assert.equal(denied.result.outcome, 'failed');
  assert.equal(textOf(denied.result.content), 'The person did not allow this call.');
});

test('an fs.write grant covers reading, and a write under it is decided by the grant', async () => {
  const { folder, file } = await folderWith(daemon, 'writable', 'first line');
  const grant = await daemon.client.grants.add({
    principal: { kind: 'app', id: 'alpha' },
    right: 'fs.write',
    subject: folder,
  });
  try {
    const target = join(folder, 'made.txt');
    const { entries } = await runTurn(daemon, model, 'alpha', [
      { name: 'read', arguments: { root: 'workspace', path: file } },
      { name: 'write', arguments: { root: 'workspace', path: target, content: 'made here' } },
    ]);
    assert.deepEqual(ofType(entries, 'ask.opened'), []);
    const [read, write] = calls(entries);
    assert.deepEqual(read!.decisions, []);
    assert.equal(read!.result.outcome, 'completed');
    assert.equal(textOf(read!.result.content), '1|first line');
    assert.equal(write!.decisions.length, 1);
    const decision = write!.decisions[0]!;
    assert.equal(decision.decision, 'run');
    assert.equal(decision.decidedBy, 'grant');
    assert.deepEqual(decision.by, { kind: 'core' });
    assert.equal(write!.result.outcome, 'completed');
    assert.deepEqual(write!.result.wrote, [target]);
    assert.equal(await readFile(target, 'utf8'), 'made here');
  } finally {
    await daemon.client.grants.revoke(grant);
  }
});

test('apps.revoke drops every grant of one app, session grants too, and leaves the others', async () => {
  const one = await folderWith(daemon, 'revoke-one', 'one');
  const two = await folderWith(daemon, 'revoke-two', 'two');
  const three = await folderWith(daemon, 'revoke-three', 'three');
  const alphaRead = await daemon.client.grants.add({
    principal: { kind: 'app', id: 'alpha' },
    right: 'fs.read',
    subject: one.folder,
  });
  const alphaWrite = await daemon.client.grants.add({
    principal: { kind: 'app', id: 'alpha' },
    right: 'fs.write',
    subject: two.folder,
  });
  const betaRead = await daemon.client.grants.add({
    principal: { kind: 'app', id: 'beta' },
    right: 'fs.read',
    subject: one.folder,
  });
  const session = await startTurn(daemon, model, 'alpha', [
    { name: 'read', arguments: { root: 'workspace', path: three.file } },
  ]);
  const ask = await openAsk(daemon, (a) => a.session === session);
  await daemon.client.asks.answer(ask.id, { allow: true, option: 'session' });
  await finished(daemon, session);
  const alphaSession = (await daemon.client.grants.list()).find(
    (g) => g.session === session && g.subject === three.folder,
  );
  assert.ok(alphaSession, 'the session answer minted a session grant');
  assert.equal(alphaSession.principal.kind === 'app' && alphaSession.principal.id, 'alpha');

  const seq = await lastSeq();
  const events = await daemon.collectEvents(() => daemon.client.apps.revoke('alpha'));
  assert.deepEqual(await daemon.client.grants.list(), [betaRead]);
  assert.deepEqual(await grantsFile(), [betaRead]);
  assert.ok(events.some((e) => e.type === 'grant.changed'));
  const acts = await authoritySince(seq);
  const revoked = acts.filter((e) => e.type === 'grant.revoked');
  assert.deepEqual(
    revoked.map((e) => e.type === 'grant.revoked' && e.grant),
    [alphaRead, alphaWrite, alphaSession],
  );
  for (const act of revoked) assert.deepEqual(act.by, surface());
  const appAct = acts.find((e) => e.type === 'app.revoked');
  assert.ok(appAct && appAct.type === 'app.revoked');
  assert.equal(appAct.app, 'alpha');
  assert.deepEqual(appAct.by, surface());
  assert.equal((await daemon.client.apps.get('alpha')).state, 'enabled', 'the app stays enabled');

  const again = await startTurn(daemon, model, 'alpha', [
    { name: 'read', arguments: { root: 'workspace', path: one.file } },
  ]);
  const card = await openAsk(daemon, (a) => a.session === again);
  assert.equal(card.kind, 'root');
  assert.equal(card.facts.path, one.file);
  await daemon.client.asks.answer(card.id, { allow: false });
  await finished(daemon, again);

  const betaStill = await runTurn(daemon, model, 'beta', [
    { name: 'read', arguments: { root: 'workspace', path: one.file } },
  ]);
  assert.deepEqual(ofType(betaStill.entries, 'ask.opened'), [], 'beta keeps its grant');
  assert.equal(onlyCall(betaStill.entries).result.outcome, 'completed');

  await refused(daemon.client.apps.revoke('nope'), 404, 'not-found', 'no app "nope"');
  await daemon.client.grants.revoke(betaRead);
});
