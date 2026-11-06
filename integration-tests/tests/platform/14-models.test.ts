/**
 * Models and providers: this device's Server as the daemon derives it
 * while it is not running, a runtime found on its own port, an
 * OpenAI-compatible endpoint with and without a key (the keychain, the
 * wire, the file), the words a row shows when its endpoint is down,
 * refuses the key, fails or lists nothing, update, check and remove with
 * what they do to roles and app cards; `GET /models` and its effective
 * choices of the kinds present; roles and app cards and their precedence
 * in a real turn; the cards an app may run a request on; streamed
 * completions on a named card, the app's card and the role, with a
 * failing provider and an abort; and jobs on a named card or the app's,
 * with their progress, outputs, failures, cancels and refusals, and a
 * backend's job that writes its outputs into its data folder; and the
 * person's choice of an app's model, which the event stream and the app's
 * backend hear.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { startDaemon, type Daemon } from '../../lib/daemon.ts';
import { chatApp, linkApp, withPage, writeApp } from '../../lib/fixtures.ts';
import { closedPort, FakeProvider } from '../../lib/providers.ts';
import { keychainGone, keychainValue } from '../../lib/extensions.ts';
import { Recorder, refused } from '../../lib/sessions.ts';
import { hostView } from '../../lib/workspace.ts';
import type { Client } from '../../../packages/client/src/index.ts';
import type {
  CompletionDelta,
  CompletionRequest,
  Job,
  ModelCard,
  ModelKind,
  ModelList,
  PlatformEvent,
  ProviderSummary,
} from '../../../packages/contract/src/index.ts';

/** The kinds the answer names: the two the cards of these providers answer
 *  on, then the one the "pictures" app needs. */
const KINDS = ['chat', 'embedding', 'image'] as const;
const NOTHING = (kind: string) =>
  `No ${kind} model is set, and the Server on this computer is not running. Start it in Settings, Providers.`;
const ROLE_KINDS = [...KINDS, 'utility'] as const;
/** The input every embedding card takes. */
const EMBEDDING_INPUT = {
  type: 'object',
  properties: {
    texts: {
      type: 'array',
      items: { type: 'string' },
      minItems: 1,
      maxItems: 256,
      description: 'The texts to turn into vectors',
    },
  },
  required: ['texts'],
  additionalProperties: false,
};
const EMBEDDING_JOBS = { embedding: { input: EMBEDDING_INPUT } };
/** The completion options the chat cards of Ollama and of an
 *  OpenAI-compatible endpoint take. */
const OPENAI_OPTIONS = ['logprobs', 'topLogprobs', 'stop', 'seed'];

/** Whether this computer holds an Ollama install, where the daemon looks. */
function ollamaInstalled(): boolean {
  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local');
    return existsSync(join(local, 'Programs', 'Ollama', 'ollama.exe'));
  }
  return (process.env.PATH ?? '')
    .split(delimiter)
    .filter(Boolean)
    .some((folder) => existsSync(join(folder, 'ollama')));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function until<T>(
  probe: () => Promise<T | undefined> | T | undefined,
  what: () => string,
  ms = 30_000,
): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const value = await probe();
    if (value !== undefined) return value;
    if (Date.now() > end) throw new Error(`timed out after ${ms} ms waiting for ${what()}`);
    await sleep(100);
  }
}

interface ProvidersFile {
  providers: Record<string, unknown>[];
  overrides: Record<string, Record<string, unknown>>;
  roles: Record<string, string>;
  apps: Record<string, Record<string, string>>;
}

async function providersFile(daemon: Daemon): Promise<ProvidersFile> {
  return JSON.parse(await readFile(join(daemon.dataRoot, 'providers.json'), 'utf8'));
}

const withoutTime = ({ checkedAt, ...rest }: ProviderSummary) => {
  assert.equal(typeof checkedAt, 'number');
  return rest;
};

async function row(daemon: Daemon, id: string): Promise<ProviderSummary | undefined> {
  return (await daemon.client.providers.list()).find((p) => p.id === id);
}

async function cardsOf(daemon: Daemon, provider: string): Promise<ModelCard[]> {
  return (await daemon.client.models.list()).cards.filter((c) => c.provider === provider);
}

/** Creates a provider over raw HTTP, so the status is read as well. */
async function create(daemon: Daemon, body: Record<string, unknown>): Promise<ProviderSummary> {
  const answer = await daemon.raw('POST', '/models/providers', body);
  assert.equal(answer.status, 201, answer.text);
  return answer.body as ProviderSummary;
}

/** Clears every role and every app's card, so a test starts from none. */
async function clearChoices(daemon: Daemon): Promise<void> {
  const models = await daemon.client.models.list();
  for (const kind of Object.keys(models.roles)) {
    await daemon.client.models.setRole(kind as ModelKind | 'utility', null);
  }
  for (const [app, cards] of Object.entries(models.apps)) {
    for (const kind of Object.keys(cards)) {
      await daemon.client.models.setAppCard(app, kind as ModelKind, null);
    }
  }
}

async function collect(
  client: Client,
  request: CompletionRequest & { model?: string; app?: string },
  signal: AbortSignal = AbortSignal.timeout(30_000),
): Promise<CompletionDelta[]> {
  const out: CompletionDelta[] = [];
  for await (const delta of client.models.complete(request, signal)) out.push(delta);
  return out;
}

const textOf = (deltas: CompletionDelta[], reasoning = false): string =>
  deltas.map((d) => ('text' in d && Boolean(d.reasoning) === reasoning ? d.text : '')).join('');

const user = (content: string): CompletionRequest['messages'] => [{ role: 'user', content }];

/** The chat request a fake received whose messages carry this text. */
function requestWith(fake: FakeProvider, text: string) {
  return fake
    .to('/v1/chat/completions')
    .map((s) => s.body as { model: string; messages: unknown[] })
    .find((b) => JSON.stringify(b.messages).includes(text));
}

async function ended(daemon: Daemon, id: string): Promise<Job> {
  return until(
    async () => {
      const job = await daemon.client.jobs.get(id);
      return job.status === 'queued' || job.status === 'running' ? undefined : job;
    },
    () => `the job ${id} to end`,
  );
}

const moves = (events: PlatformEvent[], id: string) =>
  events.flatMap((e) => (e.type === 'job.progress' && e.job.id === id ? [e.job.status] : []));

const changed = (events: PlatformEvent[]) =>
  events.flatMap((e) => (e.type === 'provider.changed' ? [e.provider] : []));

let daemon: Daemon;
const local = new FakeProvider(['model-a', 'model-b']);
const ollama = new FakeProvider();
const extra: FakeProvider[] = [];

async function fake(models: string[]): Promise<FakeProvider> {
  const started = await new FakeProvider(models).start();
  extra.push(started);
  return started;
}

before(async () => {
  await local.start();
  ollama.ollama = [
    {
      name: 'qwen:7b',
      digest: 'sha256-qwen',
      parameterSize: '7.6B',
      capabilities: ['completion', 'tools'],
    },
    {
      name: 'embed-a:latest',
      digest: 'sha256-embed-a',
      parameterSize: '137M',
      capabilities: ['embedding'],
    },
    { name: 'embed-b:latest', digest: 'sha256-embed-b', capabilities: ['embedding'] },
  ];
  await ollama.start();
  daemon = await startDaemon({ env: { OLLAMA_HOST: ollama.url } });
  const page = withPage(['models', 'jobs']);
  await chatApp(daemon, 'pick-app', {}, page.fields, page.files);
  await chatApp(daemon, 'job-app');
  await chatApp(daemon, 'pictures', {}, { models: { image: { required: false } } });
});

after(async () => {
  await daemon?.stop();
  for (const server of [local, ollama, ...extra]) await server.close();
});

