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
 * app's slot, which then becomes the app's model of its kind, and which
 * the app's next install of it answers again with no card; a model that
 * is there, a file of another kind than the app names, a file the Server
 * does not run and one the repository does not publish are refused in
 * words; the window's own install asks nothing, answers the card of a
 * model that is there and of the plan the app holds, makes a ready model
 * the app's model at once where the app has none and replaces no choice,
 * and refuses a file of another kind; a catalogue row the
 * Server lacks shows the same card through a view's install route; and a
 * download the Server makes over the network shows its progress while it
 * runs, in order and within the file's size, before its end. Every
 * download ends once, as `ready`, and nothing of it follows the end.
 *
 * Every case that searches, lists a repository or installs a Hugging Face
 * file reads Hugging Face, so this file needs the network. The allowed
 * install copies the cached Qwen3 0.6B file where its checksum still
 * matches the repository's, and downloads its 640 MB where it does not; a
 * copy may end before any of its progress shows. The download over the
 * network fetches a quantisation of the same model the cache never holds,
 * about 215 MB, on every run.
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
/** A Hugging Face file the cache never holds, which the Server downloads
 *  over the network. */
const FETCHED = { repo: 'unsloth/Qwen3-0.6B-GGUF', file: 'Qwen3-0.6B-UD-IQ1_S.gguf' };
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
  'picks',
  'pipeline',
  'reasoning',
  'repo',
  'speech',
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

type DownloadEvent = Extract<PlatformEvent, { type: 'model.download' }>;

/** The download events of one card after `mark` until its end, checked as
 *  every run allows: the download ends once, as `ready`; each event before
 *  the end is `downloading`, with no fewer bytes than the one before it
 *  and never more than the `total` the file holds; and no event of the
 *  card follows the end. Answers the events before the end. */
async function followed(
  recorder: Recorder,
  card: string,
  mark: number,
  total: number,
): Promise<DownloadEvent[]> {
  const ofCard = (e: PlatformEvent): e is DownloadEvent =>
    e.type === 'model.download' && e.download.card === card;
  await recorder.waitFor((e) => ofCard(e) && e.download.state !== 'downloading', mark, 600_000);
  await new Promise((r) => setTimeout(r, 1000));
  const seen = recorder.events.slice(mark, await recorder.sync()).filter(ofCard);
  const end = seen.findIndex((e) => e.download.state !== 'downloading');
  assert.deepEqual(seen[end]!.download, { card, state: 'ready' }, 'the download ends ready');
  assert.equal(seen.length, end + 1, 'no event of the card follows its end');
  let received = 0;
  for (const event of seen.slice(0, end)) {
    assert.equal(event.download.state, 'downloading');
    const progress = event.download.progress;
    if (!progress) continue;
    assert.equal(progress.totalBytes, total, 'the progress counts the file’s size');
    assert.ok(
      progress.receivedBytes >= received && progress.receivedBytes <= total,
      `the bytes grow within the file: ${received} then ${progress.receivedBytes} of ${total}`,
    );
    received = progress.receivedBytes;
  }
  return seen.slice(0, end);
}

/** What the app's backend heard of one card's download: its progress in
 *  order, then its end. */
async function heardOf(card: string): Promise<ModelDownload[]> {
  const heard = (await unpressed('heard', {})).ok as ModelDownload[];
  const mine = heard.filter((d) => d.card === card);
  assert.deepEqual(mine.at(-1), { card, state: 'ready' }, 'the backend heard the end');
  assert.ok(
    mine.slice(0, -1).every((d) => d.state === 'downloading'),
    'and only progress before it',
  );
  return mine;
}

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

