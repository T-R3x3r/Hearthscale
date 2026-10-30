/**
 * What an app reaches of the Hearthscale Servers while none answers: the
 * Servers it may install on, this computer's own listed with why it does
 * not answer; a Server's Discover and an install of a Hugging Face file
 * from a backend, each refused outside a person's press and, inside one,
 * refused in words for a Server that does not answer, a provider that is
 * no Server, a search that is none or names draft weights, a repository
 * that is not `<owner>/<name>` and a target that is neither form; the same
 * refusals through a view's own routes, where an install answers only a
 * view of its app; the window's own install, which asks nothing; and no
 * card opened by any of them. The view routes
 * check no press themselves: the window that frames a view lets a Discover
 * or an install through only on a click inside it (`needsClick`). With a
 * Server that answers, `tests/server/09-app-installs` runs the rest.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { startDaemon, type Daemon } from '../../lib/daemon.ts';
import { PAGE_SURFACE, linkApp, writeApp } from '../../lib/fixtures.ts';
import { FakeProvider } from '../../lib/providers.ts';
import { until } from '../../lib/extensions.ts';
import { refused } from '../../lib/sessions.ts';
import { hostView, type HostedView } from '../../lib/workspace.ts';
import type {
  DiscoverTask,
  HubInstall,
  InstallTarget,
} from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let view: HostedView;
const local = new FakeProvider(['model-a']);

/** Why this computer's Server does not answer, as its row says while
 *  nothing listens on its port. */
const UNREACHED = 'connect ECONNREFUSED 127.0.0.1:7283';
/** What a request reads while this computer's Server does not answer. */
const AWAY = 'This computer’s Hearthscale Server does not answer. Start it, then try again.';
const DISCOVER_PRESS =
  "capability.denied: a Server's Discover is read only inside a call a person's press started";
const INSTALL_PRESS =
  "capability.denied: a model is installed only inside a call a person's press started";
const TARGET = '"target" is a card id, or { server, kind, repo, file, projector?, companions? }';
const OWN_ONLY = 'a view reaches its own app only';
const notRepository = (repo: string) =>
  `"${repo}" is not a Hugging Face repository, <owner>/<name>`;

/** A file of a Hugging Face repository on this computer's Server. */
const HUB: HubInstall = {
  server: 'hearthd',
  kind: 'image',
  repo: 'owner/name',
  file: 'model.safetensors',
};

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
 *  input asks, answering what each answered or the words it rejected
 *  with. */
const BACKEND = `'use strict';
let ctx;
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
  },
  tools: {
    servers: () => attempt(() => ctx.models.servers()),
    discover: (input) => attempt(() => ctx.models.discover(input.server, input.search)),
    repository: (input) => attempt(() => ctx.models.repository(input.server, input.repo)),
    install: (input) => attempt(() => ctx.models.install(input.target)),
  },
};
`;

type Outcome = { ok?: unknown; error?: string };

/** A tool of the app called the way a window's capability call runs it,
 *  with no press. */
async function unpressed(name: string, input: Record<string, unknown>): Promise<Outcome> {
  return (await daemon.client.capabilities.call('installer', `installer_${name}`, input))
    .structured as Outcome;
}

/** A tool of the app called from its view on a press. */
async function pressed(name: string, input: Record<string, unknown>): Promise<Outcome> {
  return (await daemon.client.views.call(view.instance, name, input, { label: name }))
    .structured as Outcome;
}

before(async () => {
  await local.start();
  daemon = await startDaemon();
  await daemon.client.providers.create({
    kind: 'openai-compatible',
    label: 'Local Fake',
    baseUrl: local.openai,
    contextTokens: 8192,
  });
  await until('the stand-in to list its card', async () =>
    (await daemon.client.models.list()).cards.some((c) => c.id === 'local-fake/model-a'),
  );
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
        surfaces: [PAGE_SURFACE],
        tools: ['servers', 'discover', 'repository', 'install'].map(tool),
      },
      { 'backend.js': BACKEND, 'views/page.js': 'export {};\n' },
    ),
  );
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'plain',
        name: 'Plain',
        version: '1.0.0',
        description: 'An app that names no models.',
        environment: { kind: 'process' },
        surfaces: [PAGE_SURFACE],
      },
      { 'views/page.js': 'export {};\n' },
    ),
  );
  view = await hostView(daemon, 'installer');
});

after(async () => {
  await daemon?.stop();
  await local.close();
});

test('the Servers an app may install on list this computer’s own with why it does not answer, and no other provider', async () => {
  const servers = [
    { id: 'hearthd', name: 'This device', here: true, status: 'unreachable', message: UNREACHED },
  ];
  assert.deepEqual(
    await unpressed('servers', {}),
    { ok: servers },
    'a backend reads them at any time',
  );
  assert.deepEqual(await view.client.models.servers(), servers, 'a view reads them too');
});