describe('providers', () => {
  test('this device’s Server is derived at every start, unreachable while it does not run, and cannot be removed', async () => {
    const list = await daemon.client.providers.list();
    assert.equal(list[0]?.id, 'hearthd', 'this device comes first');
    assert.deepEqual(withoutTime(list[0]!), {
      id: 'hearthd',
      kind: 'hearthd',
      label: 'This device',
      location: 'local',
      status: 'unreachable',
      message: 'connect ECONNREFUSED 127.0.0.1:7283',
      hasKey: false,
      account: false,
      baseUrl: 'http://127.0.0.1:7283',
    });
    assert.deepEqual(await cardsOf(daemon, 'hearthd'), []);
    await refused(
      daemon.client.providers.remove('hearthd'),
      400,
      'invalid',
      '"This device" is found again at every start, so it cannot be removed',
    );
  });

  test('a runtime found where its settings say it serves lists its models with what it publishes', async () => {
    assert.deepEqual(withoutTime((await row(daemon, 'ollama'))!), {
      id: 'ollama',
      kind: 'ollama',
      label: 'Ollama',
      location: 'local',
      status: 'ready',
      hasKey: false,
      account: false,
      baseUrl: ollama.url,
    });
    const head = { provider: 'ollama', location: 'local', state: 'ready', vision: false };
    assert.deepEqual(await cardsOf(daemon, 'ollama'), [
      {
        ...head,
        id: 'ollama/qwen:7b',
        label: 'qwen:7b',
        kind: 'chat',
        tools: true,
        params: 7_600_000_000,
        options: OPENAI_OPTIONS,
      },
      {
        ...head,
        id: 'ollama/embed-a:latest',
        label: 'embed-a:latest',
        kind: 'embedding',
        tools: false,
        params: 137_000_000,
        jobs: EMBEDDING_JOBS,
      },
      {
        ...head,
        id: 'ollama/embed-b:latest',
        label: 'embed-b:latest',
        kind: 'embedding',
        tools: false,
        jobs: EMBEDDING_JOBS,
      },
    ]);
    await daemon.client.providers.list();
    await daemon.client.providers.list();
    assert.deepEqual(
      ollama
        .to('/api/show')
        .map((s) => s.body?.model)
        .sort(),
      ['embed-a:latest', 'embed-b:latest', 'qwen:7b'],
      'each model is shown once, however often the list is read',
    );
    assert.ok(ollama.to('/api/tags').length >= 3, 'every read of the providers looks again');
    const windowless = await daemon.raw('POST', '/models/complete', {
      messages: user('hi'),
      model: 'ollama/qwen:7b',
    });
    assert.equal(windowless.status, 503);
    assert.deepEqual(windowless.body, {
      error: 'unavailable',
      message: 'ollama/qwen:7b cannot run: it states no context window',
    });
  });

  test('an OpenAI-compatible endpoint without a key: its record, its cards, what it was asked and what is on disk', async () => {
    let made: ProviderSummary | undefined;
    const events = await daemon.collectEvents(async () => {
      made = await create(daemon, {
        kind: 'openai-compatible',
        label: 'Local Fake',
        baseUrl: `${local.openai}/`,
        contextTokens: 8192,
        tools: true,
        vision: false,
      });
    });
    assert.deepEqual(withoutTime(made!), {
      id: 'local-fake',
      kind: 'openai-compatible',
      label: 'Local Fake',
      location: 'local',
      status: 'ready',
      hasKey: false,
      account: false,
      baseUrl: local.openai,
      contextTokens: 8192,
      tools: true,
      vision: false,
    });
    assert.ok(changed(events).includes('local-fake'), 'provider.changed names the new row');
    const probes = local.to('/v1/models');
    assert.equal(probes.length, 1);
    assert.equal(probes[0]!.method, 'GET');
    assert.equal(probes[0]!.headers.authorization, undefined, 'no key, no authorization');
    const head = {
      provider: 'local-fake',
      location: 'local',
      state: 'ready',
      kind: 'chat',
      contextTokens: 8192,
      tools: true,
      vision: false,
      options: OPENAI_OPTIONS,
    };
    assert.deepEqual(await cardsOf(daemon, 'local-fake'), [
      { ...head, id: 'local-fake/model-a', label: 'model-a' },
      { ...head, id: 'local-fake/model-b', label: 'model-b' },
    ]);
    const file = await providersFile(daemon);
    assert.deepEqual(
      file.providers.find((p) => p.id === 'local-fake'),
      {
        id: 'local-fake',
        kind: 'openai-compatible',
        label: 'Local Fake',
        baseUrl: local.openai,
        contextTokens: 8192,
        tools: true,
        vision: false,
      },
    );
    assert.equal(keychainValue(daemon, 'provider:local-fake'), null);
  });

  test('a key goes to the keychain, rides on every request, and never comes back through the API', async () => {
    const keyed = await fake(['k-1']);
    const KEY = 'sk-hs-first-7f3a9c11';
    const made = await daemon.raw('POST', '/models/providers', {
      kind: 'openai-compatible',
      label: 'Keyed Cloud',
      baseUrl: keyed.openai,
      key: KEY,
      contextTokens: 4096,
    });
    assert.equal(made.status, 201);
    assert.equal((made.body as ProviderSummary).id, 'keyed-cloud');
    assert.equal((made.body as ProviderSummary).hasKey, true);
    assert.equal((made.body as ProviderSummary).status, 'ready');
    assert.ok(!made.text.includes(KEY), 'the answer never carries the key');
    assert.equal(keyed.to('/v1/models')[0]!.headers.authorization, `Bearer ${KEY}`);
    assert.equal(keychainValue(daemon, 'provider:keyed-cloud'), KEY);
    const fileText = await readFile(join(daemon.dataRoot, 'providers.json'), 'utf8');
    assert.ok(!fileText.includes(KEY), 'the file never holds the key');
    assert.equal(
      'key' in
        (JSON.parse(fileText) as ProvidersFile).providers.find((p) => p.id === 'keyed-cloud')!,
      false,
    );
    for (const path of ['/models/providers', '/models']) {
      const answer = await daemon.raw('GET', path);
      assert.equal(answer.status, 200);
      assert.ok(!answer.text.includes(KEY), `${path} never carries the key`);
    }

    const deltas = await collect(daemon.client, {
      messages: user('keyed'),
      model: 'keyed-cloud/k-1',
    });
    assert.equal(textOf(deltas), 'Reply from k-1.');
    assert.equal(
      keyed.to('/v1/chat/completions').at(-1)!.headers.authorization,
      `Bearer ${KEY}`,
      'a completion carries the key',
    );

    const ROTATED = 'sk-hs-second-0b1c2d33';
    const rotated = await daemon.client.providers.update('keyed-cloud', { key: ROTATED });
    assert.equal(rotated.hasKey, true);
    assert.equal(keychainValue(daemon, 'provider:keyed-cloud'), ROTATED);
    assert.equal(keyed.to('/v1/models').at(-1)!.headers.authorization, `Bearer ${ROTATED}`);

    const cleared = await daemon.client.providers.update('keyed-cloud', { key: '' });
    assert.equal(cleared.hasKey, false);
    assert.equal(
      keychainValue(daemon, 'provider:keyed-cloud'),
      null,
      'an empty key deletes the stored one',
    );
    assert.equal(keyed.to('/v1/models').at(-1)!.headers.authorization, undefined);

    await daemon.client.providers.update('keyed-cloud', { key: KEY });
    assert.equal(keychainValue(daemon, 'provider:keyed-cloud'), KEY);
    await daemon.client.providers.remove('keyed-cloud');
    await keychainGone(daemon, 'provider:keyed-cloud');
  });

  test('a provider write that is malformed is refused in words and leaves nothing behind', async () => {
    const before = await readFile(join(daemon.dataRoot, 'providers.json'), 'utf8');
    const ids = (await daemon.client.providers.list()).map((p) => p.id);
    const base = { kind: 'openai-compatible', label: 'Refused', baseUrl: local.openai };
    const cases: [Record<string, unknown>, string][] = [
      [
        { ...base, kind: 'ollama' },
        'a provider is created as openai-compatible, or as a paired Server',
      ],
      [{ ...base, label: '   ' }, 'a label is required'],
      [{ ...base, baseUrl: undefined }, 'a base URL is required'],
      [{ ...base, baseUrl: 'ftp://127.0.0.1/v1' }, 'a base URL starts with http:// or https://'],
      [{ ...base, contextTokens: 0 }, 'a context window is a whole number of tokens above zero'],
      [{ ...base, contextTokens: 1.5 }, 'a context window is a whole number of tokens above zero'],
      [{ ...base, tools: 'yes' }, 'tools is true or false'],
      [{ ...base, vision: 1 }, 'vision is true or false'],
      [{ ...base, key: 42 }, 'key is text'],
      [{ ...base, label: '!!!' }, '"!!!" does not name a provider'],
      [{ ...base, label: 'HearthD' }, '"HearthD" does not name a provider'],
      [
        { ...base, label: 'Local Fake' },
        'a provider called "local-fake" is already on this computer',
      ],
      [{ kind: 'hearthd', label: 'Other computer' }, 'a paired Server states its endpoint id'],
    ];
    for (const [body, message] of cases) {
      const answer = await daemon.raw('POST', '/models/providers', body);
      assert.equal(answer.status, 400, JSON.stringify(body));
      assert.deepEqual(answer.body, { error: 'invalid', message });
    }
    await refused(
      daemon.client.providers.update('local-fake', { baseUrl: 'local-fake' }),
      400,
      'invalid',
      'a base URL starts with http:// or https://',
    );
    await refused(
      daemon.client.providers.update('nope', { label: 'x' }),
      400,
      'invalid',
      'no provider "nope" on this computer',
    );
    await refused(
      daemon.client.providers.remove('nope'),
      400,
      'invalid',
      'no provider "nope" on this computer',
    );
    await refused(daemon.client.providers.check('nope'), 404, 'not-found', 'no provider "nope"');
    assert.equal(await readFile(join(daemon.dataRoot, 'providers.json'), 'utf8'), before);
    assert.deepEqual(
      (await daemon.client.providers.list()).map((p) => p.id),
      ids,
    );
  });

  test('an endpoint that is down, refuses the key, fails or lists nothing says so on its row', async () => {
    const port = await closedPort();
    const down = await create(daemon, {
      kind: 'openai-compatible',
      label: 'Down',
      baseUrl: `http://127.0.0.1:${port}/v1`,
    });
    assert.equal(down.status, 'unreachable');
    assert.equal(down.message, `connect ECONNREFUSED 127.0.0.1:${port}`);

    const failing = await fake(['r-1']);
    const states: [string, { status: number; body: string } | null, string, string | undefined][] =
      [
        [
          'Refuses Key',
          {
            status: 401,
            body: JSON.stringify({
              error: { message: 'Incorrect API key provided.', type: 'auth' },
            }),
          },
          'unauthenticated',
          'Incorrect API key provided.',
        ],
        [
          'Forbids',
          { status: 403, body: JSON.stringify({ error: 'This key may not list models.' }) },
          'unauthenticated',
          'This key may not list models.',
        ],
        [
          'Overloaded',
          { status: 503, body: 'upstream is overloaded' },
          'unreachable',
          'upstream is overloaded',
        ],
        ['Wrong Path', { status: 404, body: '' }, 'error', 'HTTP 404'],
        ['Lists Nothing', null, 'ready', undefined],
      ];
    for (const [label, failure, status, message] of states) {
      failing.modelsFailure = failure;
      failing.models = failure ? ['r-1'] : [];
      const made = await create(daemon, {
        kind: 'openai-compatible',
        label,
        baseUrl: failing.openai,
      });
      assert.equal(made.status, status, label);
      assert.equal(made.message, message, label);
    }
    const models = await daemon.client.models.list();
    for (const id of [
      'down',
      'refuses-key',
      'forbids',
      'overloaded',
      'wrong-path',
      'lists-nothing',
    ]) {
      assert.deepEqual(
        models.cards.filter((c) => c.provider === id),
        [],
        `${id} serves no card`,
      );
    }
    assert.deepEqual(
      models.providers
        .filter((p) => ['down', 'refuses-key', 'overloaded'].includes(p.id))
        .map((p) => [p.id, p.status]),
      [
        ['down', 'unreachable'],
        ['refuses-key', 'unauthenticated'],
        ['overloaded', 'unreachable'],
      ],
    );

    failing.modelsFailure = null;
    failing.models = ['r-1'];
    const was = (await row(daemon, 'refuses-key'))!.checkedAt;
    let checked: ProviderSummary | undefined;
    const events = await daemon.collectEvents(async () => {
      checked = await daemon.client.providers.check('refuses-key');
    });
    assert.equal(checked!.status, 'ready');
    assert.equal(checked!.message, undefined);
    assert.ok(checked!.checkedAt > was, 'check reads the endpoint again');
    assert.deepEqual(
      (await cardsOf(daemon, 'refuses-key')).map((c) => c.id),
      ['refuses-key/r-1'],
    );
    assert.ok(changed(events).includes('refuses-key'));
    for (const id of [
      'down',
      'refuses-key',
      'forbids',
      'overloaded',
      'wrong-path',
      'lists-nothing',
    ]) {
      await daemon.client.providers.remove(id);
    }
  });

  test('moving a base URL drops the old cards and reads the new address; a role on an old card says so', async () => {
    await clearChoices(daemon);
    const first = await fake(['alpha-1']);
    const second = await fake(['beta-1']);
    await create(daemon, {
      kind: 'openai-compatible',
      label: 'Mover',
      baseUrl: first.openai,
      contextTokens: 1024,
    });
    assert.deepEqual(
      (await cardsOf(daemon, 'mover')).map((c) => c.id),
      ['mover/alpha-1'],
    );
    await daemon.client.models.setRole('chat', 'mover/alpha-1');
    const moved = await daemon.client.providers.update('mover', {
      baseUrl: second.openai,
      label: 'Moved',
      contextTokens: 2048,
    });
    assert.deepEqual(withoutTime(moved), {
      id: 'mover',
      kind: 'openai-compatible',
      label: 'Moved',
      location: 'local',
      status: 'ready',
      hasKey: false,
      account: false,
      baseUrl: second.openai,
      contextTokens: 2048,
    });
    assert.equal(second.to('/v1/models').length, 1);
    assert.deepEqual(await cardsOf(daemon, 'mover'), [
      {
        id: 'mover/beta-1',
        provider: 'mover',
        label: 'beta-1',
        location: 'local',
        state: 'ready',
        kind: 'chat',
        contextTokens: 2048,
        tools: false,
        vision: false,
        options: OPENAI_OPTIONS,
      },
    ]);
    assert.deepEqual(
      (await providersFile(daemon)).providers.find((p) => p.id === 'mover'),
      {
        id: 'mover',
        kind: 'openai-compatible',
        label: 'Moved',
        baseUrl: second.openai,
        contextTokens: 2048,
      },
    );
    const models = await daemon.client.models.list();
    assert.equal(models.roles.chat, 'mover/alpha-1', 'a card a person chose is never replaced');
    assert.deepEqual(models.effective.chat, {
      card: null,
      reason:
        'The chat model, mover/alpha-1, is not available: no provider on this computer serves it. Pick another one in Settings.',
    });
    await clearChoices(daemon);
    await daemon.client.providers.remove('mover');
  });

  test('a derived record takes an override on file: a window for the runtime’s cards', async () => {
    const edited = await daemon.client.providers.update('ollama', { contextTokens: 16_384 });
    assert.equal(edited.contextTokens, 16_384);
    assert.equal(edited.status, 'ready');
    const qwen = (await cardsOf(daemon, 'ollama')).find((c) => c.id === 'ollama/qwen:7b');
    assert.equal(qwen?.contextTokens, 16_384);
    const file = await providersFile(daemon);
    assert.deepEqual(file.overrides.ollama, { contextTokens: 16_384 });
    assert.equal(
      file.providers.some((p) => p.id === 'ollama'),
      false,
    );
    await refused(
      daemon.client.providers.remove('ollama'),
      400,
      'invalid',
      '"Ollama" is found again at every start, so it cannot be removed',
    );
    const deltas = await collect(daemon.client, {
      messages: user('to ollama'),
      model: 'ollama/qwen:7b',
    });
    assert.equal(textOf(deltas), 'Reply from qwen:7b.');
    assert.equal(requestWith(ollama, 'to ollama')?.model, 'qwen:7b');
  });

  test('removing a provider drops its cards, the roles and app cards that name them, and its key', async () => {
    await clearChoices(daemon);
    const doomed = await fake(['d-1']);
    await create(daemon, {
      kind: 'openai-compatible',
      label: 'Doomed',
      baseUrl: doomed.openai,
      contextTokens: 1024,
      tools: true,
      key: 'sk-doomed-1',
    });
    await daemon.client.models.setRole('chat', 'doomed/d-1');
    await daemon.client.models.setRole('utility', 'doomed/d-1');
    await daemon.client.models.setRole('embedding', 'ollama/embed-a:latest');
    await daemon.client.models.setAppCard('pick-app', 'chat', 'doomed/d-1');
    await daemon.client.models.setAppCard('pick-app', 'embedding', 'ollama/embed-b:latest');
    await daemon.client.models.setAppCard('job-app', 'chat', 'doomed/d-1');
    let removed: unknown;
    const events = await daemon.collectEvents(async () => {
      removed = (await daemon.raw('DELETE', '/models/providers/doomed')).body;
    });
    assert.deepEqual(removed, { removed: 'doomed' });
    assert.ok(changed(events).includes('doomed'));
    const models = await daemon.client.models.list();
    assert.deepEqual(models.roles, { embedding: 'ollama/embed-a:latest' });
    assert.deepEqual(models.apps, { 'pick-app': { embedding: 'ollama/embed-b:latest' } });
    assert.equal(
      models.cards.some((c) => c.provider === 'doomed'),
      false,
    );
    assert.equal(
      models.providers.some((p) => p.id === 'doomed'),
      false,
    );
    const file = await providersFile(daemon);
    assert.equal(
      file.providers.some((p) => p.id === 'doomed'),
      false,
    );
    assert.deepEqual(file.roles, models.roles);
    assert.deepEqual(file.apps, models.apps);
    await keychainGone(daemon, 'provider:doomed');
    await refused(
      daemon.client.providers.remove('doomed'),
      400,
      'invalid',
      'no provider "doomed" on this computer',
    );
    await clearChoices(daemon);
  });
});

