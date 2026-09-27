/**
 * Apps as the person and the developer manage them: the dev-link and its
 * `app.dev` card, the manifest refusals the daemon names, the list and
 * one record, a folder found in the apps folder and its enable, disable
 * with the turns it ends, plugins attached and detached, revoke, remove
 * with its leftovers and the connectors it detaches, an app's
 * environment, the package files an app serves, and the `app.changed`
 * events every step emits.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { CLOSED_URL, startDaemon, startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import { MANIFEST_API, chatApp, linkApp, writeApp } from '../../lib/fixtures.ts';
import { ClientError } from '../../../packages/client/src/index.ts';
import {
  PLATFORM_API,
  type AppRecord,
  type Ask,
  type Entry,
  type PlatformEvent,
} from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let model: ScriptedModel;

before(async () => {
  ({ daemon, model } = await startWithModel());
});

after(async () => {
  await daemon?.stop();
});

// ---- Helpers ---------------------------------------------------------------

const GREET_TOOL = {
  name: 'greet',
  title: 'Greet',
  description: 'Composes a greeting for a name.',
  input: {
    type: 'object',
    properties: { name: { type: 'string', description: 'The name to greet.' } },
    required: ['name'],
  },
  mutating: false,
  outbound: false,
};

const GREET_BACKEND = `'use strict';
module.exports = { tools: { greet(input) { return 'Hello, ' + input.name + '!'; } } };
`;

const BRIDGE = ['tool_search', 'tool_call'];

/** The refusal a call answered; fails when it succeeded. */
async function refusal(call: Promise<unknown>): Promise<ClientError> {
  try {
    await call;
  } catch (e) {
    if (e instanceof ClientError) return e;
    throw e;
  }
  assert.fail('the call was not refused');
}

/** Polls until the probe answers something, or fails with what it last saw. */
async function until<T>(
  probe: () => Promise<T | null | undefined | false>,
  what: string,
  ms = 30_000,
): Promise<T> {
  const end = Date.now() + ms;
  let last: unknown;
  while (Date.now() < end) {
    last = await probe();
    if (last) return last as T;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`timed out after ${ms} ms waiting for ${what}; last saw ${JSON.stringify(last)}`);
}

function ofType<T extends Entry['type']>(entries: Entry[], type: T): Extract<Entry, { type: T }>[] {
  return entries.filter((e): e is Extract<Entry, { type: T }> => e.type === type);
}

function appChanges(events: PlatformEvent[], id: string) {
  return events.filter(
    (e): e is Extract<PlatformEvent, { type: 'app.changed' }> =>
      e.type === 'app.changed' && e.id === id,
  );
}

async function authorityMark(d: Daemon = daemon): Promise<number> {
  return (await d.client.authority()).at(-1)?.seq ?? 0;
}

/** The authority acts after a mark, without their seq and time. */
async function actsSince(mark: number, d: Daemon = daemon) {
  return (await d.client.authority(mark)).map(({ seq: _seq, at: _at, ...act }) => act);
}

/** The open `app.dev` card for a path. */
async function devCard(d: Daemon, path: string): Promise<Ask> {
  return until(
    async () =>
      (await d.client.asks.list()).find((a) => a.kind === 'app.dev' && a.facts.path === path),
    `the app.dev card for ${path}`,
  );
}

/** A link the person allows, answered with the refusal the daemon gave. */
/** A link the daemon refuses before it raises any card: nobody is asked
 *  about a folder that cannot link. */
async function linkRefused(d: Daemon, dir: string): Promise<ClientError> {
  const error = await refusal(d.client.apps.dev(dir));
  assert.deepEqual(
    (await d.client.asks.list()).filter((a) => a.kind === 'app.dev'),
    [],
    'no link card was raised',
  );
  return error;
}

async function appsJson(): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(join(daemon.dataRoot, 'apps.json'), 'utf8')) as Record<
    string,
    unknown
  >;
}

function text(entry: Extract<Entry, { type: 'agent.message' | 'tool.result' }>): string {
  const parts = entry.type === 'tool.result' ? entry.content : entry.parts;
  return parts
    .filter((p) => p.kind === 'text')
    .map((p) => (p as { text: string }).text)
    .join('');
}

/** Watches a removed dev-link through the catalogue's settle windows:
 *  the app must not come back, and its folder must stay on disk. */
