/**
 * An app installs any model this computer's Server runs, against the
 * Server's release build on a root of its own that holds the cache's chat
 * model, with the platform's build beside it: the Server is listed ready;
 * a search of its Discover and one repository's files answer in the
 * Server's terms, through a backend, a view's own routes and the Server's
 * contract plane alike; an install of a Hugging Face file shows one card
 * that names the model and the size the Server's plan states, at Full
 * access too, answers null when the person declines and leaves no plan,
 * and answers the model's card when the person allows it, whose download
 * the event stream and the backend follow to `ready` under a plan of the
 * app's slot, and which the app's next install of it answers again with no
 * card; a model that is there, a file of another kind than the app names,
 * a file the Server does not run and one the repository does not publish
 * are refused in words; and a catalogue row the Server lacks shows the
 * same card through a view's install route.
 *
 * Every case that searches, lists a repository or installs a Hugging Face
 * file reads Hugging Face, so this file needs the network. The allowed
 * install copies the cached Qwen3 0.6B file where its checksum still
 * matches the repository's, and downloads its 640 MB where it does not.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { startDaemon, type Daemon } from '../../lib/daemon.ts';
import { PAGE_SURFACE, answerAsk, linkApp, writeApp } from '../../lib/fixtures.ts';
import { until } from '../../lib/extensions.ts';
import { Recorder, refused } from '../../lib/sessions.ts';
import { hostView, type HostedView } from '../../lib/workspace.ts';
import { startServer, type Cache, type Server } from '../../lib/server.ts';
import type {
  HubCandidate,
  HubInstall,
  HubListing,
  HubRepository,
  ModelDownload,
  PlatformEvent,
} from '../../../packages/contract/src/index.ts';

const REPO = 'Qwen/Qwen3-0.6B-GGUF';
const FILE = 'Qwen3-0.6B-Q8_0.gguf';
/** The cached chat model's file, as a Hugging Face file of this Server. */
const HUB: HubInstall = { server: 'hearthd', kind: 'chat', repo: REPO, file: FILE };
/** A curated row the cache never downloads. */
const ABSENT = 'hearthscale/qwen3-4b';
const HERE = 'This device';
/** Every field of a repository Discover lists. */
const REPOSITORY_FIELDS = [
  'architecture',
  'author',
  'baseModel',
  'contextLength',
  'downloads',
  'formats',
  'gated',
  'identity',
  'likes',
  'params',
  'pipeline',
  'reasoning',
  'repo',
  'tasks',
  'tools',
  'updatedAt',
  'vision',
];

let daemon: Daemon;
let server: Server;
let cache: Cache;
let view: HostedView;
/** The listing's candidate for `FILE`, read once Discover answered it. */
let candidate: HubCandidate;

const tool = (name: string) => ({
  name,
  title: name,
  description: `The ${name} of the app.`,
  input: {
    type: 'object',
    properties: { server: { type: 'string' }, search: {}, repo: { type: 'string' }, target: {} },
  },
  mutating: false,
  outbound: false,
});

/** A backend that reads the Servers, their Discover and installs as its
 *  input asks, and keeps every download it hears. */
const BACKEND = `'use strict';
let ctx;
const heard = [];
const attempt = async (fn) => {
  try {
    return { ok: (await fn()) ?? null };
  } catch (e) {
    return { error: e.message };
  }
};
module.exports = {
  activate(context) {
    ctx = context;
    ctx.models.on('download', (download) => heard.push(download));
  },
  tools: {
    servers: () => attempt(() => ctx.models.servers()),
    discover: (input) => attempt(() => ctx.models.discover(input.server, input.search)),
    repository: (input) => attempt(() => ctx.models.repository(input.server, input.repo)),
    install: (input) => attempt(() => ctx.models.install(input.target)),
    heard: () => ({ ok: heard }),
  },
};
`;

type Outcome = { ok?: unknown; error?: string };

async function unpressed(name: string, input: Record<string, unknown>): Promise<Outcome> {
  return (await daemon.client.capabilities.call('installer', `installer_${name}`, input))
    .structured as Outcome;
}

async function pressed(name: string, input: Record<string, unknown>): Promise<Outcome> {
  return (await daemon.client.views.call(view.instance, name, input, { label: name }))
    .structured as Outcome;
}

/** The plans the Server holds for the app. */
const plansOfApp = async () =>
  (await server.plans()).filter((p) => p.owner.kind === 'app' && p.owner.app === 'installer');

const isInstallCard = (ask: { kind: string }) => ask.kind === 'model.install';