test('the languages a person speaks to an app stay, and what is no language code is refused', async () => {
  const { models } = daemon.client;
  assert.deepEqual(await models.appLanguages('speaker'), { languages: [] });
  assert.deepEqual(await models.setAppLanguages('speaker', ['en', 'de']), {
    languages: ['en', 'de'],
  });
  assert.deepEqual(await models.appLanguages('speaker'), { languages: ['en', 'de'] });
  await assert.rejects(models.setAppLanguages('speaker', ['not a code']), /language codes/);
  await models.setAppLanguages('speaker', []);
  assert.deepEqual(await models.appLanguages('speaker'), { languages: [] });
});

describe('the catalogue, roles and app cards', () => {
  test('GET /models answers every provider, card, role, app card, the effective choice and the recommended pick of each kind present', async () => {
    await clearChoices(daemon);
    const models = await daemon.client.models.list();
    assert.deepEqual(Object.keys(models).sort(), [
      'appEffective',
      'apps',
      'cards',
      'effective',
      'providers',
      'recommended',
      'roles',
    ]);
    assert.equal(models.recommended.chat, 'ollama/qwen:7b');
    assert.deepEqual(
      models.providers.map((p) => p.id),
      (await daemon.client.providers.list()).map((p) => p.id),
    );
    assert.ok(models.cards.every((c) => models.providers.some((p) => p.id === c.provider)));
    assert.deepEqual(models.roles, {});
    assert.deepEqual(models.apps, {});
    assert.deepEqual(
      Object.keys(models.effective),
      [...ROLE_KINDS],
      'chat, the kinds the cards answer on, the kinds apps need, then the utility role',
    );
    assert.deepEqual(models.effective.chat, { card: 'ollama/qwen:7b', source: 'recommended' });
    assert.deepEqual(models.effective.utility, { card: 'ollama/qwen:7b', source: 'recommended' });
    assert.deepEqual(models.effective.embedding, {
      card: 'ollama/embed-a:latest',
      source: 'recommended',
    });
    assert.deepEqual(models.effective.image, { card: null, reason: NOTHING('image') });
    assert.deepEqual(models.recommended, {
      chat: 'ollama/qwen:7b',
      embedding: 'ollama/embed-a:latest',
      image: null,
    });
    assert.deepEqual(Object.keys(models.appEffective).sort(), ['job-app', 'pick-app', 'pictures']);
    const pick = models.appEffective['pick-app']!;
    assert.deepEqual(Object.keys(pick).sort(), [...KINDS].sort());
    assert.deepEqual(pick.chat, {
      card: 'ollama/qwen:7b',
      source: 'recommended',
      candidates: ['ollama/qwen:7b', 'local-fake/model-a', 'local-fake/model-b'],
    });
    assert.deepEqual(pick.embedding, {
      card: 'ollama/embed-a:latest',
      source: 'recommended',
      candidates: ['ollama/embed-a:latest', 'ollama/embed-b:latest'],
    });
    assert.deepEqual(pick.image, { card: null, reason: NOTHING('image'), candidates: [] });
    assert.ok(
      !Object.keys(models.effective).includes('music'),
      'a kind no card answers on and no app needs is not named',
    );
  });

  test('setRole writes each kind’s role, and refuses a card of another kind or one not in the catalogue', async () => {
    let roles: unknown;
    const events = await daemon.collectEvents(async () => {
      roles = await daemon.client.models.setRole('chat', 'local-fake/model-b');
    });
    assert.deepEqual(roles, { chat: 'local-fake/model-b' });
    assert.ok(changed(events).includes('local-fake'));
    assert.deepEqual(await daemon.client.models.setRole('utility', 'local-fake/model-a'), {
      chat: 'local-fake/model-b',
      utility: 'local-fake/model-a',
    });
    assert.deepEqual(await daemon.client.models.setRole('embedding', 'ollama/embed-b:latest'), {
      chat: 'local-fake/model-b',
      utility: 'local-fake/model-a',
      embedding: 'ollama/embed-b:latest',
    });
    const models = await daemon.client.models.list();
    assert.deepEqual(models.effective.chat, { card: 'local-fake/model-b', source: 'role' });
    assert.deepEqual(models.effective.utility, { card: 'local-fake/model-a', source: 'role' });
    assert.deepEqual(models.effective.embedding, { card: 'ollama/embed-b:latest', source: 'role' });
    assert.deepEqual((await providersFile(daemon)).roles, models.roles);

    await refused(
      daemon.client.models.setRole('embedding', 'local-fake/model-a'),
      400,
      'invalid',
      '"local-fake/model-a" answers as chat, and the embedding role needs embedding',
    );
    await refused(
      daemon.client.models.setRole('utility', 'ollama/embed-a:latest'),
      400,
      'invalid',
      '"ollama/embed-a:latest" answers as embedding, and the utility role needs chat',
    );
    await refused(
      daemon.client.models.setRole('image', 'nope/x'),
      400,
      'invalid',
      'no model "nope/x" in the catalogue',
    );
    await refused(
      daemon.client.models.setRole('Bogus', 'local-fake/model-a'),
      400,
      'invalid',
      'no role "Bogus"',
    );
    await refused(
      daemon.client.models.setRole('separation', 'local-fake/model-a'),
      400,
      'invalid',
      '"local-fake/model-a" answers as chat, and the separation role needs separation',
    );
    const bad = await daemon.raw('PUT', '/models/roles/chat', { card: 5 });
    assert.equal(bad.status, 400);
    assert.deepEqual(bad.body, { error: 'invalid', message: 'card is an id or null' });

    assert.deepEqual(await daemon.client.models.setRole('utility', null), {
      chat: 'local-fake/model-b',
      embedding: 'ollama/embed-b:latest',
    });
    assert.deepEqual(
      (await daemon.client.models.list()).effective.utility,
      { card: 'local-fake/model-b', source: 'recommended' },
      'with no utility role the utility work runs on the chat choice',
    );
    await clearChoices(daemon);
    assert.deepEqual((await providersFile(daemon)).roles, {});
  });

  test('setAppCard gives one app its own card of a kind, and refuses what does not fit', async () => {
    await clearChoices(daemon);
    assert.deepEqual(
      await daemon.client.models.setAppCard('pick-app', 'chat', 'local-fake/model-b'),
      {
        'pick-app': { chat: 'local-fake/model-b' },
      },
    );
    const models = await daemon.client.models.list();
    assert.deepEqual(models.appEffective['pick-app']!.chat, {
      card: 'local-fake/model-b',
      source: 'app',
      candidates: ['ollama/qwen:7b', 'local-fake/model-a', 'local-fake/model-b'],
    });
    assert.deepEqual(models.appEffective['job-app']!.chat!.card, 'ollama/qwen:7b');
    assert.deepEqual((await providersFile(daemon)).apps, {
      'pick-app': { chat: 'local-fake/model-b' },
    });
    await refused(
      daemon.client.models.setAppCard('pick-app', 'utility', 'local-fake/model-a'),
      400,
      'invalid',
      'no kind "utility"',
    );
    await refused(
      daemon.client.models.setAppCard('pick-app', 'image', 'ollama/embed-a:latest'),
      400,
      'invalid',
      '"ollama/embed-a:latest" answers as embedding, and pick-app\'s image card needs image',
    );
    await refused(
      daemon.client.models.setAppCard('pick-app', 'chat', 'nope/x'),
      400,
      'invalid',
      'no model "nope/x" in the catalogue',
    );

    const plain = await fake(['plain-1']);
    await create(daemon, {
      kind: 'openai-compatible',
      label: 'No Tools',
      baseUrl: plain.openai,
      contextTokens: 1024,
    });
    await daemon.client.models.setAppCard('pick-app', 'chat', 'no-tools/plain-1');
    const after = await daemon.client.models.list();
    assert.deepEqual(after.appEffective['pick-app']!.chat, {
      card: null,
      reason:
        'The model chosen for Test pick-app, plain-1, is not a chat model that takes tool definitions.',
      candidates: ['ollama/qwen:7b', 'local-fake/model-a', 'local-fake/model-b'],
    });
    await clearChoices(daemon);
    await daemon.client.providers.remove('no-tools');
  });

  test('in a real turn the app’s card beats the role, and the conversation’s model beats both', async () => {
    await clearChoices(daemon);
    await daemon.client.models.setRole('chat', 'local-fake/model-a');
    const finished = (id: string, turns: number) =>
      daemon.waitFor(id, (es) => es.filter((e) => e.type === 'turn.finished').length >= turns);
    const say = (text: string) => ({ parts: [{ kind: 'text' as const, text }] });

    const first = await daemon.client.sessions.create({
      app: 'pick-app',
      message: say('on the role'),
    });
    await finished(first.id, 1);
    assert.equal(requestWith(local, 'on the role')?.model, 'model-a');

    await daemon.client.models.setAppCard('pick-app', 'chat', 'local-fake/model-b');
    const second = await daemon.client.sessions.create({
      app: 'pick-app',
      message: say('on the app card'),
    });
    await finished(second.id, 1);
    assert.equal(requestWith(local, 'on the app card')?.model, 'model-b');
    const entries = await daemon.client.sessions.entries(second.id);
    const answer = entries.find((e) => e.type === 'agent.message');
    assert.ok(answer?.type === 'agent.message');
    assert.equal(
      answer.parts.map((p) => (p.kind === 'text' ? p.text : '')).join(''),
      'Reply from model-b.',
    );

    await daemon.client.sessions.patch(second.id, { model: 'local-fake/model-a' });
    await daemon.client.sessions.post(second.id, {
      type: 'user.message',
      parts: say('on the conversation model').parts,
    });
    await finished(second.id, 2);
    assert.equal(requestWith(local, 'on the conversation model')?.model, 'model-a');

    await daemon.client.sessions.post(second.id, {
      type: 'user.message',
      parts: say('still the conversation model').parts,
    });
    await finished(second.id, 3);
    assert.equal(requestWith(local, 'still the conversation model')?.model, 'model-a');

    await daemon.client.models.setAppCard('pick-app', 'chat', null);
    await daemon.client.models.setRole('chat', 'local-fake/model-b');
    const third = await daemon.client.sessions.create({
      app: 'pick-app',
      message: say('back on the role'),
    });
    await finished(third.id, 1);
    assert.equal(requestWith(local, 'back on the role')?.model, 'model-b');
    await clearChoices(daemon);
  });
});

