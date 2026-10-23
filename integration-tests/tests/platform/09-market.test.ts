/**
 * The Marketplace client against a catalogue served on loopback, with
 * packages built by the CLI's own `pack`: the listing before and after a
 * fetch, the conditional GET with its ETag and a catalogue that fails or
 * is down, an install with recommends (an app, a connector with a bundled
 * server, a connector with a remote server already installed), the install
 * forked by the kind the listing names and the package confirms,
 * `enable: false` landing on the enable card, the `market.install` events,
 * the installed app running a turn, every refusal of an artifact that does
 * not match its listing, an update the next fetch installs, one that asks
 * for more access, and the listing in hand after a restart with the
 * catalogue down.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startDaemon, startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import { MANIFEST_API, chatApp, withPage } from '../../lib/fixtures.ts';
import {
  ECHO_SERVER,
  ECHO_TOOLS,
  HttpMcpServer,
  connectorApp,
  writeConnectorFolder,
} from '../../lib/mcp.ts';
import { CatalogueServer, pack, packageEntry, type Packed } from '../../lib/market.ts';
import { dataFile, localLog, runSession, until } from '../../lib/extensions.ts';
import { refused } from '../../lib/sessions.ts';
import { hostView, isRefusal } from '../../lib/workspace.ts';
import { requireFrom } from '../../lib/repo.ts';
import { authoritySince } from '../../lib/attach.ts';
import type {
  AuthorityEntry,
  MarketEntry,
  MarketListing,
  MarketThemeEntry,
  PlatformEvent,
} from '../../../packages/contract/src/index.ts';

const { zipSync } = requireFrom('apps/desktop')('fflate') as {
  zipSync(files: Record<string, Uint8Array>): Uint8Array;
};

let daemon: Daemon;
let model: ScriptedModel;
let catalogue: CatalogueServer;
let web: HttpMcpServer;
const packed = new Map<string, Packed>();
const entries = new Map<string, MarketEntry>();

const text = (value: string) => new TextEncoder().encode(value);
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

function chatManifest(
  id: string,
  name: string,
  version: string,
  extra: Record<string, unknown> = {},
) {
  return {
    api: MANIFEST_API,
    id,
    name,
    version,
    description: `${name}, from the Marketplace.`,
    agent: {
      name: `${name} agent`,
      model: { kind: 'chat', tools: true },
      prompt: ['prompt/main.md'],
    },
    ...extra,
  };
}

/** Writes a package folder under `<scratch>/pkgs/<group>` and packs it. */
async function packApp(group: string, manifest: ReturnType<typeof chatManifest>): Promise<Packed> {
  const dir = join(daemon.scratch, 'pkgs', group, manifest.id);
  await mkdir(join(dir, 'prompt'), { recursive: true });
  await writeFile(join(dir, 'app.json'), JSON.stringify(manifest, null, 2));
  await writeFile(join(dir, 'prompt', 'main.md'), `You are the agent of ${manifest.name}.`);
  return pack(dir);
}

function serve(name: string, bytes: Uint8Array, delayMs?: number): string {
  catalogue.artifacts.set(name, { bytes, ...(delayMs && { delayMs }) });
  return catalogue.artifactUrl(name);
}

/** A listing for a packed chat app, served under its zip's name: an app
 *  with an agent and no surface is a headless app. */
function listApp(
  manifest: ReturnType<typeof chatManifest>,
  zip: Packed,
  extra: Parameters<typeof packageEntry>[3] = {},
): MarketEntry {
  const entry = packageEntry(
    manifest,
    zip,
    serve(`${manifest.id}-${manifest.version}.zip`, zip.bytes),
    { kind: 'headless', ...extra },
  );
  entries.set(entry.id, entry);
  return entry;
}

function themeEntry(id: string): MarketThemeEntry {
  const base = packageEntry(
    { id, name: 'A theme', version: '1.0.0', description: 'Soft corners.' },
    packed.get('writer')!,
    catalogue.artifactUrl(`${id}.zip`),
  );
  const {
    kind: _kind,
    api: _api,
    categories: _categories,
    facts: _facts,
    titles: _titles,
    capabilities: _caps,
    ...rest
  } = base;
  return {
    ...rest,
    kind: 'theme',
    theme: { shape: true, light: false, dark: false, icons: false, font: false },
  };
}