async function staysRemoved(id: string, dir: string, ms = 3_000): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const back = (await daemon.client.apps.list()).find((r) => r.id === id);
    assert.equal(back, undefined, `${id} came back after its removal: ${JSON.stringify(back)}`);
    assert.ok(existsSync(join(dir, 'app.json')), `the folder of ${id} is gone from disk`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

/** A folder placed in the platform's apps folder in one rename, as an
 *  install lands it. */
async function placeInstalled(folder: string, files: Record<string, string>): Promise<string> {
  const staging = join(daemon.scratch, 'staging', folder);
  for (const [name, body] of Object.entries(files)) {
    await mkdir(join(staging, name, '..'), { recursive: true });
    await writeFile(join(staging, name), body);
  }
  const target = join(daemon.dataRoot, 'apps', folder);
  await rename(staging, target);
  return target;
}

// ---- The dev-link and its card --------------------------------------------

test('linking a folder raises the app.dev card, and the yes links it enabled with its facts', async () => {
  const dir = await writeApp(
    daemon,
    {
      id: 'linked',
      name: 'Linked app',
      version: '2.1.0',
      description: 'An app linked from a folder.',
      agent: {
        name: 'Linker',
        model: { kind: 'chat', tools: true },
        tools: ['read', 'bash'],
        roots: ['workspace'],
      },
      contributes: { main: { kind: 'chat', title: 'Linked' } },
    },
    {},
  );
  const mark = await authorityMark();
  let record: AppRecord | undefined;
  let card: Ask | undefined;
  const events = await daemon.collectEvents(async () => {
    const linking = daemon.client.apps.dev(dir);
    card = await devCard(daemon, dir);
    await daemon.client.asks.answer(card.id, { allow: true, option: 'yes' });
    record = await linking;
  });

  assert.ok(card);
  assert.equal(card.kind, 'app.dev');
  assert.deepEqual(card.principal, { kind: 'core' });
  assert.deepEqual(card.chain, []);
  assert.deepEqual(card.facts, { path: dir });
  assert.deepEqual(card.options, [{ id: 'yes', label: 'Link it' }]);
  assert.equal(card.session, undefined, 'the card belongs to no conversation');
  assert.ok(card.deadline && Date.parse(card.deadline) > Date.now(), 'the card has a deadline');

  assert.ok(record);
  assert.equal(record.id, 'linked');
  assert.equal(record.state, 'enabled');
  assert.equal(record.available, true);
  assert.equal(record.reason, undefined);
  assert.equal(record.dev, true);
  assert.equal(record.devPath, dir);
  assert.equal(record.revision, '2.1.0+0', 'a dev-link pins its version and its change count');
  assert.deepEqual(record.facts, [
    'model:chat:tools',
    'root:workspace',
    'tool:core:bash',
    'tool:core:read',
  ]);
  assert.deepEqual(record.attachedTo, []);
  assert.equal(record.manifest.name, 'Linked app');
  assert.equal(record.manifest.api, MANIFEST_API);
  assert.deepEqual(await daemon.client.apps.get('linked'), record);

  const acts = await actsSince(mark);
  const surface = { kind: 'surface', id: daemon.surfaceId };
  assert.deepEqual(
    acts.find((a) => a.type === 'ask.answered'),
    {
      by: surface,
      type: 'ask.answered',
      ask: card.id,
      kind: 'app.dev',
      option: 'yes',
      allow: true,
    },
  );
  assert.deepEqual(
    acts.find((a) => a.type === 'app.dev-linked'),
    { by: surface, type: 'app.dev-linked', app: 'linked', path: dir },
  );

  assert.ok(
    events.filter((e) => e.type === 'ask.changed').length >= 2,
    'windows hear the card open and close',
  );
  assert.deepEqual(appChanges(events, 'linked'), [
    { type: 'app.changed', id: 'linked', state: 'enabled', available: true },
  ]);

  const persisted = (await appsJson()).linked;
  assert.deepEqual(persisted, {
    enabled: true,
    facts: record.facts,
    dev: { path: dir, changes: 0 },
  });
  assert.ok(
    existsSync(join(daemon.dataRoot, 'workspace', 'linked')),
    'enabling makes the workspace root the agent names',
  );
});

test('a path linked before links again without a card', async () => {
  const dir = join(daemon.scratch, 'apps', 'linked');
  const again = await Promise.race([
    daemon.client.apps.dev(dir),
    new Promise<'waiting'>((r) => setTimeout(() => r('waiting'), 10_000)),
  ]);
  assert.notEqual(again, 'waiting', 'a second link of the same path must not wait on a card');
  assert.equal((again as AppRecord).state, 'enabled');
  assert.equal((again as AppRecord).revision, '2.1.0+0');
  assert.deepEqual(
    (await daemon.client.asks.list()).filter((a) => a.kind === 'app.dev'),
    [],
  );
});

test('a no on the app.dev card refuses the link, and nothing is listed', async () => {
  const dir = await writeApp(
    daemon,
    {
      id: 'declined',
      name: 'Declined',
      version: '1.0.0',
      description: 'The person declines this link.',
      contributes: { main: { kind: 'chat', title: 'Declined' } },
    },
    {},
  );
  const mark = await authorityMark();
  const linking = refusal(daemon.client.apps.dev(dir));
  const card = await devCard(daemon, dir);
  await daemon.client.asks.answer(card.id, { allow: false });
  const refused = await linking;
  assert.equal(refused.status, 403);
  assert.equal(refused.code, 'refused');
  assert.equal(refused.message, 'the dev-link was not allowed');

  const missing = await refusal(daemon.client.apps.get('declined'));
  assert.equal(missing.status, 404);
  assert.equal(missing.code, 'not-found');
  assert.equal(missing.message, 'no app "declined"');
  assert.ok(!(await daemon.client.apps.list()).some((r) => r.id === 'declined'));
  assert.deepEqual(await actsSince(mark), [
    {
      by: { kind: 'surface', id: daemon.surfaceId },
      type: 'ask.answered',
      ask: card.id,
      kind: 'app.dev',
      option: 'no',
      allow: false,
    },
  ]);
});

test('a manifest the daemon cannot accept is refused with the problems it names', async () => {
  const base = {
    name: 'Refused',
    version: '1.0.0',
    description: 'A manifest with a problem.',
    contributes: { main: { kind: 'chat', title: 'Refused' } },
  };
  const agent = { name: 'A', model: { kind: 'chat', tools: true } };
  const cases: { folder: string; manifest: Record<string, unknown>; message: string }[] = [
    {
      folder: 'Bad_Id',
      manifest: { ...base, id: 'Bad_Id' },
      message: 'app.json: "id" must be lowercase kebab-case without an underscore',
    },
    {
      folder: 'old-api',
      manifest: { ...base, id: 'old-api', api: 2 },
      message: 'this app was built for an older Hearthscale (api 2); update the app',
    },
    {
      folder: 'new-api',
      manifest: { ...base, id: 'new-api', api: MANIFEST_API + 1 },
      message: `this app needs a newer Hearthscale (api ${MANIFEST_API + 1}); update Hearthscale`,
    },
    {
      folder: 'text-api',
      manifest: { ...base, id: 'text-api', api: String(MANIFEST_API) },
      message: `app.json: "api" must be ${MANIFEST_API}; an app built for an earlier api is refused and has to be rebuilt`,
    },
    {
      folder: 'no-env',
      manifest: { ...base, id: 'no-env', tools: [GREET_TOOL] },
      message: 'app.json: "tools" needs an "environment" for the backend that implements them',
    },
    {
      folder: 'unknown-tool',
      manifest: { ...base, id: 'unknown-tool', agent: { ...agent, tools: ['browse'] } },
      message: 'app.json: "agent.tools" names "browse", which is neither a core tool nor declared',
    },
    {
      folder: 'core-name',
      manifest: {
        ...base,
        id: 'core-name',
        environment: { kind: 'process' },
        tools: [{ ...GREET_TOOL, name: 'read' }],
      },
      message: 'app.json: tool "read" takes a core tool\'s name',
    },
    {
      folder: 'two-problems',
      manifest: {
        ...base,
        id: 'two-problems',
        tools: [GREET_TOOL],
        capabilities: { tools: ['wave'] },
      },
      message:
        'app.json: "capabilities.tools" offers "wave", which is not declared; "tools" needs an "environment" for the backend that implements them',
    },
    {
      folder: 'undeclared-view',
      manifest: {
        ...base,
        id: 'undeclared-view',
        environment: { kind: 'process' },
        tools: [{ ...GREET_TOOL, view: 'cards' }],
      },
      message: 'app.json: tool "greet" names the view "cards", which is not declared',
    },
    {
      folder: 'surprise',
      manifest: { ...base, id: 'surprise', surprise: true },
      message: 'app.json: Unrecognized key: "surprise"',
    },
    {
      folder: 'agents-alone',
      manifest: { ...base, id: 'agents-alone', agents: { helper: agent } },
      message: 'app.json: "agents" needs a default "agent" beside it',
    },
  ];
  for (const { folder, manifest, message } of cases) {
    const dir = join(daemon.scratch, 'refused', folder);
    await mkdir(dir, { recursive: true });
    await writeFile(
      join(dir, 'app.json'),
      JSON.stringify({ api: MANIFEST_API, ...manifest }, null, 2),
    );
    const refused = await linkRefused(daemon, dir);
    assert.equal(refused.status, 403, folder);
    assert.equal(refused.code, 'refused', folder);
    assert.equal(refused.message, message, folder);
    assert.equal(
      (await daemon.client.apps.list()).some((r) => r.devPath === dir),
      false,
      `${folder} is not listed`,
    );
  }

  const empty = join(daemon.scratch, 'refused', 'empty');
  await mkdir(empty, { recursive: true });
  const none = await linkRefused(daemon, empty);
  assert.equal(none.status, 403);
  assert.match(none.message, /ENOENT/);
  assert.ok(none.message.includes(join(empty, 'app.json')), none.message);
});

test('a manifest that names a prompt file the folder lacks is refused at the link', async () => {
  const dir = await writeApp(
    daemon,
    {
      id: 'no-prompt',
      name: 'No prompt',
      version: '1.0.0',
      description: 'Its agent names a prompt file that is not there.',
      agent: {
        name: 'Unprompted',
        model: { kind: 'chat', tools: true },
        prompt: ['prompt/missing.md'],
      },
      contributes: { main: { kind: 'chat', title: 'No prompt' } },
    },
    {},
  );
  const error = await linkRefused(daemon, dir);
  assert.equal(error.status, 403);
  assert.equal(error.code, 'refused');
  assert.equal(
    error.message,
    '"agent.prompt" names prompt/missing.md, which is not in the package',
  );
  assert.equal(
    (await daemon.client.apps.list()).some((a) => a.id === 'no-prompt'),
    false,
    'the app is not linked',
  );
});

// ---- The catalogue -----------------------------------------------------------

test('the list answers every app in id order, and one record by its id', async () => {
  await chatApp(daemon, 'zeta-list');
  await chatApp(daemon, 'alpha-list');
  const list = await daemon.client.apps.list();
  const ids = list.map((r) => r.id);
  assert.deepEqual(ids, [...ids].sort(), 'the list is in id order');
  assert.ok(ids.includes('alpha-list') && ids.includes('zeta-list'));
  for (const id of ['alpha-list', 'zeta-list']) {
    const record = await daemon.client.apps.get(id);
    assert.deepEqual(
      record,
      list.find((r) => r.id === id),
    );
    assert.equal(record.manifest.name, `Test ${id}`);
    assert.deepEqual(record.facts, ['model:chat:tools']);
    assert.equal(record.revision, '1.0.0+0');
  }
  const unknown = await refusal(daemon.client.apps.get('nobody-here'));
  assert.equal(unknown.status, 404);
  assert.equal(unknown.code, 'not-found');
  assert.equal(unknown.message, 'no app "nobody-here"');
});

test('a folder that appears in the apps folder is found, and enabling it accepts its facts', async () => {
  await placeInstalled('found-app', {
    'app.json': JSON.stringify({
      id: 'found-app',
      name: 'Found app',
      version: '3.0.0',
      api: MANIFEST_API,
      description: 'Placed in the apps folder.',
      agent: { name: 'Finder', model: { kind: 'chat', tools: true }, roots: ['workspace'] },
      uses: ['notifications'],
      contributes: { main: { kind: 'chat', title: 'Found' } },
    }),
  });
  const found = await until(
    async () => (await daemon.client.apps.list()).find((r) => r.id === 'found-app'),
    'the found folder in the list',
  );
  assert.equal(found.state, 'found');
  assert.equal(found.facts, null, 'no facts are accepted before the enable');
  assert.equal(found.available, true);
  assert.equal(found.dev, false);
  assert.equal(found.devPath, undefined);
  assert.equal(found.revision, '3.0.0', 'an installed app pins its version alone');

  const early = await refusal(daemon.client.sessions.create({ app: 'found-app' }));
  assert.equal(early.status, 403);
  assert.equal(early.message, 'Found app is not enabled yet');
  const token = await refusal(daemon.client.tokens.realm('found-app', 'guest-found'));
  assert.equal(token.status, 403);
  assert.equal(token.message, 'Found app is not enabled yet');

  const mark = await authorityMark();
  let enabled: AppRecord | undefined;
  const events = await daemon.collectEvents(async () => {
    enabled = await daemon.client.apps.enable('found-app');
  });
  assert.ok(enabled);
  assert.equal(enabled.state, 'enabled');
  assert.deepEqual(enabled.facts, ['model:chat:tools', 'root:workspace', 'uses:notifications']);
  assert.deepEqual(appChanges(events, 'found-app'), [
    { type: 'app.changed', id: 'found-app', state: 'enabled', available: true },
  ]);
  assert.deepEqual(await actsSince(mark), [
    { by: { kind: 'surface', id: daemon.surfaceId }, type: 'app.enabled', app: 'found-app' },
  ]);
  assert.deepEqual((await appsJson())['found-app'], { enabled: true, facts: enabled.facts });
  assert.ok(existsSync(join(daemon.dataRoot, 'workspace', 'found-app')));
  const session = await daemon.client.sessions.create({ app: 'found-app' });
  assert.equal(session.app, 'found-app');
  assert.equal(session.appVersion, '3.0.0');
});

test('a folder whose manifest does not read is listed in error with the reason, and cannot be enabled', async () => {
  await placeInstalled('broken-app', { 'app.json': '{ "id": "broken-app", ' });
  await placeInstalled('wrong-folder', {
    'app.json': JSON.stringify({
      id: 'right-id',
      name: 'Misplaced',
      version: '1.0.0',
      api: MANIFEST_API,
      description: 'Its folder carries another name.',
    }),
  });
  const broken = await until(
    async () => (await daemon.client.apps.list()).find((r) => r.id === 'broken-app'),
    'the broken folder in the list',
  );
  assert.equal(broken.state, 'error');
  assert.equal(broken.available, false);
  assert.equal(broken.facts, null);
  assert.match(broken.reason ?? '', /JSON/);
  assert.deepEqual(broken.manifest, {
    id: 'broken-app',
    name: 'broken-app',
    version: '0.0.0',
    api: MANIFEST_API,
    description: 'This folder holds no readable app.json.',
  });
  const enable = await refusal(daemon.client.apps.enable('broken-app'));
  assert.equal(enable.status, 403);
  assert.equal(enable.code, 'refused');
  assert.equal(enable.message, broken.reason);

  const misplaced = await until(
    async () => (await daemon.client.apps.list()).find((r) => r.id === 'wrong-folder'),
    'the misplaced folder in the list',
  );
  assert.equal(misplaced.state, 'error');
  assert.equal(misplaced.reason, 'folder "wrong-folder" does not match the manifest id "right-id"');
  assert.equal(
    (await daemon.client.apps.list()).some((r) => r.id === 'right-id'),
    false,
    'the manifest id is not listed under the other folder',
  );
});

// ---- Enable and disable ------------------------------------------------------

test('disabling an app ends its running turn, refuses new ones, and enabling brings it back', async () => {
  const linked = await chatApp(daemon, 'switch');
  const session = await daemon.client.sessions.create({ app: 'switch' });
  const asked = model.turnRequests.length;
  model.queue({ text: 'This reply never arrives.', delayMs: 8_000 });
  await daemon.client.sessions.post(session.id, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Take your time.' }],
  });
  await until(async () => model.turnRequests.length > asked, 'the turn to reach the model');

  const mark = await authorityMark();
  let disabled: AppRecord | undefined;
  const events = await daemon.collectEvents(async () => {
    disabled = await daemon.client.apps.disable('switch');
  });
  assert.ok(disabled);
  assert.equal(disabled.state, 'disabled');
  assert.equal(disabled.available, true);
  assert.deepEqual(disabled.facts, linked.facts, 'a disable keeps the accepted facts');
  assert.deepEqual(appChanges(events, 'switch'), [
    { type: 'app.changed', id: 'switch', state: 'disabled', available: true },
  ]);
  assert.deepEqual(await actsSince(mark), [
    { by: { kind: 'surface', id: daemon.surfaceId }, type: 'app.disabled', app: 'switch' },
  ]);
  assert.deepEqual((await appsJson()).switch, {
    enabled: false,
    facts: linked.facts,
    dev: { path: linked.devPath, changes: 0 },
  });

  const entries = await daemon.waitFor(
    session.id,
    (es) => ofType(es, 'turn.finished').length === 1,
    10_000,
  );
  assert.equal(ofType(entries, 'turn.finished')[0]!.stopReason, 'app_disabled');
  assert.equal(
    ofType(entries, 'agent.message').some((m) => text(m).includes('never arrives')),
    false,
  );

  const post = await refusal(
    daemon.client.sessions.post(session.id, {
      type: 'user.message',
      parts: [{ kind: 'text', text: 'Are you there?' }],
    }),
  );
  assert.equal(post.status, 403);
  assert.equal(post.code, 'refused');
  assert.equal(post.message, 'Test switch is switched off');
  const create = await refusal(daemon.client.sessions.create({ app: 'switch' }));
  assert.equal(create.message, 'Test switch is switched off');
  const token = await refusal(daemon.client.tokens.realm('switch', 'guest-switch'));
  assert.equal(token.message, 'Test switch is switched off');
  assert.equal(
    ofType(await daemon.client.sessions.entries(session.id), 'user.message').length,
    1,
    'the refused message is not logged',
  );

  const enabled = await daemon.client.apps.enable('switch');
  assert.equal(enabled.state, 'enabled');
  assert.deepEqual(enabled.facts, linked.facts);
  model.queue({ text: 'Back again.' });
  await daemon.client.sessions.post(session.id, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Are you back?' }],
  });
  const after = await daemon.waitFor(session.id, (es) => ofType(es, 'turn.finished').length === 2);
  assert.equal(ofType(after, 'turn.finished')[1]!.stopReason, 'end_turn');
  assert.equal(text(ofType(after, 'agent.message').at(-1)!), 'Back again.');
});