describe('completions', () => {
  test('a completion on a named card streams its deltas and sends the request as the wire needs it', async () => {
    local.onChat((body) =>
      JSON.stringify(body.messages).includes('Complete me.')
        ? {
            reasoning: 'Let me think.',
            text: 'Here is the answer.',
            usage: { prompt: 12, completion: 5 },
          }
        : undefined,
    );
    try {
      const schema = { type: 'object', properties: { a: { type: 'string' } } };
      const deltas = await collect(daemon.client, {
        model: 'local-fake/model-a',
        messages: [
          { role: 'system', content: 'Be brief.' },
          { role: 'user', content: 'Complete me.' },
        ],
        sampling: { maxTokens: 64, temperature: 0.2, topP: 0.9 },
        reasoning: 'high',
        format: { name: 'answer', schema },
      });
      assert.equal(textOf(deltas, true), 'Let me think.');
      assert.equal(textOf(deltas), 'Here is the answer.');
      const kinds = deltas.map((d) =>
        'text' in d ? (d.reasoning ? 'reasoning' : 'text') : 'done',
      );
      assert.deepEqual(
        [...new Set(kinds)],
        ['reasoning', 'text', 'done'],
        'the reasoning streams before the answer, and the done frame closes it',
      );
      assert.ok(deltas.slice(0, -1).every((d) => 'text' in d));
      assert.deepEqual(deltas.at(-1), {
        done: true,
        usage: { input: 12, output: 5 },
        stop: 'end_turn',
      });
      assert.deepEqual(local.to('/v1/chat/completions').at(-1)!.body, {
        model: 'model-a',
        stream: true,
        stream_options: { include_usage: true },
        messages: [
          { role: 'system', content: 'Be brief.' },
          { role: 'user', content: 'Complete me.' },
        ],
        max_tokens: 64,
        temperature: 0.2,
        top_p: 0.9,
        reasoning_effort: 'high',
        response_format: { type: 'json_schema', json_schema: { name: 'answer', schema } },
      });
    } finally {
      local.onChat(null);
    }
  });

  test('tools go out as functions, and a tool call comes back whole on the last frame', async () => {
    local.onChat((body) =>
      JSON.stringify(body.messages).includes('Use the tool.')
        ? { toolCalls: [{ name: 'lookup', arguments: '{"word":"hearth"}' }] }
        : undefined,
    );
    try {
      const parameters = {
        type: 'object',
        properties: { word: { type: 'string' } },
        required: ['word'],
      };
      const deltas = await collect(daemon.client, {
        model: 'local-fake/model-b',
        messages: [
          { role: 'user', content: 'Earlier.' },
          {
            role: 'assistant',
            content: '',
            toolCalls: [{ id: 'call_1', name: 'lookup', arguments: '{"word":"fire"}' }],
          },
          { role: 'tool', content: 'fire: heat and light', toolCallId: 'call_1' },
          { role: 'user', content: 'Use the tool.' },
        ],
        tools: [{ name: 'lookup', description: 'Looks a word up.', parameters }],
      });
      assert.deepEqual(deltas, [
        {
          done: true,
          toolCalls: [{ id: 'call_fake_0', name: 'lookup', arguments: '{"word":"hearth"}' }],
          usage: { input: 20, output: 4 },
          stop: 'tool_calls',
        },
      ]);
      const sent = local.to('/v1/chat/completions').at(-1)!.body!;
      assert.deepEqual(sent.tools, [
        {
          type: 'function',
          function: { name: 'lookup', description: 'Looks a word up.', parameters },
        },
      ]);
      assert.deepEqual(sent.messages, [
        { role: 'user', content: 'Earlier.' },
        {
          role: 'assistant',
          content: '',
          tool_calls: [
            {
              id: 'call_1',
              type: 'function',
              function: { name: 'lookup', arguments: '{"word":"fire"}' },
            },
          ],
        },
        { role: 'tool', content: 'fire: heat and light', tool_call_id: 'call_1' },
        { role: 'user', content: 'Use the tool.' },
      ]);
    } finally {
      local.onChat(null);
    }
  });

  test('without a named card a completion runs on the app’s card, else on the chat role; a view names a card, and completes for its own app only', async () => {
    await clearChoices(daemon);
    await daemon.client.models.setRole('chat', 'local-fake/model-a');
    await daemon.client.models.setAppCard('pick-app', 'chat', 'local-fake/model-b');
    await collect(daemon.client, { messages: user('for the app'), app: 'pick-app' });
    assert.equal(requestWith(local, 'for the app')?.model, 'model-b');
    await collect(daemon.client, { messages: user('for nobody') });
    assert.equal(requestWith(local, 'for nobody')?.model, 'model-a');
    await collect(daemon.client, { messages: user('for an app with no card'), app: 'job-app' });
    assert.equal(requestWith(local, 'for an app with no card')?.model, 'model-a');

    const { client: viewClient } = await hostView(daemon, 'pick-app');
    await collect(viewClient, {
      messages: user('a view names a card'),
      model: 'local-fake/model-a',
    });
    assert.equal(requestWith(local, 'a view names a card')?.model, 'model-a');
    await collect(viewClient, { messages: user('a view names an app'), app: 'job-app' });
    assert.equal(requestWith(local, 'a view names an app')?.model, 'model-b');
    const misfit = await daemon.raw('POST', '/models/complete', {
      messages: user('on an embedding card'),
      model: 'ollama/embed-a:latest',
    });
    assert.deepEqual(
      [misfit.status, misfit.body],
      [
        503,
        {
          error: 'unavailable',
          message: 'ollama/embed-a:latest cannot run: it answers as embedding, not chat',
        },
      ],
    );
    await clearChoices(daemon);
  });

  test('a completion that cannot start is refused in words', async () => {
    await clearChoices(daemon);
    const cases: [Record<string, unknown>, number, string, string][] = [
      [{}, 400, 'invalid', 'messages is required'],
      [{ messages: [] }, 400, 'invalid', 'messages is required'],
      [{ messages: user('x'), format: {} }, 400, 'invalid', 'format names a schema'],
      [
        { messages: user('x'), model: 'nope/x' },
        503,
        'unavailable',
        'nope/x cannot run: no provider on this computer serves it',
      ],
      [
        { messages: user('x'), model: 'ollama/embed-a:latest' },
        503,
        'unavailable',
        'ollama/embed-a:latest cannot run: it answers as embedding, not chat',
      ],
    ];
    for (const [body, status, error, message] of cases) {
      const answer = await daemon.raw('POST', '/models/complete', body);
      assert.equal(answer.status, status, JSON.stringify(body));
      assert.deepEqual(answer.body, { error, message });
    }
    const windowless = await fake(['nw-1']);
    await create(daemon, {
      kind: 'openai-compatible',
      label: 'No Window',
      baseUrl: windowless.openai,
    });
    const named = await daemon.raw('POST', '/models/complete', {
      messages: user('x'),
      model: 'no-window/nw-1',
    });
    assert.equal(named.status, 503);
    assert.deepEqual(named.body, {
      error: 'unavailable',
      message: 'no-window/nw-1 cannot run: it states no context window',
    });
    await daemon.client.models.setAppCard('pick-app', 'chat', 'no-window/nw-1');
    const forApp = await daemon.raw('POST', '/models/complete', {
      messages: user('x'),
      app: 'pick-app',
    });
    assert.equal(forApp.status, 503);
    assert.deepEqual(forApp.body, {
      error: 'unavailable',
      message:
        'The model chosen for Test pick-app, nw-1, is not available: it states no context window. Pick another one in Settings.',
    });
    assert.equal(windowless.to('/v1/chat/completions').length, 0, 'nothing was sent');
    await clearChoices(daemon);
    await daemon.client.providers.remove('no-window');
  });

  test('a provider that refuses a completion ends the stream with its words, and its row says why until a check', async () => {
    await clearChoices(daemon);
    const flaky = await fake(['f-1']);
    await create(daemon, {
      kind: 'openai-compatible',
      label: 'Flaky',
      baseUrl: flaky.openai,
      contextTokens: 1024,
    });
    flaky.onChat(() => ({
      failure: {
        status: 401,
        body: JSON.stringify({ error: { message: 'The key was revoked.' } }),
      },
    }));
    let deltas: CompletionDelta[] = [];
    const events = await daemon.collectEvents(async () => {
      deltas = await collect(daemon.client, { messages: user('x'), model: 'flaky/f-1' });
    });
    assert.deepEqual(deltas, [{ done: true, stop: 'error', error: 'The key was revoked.' }]);
    assert.ok(changed(events).includes('flaky'), 'the row moved, and the windows were told');
    const refused = (await row(daemon, 'flaky'))!;
    assert.equal(refused.status, 'unauthenticated');
    assert.equal(refused.message, 'The key was revoked.');
    assert.deepEqual(
      (await cardsOf(daemon, 'flaky')).map((c) => [c.id, c.state]),
      [['flaky/f-1', 'ready']],
      'the card stays listed, so the person sees which one stopped',
    );
    const named = await daemon.raw('POST', '/models/complete', {
      messages: user('x'),
      model: 'flaky/f-1',
    });
    assert.equal(named.status, 503);
    assert.deepEqual(named.body, {
      error: 'unavailable',
      message: 'flaky/f-1 cannot run: The key was revoked.',
    });
    await daemon.client.models.setRole('chat', 'flaky/f-1');
    assert.deepEqual((await daemon.client.models.list()).effective.chat, {
      card: null,
      reason:
        'The chat model, f-1, is not available: The key was revoked. Pick another one in Settings.',
    });

    const checked = await daemon.client.providers.check('flaky');
    assert.equal(checked.status, 'ready');
    assert.equal(checked.message, undefined);

    flaky.onChat(() => ({
      failure: { status: 500, body: JSON.stringify({ error: { message: 'the engine crashed' } }) },
    }));
    assert.deepEqual(await collect(daemon.client, { messages: user('x') }), [
      { done: true, stop: 'error', error: 'the engine crashed' },
    ]);
    const crashed = (await row(daemon, 'flaky'))!;
    assert.equal(crashed.status, 'ready', 'one failed request leaves the provider serving');
    assert.equal(crashed.message, 'the engine crashed');
    flaky.onChat(null);
    await collect(daemon.client, { messages: user('x') });
    const answered = (await row(daemon, 'flaky'))!;
    assert.equal(answered.status, 'ready');
    assert.equal(answered.message, undefined, 'the next answer clears the words');
    await clearChoices(daemon);
    await daemon.client.providers.remove('flaky');
  });

  test('aborting a completion hangs up on the provider, and its row stays ready', async () => {
    local.onChat((body) =>
      JSON.stringify(body.messages).includes('Talk slowly.')
        ? { text: 'word '.repeat(60), chunkDelayMs: 100 }
        : undefined,
    );
    try {
      const controller = new AbortController();
      const got: CompletionDelta[] = [];
      try {
        for await (const delta of daemon.client.models.complete(
          { messages: user('Talk slowly.'), model: 'local-fake/model-a' },
          controller.signal,
        )) {
          got.push(delta);
          if (got.length === 2) controller.abort();
        }
      } catch {
        // The aborted read ends here or quietly.
      }
      assert.ok(got.length >= 2 && got.length < 60, `the read stopped early, after ${got.length}`);
      assert.ok(
        got.every((d) => 'text' in d),
        'no done frame reached the caller',
      );
      const sent = local
        .to('/v1/chat/completions')
        .find((s) => JSON.stringify(s.body?.messages).includes('Talk slowly.'))!;
      await until(
        () => (sent.aborted ? true : undefined),
        () => 'the provider to see the request hang up',
        10_000,
      );
      assert.equal(sent.finished, false, 'the reply was cut before its end');
      const after = (await row(daemon, 'local-fake'))!;
      assert.equal(after.status, 'ready');
      assert.equal(after.message, undefined);
    } finally {
      local.onChat(null);
    }
  });
});