test('an install the person allows answers the model’s card, whose download the event stream and the backend follow to ready under a plan of the app’s slot, and which then becomes the app’s model of its kind', async () => {
  assert.ok(candidate, 'the listing ran');
  const card = `hearthd/${candidate.id}`;
  assert.equal(
    (await daemon.client.models.list()).apps.installer,
    undefined,
    'the app has no model of its own',
  );
  const recorder = await Recorder.open(daemon);
  try {
    const mark = recorder.events.length;
    const asking = pressed('install', { target: HUB });
    await answerAsk(daemon, isInstallCard, { allow: true, option: 'install' }, 120_000);
    assert.deepEqual(await asking, { ok: card });
    await followed(recorder, card, mark, candidate.sizeBytes);

    assert.deepEqual(
      await recorder.waitFor((e) => e.type === 'model.chosen' && e.app === 'installer', mark),
      {
        type: 'model.chosen',
        app: 'installer',
        kind: 'chat',
        chosen: { card, source: 'app' },
      },
      'the ready model becomes the app’s chat model',
    );
    assert.deepEqual((await daemon.client.models.list()).apps.installer, { chat: card });

    const ready = (await daemon.client.models.list()).cards.find((c) => c.id === card);
    assert.ok(ready, 'the model is a card of the Server');
    assert.equal(ready.kind, 'chat');
    assert.equal(ready.state, 'ready');
    assert.deepEqual(
      (await plansOfApp()).map((p) => [p.owner, p.state, p.model.id]),
      [[{ kind: 'app', app: 'installer', slot: 'chat' }, 'ready', candidate.id]],
    );

    await heardOf(card);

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

test('the window’s own install, the press of an introduction card, opens no card: a model that is there and the plan the app holds answer their card, a ready model becomes the app’s model of its kind at once where the app has none, no later one replaces it, and a file of another kind is refused in words', async () => {
  assert.ok(candidate, 'the listing ran');
  const card = `hearthd/${candidate.id}`;
  const chat = `hearthd/${cache.models.chat}`;
  await daemon.client.models.setAppCard('installer', 'chat', null);
  const recorder = await Recorder.open(daemon);
  try {
    const mark = recorder.events.length;
    assert.deepEqual(
      await daemon.client.apps.installModel('installer', chat),
      { card: chat },
      'a model that is there answers its card',
    );
    assert.deepEqual(
      (await daemon.client.models.list()).apps.installer,
      { chat },
      'and becomes the app’s model at once',
    );
    assert.deepEqual(
      await recorder.waitFor((e) => e.type === 'model.chosen' && e.app === 'installer', mark),
      {
        type: 'model.chosen',
        app: 'installer',
        kind: 'chat',
        chosen: { card: chat, source: 'app' },
      },
    );
  } finally {
    await recorder.close();
  }
  assert.deepEqual(await daemon.client.apps.installModel('installer', HUB), { card });
  assert.deepEqual(
    (await daemon.client.models.list()).apps.installer,
    { chat },
    'a later model replaces no choice',
  );
  await refused(
    daemon.client.apps.installModel('installer', { ...HUB, kind: 'image' }),
    403,
    'refused',
    /answers as chat, not image$/,
  );
  assert.deepEqual(
    (await plansOfApp()).map((p) => p.owner),
    [{ kind: 'app', app: 'installer', slot: 'chat' }],
    'no plan is left beside the app’s own',
  );
  assert.deepEqual(await daemon.client.asks.list(), [], 'no card opened');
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

test('a download the Server makes over the network shows its progress while it runs, in order and within the file’s size, then its end once', async () => {
  const listed = (await pressed('repository', { server: 'hearthd', repo: FETCHED.repo }))
    .ok as HubListing;
  const fetched = listed.candidates.find((c) => c.path === FETCHED.file);
  assert.ok(
    fetched,
    `${FETCHED.repo} lists ${FETCHED.file}: ${JSON.stringify(listed).slice(0, 300)}`,
  );
  const card = `hearthd/${fetched.id}`;
  const recorder = await Recorder.open(daemon);
  try {
    const mark = recorder.events.length;
    const asking = pressed('install', {
      target: { server: 'hearthd', kind: 'chat', ...FETCHED } satisfies HubInstall,
    });
    await answerAsk(daemon, isInstallCard, { allow: true, option: 'install' }, 120_000);
    assert.deepEqual(await asking, { ok: card });
    const running = await followed(recorder, card, mark, fetched.sizeBytes);
    assert.ok(
      running.some((e) => (e.download.progress?.receivedBytes ?? 0) > 0),
      'the event stream showed the bytes as they arrived',
    );
    assert.ok(
      running.some(
        (e) => e.download.progress && e.download.progress.receivedBytes < fetched.sizeBytes,
      ),
      'and showed them before the last arrived',
    );
    const ready = (await daemon.client.models.list()).cards.find((c) => c.id === card);
    assert.equal(ready?.state, 'ready', 'the model is a ready card of the Server');
  } finally {
    await recorder.close();
  }
});