// ---- Plugins -------------------------------------------------------------------

test('a plugin is attached to every app with an agent; detaching takes its tools away and attaching gives them back', async () => {
  const pluginDir = await writeApp(
    daemon,
    {
      id: 'greeter',
      name: 'Greeter',
      version: '1.0.0',
      description: 'Greeting tools for other apps.',
      environment: { kind: 'process' },
      tools: [GREET_TOOL],
      capabilities: { tools: ['greet'] },
    },
    { 'backend.js': GREET_BACKEND },
  );
  const hostDir = await writeApp(
    daemon,
    {
      id: 'host',
      name: 'Host app',
      version: '1.0.0',
      description: 'An app whose agent reaches tools through the bridge.',
      agent: { name: 'Host', model: { kind: 'chat', tools: true }, tools: BRIDGE },
      contributes: { main: { kind: 'chat', title: 'Host' } },
    },
    {},
  );
  await linkApp(daemon, hostDir);
  await chatApp(daemon, 'bystander');
  const plugin = await linkApp(daemon, pluginDir);
  assert.equal(plugin.state, 'enabled');
  assert.ok(plugin.attachedTo.includes('host'), 'an enabled plugin is attached to every agent');
  assert.ok(plugin.attachedTo.includes('bystander'));
  assert.ok(!plugin.attachedTo.includes('greeter'));
  assert.deepEqual(plugin.facts, ['capability:tool:greet', 'environment:process', 'tool:greet']);

  const before = await daemon.client.sessions.create({ app: 'host' });
  const offered = await daemon.client.sessions.harness(before.id);
  const listing = offered.layers.find((l) => l.name === 'deferred');
  assert.ok(listing, 'a bridged agent gets the listing layer');
  assert.ok(
    listing.text.startsWith(
      'Tools you call with tool_call. For example, call the tool greeter_greet with the arguments {"name":"…"}.',
    ),
    listing.text,
  );
  assert.ok(
    listing.text.includes(
      [
        '// Composes a greeting for a name.',
        'greeter_greet(input: {',
        '  // The name to greet.',
        '  name: string;',
        '})',
      ].join('\n'),
    ),
    'the offered tool is listed as <plugin>_<tool> with its definition',
  );
  assert.deepEqual(
    offered.tools.map((t) => t.name),
    BRIDGE,
  );

  const call = {
    toolCalls: [
      {
        name: 'tool_call',
        arguments: { calls: [{ name: 'greeter_greet', arguments: { name: 'Morgan' } }] },
      },
    ],
  };
  model.queue(call, { text: 'Greeted.' });
  await daemon.client.sessions.post(before.id, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Greet Morgan.' }],
  });
  const attachedRun = await daemon.waitFor(
    before.id,
    (es) => ofType(es, 'turn.finished').length === 1,
  );
  const greeted = ofType(attachedRun, 'tool.result')[0]!;
  assert.equal(ofType(attachedRun, 'call.prepared')[0]!.name, 'greeter_greet');
  assert.equal(greeted.isError, false);
  assert.equal(text(greeted), 'Hello, Morgan!');

  const mark = await authorityMark();
  let detached: AppRecord | undefined;
  const events = await daemon.collectEvents(async () => {
    detached = await daemon.client.apps.attach('greeter', 'host', false);
  });
  assert.ok(detached);
  assert.ok(!detached.attachedTo.includes('host'));
  assert.ok(detached.attachedTo.includes('bystander'), 'the other attachments stay');
  assert.equal(appChanges(events, 'greeter').length, 1);
  assert.equal(appChanges(events, 'host').length, 1);
  assert.deepEqual(await actsSince(mark), [
    {
      by: { kind: 'surface', id: daemon.surfaceId },
      type: 'plugin.detached',
      plugin: 'greeter',
      app: 'host',
    },
  ]);
  assert.deepEqual((await appsJson()).greeter, {
    enabled: true,
    facts: plugin.facts,
    dev: { path: pluginDir, changes: 0 },
    detachedFrom: ['host'],
  });

  const cut = await daemon.client.sessions.create({ app: 'host' });
  const cutListing = (await daemon.client.sessions.harness(cut.id)).layers.find(
    (l) => l.name === 'deferred',
  );
  assert.ok(cutListing);
  assert.ok(
    cutListing.text.includes(
      '- greeter_greet(name: string): Composes a greeting for a name. (not attached to Host app)',
    ),
    cutListing.text,
  );
  assert.ok(!cutListing.text.includes('"parameters"'), 'no schema is offered to call');

  model.queue(call, { text: 'Could not.' });
  await daemon.client.sessions.post(cut.id, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Greet Morgan.' }],
  });
  const detachedRun = await daemon.waitFor(
    cut.id,
    (es) => ofType(es, 'turn.finished').length === 1,
  );
  const refused = ofType(detachedRun, 'tool.result')[0]!;
  assert.equal(refused.isError, true);
  assert.equal(refused.outcome, 'failed');
  assert.equal(
    text(refused),
    "refused: Greeter is not attached to Host app; the person attaches it on Host app's settings page",
  );
  assert.equal(
    ofType(detachedRun, 'call.dispatched').length,
    0,
    'a detached plugin never runs the call',
  );

  const reattached = await daemon.client.apps.attach('greeter', 'host', true);
  assert.ok(reattached.attachedTo.includes('host'));
  const again = await daemon.client.sessions.create({ app: 'host' });
  model.queue(call, { text: 'Greeted again.' });
  await daemon.client.sessions.post(again.id, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Greet Morgan.' }],
  });
  const back = await daemon.waitFor(again.id, (es) => ofType(es, 'turn.finished').length === 1);
  assert.equal(text(ofType(back, 'tool.result')[0]!), 'Hello, Morgan!');
  assert.deepEqual((await appsJson()).greeter, {
    enabled: true,
    facts: plugin.facts,
    dev: { path: pluginDir, changes: 0 },
    detachedFrom: [],
  });

  const notPlugin = await refusal(daemon.client.apps.attach('host', 'bystander', false));
  assert.equal(notPlugin.status, 403);
  assert.equal(notPlugin.message, 'no plugin "host"');
  const noAgent = await refusal(daemon.client.apps.attach('greeter', 'greeter', false));
  assert.equal(noAgent.status, 403);
  assert.equal(noAgent.message, 'no app with an agent "greeter"');
  const unknown = await refusal(daemon.client.apps.attach('nobody-here', 'host', false));
  assert.equal(unknown.status, 404);
  const invalid = await daemon.raw('PATCH', '/apps/greeter/attach', { app: 'host' });
  assert.equal(invalid.status, 400);
  assert.deepEqual(invalid.body, {
    error: 'invalid',
    message: 'app is an app id and attached is true or false',
  });
});