describe('jobs', () => {
  test('an embedding job runs on the app’s card, reports each move, and keeps its vectors as the app’s asset', async () => {
    await clearChoices(daemon);
    await daemon.client.models.setRole('embedding', 'ollama/embed-a:latest');
    await daemon.client.models.setAppCard('job-app', 'embedding', 'ollama/embed-b:latest');
    ollama.onEmbed(() => ({
      vectors: [
        [0.5, 0.25],
        [1, 0],
      ],
    }));
    let submitted: { status: number; body: unknown } | undefined;
    let done: Job | undefined;
    const events = await daemon.collectEvents(async () => {
      submitted = await daemon.raw('POST', '/models/jobs', {
        kind: 'embedding',
        input: { texts: ['first', 'second'] },
        app: 'job-app',
      });
      done = await ended(daemon, (submitted.body as Job).id);
    });
    ollama.onEmbed(null);
    assert.equal(submitted!.status, 202);
    const { id, submittedAt, ...queued } = submitted!.body as Job;
    assert.match(id, /^[0-9a-f]{16}$/);
    assert.ok(!Number.isNaN(Date.parse(submittedAt)));
    const { finishedAt, outputs, ...rest } = done!;
    assert.deepEqual(rest, {
      id,
      kind: 'embedding',
      app: 'job-app',
      model: 'ollama/embed-b:latest',
      priority: 'interactive',
      status: 'completed',
      submittedAt,
    });
    assert.ok(Date.parse(finishedAt!) >= Date.parse(submittedAt));
    assert.equal(outputs?.length, 1);
    const [output] = outputs!;
    assert.deepEqual(
      { ...output, asset: undefined },
      {
        name: 'embeddings.json',
        mediaType: 'application/json',
        asset: undefined,
      },
    );
    assert.deepEqual(moves(events, id), ['queued', 'running', 'completed']);
    assert.deepEqual(ollama.to('/v1/embeddings').at(-1)!.body, {
      model: 'embed-b:latest',
      input: ['first', 'second'],
    });

    const asset = await daemon.raw('GET', `/assets/${output!.asset}`);
    assert.equal(asset.status, 200);
    assert.equal(asset.text, '[[0.5,0.25],[1,0]]', 'the vectors in the order of the texts');
    assert.deepEqual(
      queued,
      {
        kind: 'embedding',
        app: 'job-app',
        model: 'ollama/embed-b:latest',
        priority: 'interactive',
        status: 'queued',
      },
      'the submit answers the job as submitted, queued',
    );

    const named = await daemon.client.jobs.submit({
      kind: 'embedding',
      input: { texts: ['on the named card'] },
      model: 'ollama/embed-a:latest',
      app: 'job-app',
    });
    assert.equal(named.model, 'ollama/embed-a:latest', 'a named card beats the app’s card');
    assert.equal((await ended(daemon, named.id)).status, 'completed');
    assert.equal(ollama.to('/v1/embeddings').at(-1)!.body?.model, 'embed-a:latest');
  });

  test('without an app card the job runs on the role; a job for a conversation belongs to it', async () => {
    await daemon.client.models.setAppCard('job-app', 'embedding', null);
    const session = await daemon.client.sessions.create({ app: 'job-app' });
    const job = await daemon.client.jobs.submit({
      kind: 'embedding',
      input: { texts: ['in a conversation'] },
      app: 'job-app',
      session: session.id,
    });
    assert.equal(job.session, session.id);
    assert.equal(job.model, 'ollama/embed-a:latest');
    const done = await ended(daemon, job.id);
    assert.equal(done.status, 'completed');
    assert.equal(ollama.to('/v1/embeddings').at(-1)!.body?.model, 'embed-a:latest');
    const kept = done.outputs![0]!.asset!;
    assert.equal((await daemon.raw('GET', `/assets/${kept}`)).text, '[[0,17]]');
    await refused(
      daemon.client.jobs.submit({
        kind: 'embedding',
        input: { texts: ['x'] },
        app: 'job-app',
        session: 'no-such-session',
      }),
      404,
      'not-found',
      'no such session',
    );
  });

  test('a job the provider fails ends failed with the provider’s words', async () => {
    ollama.onEmbed(() => ({
      failure: {
        status: 500,
        body: JSON.stringify({ error: { message: 'the embedding runner crashed' } }),
      },
    }));
    let done: Job | undefined;
    const events = await daemon.collectEvents(async () => {
      const job = await daemon.client.jobs.submit({
        kind: 'embedding',
        input: { texts: ['x'] },
        app: 'job-app',
      });
      done = await ended(daemon, job.id);
    });
    ollama.onEmbed(null);
    assert.equal(done!.status, 'failed');
    assert.equal(done!.error, 'the embedding runner crashed');
    assert.equal(done!.outputs, undefined);
    assert.ok(done!.finishedAt);
    assert.deepEqual(moves(events, done!.id), ['queued', 'running', 'failed']);
  });

  test('cancelling a running job hangs up on the provider and ends it cancelled', async () => {
    ollama.onEmbed(() => ({ hang: true }));
    let done: Job | undefined;
    let cancelled: Job | undefined;
    const before = ollama.to('/v1/embeddings').length;
    const events = await daemon.collectEvents(async () => {
      const job = await daemon.client.jobs.submit({
        kind: 'embedding',
        input: { texts: ['slow'] },
        app: 'job-app',
      });
      await until(
        () => (ollama.to('/v1/embeddings').length > before ? true : undefined),
        () => 'the provider to receive the job',
      );
      cancelled = await daemon.client.jobs.cancel(job.id);
      done = await ended(daemon, job.id);
    });
    ollama.onEmbed(null);
    assert.equal(cancelled!.id, done!.id);
    assert.equal(done!.status, 'cancelled');
    assert.equal(done!.error, undefined);
    assert.equal(done!.outputs, undefined);
    assert.ok(done!.finishedAt);
    assert.deepEqual(moves(events, done!.id), ['queued', 'running', 'cancelled']);
    const sent = ollama.to('/v1/embeddings').at(-1)!;
    await until(
      () => (sent.aborted ? true : undefined),
      () => 'the provider to see the job hang up',
      10_000,
    );
    assert.equal((await daemon.client.jobs.cancel(done!.id)).status, 'cancelled');

    const quick = await daemon.client.jobs.submit({
      kind: 'embedding',
      input: { texts: ['quick'] },
      app: 'job-app',
    });
    const completed = await ended(daemon, quick.id);
    assert.equal(completed.status, 'completed');
    assert.deepEqual(
      await daemon.client.jobs.cancel(quick.id),
      completed,
      'an ended job stays as it ended',
    );
  });

  test('a job states its kind, its input and its app; a kind no model runs, a card that does not fit and an input its card does not take are refused in words', async () => {
    const cases: [Record<string, unknown>, number, string, string][] = [
      [
        { kind: 'chat', input: {}, app: 'job-app' },
        400,
        'invalid',
        'a chat request is a completion, not a job',
      ],
      [{ kind: 'Image!', input: {}, app: 'job-app' }, 400, 'invalid', 'kind is a kind word'],
      [{ kind: 'embedding', app: 'job-app' }, 400, 'invalid', 'input is an object'],
      [{ kind: 'embedding', input: ['x'], app: 'job-app' }, 400, 'invalid', 'input is an object'],
      [{ kind: 'embedding', input: { texts: ['x'] } }, 400, 'invalid', 'app is required'],
      [
        { kind: 'embedding', input: { texts: ['x'] }, app: 'job-app', model: 5 },
        400,
        'invalid',
        'model is a card id',
      ],
      [
        {
          kind: 'embedding',
          input: { texts: ['x'] },
          app: 'job-app',
          save: { root: 'data', path: 'out' },
        },
        400,
        'invalid',
        "save names a mount of an app's backend; this request keeps its outputs as assets",
      ],
      [
        { kind: 'embedding', input: { texts: [] }, app: 'job-app' },
        400,
        'invalid',
        'the field "texts" of the input must NOT have fewer than 1 items',
      ],
      [
        { kind: 'embedding', input: { texts: ['x'], size: 3 }, app: 'job-app' },
        400,
        'invalid',
        'the input must NOT have additional properties (size)',
      ],
      [
        { kind: 'embedding', input: { texts: ['x'] }, app: 'job-app', model: 'local-fake/model-a' },
        503,
        'unavailable',
        'local-fake/model-a cannot run: it answers as chat, not embedding',
      ],
      [
        { kind: 'embedding', input: { texts: ['x'] }, app: 'job-app', model: 'nope/x' },
        503,
        'unavailable',
        'nope/x cannot run: no provider on this computer serves it',
      ],
      [
        { kind: 'image', input: { prompt: 'a hearth' }, app: 'job-app' },
        503,
        'unavailable',
        NOTHING('image'),
      ],
      [
        { kind: 'music', input: { prompt: 'x', seconds: 5 }, app: 'job-app' },
        503,
        'unavailable',
        NOTHING('music'),
      ],
      [
        { kind: 'speech', input: { text: 'x' }, app: 'job-app' },
        503,
        'unavailable',
        NOTHING('speech'),
      ],
      [
        { kind: 'transcription', input: { audio: 'x' }, app: 'job-app' },
        503,
        'unavailable',
        NOTHING('transcription'),
      ],
      [
        { kind: 'separation', input: {}, app: 'job-app' },
        503,
        'unavailable',
        NOTHING('separation'),
      ],
    ];
    for (const [body, status, error, message] of cases) {
      const answer = await daemon.raw('POST', '/models/jobs', body);
      assert.equal(answer.status, status, JSON.stringify(body));
      assert.deepEqual(answer.body, { error, message });
    }
    await refused(daemon.client.jobs.get('0000000000000000'), 404, 'not-found', 'no such job');
    await refused(daemon.client.jobs.cancel('0000000000000000'), 404, 'not-found', 'no such job');
  });

  test('a view lists and submits for its own app and reaches no other app’s job', async () => {
    const theirs = await daemon.client.jobs.submit({
      kind: 'embedding',
      input: { texts: ['theirs'] },
      app: 'job-app',
    });
    await ended(daemon, theirs.id);
    const { client: viewClient } = await hostView(daemon, 'pick-app');
    const mine = await viewClient.jobs.submit({
      kind: 'embedding',
      input: { texts: ['mine'] },
      model: 'ollama/embed-b:latest',
      app: 'job-app',
    });
    assert.equal(mine.app, 'pick-app', 'a view’s job is its own app’s, whatever it names');
    assert.equal(mine.model, 'ollama/embed-b:latest', 'a view names the card its job runs on');
    await daemon.client.models.setAppCard('pick-app', 'embedding', 'ollama/embed-b:latest');
    const listed = await viewClient.models.cards({ app: 'job-app', kind: 'embedding' });
    assert.deepEqual(
      listed.cards.map((c) => c.id),
      ['ollama/embed-a:latest', 'ollama/embed-b:latest'],
    );
    assert.deepEqual(
      listed.chosen,
      { embedding: { card: 'ollama/embed-b:latest', source: 'app' } },
      'a view lists for its own app, whatever it names',
    );
    for (const [path, status, error, message] of [
      ['/models/cards', 400, 'invalid', 'app is required'],
      ['/models/cards?app=nobody', 404, 'not-found', 'no enabled app "nobody"'],
      ['/models/cards?app=job-app&kind=Bad!', 400, 'invalid', 'kind is a kind word'],
    ] as const) {
      const answer = await daemon.raw('GET', path);
      assert.deepEqual([answer.status, answer.body], [status, { error, message }], path);
    }
    assert.equal((await ended(daemon, mine.id)).status, 'completed');
    assert.equal((await viewClient.jobs.get(mine.id)).id, mine.id);
    await refused(viewClient.jobs.get(theirs.id), 403, 'scope', 'a view reaches its own app only');
    await refused(
      viewClient.jobs.cancel(theirs.id),
      403,
      'scope',
      'a view reaches its own app only',
    );
    await clearChoices(daemon);
  });
});