async function listing(): Promise<MarketListing> {
  return daemon.client.market.list();
}

function installs(events: PlatformEvent[], id: string): { phase: string; error?: string }[] {
  return events.flatMap((e) =>
    e.type === 'market.install' && e.id === id
      ? [{ phase: e.phase, ...(e.error !== undefined && { error: e.error }) }]
      : [],
  );
}

async function authority(type: string): Promise<AuthorityEntry[]> {
  return (await authoritySince(daemon, 0)).filter((e) => e.type === type);
}

async function appIds(): Promise<string[]> {
  return (await daemon.client.apps.list()).map((a) => a.id);
}

async function staging(): Promise<string[]> {
  return readdir(join(daemon.dataRoot, 'market-staging')).catch(() => []);
}

before(async () => {
  catalogue = await new CatalogueServer().start();
  web = await new HttpMcpServer([
    {
      name: 'lookup',
      description: 'Looks a word up on the web server.',
      inputSchema: { type: 'object', properties: { word: { type: 'string' } }, required: ['word'] },
      readOnly: true,
      run: (args) => `web says ${String(args.word)}`,
    },
  ]).start();
  ({ daemon, model } = await startWithModel({ env: { HEARTHSCALE_MARKET_URL: catalogue.url } }));

  const writer = chatManifest('writer', 'Writer', '1.0.0', {
    recommends: ['helper', 'echo', 'web', 'extra-app'],
  });
  packed.set('writer', await packApp('main', writer));
  listApp(writer, packed.get('writer')!);
  for (const [id, name] of [
    ['helper', 'Helper'],
    ['extra-app', 'Extra app'],
    ['paused', 'Paused app'],
    ['slow', 'Slow app'],
  ] as const) {
    const manifest = chatManifest(id, name, '1.0.0');
    packed.set(id, await packApp('main', manifest));
    const zip = packed.get(id)!;
    const entry = packageEntry(
      manifest,
      zip,
      serve(`${id}-1.0.0.zip`, zip.bytes, id === 'slow' ? 3_000 : undefined),
      { kind: 'headless' },
    );
    entries.set(id, entry);
  }
  const notes = chatManifest('notes', 'Notes', '1.0.0');
  packed.set('notes', await packApp('v1', notes));
  listApp(notes, packed.get('notes')!);

  const echoFields = {
    id: 'echo',
    name: 'Echo server',
    description: 'An echo server from the Marketplace.',
    version: '1.0.0',
    entry: 'server.mjs',
  };
  const echoDir = await writeConnectorFolder(
    join(daemon.scratch, 'pkgs', 'connectors', 'echo'),
    connectorApp(echoFields),
  );
  packed.set('echo', await pack(echoDir));
  const echo = packageEntry(
    echoFields,
    packed.get('echo')!,
    serve('echo-1.0.0.zip', packed.get('echo')!.bytes),
    { kind: 'connector' },
  );
  entries.set('echo', echo);
  entries.set('echo-renamed', { ...echo, id: 'echo-renamed' });
  entries.set('echo-network', { ...echo, facts: [...echo.facts, 'network:api.example.com'] });
  for (const version of ['1.0.0', '1.1.0']) {
    const fields = { id: 'web', name: 'Web tools', description: 'Web tools.', version };
    const dir = join(daemon.scratch, 'pkgs', `web-${version}`, 'web');
    await mkdir(dir, { recursive: true });
    await writeFile(
      join(dir, 'app.json'),
      JSON.stringify({ api: MANIFEST_API, ...fields, mcp: [{ url: web.url }] }, null, 2),
    );
    const zip = await pack(dir);
    packed.set(`web-${version}`, zip);
    entries.set(
      `web-${version}`,
      packageEntry(fields, zip, serve(`web-${version}.zip`, zip.bytes), { kind: 'connector' }),
    );
  }
  entries.set('web', entries.get('web-1.0.0')!);

  const w = packed.get('writer')!;
  const base = entries.get('writer') as ReturnType<typeof packageEntry>;
  const variant = (id: string, extra: Partial<ReturnType<typeof packageEntry>>) =>
    entries.set(id, { ...base, id, name: `Variant ${id}`, ...extra });
  variant('bad-hash', { sha256: 'f'.repeat(64) });
  variant('bad-size-small', { bytes: w.size - 10 });
  variant('bad-size-big', { bytes: w.size + 10 });
  const junk = new Uint8Array(512).map((_, i) => (i * 7) % 251);
  const junkPacked: Packed = { ...w, bytes: junk, size: junk.byteLength, sha256: sha256(junk) };
  variant('bad-zip', {
    url: serve('bad-zip.zip', junk),
    sha256: junkPacked.sha256,
    bytes: junkPacked.size,
  });
  variant('impostor', {});
  entries.set('bad-facts', {
    ...base,
    facts: base.facts.filter((f) => f !== 'model:chat:tools'),
  });
  variant('future', { api: MANIFEST_API + 1 });
  variant('past', { api: 2 });
  variant('far-away', { url: 'http://example.com/far-away.zip' });
  variant('missing', { url: catalogue.artifactUrl('missing.zip') });
  const escape = zipSync({
    'app.json': text(JSON.stringify(chatManifest('escape', 'Escape', '1.0.0'))),
    'prompt/main.md': text('Escape.'),
    '../escape.txt': text('outside'),
  });
  variant('escape', {
    url: serve('escape.zip', escape),
    sha256: sha256(escape),
    bytes: escape.byteLength,
  });
  entries.set('writer-as-app', {
    ...base,
    id: 'writer',
    kind: 'app',
    url: serve('writer-1.0.0.zip', w.bytes),
  });
  entries.set('a-theme', themeEntry('a-theme'));
  entries.set('devlinked', { ...base, id: 'devlinked', name: 'Dev linked' });

  catalogue.list(
    [
      'writer',
      'helper',
      'extra-app',
      'paused',
      'slow',
      'notes',
      'echo',
      'echo-renamed',
      'web',
      'bad-hash',
      'bad-size-small',
      'bad-size-big',
      'bad-zip',
      'impostor',
      'future',
      'past',
      'far-away',
      'missing',
      'escape',
      'a-theme',
      'devlinked',
    ].map((id) => entries.get(id)!),
  );
});