// ---- Grants: sessions.create, revoke ---------------------------------------------

test('a dev-link accepts uses: sessions.create as enabling does, with its one grant', async () => {
  await chatApp(daemon, 'starter', {}, { uses: ['sessions', 'sessions.create'] });
  const grants = (await daemon.client.grants.list()).filter(
    (g) => g.principal.kind === 'app' && g.principal.id === 'starter',
  );
  assert.deepEqual(
    grants.map(({ createdAt: _at, ...g }) => g),
    [
      {
        principal: { kind: 'app', id: 'starter' },
        right: 'sessions.create',
        subject: '*',
        label: 'Test starter may start conversations in your other apps',
      },
    ],
  );
});

test('revoke drops every grant of an app and leaves it enabled', async () => {
  await chatApp(daemon, 'granted');
  await chatApp(daemon, 'other-granted');
  const folder = join(daemon.scratch, 'granted-folder');
  await mkdir(folder, { recursive: true });
  await daemon.client.grants.add({
    principal: { kind: 'app', id: 'granted' },
    right: 'fs.read',
    subject: folder,
    label: 'Test granted may read the granted folder',
  });
  await daemon.client.grants.add({
    principal: { kind: 'app', id: 'granted' },
    right: 'net.host',
    subject: 'example.org',
    label: 'Test granted may reach example.org',
  });
  await daemon.client.grants.add({
    principal: { kind: 'app', id: 'other-granted' },
    right: 'net.host',
    subject: 'example.org',
    label: 'Test other-granted may reach example.org',
  });
  const held = (await daemon.client.grants.list()).filter(
    (g) => g.principal.kind === 'app' && g.principal.id === 'granted',
  );
  assert.equal(held.length, 2);

  const mark = await authorityMark();
  const events = await daemon.collectEvents(async () => {
    await daemon.client.apps.revoke('granted');
  });
  const left = await daemon.client.grants.list();
  assert.deepEqual(
    left.filter((g) => g.principal.kind === 'app' && g.principal.id === 'granted'),
    [],
  );
  assert.ok(
    left.some((g) => g.principal.kind === 'app' && g.principal.id === 'other-granted'),
    "another app's grant stays",
  );
  const record = await daemon.client.apps.get('granted');
  assert.equal(record.state, 'enabled');
  const acts = await actsSince(mark);
  const surface = { kind: 'surface', id: daemon.surfaceId };
  assert.deepEqual(
    acts.filter((a) => a.type === 'grant.revoked').map((a) => (a as { grant: unknown }).grant),
    held,
  );
  assert.ok(acts.every((a) => a.by.kind === 'surface'));
  assert.deepEqual(acts.at(-1), { by: surface, type: 'app.revoked', app: 'granted' });
  assert.equal(events.filter((e) => e.type === 'grant.changed').length, 1);

  const unknown = await refusal(daemon.client.apps.revoke('nobody-here'));
  assert.equal(unknown.status, 404);
});