/** A backend that lists the cards it may name and runs one job, waited
 *  for until it ends. */
const MAKER = `'use strict';
let ctx;
const heard = [];
const settled = async (job) => {
  while (job.status === 'queued' || job.status === 'running') {
    await new Promise((resolve) => setTimeout(resolve, 100));
    job = await ctx.jobs.get(job.id);
  }
  return job;
};
const attempt = async (fn) => {
  try {
    return { ok: await fn() };
  } catch (e) {
    return { error: e.message };
  }
};
module.exports = {
  activate(context) {
    ctx = context;
    ctx.models.on('chosen', (choice) => heard.push(choice));
  },
  tools: {
    cards: (params) => attempt(() => ctx.models.list(params)),
    make: (params) => attempt(async () => settled(await ctx.jobs.submit(params.request))),
    chosen: () => ({ ok: heard.splice(0) }),
  },
};
`;

describe('a backend’s models and jobs', () => {
  const open = { type: 'object', properties: {} };
  const tool = (name: string) => ({
    name,
    title: name,
    description: `The ${name} of the maker.`,
    input: open,
    mutating: false,
    outbound: false,
  });

  before(async () => {
    await linkApp(
      daemon,
      await writeApp(
        daemon,
        {
          id: 'maker',
          name: 'Maker',
          version: '1.0.0',
          description: 'A backend that runs jobs.',
          environment: { kind: 'process' },
          uses: ['models', 'jobs'],
          tools: [tool('cards'), tool('make'), tool('chosen')],
          capabilities: { tools: ['cards', 'make', 'chosen'] },
        },
        { 'backend.js': MAKER },
      ),
    );
  });

  const call = async (name: string, args: Record<string, unknown>) =>
    (await daemon.client.capabilities.call('maker', `maker_${name}`, args)).structured as {
      ok?: unknown;
      error?: string;
    };

  test('a backend lists the usable cards of a kind and a task, with its choice of each kind', async () => {
    await clearChoices(daemon);
    await daemon.client.models.setAppCard('maker', 'embedding', 'ollama/embed-b:latest');
    const listed = (await call('cards', { kind: 'embedding' })).ok as ModelList;
    assert.deepEqual(
      listed.cards.map((c) => [c.id, c.jobs]),
      [
        ['ollama/embed-a:latest', EMBEDDING_JOBS],
        ['ollama/embed-b:latest', EMBEDDING_JOBS],
      ],
    );
    assert.deepEqual(listed.chosen, {
      embedding: { card: 'ollama/embed-b:latest', source: 'app' },
    });
    const all = (await call('cards', {})).ok as ModelList;
    assert.ok(all.cards.length > 2);
    assert.ok(
      all.cards.every((c) => c.state === 'ready'),
      'every card is one a request can run on',
    );
    assert.deepEqual(
      all.cards.filter((c) => c.kind === 'embedding').map((c) => c.id),
      ['ollama/embed-a:latest', 'ollama/embed-b:latest'],
    );
    assert.deepEqual(Object.keys(all.chosen), ['chat', 'embedding']);
    assert.deepEqual((await call('cards', { task: 'text-generation' })).ok, {
      cards: [],
      chosen: all.chosen,
    });
    assert.deepEqual(await call('cards', { kind: 'Image!' }), { error: '"kind" is a kind word' });
    await clearChoices(daemon);
  });

  test('the person’s choice of the app’s model of a kind reaches the event stream and the running backend, with what list answers in chosen; a refused choice tells nothing', async () => {
    await clearChoices(daemon);
    // The call starts the backend, which hears only while it runs, and
    // empties what it heard so far.
    await call('chosen', {});
    const choiceNow = async () =>
      ((await call('cards', { kind: 'embedding' })).ok as ModelList).chosen.embedding;
    const heard = (what: string) =>
      until(
        async () => {
          const got = (await call('chosen', {})).ok as unknown[];
          return got.length > 0 ? got : undefined;
        },
        () => what,
      );
    const recorder = await Recorder.open(daemon);
    try {
      const told = (mark: number) =>
        recorder.waitFor((e) => e.type === 'model.chosen' && e.app === 'maker', mark);

      let mark = recorder.events.length;
      await daemon.client.models.setAppCard('maker', 'embedding', 'ollama/embed-b:latest');
      const picked = { card: 'ollama/embed-b:latest', source: 'app' };
      assert.deepEqual(await choiceNow(), picked);
      assert.deepEqual(await told(mark), {
        type: 'model.chosen',
        app: 'maker',
        kind: 'embedding',
        chosen: picked,
      });
      assert.deepEqual(await heard('the backend to hear the pick'), [
        { kind: 'embedding', chosen: picked },
      ]);

      mark = recorder.events.length;
      await daemon.client.models.setAppCard('maker', 'embedding', null);
      const fallen = await choiceNow();
      assert.notDeepEqual(fallen, picked, 'the kind is the default’s again');
      assert.deepEqual(await told(mark), {
        type: 'model.chosen',
        app: 'maker',
        kind: 'embedding',
        chosen: fallen,
      });
      assert.deepEqual(await heard('the backend to hear the default'), [
        { kind: 'embedding', chosen: fallen },
      ]);

      mark = await recorder.sync();
      await refused(
        daemon.client.models.setAppCard('maker', 'embedding', 'local-fake/model-a'),
        400,
        'invalid',
      );
      const after = await recorder.sync();
      assert.deepEqual(
        recorder.events.slice(mark, after).filter((e) => e.type === 'model.chosen'),
        [],
        'a refused choice tells nothing',
      );
      assert.deepEqual((await call('chosen', {})).ok, []);
    } finally {
      await recorder.close();
    }
  });

  test('a job a backend submits runs on the card it names and writes its outputs into a folder of its data mount', async () => {
    const saved = (await call('make', {
      request: {
        kind: 'embedding',
        input: { texts: ['saved'] },
        model: 'ollama/embed-b:latest',
        save: { root: 'data', path: 'out' },
      },
    })) as { ok: Job };
    assert.equal(saved.ok.status, 'completed', JSON.stringify(saved));
    assert.equal(saved.ok.model, 'ollama/embed-b:latest');
    assert.deepEqual(saved.ok.outputs, [
      { name: 'embeddings.json', mediaType: 'application/json', path: 'out/embeddings.json' },
    ]);
    const file = join(daemon.dataRoot, 'app-data', 'maker', 'out', 'embeddings.json');
    assert.equal(await readFile(file, 'utf8'), '[[0,5]]');
    const again = (await call('make', {
      request: {
        kind: 'embedding',
        input: { texts: ['once again'] },
        save: { root: 'data', path: 'out' },
      },
    })) as { ok: Job };
    assert.equal(again.ok.status, 'completed');
    assert.equal(await readFile(file, 'utf8'), '[[0,10]]', 'an output replaces the file before it');
    assert.equal(again.ok.model, 'ollama/embed-a:latest');

    const refusals: [Record<string, unknown>, string][] = [
      [
        { kind: 'embedding', input: { texts: ['x'] }, save: { root: 'elsewhere', path: 'out' } },
        'capability.denied: this tool is not declared mutating',
      ],
      [
        { kind: 'embedding', input: { texts: ['x'] }, save: { root: 'data', path: '../out' } },
        '"../out" leaves the mount',
      ],
      [
        { kind: 'embedding', input: { texts: ['x'] }, model: 'local-fake/model-a' },
        'local-fake/model-a cannot run: it answers as chat, not embedding',
      ],
      [
        { kind: 'embedding', input: { texts: 'x' } },
        'the field "texts" of the input must be array',
      ],
      [{ kind: 'chat', input: {} }, 'a chat request is a completion, not a job'],
    ];
    for (const [request, error] of refusals) {
      assert.deepEqual(await call('make', { request }), { error }, JSON.stringify(request));
    }
  });
});