after(async () => {
  await daemon?.stop();
  await catalogue?.close();
  await web?.close();
});

test('a daemon that never fetched holds no entries', async () => {
  assert.deepEqual(await listing(), { entries: [], fetchedAt: null, installed: [] });
  assert.equal(existsSync(join(daemon.dataRoot, 'market.json')), false);
  assert.deepEqual(
    catalogue.requests,
    [],
    'nothing is fetched while nothing came from the catalogue',
  );
});

test('pack prints the tag and the consent facts the listing publishes', async () => {
  const writer = packed.get('writer')!;
  assert.equal(writer.tag, '1.0.0');
  assert.deepEqual(writer.facts, [
    'model:chat:tools',
    'recommends:echo',
    'recommends:extra-app',
    'recommends:helper',
    'recommends:web',
  ]);
  assert.match(writer.zip, /writer-1\.0\.0\.zip$/);
  assert.equal(packed.get('echo')!.tag, '1.0.0');
  assert.deepEqual(packed.get('echo')!.facts, ['environment:process']);
  assert.deepEqual(packed.get('web-1.0.0')!.facts, [`mcp:${web.url}`]);
});

test('refresh fetches the catalogue into market.json, and the next one sends the ETag and gets 304', async () => {
  const first = await daemon.client.market.refresh();
  assert.equal(first.status, 200);
  assert.ok(!Number.isNaN(Date.parse(first.fetchedAt)));
  assert.deepEqual(catalogue.requests.at(-1), { ifNoneMatch: null, status: 200 });
  const listed = await listing();
  assert.deepEqual(listed.entries, catalogue.listed);
  assert.equal(listed.fetchedAt, first.fetchedAt);
  assert.deepEqual(listed.installed, []);
  assert.deepEqual(await dataFile(daemon, 'market.json'), {
    entries: catalogue.listed,
    etag: catalogue.etag,
    fetchedAt: first.fetchedAt,
    installed: [],
  });

  const second = await daemon.client.market.refresh();
  assert.equal(second.status, 304);
  assert.ok(Date.parse(second.fetchedAt) >= Date.parse(first.fetchedAt));
  assert.deepEqual(catalogue.requests.at(-1), { ifNoneMatch: catalogue.etag, status: 304 });
  assert.equal((await listing()).fetchedAt, second.fetchedAt);
  assert.deepEqual((await listing()).entries, catalogue.listed);

  const before = catalogue.etag;
  catalogue.list(catalogue.listed);
  const third = await daemon.client.market.refresh();
  assert.equal(third.status, 200, 'a new ETag answers the whole catalogue again');
  assert.deepEqual(catalogue.requests.at(-1), { ifNoneMatch: before, status: 200 });
  assert.equal((await dataFile<{ etag: string }>(daemon, 'market.json')).etag, catalogue.etag);
});