test('a Server’s Discover is read only inside a press, and is refused in words for a Server that does not answer or is none, a search that is none and a repository that is not one', async () => {
  const search = { task: 'image', search: 'flux' };
  assert.deepEqual(await unpressed('discover', { server: 'hearthd', search }), {
    error: DISCOVER_PRESS,
  });
  assert.deepEqual(await unpressed('repository', { server: 'hearthd', repo: 'owner/name' }), {
    error: DISCOVER_PRESS,
  });

  assert.deepEqual(await pressed('discover', { server: 'hearthd', search }), { error: AWAY });
  assert.deepEqual(await pressed('repository', { server: 'hearthd', repo: 'owner/name' }), {
    error: AWAY,
  });
  for (const server of ['local-fake', 'nope']) {
    assert.deepEqual(
      await pressed('discover', { server, search }),
      { error: `no Hearthscale Server "${server}"` },
      server,
    );
  }
  const unknown = await pressed('discover', { server: 'hearthd', search: { task: 'pictures' } });
  assert.match(unknown.error ?? '', /^the search: unknown variant `pictures`/);
  const untasked = await pressed('discover', { server: 'hearthd', search: { search: 'flux' } });
  assert.match(untasked.error ?? '', /^the search: missing field `task`/);
  const draft = await pressed('discover', { server: 'hearthd', search: { task: 'draft' } });
  assert.match(
    draft.error ?? '',
    /^the search: unknown variant `draft`/,
    'apps find no draft weights',
  );
  const extra = await pressed('discover', { server: 'hearthd', search: { ...search, page: 2 } });
  assert.match(extra.error ?? '', /^the search: unknown field `page`/);
  for (const repo of ['owner', 'owner/name/more', '../name', 'owner/..', 'own er/name', '/name']) {
    assert.deepEqual(
      await pressed('repository', { server: 'hearthd', repo }),
      { error: notRepository(repo) },
      repo,
    );
  }
  assert.deepEqual(await daemon.client.asks.list(), [], 'no card opened');
});

test('an install of a Hugging Face file is asked for only inside a press, names a target of one form, and is refused in words for a Server that does not answer or is none', async () => {
  assert.deepEqual(await unpressed('install', { target: HUB }), { error: INSTALL_PRESS });
  assert.deepEqual(await pressed('install', { target: HUB }), { error: AWAY });
  assert.deepEqual(await pressed('install', { target: { ...HUB, server: 'local-fake' } }), {
    error: 'no Hearthscale Server "local-fake"',
  });
  assert.deepEqual(await pressed('install', { target: { ...HUB, repo: 'owner' } }), {
    error: notRepository('owner'),
  });
  for (const target of [
    { server: 'hearthd', repo: 'owner/name', file: 'model.safetensors' },
    { ...HUB, kind: 'Image' },
    { ...HUB, kidn: 'image' },
    { server: 'hearthd' },
    7,
    null,
  ]) {
    assert.deepEqual(
      await pressed('install', { target }),
      { error: TARGET },
      JSON.stringify(target),
    );
  }
  assert.deepEqual(await pressed('install', { target: 'local-fake/model-a' }), {
    error: 'model-a is served by Local Fake, which installs its models itself',
  });
  assert.deepEqual(await daemon.client.asks.list(), [], 'no card opened');
});

test('a view reaches the Servers, their Discover and an install through its own routes, an install only for its own app, and only with models in uses', async () => {
  await refused(
    view.client.models.discover('hearthd', { task: 'image', search: 'flux' }),
    403,
    'refused',
    AWAY,
  );
  await refused(view.client.models.repository('hearthd', 'owner/name'), 403, 'refused', AWAY);
  await refused(
    view.client.models.discover('hearthd', { task: 'pictures' as DiscoverTask }),
    400,
    'invalid',
    /^the search: unknown variant `pictures`/,
  );
  await refused(view.client.apps.installModel('installer', HUB), 403, 'refused', AWAY);
  await refused(
    view.client.apps.installModel('installer', 'local-fake/model-a'),
    403,
    'refused',
    'model-a is served by Local Fake, which installs its models itself',
  );
  await refused(
    view.client.apps.installModel('installer', { server: 'hearthd' } as InstallTarget),
    400,
    'invalid',
  );
  await refused(view.client.apps.installModel('plain', HUB), 403, 'scope', OWN_ONLY);

  const plain = await hostView(daemon, 'plain');
  const unnamed = 'the app does not name "models" in "uses"';
  await refused(plain.client.models.servers(), 403, 'refused', unnamed);
  await refused(
    plain.client.models.discover('hearthd', { task: 'image' }),
    403,
    'refused',
    unnamed,
  );
  await refused(plain.client.apps.installModel('plain', HUB), 403, 'refused', unnamed);
  assert.deepEqual(await daemon.client.asks.list(), [], 'no card opened');
});

test('the window’s own install for an app, the press of an introduction card, opens no card, and is refused in words for a Server that does not answer or is none, and for an app that is not there', async () => {
  await refused(daemon.client.apps.installModel('installer', HUB), 403, 'refused', AWAY);
  await refused(
    daemon.client.apps.installModel('installer', { ...HUB, server: 'local-fake' }),
    403,
    'refused',
    'no Hearthscale Server "local-fake"',
  );
  await refused(
    daemon.client.apps.installModel('installer', 'local-fake/model-a'),
    403,
    'refused',
    'model-a is served by Local Fake, which installs its models itself',
  );
  await refused(
    daemon.client.apps.installModel('nobody', HUB),
    404,
    'not-found',
    'no app "nobody"',
  );
  assert.deepEqual(await daemon.client.asks.list(), [], 'no card opened');
});
