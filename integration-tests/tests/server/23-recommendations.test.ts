/**
 * The models Hearthscale's api recommends, on the Server's release build against
 * a stand-in of the api on loopback. The Server asks with its memory and its
 * runtimes alone, keeps the answer on disk and lists its rows as offers. With no
 * answer and no earlier one it offers nothing and says so in words. A row it
 * cannot read leaves the others, and a model on disk with newer files in the
 * answer states their size, and an update takes them and removes the old ones,
 * which needs the network for one small file. The setup page offers the first
 * install's models to a Server that holds none.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fixedAnswer, ModelsApi, type StandInAnswer } from '../../lib/models-api.ts';
import { readJson, startServer, until, type Cache, type Server } from '../../lib/server.ts';

/** The answer with one row of every other kind left out, so a test can tell. */
const answer = (): StandInAnswer => fixedAnswer();

describe('with no answer yet', () => {
  let api: ModelsApi;
  let server: Server;

  before(async () => {
    api = await new ModelsApi().start();
    api.answer = null;
    ({ server } = await startServer({
      models: [],
      stage: (s) => {
        s.env = { HEARTHSCALE_MODELS_API: api.url };
      },
    }));
  });

  after(async () => {
    await server?.stop();
    await api?.close();
  });

  test('the Server offers nothing, says so in words, and lists no row', async () => {
    const document = await server.catalogue();
    assert.equal(document.recommendations?.answered, false);
    assert.match(document.recommendations?.problem ?? '', /could not be read/);
    assert.deepEqual(document.recommended, {});
    assert.deepEqual(document.models, []);
    assert.equal(document.catalogVersion, '');
  });

  test('the question holds the computer’s memory and runtimes and nothing else', () => {
    const question = api.asked[0]!;
    assert.deepEqual(Object.keys(question).sort(), [
      'graphicsMib',
      'runtimes',
      'sharedMemory',
      'systemMib',
    ]);
    assert.ok((question.systemMib as number) > 0);
    assert.ok((question.runtimes as string[]).includes('llama.cpp'));
  });

  test('a question asked again takes the answer, and its rows become offers', async () => {
    api.answer = answer();
    const held = await server.post<{ answered: boolean; problem?: string }>(
      '/local/models/recommendations',
      {},
    );
    assert.equal(held.answered, true);
    assert.equal(held.problem, undefined);
    const document = await server.catalogue();
    assert.equal(document.catalogVersion, api.answer.version);
    assert.equal(document.recommended.chat, 'hearthscale/qwen3-4b');
    assert.equal(document.recommended.utility, 'hearthscale/qwen3-0.6b');
    assert.equal(document.recommended.image, undefined, 'an unticked model is no first download');
    const row = document.models.find((model) => model.id === 'hearthscale/qwen3-4b')!;
    assert.equal(row.state, 'absent');
    assert.equal(row.curated, true);
    assert.deepEqual(
      document.recommendations?.ranked.music,
      api.answer.kinds.music!.map((model) => model.id),
    );
    assert.deepEqual(document.recommendations?.firstInstall, api.answer.firstInstall);
  });

  test('the answer stays over a restart with the api gone, with the words beside it', async () => {
    api.answer = null;
    await server.restart();
    const document = await server.catalogue();
    assert.equal(document.recommendations?.answered, true);
    assert.equal(document.recommended.chat, 'hearthscale/qwen3-4b');
    const held = await server.post<{ answered: boolean; problem?: string }>(
      '/local/models/recommendations',
      {},
    );
    assert.equal(held.answered, true);
    assert.match(held.problem ?? '', /could not be read/);
  });
});

describe('with an answer', () => {
  let api: ModelsApi;
  let server: Server;
  let cache: Cache;

  before(async () => {
    api = await new ModelsApi().start();
    const given = answer();
    const chat = given.kinds.chat!;
    // One row of a kind this Server does not know and one with an id it refuses.
    given.kinds.future = [{ ...chat[0]!, id: 'someone/future', role: 'future-kind' }];
    given.kinds.chat = [{ ...chat[0]!, id: '../escape', name: 'Escape' }, ...chat];
    given.kinds.image![0] = {
      ...given.kinds.image![0]!,
      license: { name: 'CC BY-NC 4.0', commercial: false },
      identity: { publisher: 'Maker', repository: 'Maker/Model' },
    };
    api.answer = given;
    ({ server, cache } = await startServer({
      models: ['chat'],
      stage: (s) => {
        s.env = { HEARTHSCALE_MODELS_API: api.url };
      },
    }));
  });

  after(async () => {
    await server?.stop();
    await api?.close();
  });

  test('a row the Server cannot read leaves the others', async () => {
    const { models } = await server.catalogue();
    assert.equal(
      models.some((model) => model.id === 'someone/future' || model.id === '../escape'),
      false,
    );
    assert.ok(models.some((model) => model.id === 'hearthscale/qwen3-4b'));
  });

  test('a row states the licence and the maker the answer gives it', async () => {
    const { models } = await server.catalogue();
    const limited = models.find((model) => model.id === api.answer!.kinds.image![0]!.id)!;
    assert.deepEqual(limited.license, { name: 'CC BY-NC 4.0', commercial: false });
    assert.deepEqual(limited.identity, { publisher: 'Maker', repository: 'Maker/Model' });
  });

  test('the kept file holds the answer the Server read', async () => {
    const kept = await readJson<{ version: string }>(join(server.data, 'recommended-models.json'));
    assert.equal(kept.version, api.answer!.version);
  });

  test('a model on disk states no update until the answer names newer files', async () => {
    const id = cache.models.chat;
    assert.equal((await server.row(id)).newerBytes, undefined);
    const given = answer();
    const row = given.kinds.utility!.find((model) => model.id === id)!;
    row.source = { ...row.source, revision: 'a'.repeat(40) };
    row.files = row.files.map((file) => ({ ...file, sha256: 'b'.repeat(64) }));
    api.answer = given;
    await server.post('/local/models/recommendations', {});
    const updated = await server.row(id);
    assert.equal(updated.state, 'present');
    assert.equal(updated.newerBytes, row.files[0]!.sizeBytes);
    assert.equal(updated.curated, true);
  });

  test('an update of a model no answer names is refused in words', async () => {
    const answered = await server.raw('POST', '/local/models/pull', {
      catalogue: 'nobody/nothing',
      update: true,
    });
    assert.equal(answered.status, 404);
  });
});