test('a catalogue that fails, answers no entries, or is down is refused and the entries in hand stay', async () => {
  const held = await listing();
  catalogue.failWith = 500;
  try {
    await refused(daemon.client.market.refresh(), 403, 'refused', 'the catalogue answered 500');
  } finally {
    catalogue.failWith = null;
  }
  catalogue.body = { items: [] };
  try {
    await refused(
      daemon.client.market.refresh(),
      403,
      'refused',
      'the catalogue carries no entries',
    );
  } finally {
    catalogue.body = undefined;
  }
  await catalogue.close();
  try {
    await refused(daemon.client.market.refresh(), 403, 'refused', 'fetch failed');
  } finally {
    await catalogue.start();
  }
  assert.deepEqual(await listing(), held);
});

test('a connector with a remote server installs from its package as a configuration', async () => {
  let events: PlatformEvent[] = [];
  events = await daemon.collectEvents(async () => {
    await daemon.client.market.install('web');
  });
  assert.deepEqual(
    installs(events, 'web').map((e) => e.phase),
    ['downloading', 'verifying', 'unpacking', 'installed'],
  );
  const info = await until('web connects', async () =>
    (await daemon.client.connectors.list()).find(
      (c) => c.config.id === 'web' && c.state === 'connected',
    ),
  );
  assert.deepEqual(info.config, {
    id: 'web',
    name: 'Web tools',
    transport: { kind: 'http', url: web.url },
    enabled: true,
  });
  assert.deepEqual(info.bindings, []);
  assert.equal(info.registryChanged, undefined);
  assert.ok(existsSync(join(daemon.dataRoot, 'connectors', 'web', 'app.json')));
  assert.deepEqual((await listing()).installed, ['web']);
});