describe('this device’s Server while it does not run', () => {
  test('reading this device’s library is refused as unavailable, in words', async () => {
    const answer = await daemon.raw('GET', '/models/device');
    assert.deepEqual(
      [answer.status, (answer.body as { error?: string }).error],
      [503, 'unavailable'],
      `the library read answered ${answer.status} ${answer.text}`,
    );
    assert.ok((answer.body as { message: string }).message.length > 0);
  });

  test('a download is refused as unavailable, in words', async () => {
    const answer = await daemon.raw('POST', '/models/pull', { card: 'hearthd/qwen3-4b' });
    assert.deepEqual(
      [answer.status, (answer.body as { error?: string }).error],
      [503, 'unavailable'],
      `the download answered ${answer.status} ${answer.text}`,
    );
    assert.ok((answer.body as { message: string }).message.length > 0);
  });

  test('a download names a card of this device; another provider’s card is downloaded there', async () => {
    const none = await daemon.raw('POST', '/models/pull', {});
    assert.equal(none.status, 400);
    assert.deepEqual(none.body, { error: 'invalid', message: 'card is required' });
    await refused(
      daemon.client.models.pull('local-fake/model-a'),
      403,
      'refused',
      'local-fake/model-a is served by Local Fake; its models are downloaded there',
    );
    await refused(
      daemon.client.models.pull('ollama/qwen:7b'),
      403,
      'refused',
      'ollama/qwen:7b is served by Ollama; its models are downloaded there',
    );
  });
});