// ---- Remove and the leftovers ------------------------------------------------------

const STASH_TOOL = {
  name: 'stash',
  title: 'Stash',
  description: 'Keeps a value and a note.',
  input: { type: 'object', properties: {} },
  mutating: false,
  outbound: false,
};

const STASH_BACKEND = `'use strict';
let ctx;
module.exports = {
  activate(context) { ctx = context; },
  tools: {
    async stash() {
      await ctx.store.set('kept', 42);
      const asset = await ctx.assets.put('left behind by ' + ctx.app.id, 'text/plain', 'note.txt');
      return { asset };
    },
  },
};
`;

function stashManifest(id: string, name: string): Record<string, unknown> {
  return {
    id,
    name,
    version: '1.0.0',
    api: MANIFEST_API,
    description: 'An app that is removed.',
    environment: { kind: 'process' },
    agent: { name, model: { kind: 'chat', tools: true } },
    tools: [STASH_TOOL],
    capabilities: { tools: ['stash'] },
    contributes: { main: { kind: 'chat', title: name } },
  };
}

test('removing a dev-link unlinks it: it stays gone and its folder stays, even when the folder changed a moment before', async () => {
  const dir = await writeApp(daemon, stashManifest('unlinked', 'Unlinked'), {
    'backend.js': STASH_BACKEND,
  });
  await linkApp(daemon, dir);
  await daemon.client.capabilities.call('unlinked', 'unlinked_stash', {});
  assert.ok((await daemon.client.apps.environment('unlinked')).host, 'the backend runs');
  await writeFile(join(dir, 'NOTES.md'), 'A note the developer saved.');
  await new Promise((r) => setTimeout(r, 150));

  const mark = await authorityMark();
  const events = await daemon.collectEvents(async () => {
    await daemon.client.apps.remove('unlinked');
    await staysRemoved('unlinked', dir);
  });
  assert.deepEqual(appChanges(events, 'unlinked'), [
    { type: 'app.changed', id: 'unlinked', state: 'error', available: false, reason: 'removed' },
  ]);
  assert.deepEqual(await actsSince(mark), [
    { by: { kind: 'surface', id: daemon.surfaceId }, type: 'app.removed', app: 'unlinked' },
  ]);
  assert.equal((await refusal(daemon.client.apps.get('unlinked'))).status, 404);
  assert.equal(
    ((await appsJson()).unlinked as { dev?: unknown }).dev,
    undefined,
    'the link is forgotten',
  );

  const relinking = daemon.client.apps.dev(dir);
  const card = await devCard(daemon, dir);
  await daemon.client.asks.answer(card.id, { allow: true, option: 'yes' });
  const relinked = await relinking;
  assert.equal(relinked.state, 'enabled', 'a removed dev-link links again through the card');
  assert.equal(relinked.dev, true);
});

