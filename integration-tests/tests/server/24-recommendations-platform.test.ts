/**
 * The Server's recommendations as the platform and an app read them, on the
 * real Server and the real daemon: each kind's cards best first in every state, a
 * card's limiting licence, the utility work on the row the first install names
 * where it is ready, and `ctx.models.recommended` in an app's backend.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { startDaemon, type Daemon } from '../../lib/daemon.ts';
import { linkApp, writeApp } from '../../lib/fixtures.ts';
import { fixedAnswer, ModelsApi } from '../../lib/models-api.ts';
import { startServer, type Server, type Cache } from '../../lib/server.ts';

let api: ModelsApi;
let server: Server;
let cache: Cache;
let daemon: Daemon;

before(async () => {
  api = await new ModelsApi().start();
  const answer = fixedAnswer();
  answer.kinds.music![1] = {
    ...answer.kinds.music![1]!,
    license: { name: 'CC BY-NC 4.0', commercial: false },
  };
  api.answer = answer;
  ({ server, cache } = await startServer({
    models: ['chat'],
    stage: (s) => {
      s.env = { HEARTHSCALE_MODELS_API: api.url };
    },
  }));
  daemon = await startDaemon({ server: true });
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'asker',
        name: 'Test asker',
        version: '1.0.0',
        description: 'An app that asks which models are recommended.',
        environment: { kind: 'process' },
        uses: ['models'],
        models: { separation: { required: false, recommend: 'best' } },
        tools: [
          {
            name: 'best',
            title: 'Best',
            description: 'The recommended models of the kind this app runs.',
            input: { type: 'object', properties: {} },
            mutating: false,
            outbound: false,
            visibility: ['app'],
          },
        ],
      },
      {
        'backend.js': `'use strict';
let app;
module.exports = {
  activate(ctx) {
    app = ctx;
  },
  tools: {
    async best() {
      return { cards: (await app.models.recommended('separation')).map((card) => card.id) };
    },
  },
};
`,
      },
    ),
  );
  await until(async () =>
    (await daemon.client.models.recommended('chat')).length > 0 ? true : null,
  );
});

after(async () => {
  await daemon?.stop();
  await server?.stop();
  await api?.close();
});

async function until<T>(read: () => Promise<T | null>): Promise<T> {
  const end = Date.now() + 60_000;
  for (;;) {
    const value = await read();
    if (value !== null) return value;
    if (Date.now() > end) throw new Error('the Server’s rows did not reach the platform');
    await new Promise((done) => setTimeout(done, 200));
  }
}

test('the cards of a kind come best first, in every state, each with its limiting licence', async () => {
  const cards = await daemon.client.models.recommended('music');
  assert.deepEqual(
    cards.map((card) => card.id),
    api.answer!.kinds.music!.map((row) => `hearthd/${row.id}`),
  );
  assert.ok(cards.every((card) => card.state === 'absent'));
  assert.equal(cards[1]!.limitingLicense, 'CC BY-NC 4.0');
  assert.equal(cards[0]!.limitingLicense, undefined);
});

test('a kind nothing recommends answers no cards', async () => {
  assert.deepEqual(await daemon.client.models.recommended('rerank'), []);
});

test('utility work runs on the row the first install names, once it is ready', async () => {
  const { effective } = await daemon.client.models.list();
  assert.deepEqual(effective.utility, {
    card: `hearthd/${cache.models.chat}`,
    source: 'recommended',
  });
});

test('an app’s backend reads the same cards', async () => {
  const answer = await daemon.client.apps.recommendedModels('asker', 'separation', {
    languages: [],
    models: [],
  });
  assert.deepEqual((answer.structured as { cards: string[] }).cards, [
    ...api.answer!.kinds.separation!.map((row) => `hearthd/${row.id}`),
  ]);
});