describe('what a view reaches', () => {
  test('a view reaches none of the model choices or the person’s settings', async () => {
    const view = await hostView(daemon, 'pick-app');
    for (const [method, path, body] of [
      ['GET', '/models', undefined],
      ['POST', '/models/warm', { app: 'pick-app' }],
      ['PUT', '/models/roles/chat', { card: null }],
      ['PUT', '/models/apps/pick-app/chat', { card: null }],
      ['GET', '/models/providers', undefined],
      [
        'POST',
        '/models/providers',
        { kind: 'openai-compatible', label: 'x', baseUrl: local.openai },
      ],
      ['PATCH', '/models/providers/local-fake', { label: 'x' }],
      ['DELETE', '/models/providers/local-fake', undefined],
      ['POST', '/models/providers/local-fake/check', undefined],
      ['GET', '/models/device', undefined],
      ['POST', '/models/pull', { card: 'hearthd/x' }],
    ] as const) {
      const answer = await daemon.raw(method, view.path(path), body);
      assert.equal(answer.status, 404, `${method} ${path}`);
      assert.deepEqual(
        answer.body,
        { error: 'not-found', message: `a view reaches no ${method} ${path}` },
        `${method} ${path}`,
      );
    }
    assert.equal((await row(daemon, 'local-fake'))!.label, 'Local Fake');
  });
});

describe('a runtime that stops', () => {
  test('a runtime whose server stops lists as stopped while it is installed, and is gone when it is not', async () => {
    await daemon.client.models.setRole('embedding', 'ollama/embed-a:latest');
    await ollama.close();
    const list = await daemon.client.providers.list();
    const found = list.find((p) => p.id === 'ollama');
    if (ollamaInstalled()) {
      const message =
        'Ollama is installed, and it is not running. Open Ollama to use its models here.';
      assert.equal(found?.status, 'stopped');
      assert.equal(found?.message, message);
      const models = await daemon.client.models.list();
      assert.deepEqual(
        models.cards.filter((c) => c.provider === 'ollama').map((c) => [c.id, c.state]),
        [
          ['ollama/qwen:7b', 'unavailable'],
          ['ollama/embed-a:latest', 'unavailable'],
          ['ollama/embed-b:latest', 'unavailable'],
        ],
        'its models stay listed and cannot run',
      );
      assert.deepEqual(models.effective.embedding, {
        card: null,
        reason: `The embedding model, embed-a:latest, is not available: ${message} Pick another one in Settings.`,
      });
      const job = await daemon.raw('POST', '/models/jobs', {
        kind: 'embedding',
        input: { texts: ['x'] },
        app: 'job-app',
      });
      assert.equal(job.status, 503);
      assert.deepEqual(job.body, {
        error: 'unavailable',
        message: `The embedding model, embed-a:latest, is not available: ${message} Pick another one in Settings.`,
      });
    } else {
      assert.equal(
        found,
        undefined,
        'a runtime that is neither running nor installed leaves no row',
      );
    }
    await clearChoices(daemon);
  });
});