test('removing an installed app deletes its folder, drops its grants, detaches its connectors and leaves the rest as a leftover', async () => {
  const folderPath = await placeInstalled('doomed', {
    'app.json': JSON.stringify(stashManifest('doomed', 'Doomed')),
    'backend.js': STASH_BACKEND,
  });
  await until(
    async () =>
      (await daemon.client.apps.list()).find((r) => r.id === 'doomed' && r.state === 'found'),
    'the installed folder to be found',
  );
  await daemon.client.apps.enable('doomed');
  await chatApp(daemon, 'survivor');
  const stashed = await daemon.client.capabilities.call('doomed', 'doomed_stash', {});
  const asset = stashed.structured?.asset as string;
  const bytes = await daemon.client.assets.bytes(asset, new AbortController().signal);
  assert.equal(Buffer.from(bytes).toString('utf8'), 'left behind by doomed');
  const appData = join(daemon.dataRoot, 'app-data', 'doomed');
  assert.deepEqual(JSON.parse(await readFile(join(appData, 'store.json'), 'utf8')), { kept: 42 });
  await daemon.client.levels.set('doomed', 'auto');
  const folder = join(daemon.scratch, 'doomed-folder');
  await mkdir(folder, { recursive: true });
  await daemon.client.grants.add({
    principal: { kind: 'app', id: 'doomed' },
    right: 'fs.read',
    subject: folder,
    label: 'Doomed may read its folder',
  });
  await daemon.client.connectors.add({
    id: 'relay',
    name: 'Relay',
    transport: { kind: 'http', url: `${CLOSED_URL}/mcp` },
    enabled: true,
  });
  await daemon.client.connectors.attach('relay', 'doomed');
  await daemon.client.connectors.attach('relay', 'survivor');
  const token = await daemon.client.tokens.realm('doomed', 'guest-doomed');
  assert.equal((await daemon.raw('GET', '/apps/doomed', undefined, token)).status, 200);

  const mark = await authorityMark();
  const events = await daemon.collectEvents(async () => {
    await daemon.client.apps.remove('doomed');
  }, 1_500);
  assert.deepEqual(appChanges(events, 'doomed'), [
    { type: 'app.changed', id: 'doomed', state: 'error', available: false, reason: 'removed' },
  ]);
  assert.equal((await refusal(daemon.client.apps.get('doomed'))).status, 404);
  assert.equal((await refusal(daemon.client.apps.environment('doomed'))).status, 404);
  assert.ok(!(await daemon.client.apps.list()).some((r) => r.id === 'doomed'));
  assert.equal(existsSync(folderPath), false, "an installed app's folder is deleted");
  assert.equal(existsSync(`${folderPath}.deleting`), false);
  assert.equal(
    (await daemon.raw('GET', '/apps/doomed', undefined, token)).status,
    401,
    'the realm tokens of a removed app end',
  );

  const relay = (await daemon.client.connectors.list()).find((c) => c.config.id === 'relay');
  assert.ok(relay);
  assert.deepEqual(
    relay.bindings.map((b) => b.app),
    ['survivor'],
    'the removed app loses its connector, the other app keeps it',
  );
  assert.deepEqual(
    (await daemon.client.grants.list()).filter(
      (g) => g.principal.kind === 'app' && g.principal.id === 'doomed',
    ),
    [],
  );
  const acts = await actsSince(mark);
  assert.deepEqual(
    acts.find((a) => a.type === 'connector.detached'),
    { by: { kind: 'core' }, type: 'connector.detached', connector: 'relay', app: 'doomed' },
  );
  assert.equal(acts.filter((a) => a.type === 'grant.revoked').length, 1);
  assert.deepEqual(acts.at(-1), {
    by: { kind: 'surface', id: daemon.surfaceId },
    type: 'app.removed',
    app: 'doomed',
  });

  const leftovers = await daemon.client.apps.leftovers();
  assert.deepEqual(
    leftovers.find((l) => l.id === 'doomed'),
    { id: 'doomed', consent: true, appData: true, grants: 0, level: true },
  );
  const installed = await refusal(daemon.client.apps.removeLeftover('survivor'));
  assert.equal(installed.status, 403);
  assert.equal(installed.message, 'survivor is installed; remove the app first');

  const leftoverMark = await authorityMark();
  const cleared = await daemon.collectEvents(async () => {
    await daemon.client.apps.removeLeftover('doomed');
  });
  assert.deepEqual(appChanges(cleared, 'doomed'), [
    { type: 'app.changed', id: 'doomed', state: 'error', available: false, reason: 'removed' },
  ]);
  assert.ok(!(await daemon.client.apps.leftovers()).some((l) => l.id === 'doomed'));
  assert.equal((await daemon.client.levels.get()).apps.doomed, undefined);
  assert.equal(existsSync(appData), false, 'the app-data folder goes with the leftover');
  assert.equal('doomed' in (await appsJson()), false);
  const released = await refusal(daemon.client.assets.bytes(asset, new AbortController().signal));
  assert.equal(released.status, 404, 'the assets the app held are released');
  assert.deepEqual(await actsSince(leftoverMark), [
    { by: { kind: 'surface', id: daemon.surfaceId }, type: 'app.removed', app: 'doomed' },
  ]);

  const unknown = await refusal(daemon.client.apps.remove('nobody-here'));
  assert.equal(unknown.status, 404);
  assert.equal(unknown.message, 'no app "nobody-here"');
});