test('an install with recommends installs the ticked ones beside it and attaches its connectors', async () => {
  const events = await daemon.collectEvents(async () => {
    await daemon.client.market.install('writer', ['helper', 'echo']);
  });
  const phases = ['downloading', 'verifying', 'unpacking', 'installed'].map((phase) => ({ phase }));
  assert.deepEqual(installs(events, 'writer'), phases);
  assert.deepEqual(installs(events, 'helper'), phases);
  assert.deepEqual(installs(events, 'echo'), phases);
  assert.deepEqual(installs(events, 'extra-app'), [], 'a recommendation left unticked stays out');

  const writer = await daemon.client.apps.get('writer');
  assert.equal(writer.state, 'enabled');
  assert.equal(writer.dev, false);
  assert.equal(writer.manifest.version, '1.0.0');
  assert.deepEqual(writer.facts, packed.get('writer')!.facts);
  assert.equal((await daemon.client.apps.get('helper')).state, 'enabled');
  assert.ok(!(await appIds()).includes('extra-app'));
  assert.ok(existsSync(join(daemon.dataRoot, 'apps', 'writer', 'app.json')));
  assert.ok(existsSync(join(daemon.dataRoot, 'apps', 'writer', 'prompt', 'main.md')));
  assert.deepEqual(await staging(), [], 'the install leaves nothing in staging');

  const connectors = await daemon.client.connectors.list();
  const echo = connectors.find((c) => c.config.id === 'echo')!;
  assert.deepEqual(echo.config, {
    id: 'echo',
    name: 'Echo server',
    transport: { kind: 'stdio', entry: 'server.mjs' },
    enabled: true,
  });
  assert.deepEqual(echo.bindings, [{ app: 'writer', connector: 'echo' }]);
  assert.deepEqual(
    connectors.find((c) => c.config.id === 'web')!.bindings,
    [{ app: 'writer', connector: 'web' }],
    'a recommended connector already installed is attached without a tick',
  );
  assert.deepEqual((await listing()).installed, ['web', 'writer', 'echo', 'helper']);
  assert.deepEqual((await dataFile<{ installed: string[] }>(daemon, 'market.json')).installed, [
    'web',
    'writer',
    'echo',
    'helper',
  ]);
  const surface = { kind: 'surface', id: daemon.surfaceId };
  const attached = (await authority('connector.attached')).filter(
    (e) => e.type === 'connector.attached' && e.app === 'writer',
  );
  assert.deepEqual(
    attached.map((e) => e.type === 'connector.attached' && [e.connector, e.by]),
    [
      ['echo', surface],
      ['web', surface],
    ],
  );
  const enabled = (await authority('app.enabled')).filter(
    (e) => e.type === 'app.enabled' && ['writer', 'helper'].includes(e.app),
  );
  assert.equal(enabled.length, 2);

  const running = await until(
    'the connector from the Marketplace connects',
    async () =>
      (await daemon.client.connectors.list()).find(
        (c) => c.config.id === 'echo' && c.state === 'connected',
      ),
    90_000,
  );
  assert.deepEqual(
    running.tools.map((t) => t.name),
    ECHO_TOOLS,
  );
  assert.equal(
    await readFile(join(daemon.dataRoot, 'connectors', 'echo', 'server.mjs'), 'utf8'),
    ECHO_SERVER,
  );
});

test('the installed app runs a turn on the chat model', async () => {
  const { entries: log } = await runSession(daemon, model, 'writer', 'Hello, writer.', [
    { text: 'Writer here.' },
  ]);
  const answer = log.find((e) => e.type === 'agent.message');
  assert.equal(
    answer?.type === 'agent.message' &&
      answer.parts.map((p) => (p.kind === 'text' ? p.text : '')).join(''),
    'Writer here.',
  );
  const system = model.turnRequests
    .at(-1)!
    .messages.filter((m) => m.role === 'system')
    .map((m) => String(m.content))
    .join('\n');
  assert.ok(system.includes('You are the agent of Writer.'), 'the prompt came from the package');
});

test('an install accepted from a suggestion lands on the enable card', async () => {
  const events = await daemon.collectEvents(async () => {
    await daemon.client.market.install('paused', [], false);
  });
  assert.deepEqual(installs(events, 'paused').at(-1), { phase: 'installed' });
  const paused = await daemon.client.apps.get('paused');
  assert.equal(paused.state, 'found');
  assert.equal(paused.facts, null, 'no facts are accepted before the card');
  assert.ok((await listing()).installed.includes('paused'));
  await refused(
    daemon.client.sessions.create({
      app: 'paused',
      message: { parts: [{ kind: 'text', text: 'hi' }] },
    }),
    403,
    'refused',
    'Paused app is not enabled yet',
  );
  const enabled = await daemon.client.apps.enable(await daemon.client.apps.get('paused'));
  assert.equal(enabled.state, 'enabled');
  assert.deepEqual(enabled.facts, packed.get('paused')!.facts);
});