describe('an update of a model on disk', () => {
  let api: ModelsApi;
  let server: Server;
  let cache: Cache;

  before(async () => {
    api = await new ModelsApi().start();
    ({ server, cache } = await startServer({
      models: ['separation'],
      stage: (s) => {
        s.env = { HEARTHSCALE_MODELS_API: api.url };
      },
    }));
  });

  after(async () => {
    await server?.stop();
    await api?.close();
  });

  test('takes the newer files and removes the ones it replaces', async () => {
    const id = cache.models.separation;
    const given = answer();
    const rows = given.kinds.separation!;
    const row = rows.find((model) => model.id === id)!;
    const old = row.files[0]!;
    const newer = rows.find((model) => model.id !== id && model.files[0]!.sizeBytes < 100_000_000)!;
    row.files = newer.files;
    row.source = newer.source;
    api.answer = given;
    await server.post('/local/models/recommendations', {});
    assert.equal((await server.row(id)).newerBytes, newer.files[0]!.sizeBytes);
    const before = join(server.data, 'models', ...id.split('/'), ...old.path.split('/'));
    assert.equal(existsSync(before), true);

    await server.post('/local/models/pull', { catalogue: id, update: true });
    await until(
      async () => {
        const updated = await server.row(id);
        return updated.state === 'present' && updated.newerBytes === undefined ? true : undefined;
      },
      () => 'the update to land',
      300_000,
    );
    assert.equal((await server.row(id)).sizeBytes, newer.files[0]!.sizeBytes);
    assert.equal(existsSync(before), false);
  });
});

describe('the setup page', () => {
  let api: ModelsApi;
  let server: Server;
  let empty: Server;

  const freePort = async (): Promise<number> => {
    const probe = createServer();
    await new Promise<void>((done) => probe.listen(0, '127.0.0.1', done));
    const { port } = probe.address() as { port: number };
    await new Promise((done) => probe.close(done));
    return port;
  };
  const page = (s: Server, path: string, body?: unknown) =>
    fetch(`http://${s.setup!}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      ...(body !== undefined && {
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });

  before(async () => {
    api = await new ModelsApi().start();
  });

  after(async () => {
    await api?.close();
  });

  test('it states the offer and refuses a model outside it', async () => {
    const port = await freePort();
    ({ server: empty } = await startServer({
      models: [],
      stage: (s) => {
        s.setup = `127.0.0.1:${port}`;
        s.env = { HEARTHSCALE_MODELS_API: api.url };
      },
    }));
    try {
      const state = (await (await page(empty, '/setup/state')).json()) as {
        catalog: {
          models: { id: string; state: string }[];
          recommendations: { answered: boolean };
        };
      };
      assert.equal(state.catalog.recommendations.answered, true);
      assert.deepEqual(
        state.catalog.models.map((model) => model.id).sort(),
        api.answer!.firstInstall.map((offer) => offer.id).sort(),
      );
      const outside = await page(empty, '/setup/models', { ids: ['audio-cpp/htdemucs'] });
      assert.equal(outside.status, 404);
    } finally {
      await empty.stop();
    }
  });

  test('it takes no choice on a Server that holds a model', async () => {
    const port = await freePort();
    ({ server } = await startServer({
      models: ['chat'],
      stage: (s) => {
        s.setup = `127.0.0.1:${port}`;
        s.env = { HEARTHSCALE_MODELS_API: api.url };
      },
    }));
    try {
      const refused = await page(server, '/setup/models', { ids: ['hearthscale/qwen3-4b'] });
      assert.equal(refused.status, 409);
      assert.match(await refused.text(), /has models already/);
    } finally {
      await server.stop();
    }
  });
});