// ---- The environment --------------------------------------------------------------

test('an app environment answers its kind, what it enforces, its mounts and its running host', async () => {
  const dir = await writeApp(
    daemon,
    {
      id: 'mounted',
      name: 'Mounted',
      version: '1.0.0',
      description: 'An app whose mounts follow its grants.',
      environment: { kind: 'process' },
      agent: { name: 'Mounted', model: { kind: 'chat', tools: true } },
      tools: [
        {
          name: 'mounts',
          title: 'Mounts',
          description: 'Answers the mounts the backend was activated with.',
          input: { type: 'object', properties: {} },
          mutating: false,
          outbound: false,
        },
      ],
      capabilities: { tools: ['mounts'] },
      contributes: { main: { kind: 'chat', title: 'Mounted' } },
    },
    {
      'backend.js': `'use strict';
let ctx;
module.exports = {
  activate(context) { ctx = context; },
  tools: { mounts() { return { mounts: ctx.mounts }; } },
};
`,
    },
  );
  await linkApp(daemon, dir);
  const hello = await daemon.client.hello();
  const data = {
    handle: 'data',
    path: join(daemon.dataRoot, 'app-data', 'mounted'),
    mode: 'read-write',
  };
  const idle = await daemon.client.apps.environment('mounted');
  assert.deepEqual(idle, {
    kind: 'process',
    enforces: hello.environments[0]!.enforces,
    mounts: [data],
    network: [],
  });

  const first = await daemon.client.capabilities.call('mounted', 'mounted_mounts', {});
  assert.deepEqual(first.structured, { mounts: [data] });
  const running = await daemon.client.apps.environment('mounted');
  assert.ok(running.host, 'a started host is reported');
  assert.equal(typeof running.host.pid, 'number');
  assert.ok(Date.parse(running.host.since) <= Date.now());

  const folder = join(daemon.scratch, 'mounted-folder');
  await mkdir(folder, { recursive: true });
  await daemon.client.grants.add({
    principal: { kind: 'app', id: 'mounted' },
    right: 'fs.write',
    subject: folder,
    label: 'Mounted may write its folder',
  });
  const granted = {
    handle: `folder-${createHash('sha256').update(resolve(folder)).digest('hex').slice(0, 8)}`,
    path: folder,
    mode: 'read-write',
  };
  const restarted = await until(async () => {
    const env = await daemon.client.apps.environment('mounted');
    return env.host?.pid !== running.host!.pid ? env : null;
  }, 'the host with the old mounts to stop');
  assert.deepEqual(restarted.mounts, [data, granted]);
  const second = await daemon.client.capabilities.call('mounted', 'mounted_mounts', {});
  assert.deepEqual(second.structured, { mounts: [data, granted] });
  const fresh = await daemon.client.apps.environment('mounted');
  assert.ok(fresh.host && fresh.host.pid !== running.host.pid, 'a new host carries the new mount');

  await chatApp(daemon, 'backendless');
  const chat = await daemon.client.apps.environment('backendless');
  assert.deepEqual(chat, {
    kind: 'process',
    enforces: hello.environments[0]!.enforces,
    mounts: [
      {
        handle: 'data',
        path: join(daemon.dataRoot, 'app-data', 'backendless'),
        mode: 'read-write',
      },
    ],
    network: [],
  });
  const unknown = await refusal(daemon.client.apps.environment('nobody-here'));
  assert.equal(unknown.status, 404);
  assert.equal(unknown.message, 'no app "nobody-here"');
});

// ---- The package files an app serves --------------------------------------------------