test('an artifact that does not match its listing is refused, and nothing is left behind', async () => {
  const cases: [string, string | RegExp][] = [
    ['bad-hash', 'market.artifact: bad-hash does not hash to what the catalogue lists'],
    [
      'bad-size-small',
      `market.artifact: the download is bigger than the ${packed.get('writer')!.size - 10} bytes the catalogue lists`,
    ],
    [
      'bad-size-big',
      `market.artifact: bad-size-big is ${packed.get('writer')!.size} bytes, not the ${packed.get('writer')!.size + 10} the catalogue lists`,
    ],
    ['bad-zip', /^market\.artifact: bad-zip: .+/],
    ['impostor', 'market.mismatch: the package is not impostor'],
    ['escape', 'market.artifact: escape: the archive holds the path "../escape.txt"'],
    ['missing', `market.artifact: ${catalogue.artifactUrl('missing.zip')} answered 404`],
  ];
  const events = await daemon.collectEvents(async () => {
    for (const [id, words] of cases) {
      await refused(daemon.client.market.install(id), 403, 'refused', words);
    }
  });
  for (const [id, words] of cases) {
    const seen = installs(events, id);
    assert.equal(seen.at(-1)?.phase, 'failed', `${id}: ${JSON.stringify(seen)}`);
    assert.equal(seen[0]?.phase, 'downloading');
    if (typeof words === 'string') assert.equal(seen.at(-1)?.error, words);
    assert.ok(!(await appIds()).includes(id), `${id} is not an app`);
    assert.equal(existsSync(join(daemon.dataRoot, 'apps', id)), false);
  }
  assert.deepEqual(
    installs(events, 'bad-hash').map((e) => e.phase),
    ['downloading', 'verifying', 'failed'],
  );
  assert.deepEqual(await staging(), []);
  assert.equal(existsSync(join(daemon.dataRoot, 'escape.txt')), false);
  assert.equal(existsSync(join(daemon.dataRoot, 'market-staging', 'escape.txt')), false);
  const installed = (await listing()).installed;
  for (const [id] of cases) assert.ok(!installed.includes(id));
});

test('a package whose facts or kind differ from its listing is refused, and an api, address, theme or dev-link refusal downloads nothing', async () => {
  catalogue.list(catalogue.listed.map((e) => (e.id === 'writer' ? entries.get('bad-facts')! : e)));
  await daemon.client.market.refresh();
  try {
    await refused(
      daemon.client.market.install('writer'),
      403,
      'refused',
      'market.mismatch: the package’s consent facts are not the ones the listing published',
    );
  } finally {
    catalogue.list(catalogue.listed.map((e) => (e.id === 'writer' ? entries.get('writer')! : e)));
  }
  catalogue.list(
    catalogue.listed.map((e) => (e.id === 'writer' ? entries.get('writer-as-app')! : e)),
  );
  await daemon.client.market.refresh();
  try {
    await refused(
      daemon.client.market.install('writer'),
      403,
      'refused',
      'market.mismatch: the package is a headless app, listed as an app',
    );
  } finally {
    catalogue.list(catalogue.listed.map((e) => (e.id === 'writer' ? entries.get('writer')! : e)));
    await daemon.client.market.refresh();
  }
  assert.equal(
    (await daemon.client.apps.get('writer')).state,
    'enabled',
    'the installed copy is untouched',
  );

  const downloads = catalogue.downloads.length;
  await refused(
    daemon.client.market.install('future'),
    403,
    'refused',
    'api.mismatch: Variant future needs a newer Hearthscale',
  );
  await refused(
    daemon.client.market.install('past'),
    403,
    'refused',
    'api.mismatch: Variant past was built for an older Hearthscale',
  );
  await refused(
    daemon.client.market.install('far-away'),
    403,
    'refused',
    'market.artifact: http://example.com/far-away.zip is not an https URL',
  );
  await refused(
    daemon.client.market.install('nothing'),
    403,
    'refused',
    'nothing is not in the catalogue',
  );
  await refused(
    daemon.client.market.install('a-theme'),
    403,
    'refused',
    'a-theme is a theme, which the client installs',
  );
  await chatApp(daemon, 'devlinked');
  await refused(
    daemon.client.market.install('devlinked'),
    403,
    'refused',
    'devlinked is a dev-link on this machine',
  );
  assert.equal(catalogue.downloads.length, downloads, 'none of these downloaded anything');
  assert.equal((await daemon.client.apps.get('devlinked')).dev, true, 'the dev-link stays');
});