before(async () => {
  // The platform's start checks that nothing holds the Server's port, so
  // it starts first and reaches the Server once that answers.
  daemon = await startDaemon();
  ({ server, cache } = await startServer({ models: ['chat'] }));
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'installer',
        name: 'Installer',
        version: '1.0.0',
        description: 'An app that offers models from Hugging Face.',
        environment: { kind: 'process' },
        uses: ['models'],
        agent: { name: 'Installer', model: { kind: 'chat' } },
        surfaces: [PAGE_SURFACE],
        tools: ['servers', 'discover', 'repository', 'install', 'heard'].map(tool),
      },
      { 'backend.js': BACKEND, 'views/page.js': 'export {};\n' },
    ),
  );
  // Full access, the level of the app's agent, where a model's install
  // still shows its card.
  await daemon.client.levels.set('installer', 'skip');
  view = await hostView(daemon, 'installer');
  await until(
    'this computer’s Server to serve the platform',
    async () => {
      const cards = (await daemon.client.models.list()).cards;
      return cards.some((c) => c.id === `hearthd/${ABSENT}`);
    },
    180_000,
  );
});

after(async () => {
  await daemon?.stop();
  await server?.stop();
});

test('this computer’s Server is listed ready, with no words', async () => {
  assert.deepEqual(await unpressed('servers', {}), {
    ok: [{ id: 'hearthd', name: HERE, here: true, status: 'ready' }],
  });
});

test('a search of the Server’s Discover and one repository’s files answer in the Server’s terms, through a backend, a view and the contract plane', async () => {
  const words = 'Qwen3-0.6B-GGUF';
  const searched = await pressed('discover', {
    server: 'hearthd',
    search: { task: 'text', search: words },
  });
  const rows = searched.ok as HubRepository[];
  assert.ok(Array.isArray(rows), JSON.stringify(searched).slice(0, 500));
  assert.ok(rows.length <= 30);
  const row = rows.find((r) => r.repo === REPO);
  assert.ok(row, `the search finds ${REPO}`);
  assert.deepEqual(Object.keys(row).sort(), REPOSITORY_FIELDS, 'every field the Server lists');
  assert.equal(row.author, 'Qwen');
  assert.ok(row.formats.includes('gguf'));

  const viewed = await view.client.models.discover('hearthd', { task: 'text', search: words });
  assert.ok(
    viewed.some((r) => r.repo === REPO),
    'a view’s search finds it too',
  );
  // Loopback serves both planes, so this reads the contract plane's route,
  // the one a paired platform reaches over iroh, without proving a peer's
  // reach: the route answers, and with no token it still finds a public
  // repository.
  const direct = await server.get<HubRepository[]>(
    `/control/discover?task=text&q=${encodeURIComponent(words)}`,
  );
  assert.ok(
    direct.some((r) => r.repo === REPO),
    'the contract plane’s search answers with the public repository',
  );
  assert.equal(
    (await server.raw('GET', `/control/discover?q=${encodeURIComponent(words)}`)).status,
    400,
    'a search names its task',
  );

  const listed = await pressed('repository', { server: 'hearthd', repo: REPO });
  const listing = listed.ok as HubListing;
  assert.equal(listing.repo, REPO, JSON.stringify(listed).slice(0, 500));
  assert.equal(listing.model.repo, REPO);
  assert.ok(listing.files >= listing.candidates.length);
  const found = listing.candidates.find((c) => c.path === FILE);
  assert.ok(found, `${REPO} lists ${FILE}`);
  candidate = found;
  assert.equal(candidate.engine, 'llama.cpp');
  assert.equal(candidate.format, 'gguf');
  assert.equal(candidate.verifiable, true);
  assert.equal(candidate.reason, undefined);
  assert.deepEqual(candidate.requires, []);
  assert.match(candidate.id, /^Qwen\/qwen3-0\.6b-gguf-[0-9a-f]{12}$/);
  assert.deepEqual(
    (await view.client.models.repository('hearthd', REPO)).candidates.map((c) => c.id),
    listing.candidates.map((c) => c.id),
    'a view lists the same files',
  );
});

test('an install of a Hugging Face file shows one card at Full access too, with the model and the size the Server plans, refuses a second of the same target while it waits, and a decline answers null and leaves no plan', async () => {
  assert.ok(candidate, 'the listing ran');
  const asking = pressed('install', { target: HUB });
  const ask = await until(
    'the install card to open',
    async () => (await daemon.client.asks.list()).find(isInstallCard),
    120_000,
  );
  assert.deepEqual(await pressed('install', { target: HUB }), {
    error: 'installer already waits for an answer to an install of this model',
  });
  assert.equal((await daemon.client.asks.list()).filter(isInstallCard).length, 1, 'one card');
  await daemon.client.asks.answer(ask.id, { allow: false });
  assert.deepEqual(await asking, { ok: null });
  assert.equal(typeof ask.facts.model, 'string');
  assert.notEqual(ask.facts.model, '');
  assert.equal(ask.facts.sizeBytes, candidate.sizeBytes);
  assert.equal(ask.facts.server, undefined, 'this computer’s own Server is not named');
  assert.deepEqual(await plansOfApp(), [], 'the declined plan is gone');
  assert.equal(existsSync(join(server.data, 'models', ...candidate.id.split('/'))), false);
  assert.deepEqual(await daemon.client.asks.list(), []);
});