test("an app's icon.svg, icon.png and files under assets are served, and nothing else of the package", async () => {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1"/></svg>';
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 1, 2, 3]);
  const webp = Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1');
  const dir = await writeApp(
    daemon,
    {
      id: 'pictured',
      name: 'Pictured',
      version: '1.0.0',
      description: 'An app with pictures.',
      icon: { light: 'icon.svg', dark: 'assets/dark/icon.svg' },
      agent: { name: 'Pictured', model: { kind: 'chat', tools: true }, prompt: ['prompt.md'] },
      contributes: { main: { kind: 'chat', title: 'Pictured' } },
    },
    {
      'icon.svg': svg,
      'assets/dark/icon.svg': svg.replace('<rect', '<circle'),
      'prompt.md': 'You are Pictured.',
      'secret.txt': 'not for the window',
      'views/hidden.js': 'export {};',
    },
  );
  await writeFile(join(dir, 'icon.png'), png);
  await writeFile(join(dir, 'assets', 'photo.webp'), webp);
  await linkApp(daemon, dir);

  const icon = await daemon.client.apps.file('pictured', 'icon.svg');
  assert.equal(icon.mediaType, 'image/svg+xml');
  assert.equal(Buffer.from(icon.bytes).toString('utf8'), svg);
  const dark = await daemon.client.apps.file('pictured', 'assets/dark/icon.svg');
  assert.equal(Buffer.from(dark.bytes).toString('utf8'), svg.replace('<rect', '<circle'));
  const raster = await daemon.client.apps.file('pictured', 'icon.png');
  assert.equal(raster.mediaType, 'image/png');
  assert.deepEqual(Buffer.from(raster.bytes), png);
  const photo = await daemon.client.apps.file('pictured', 'assets/photo.webp');
  assert.equal(photo.mediaType, 'image/webp');
  assert.deepEqual(Buffer.from(photo.bytes), webp);

  for (const name of [
    'app.json',
    'prompt.md',
    'secret.txt',
    'views/hidden.js',
    'assets',
    'icon.gif',
  ]) {
    const refused = await refusal(daemon.client.apps.file('pictured', name));
    assert.equal(refused.status, 404, name);
    assert.equal(refused.code, 'not-found', name);
    assert.equal(refused.message, 'no such file', name);
  }
  await chatApp(daemon, 'iconless');
  const noIcon = await refusal(daemon.client.apps.file('iconless', 'icon.svg'));
  assert.equal(noIcon.message, 'no such file');
  const unknown = await refusal(daemon.client.apps.file('nobody-here', 'icon.svg'));
  assert.equal(unknown.status, 404);
  assert.equal(unknown.message, 'no such app');
});

// ---- app.changed ----------------------------------------------------------------------

test('every step of an app emits one app.changed with its state', async () => {
  const dir = await writeApp(
    daemon,
    {
      id: 'cycle',
      name: 'Cycle',
      version: '1.0.0',
      description: 'An app taken through its states.',
      agent: { name: 'Cycle', model: { kind: 'chat', tools: true } },
      contributes: { main: { kind: 'chat', title: 'Cycle' } },
    },
    {},
  );
  const events = await daemon.collectEvents(async () => {
    await linkApp(daemon, dir);
    await daemon.client.apps.disable('cycle');
    await daemon.client.apps.enable('cycle');
    await daemon.client.apps.remove('cycle');
  });
  assert.deepEqual(appChanges(events, 'cycle'), [
    { type: 'app.changed', id: 'cycle', state: 'enabled', available: true },
    { type: 'app.changed', id: 'cycle', state: 'disabled', available: true },
    { type: 'app.changed', id: 'cycle', state: 'enabled', available: true },
    { type: 'app.changed', id: 'cycle', state: 'error', available: false, reason: 'removed' },
  ]);
});

// ---- Daemons of their own ------------------------------------------------------------

test('a daemon started without --dev refuses every link', async () => {
  const plain = await startDaemon({ dev: false });
  try {
    const dir = await writeApp(
      plain,
      {
        id: 'undeveloped',
        name: 'Undeveloped',
        version: '1.0.0',
        description: 'A link to a daemon that admits none.',
        contributes: { main: { kind: 'chat', title: 'Undeveloped' } },
      },
      {},
    );
    const linking = refusal(plain.client.apps.dev(dir));
    const answering = (async () => {
      const end = Date.now() + 15_000;
      while (Date.now() < end) {
        const card = (await plain.client.asks.list()).find((a) => a.kind === 'app.dev');
        if (card) {
          await plain.client.asks.answer(card.id, { allow: true, option: 'yes' });
          return;
        }
        await new Promise((r) => setTimeout(r, 100));
      }
    })();
    const refused = await linking;
    await answering;
    assert.equal(refused.status, 403);
    assert.equal(refused.code, 'refused');
    assert.equal(refused.message, 'the daemon was not started with --dev');
    assert.deepEqual(await plain.client.apps.list(), []);
  } finally {
    await plain.stop();
  }
});

test('a turn whose prompt file went missing ends in an error and the daemon stays up', async () => {
  const own = await startWithModel();
  try {
    await chatApp(own.daemon, 'forgetful');
    await rm(join(own.daemon.scratch, 'apps', 'forgetful', 'prompt.md'));
    own.model.queue({ text: 'Unreachable.' });
    const session = await own.daemon.client.sessions.create({
      app: 'forgetful',
      message: { parts: [{ kind: 'text', text: 'Hello?' }] },
    });
    const exited = async (cause: unknown) => {
      const end = Date.now() + 5_000;
      while (own.daemon.process.exitCode === null && Date.now() < end) {
        await new Promise((r) => setTimeout(r, 100));
      }
      if (own.daemon.process.exitCode === null) return cause;
      return new Error(
        `the daemon exited with code ${own.daemon.process.exitCode}:\n${own.daemon.output.join('').slice(-1500)}`,
      );
    };
    const entries = await until(
      async () => {
        const es = await own.daemon.client.sessions
          .entries(session.id)
          .catch(async (e: unknown) => {
            throw await exited(e);
          });
        return es.some((e) => e.type === 'turn.finished') ? es : null;
      },
      'the turn to finish',
      20_000,
    );
    const finished = ofType(entries, 'turn.finished')[0]!;
    assert.ok(
      finished.stopReason === 'error' || finished.stopReason === 'refused',
      `the turn ends in an error, not ${finished.stopReason}`,
    );
    assert.equal((await own.daemon.client.hello()).api, PLATFORM_API);
  } finally {
    await own.daemon.stop();
  }
});