test('a connector package that disagrees with its listing is refused', async () => {
  catalogue.list([
    ...catalogue.listed.filter((e) => e.id !== 'echo-renamed'),
    entries.get('echo-renamed')!,
  ]);
  await daemon.client.market.refresh();
  await refused(
    daemon.client.market.install('echo-renamed'),
    403,
    'refused',
    'market.mismatch: the package is not echo-renamed',
  );
  assert.equal(
    (await daemon.client.connectors.list()).some((c) => c.config.id === 'echo-renamed'),
    false,
  );
  catalogue.list(catalogue.listed.map((e) => (e.id === 'echo' ? entries.get('echo-network')! : e)));
  await daemon.client.market.refresh();
  try {
    await refused(
      daemon.client.market.install('echo'),
      403,
      'refused',
      'market.mismatch: the package’s consent facts are not the ones the listing published',
    );
    const echo = (await daemon.client.connectors.list()).find((c) => c.config.id === 'echo');
    assert.equal(echo?.config.transport.kind, 'stdio');
    assert.ok(
      existsSync(join(daemon.dataRoot, 'connectors', 'echo', 'server.mjs')),
      'the folder in place stays',
    );
  } finally {
    catalogue.list(catalogue.listed.map((e) => (e.id === 'echo' ? entries.get('echo')! : e)));
    await daemon.client.market.refresh();
  }
});

test('a second install of the same package while one runs is refused as busy', async () => {
  const first = daemon.client.market.install('slow');
  await until('the slow download starts', async () =>
    catalogue.downloads.includes('slow-1.0.0.zip'),
  );
  await refused(daemon.client.market.install('slow'), 409, 'busy', 'market.busy');
  await first;
  assert.equal((await daemon.client.apps.get('slow')).state, 'enabled');
});

test('the next fetch installs another version of an installed connector', async () => {
  const webOf = async () =>
    (await daemon.client.connectors.list()).find((c) => c.config.id === 'web')!;
  assert.equal((await webOf()).version, '1.0.0');
  catalogue.list(catalogue.listed.map((e) => (e.id === 'web' ? entries.get('web-1.1.0')! : e)));
  await daemon.client.market.refresh();
  await until('web 1.1.0 is installed', async () => (await webOf()).version === '1.1.0');
  const web11 = await webOf();
  assert.equal(web11.registryChanged, undefined);
  assert.equal(web11.config.transport.kind === 'http' && web11.config.transport.url, web.url);
  catalogue.list(catalogue.listed.map((e) => (e.id === 'web' ? entries.get('web')! : e)));
  await daemon.client.market.refresh();
  await until('web 1.0.0 is installed again', async () => (await webOf()).version === '1.0.0');
});