test('an install the person allows answers the model’s card, whose download the event stream and the backend follow to ready under a plan of the app’s slot', async () => {
  assert.ok(candidate, 'the listing ran');
  const card = `hearthd/${candidate.id}`;
  const recorder = await Recorder.open(daemon);
  try {
    const asking = pressed('install', { target: HUB });
    await answerAsk(daemon, isInstallCard, { allow: true, option: 'install' }, 120_000);
    assert.deepEqual(await asking, { ok: card });

    const ended = (await recorder.waitFor(
      (e) =>
        e.type === 'model.download' &&
        e.download.card === card &&
        e.download.state !== 'downloading',
      0,
      600_000,
    )) as Extract<PlatformEvent, { type: 'model.download' }>;
    assert.deepEqual(ended.download, { card, state: 'ready' });
    const running = recorder.events.filter(
      (e): e is Extract<PlatformEvent, { type: 'model.download' }> =>
        e.type === 'model.download' &&
        e.download.card === card &&
        e.download.state === 'downloading',
    );
    assert.ok(running.length > 0, 'the download showed while it ran');

    const ready = (await daemon.client.models.list()).cards.find((c) => c.id === card);
    assert.ok(ready, 'the model is a card of the Server');
    assert.equal(ready.kind, 'chat');
    assert.equal(ready.state, 'ready');
    assert.deepEqual(
      (await plansOfApp()).map((p) => [p.owner, p.state, p.model.id]),
      [[{ kind: 'app', app: 'installer', slot: 'chat' }, 'ready', candidate.id]],
    );

    const heard = (await unpressed('heard', {})).ok as ModelDownload[];
    const mine = heard.filter((d) => d.card === card);
    assert.deepEqual(mine.at(-1), { card, state: 'ready' }, 'the backend heard the end');
    assert.ok(mine.slice(0, -1).every((d) => d.state === 'downloading'));

    assert.deepEqual(
      await pressed('install', { target: HUB }),
      { ok: card },
      'the plan the app holds answers its card again',
    );
    assert.deepEqual(await daemon.client.asks.list(), [], 'and opens no card');
  } finally {
    await recorder.close();
  }
});

test('a model that is there, a file of another kind than the app names, a file the Server does not run and a file the repository does not publish are refused in words, with no card', async () => {
  const chat = (await daemon.client.models.list()).cards.find(
    (c) => c.id === `hearthd/${cache.models.chat}`,
  );
  assert.ok(chat, 'the cached chat model is a card');
  assert.deepEqual(await pressed('install', { target: chat.id }), {
    error: `${chat.label} is already on ${HERE}`,
  });
  const misfit = await pressed('install', { target: { ...HUB, kind: 'image' } });
  assert.match(misfit.error ?? '', /answers as chat, not image$/, JSON.stringify(misfit));
  assert.deepEqual(
    (await plansOfApp()).map((p) => p.owner),
    [{ kind: 'app', app: 'installer', slot: 'chat' }],
    'the misfit’s plan is gone',
  );
  assert.deepEqual(await pressed('install', { target: { ...HUB, file: 'README.md' } }), {
    error: `${HERE} refused: no engine runs a .md file`,
  });
  assert.deepEqual(await pressed('install', { target: { ...HUB, file: 'nope.gguf' } }), {
    error: `${HERE} refused: ${REPO} publishes no file named nope.gguf`,
  });
  assert.deepEqual(await daemon.client.asks.list(), []);
});

test('a catalogue row the Server lacks shows the same card through a view’s install route, and a decline answers null and leaves no plan', async () => {
  const row = await server.row(ABSENT);
  assert.equal(row.state, 'absent');
  const asking = view.client.apps.installModel('installer', `hearthd/${ABSENT}`);
  const ask = await answerAsk(daemon, isInstallCard, { allow: false });
  assert.deepEqual(await asking, { card: null });
  assert.equal(ask.facts.model, row.label);
  assert.equal(ask.facts.sizeBytes, row.sizeBytes);
  assert.equal(ask.facts.server, undefined);
  assert.deepEqual(await plansOfApp().then((plans) => plans.map((p) => p.model.id)), [
    candidate?.id,
  ]);
  await refused(
    view.client.apps.installModel('installer', `hearthd/${cache.models.chat}`),
    403,
    'refused',
    /is already on This device$/,
  );
});