test('the next fetch installs a new version of a package, and one that asks for more access waits for review', async () => {
  await daemon.client.market.install('notes');
  assert.equal((await daemon.client.apps.get('notes')).manifest.version, '1.0.0');

  const v11 = chatManifest('notes', 'Notes', '1.1.0');
  const zip11 = await packApp('v11', v11);
  assert.deepEqual(zip11.facts, packed.get('notes')!.facts);
  catalogue.list(catalogue.listed.map((e) => (e.id === 'notes' ? listApp(v11, zip11) : e)));
  const events = await daemon.collectEvents(async () => {
    assert.equal((await daemon.client.market.refresh()).status, 200);
    await until('notes 1.1.0 is installed', async () => {
      const notes = await daemon.client.apps.get('notes');
      return notes.manifest.version === '1.1.0' && notes.state === 'enabled';
    });
  });
  assert.deepEqual(
    installs(events, 'notes').map((e) => e.phase),
    ['downloading', 'verifying', 'unpacking', 'installed'],
  );
  assert.equal((await daemon.client.apps.get('notes')).revision, '1.1.0');

  const v12 = chatManifest('notes', 'Notes', '1.2.0', {
    agent: {
      name: 'Notes agent',
      model: { kind: 'chat', tools: true },
      prompt: ['prompt/main.md'],
      roots: ['workspace'],
    },
  });
  const zip12 = await packApp('v12', v12);
  assert.deepEqual(zip12.facts, ['model:chat:tools', 'root:workspace']);
  catalogue.list(catalogue.listed.map((e) => (e.id === 'notes' ? listApp(v12, zip12) : e)));
  await daemon.client.market.refresh();
  const reviewed = await until('notes 1.2.0 waits for review', async () => {
    const notes = await daemon.client.apps.get('notes');
    return notes.manifest.version === '1.2.0' ? notes : null;
  });
  assert.equal(reviewed.state, 'needs-review');
  assert.deepEqual(reviewed.review, ['root:workspace']);

  await daemon.client.apps.disable('notes');
  const v13 = { ...v12, version: '1.3.0' };
  const zip13 = await packApp('v13', v13);
  catalogue.list(catalogue.listed.map((e) => (e.id === 'notes' ? listApp(v13, zip13) : e)));
  await daemon.client.market.refresh();
  const switchedOff = await until('notes 1.3.0 is installed', async () => {
    const notes = await daemon.client.apps.get('notes');
    return notes.manifest.version === '1.3.0' ? notes : null;
  });
  assert.equal(switchedOff.state, 'disabled', 'an update leaves a switched-off app off');
});

test('removing an installed app forgets it in the listing and takes its connectors away', async () => {
  await daemon.client.apps.remove('writer');
  assert.ok(!(await listing()).installed.includes('writer'));
  assert.ok(
    !(await dataFile<{ installed: string[] }>(daemon, 'market.json')).installed.includes('writer'),
  );
  const connectors = await daemon.client.connectors.list();
  assert.deepEqual(connectors.find((c) => c.config.id === 'echo')!.bindings, []);
  assert.deepEqual(connectors.find((c) => c.config.id === 'web')!.bindings, []);
});

test('a view reaches no Marketplace route', async () => {
  const page = withPage();
  await chatApp(daemon, 'market-viewer', {}, page.fields, page.files);
  const view = await hostView(daemon, 'market-viewer');
  for (const [method, path] of [
    ['GET', '/market'],
    ['POST', '/market/refresh'],
    ['POST', '/market/install/notes'],
  ] as const) {
    isRefusal(
      await daemon.raw(method, view.path(path)),
      404,
      'not-found',
      `a view reaches no ${method} ${path}`,
    );
  }
});

test('after a restart with the catalogue down, the listing in hand stays until a fetch', async () => {
  const held = await listing();
  const port = new URL(catalogue.url).port;
  await daemon.stop({ keep: true });
  const cache = await dataFile<{ fetchedAt: string }>(daemon, 'market.json');
  const old = new Date(Date.now() - 7 * 60 * 60 * 1000).toISOString();
  await writeFile(
    join(daemon.dataRoot, 'market.json'),
    JSON.stringify({ ...cache, fetchedAt: old }, null, 2),
  );
  await catalogue.close();
  const requestsBefore = catalogue.requests.length;
  daemon = await startDaemon({
    dataRoot: daemon.dataRoot,
    env: { HEARTHSCALE_MARKET_URL: catalogue.url },
  });
  const stale = await listing();
  assert.equal(stale.fetchedAt, old);
  assert.deepEqual(stale.entries, held.entries);
  assert.deepEqual(stale.installed, held.installed);
  await until('the boot fetch fails and is logged', async () =>
    (await localLog(daemon)).includes('[market] the catalogue could not be fetched: fetch failed'),
  );
  assert.equal((await listing()).fetchedAt, old);

  await catalogue.start(Number(port));
  const fresh = await daemon.client.market.refresh();
  assert.equal(fresh.status, 304, 'the ETag in hand still matches');
  assert.equal(catalogue.requests.length, requestsBefore + 1);
  assert.equal(catalogue.requests.at(-1)?.ifNoneMatch, catalogue.etag);
  const now = await listing();
  assert.equal(now.fetchedAt, fresh.fetchedAt);
});
