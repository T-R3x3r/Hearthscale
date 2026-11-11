/**
 * The models Hearthscale's api recommends, on the Server's release build against
 * a stand-in of the api on loopback. The Server asks with its memory and its
 * runtimes alone, keeps the answer on disk and lists its rows as offers. With no
 * answer and no earlier one it offers nothing and says so in words. A row it
 * cannot read leaves the others, and a model on disk with newer files in the
 * answer states their size, and an update takes them and removes the old ones,
 * which needs the network for one small file. The setup page offers the first
 * install's models to a Server that holds none. A repository that leaves a role
 * of its model's family open is offered the family's usual parts, pinned to the
 * revision the answer states, which reads Hugging Face.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixedAnswer, ModelsApi, type StandInAnswer } from '../../lib/models-api.ts';
import { readJson, startServer, until, type Cache, type Server } from '../../lib/server.ts';
import type { HubListing, InstallPlan } from '../../../packages/contract/src/index.ts';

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
    assert.deepEqual(document.recommendations?.ranked, {});
    assert.match(document.recommendations?.problem ?? '', /could not be read/);
    assert.deepEqual(document.recommended, {});
    assert.deepEqual(document.models, []);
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
    const held = await server.post<{ ranked: Record<string, string[]>; problem?: string }>(
      '/local/models/recommendations',
      {},
    );
    assert.deepEqual(held.ranked.chat, ['hearthscale/qwen3-4b']);
    assert.equal(held.problem, undefined);
    const document = await server.catalogue();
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
    assert.deepEqual(document.recommendations?.ranked.chat, ['hearthscale/qwen3-4b']);
    assert.equal(document.recommended.chat, 'hearthscale/qwen3-4b');
    const held = await server.post<{ ranked: Record<string, string[]>; problem?: string }>(
      '/local/models/recommendations',
      {},
    );
    assert.deepEqual(held.ranked.chat, ['hearthscale/qwen3-4b']);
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
    const kept = await readJson<{ firstInstall: unknown[] }>(
      join(server.data, 'recommended-models.json'),
    );
    assert.deepEqual(kept.firstInstall, api.answer!.firstInstall);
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
          recommendations: { ranked: Record<string, string[]> };
        };
      };
      assert.deepEqual(state.catalog.recommendations.ranked.chat, ['hearthscale/qwen3-4b']);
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

describe('the usual parts of a model family', () => {
  const REPO = 'samuelchristlie/Wan2.1-T2V-1.3B-GGUF';
  const FILE = 'Wan2.1-T2V-1.3B-Q3_K_S.gguf';
  /** The first data's parts as the api answers them. */
  const usual: StandInAnswer['usualParts'] = (
    JSON.parse(
      readFileSync(
        new URL('../../../apps/api/src/models/first-data.json', import.meta.url),
        'utf8',
      ),
    ) as {
      parts: (StandInAnswer['usualParts'][number] & {
        licenseName: string | null;
        licenseCommercial: boolean;
      })[];
    }
  ).parts.map(({ licenseName, licenseCommercial, ...part }) => ({
    ...part,
    ...(licenseName && { license: { name: licenseName, commercial: licenseCommercial } }),
  }));
  let api: ModelsApi;
  let server: Server;

  const options = async (role: string) => {
    const listing = await server.get<HubListing>(`/control/discover/${REPO}`);
    const candidate = listing.candidates.find((entry) => entry.path === FILE)!;
    assert.equal(candidate.reason, undefined, candidate.reason);
    return candidate.requires.find((need) => need.role === role)!.options;
  };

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

  test('with no answer, the role is open', async () => {
    assert.deepEqual(await options('t5xxl'), []);
  });

  test('an answer offers the family and only the family, before what the Server found', async () => {
    const found = await options('vae');
    api.answer = { ...answer(), usualParts: usual };
    await server.post('/local/models/recommendations', {});
    const t5 = await options('t5xxl');
    const named = usual.filter((part) => part.family === 'Wan' && part.role === 't5xxl');
    assert.deepEqual(t5.map((option) => option.path).sort(), named.map((part) => part.path).sort());
    assert.equal(t5[0]?.path, 'umt5-xxl-encoder-Q3_K_S.gguf');
    assert.ok(t5.every((option) => option.verifiable));
    assert.ok(
      t5.every((option) => option.license?.name === 'Apache 2.0' && option.license.commercial),
      JSON.stringify(t5.map((option) => option.license)),
    );
    const vae = await options('vae');
    const listed = vae.map((option) =>
      usual.some(
        (part) =>
          part.family === 'Wan' &&
          part.role === 'vae' &&
          part.repo === option.repo &&
          part.path === option.path,
      ),
    );
    const firstFound = vae.findIndex(
      (option, at) => !listed[at] && option.repo !== REPO && !option.installed,
    );
    const lastNamed = listed.lastIndexOf(true);
    assert.ok(
      lastNamed >= 0 && (firstFound === -1 || lastNamed < firstFound),
      JSON.stringify(vae.map((option) => `${option.repo}/${option.path}`)),
    );
    assert.ok(
      found.every((one) =>
        vae.some((option) => option.repo === one.repo && option.path === one.path),
      ),
    );
    assert.ok(vae.some((option) => option.path.endsWith('wan_2.1_vae.safetensors')));
  });

  test('a plan pins each part to the revision and the checksum of the answer', async () => {
    const t5 = usual.find((part) => part.family === 'Wan' && part.path.includes('Q3_K_S'))!;
    const vae = usual.find((part) => part.family === 'Wan' && part.role === 'vae')!;
    const prepared = await server.raw('POST', '/local/plans/prepare', {
      hf: {
        repo: REPO,
        file: FILE,
        companions: [t5, vae].map((part) => ({
          role: part.role,
          repo: part.repo,
          file: part.path,
        })),
      },
    });
    assert.equal(prepared.status, 200, prepared.text);
    const plan = prepared.body as InstallPlan;
    const files = plan.model.files as unknown as {
      part: string;
      path: string;
      sha256: string;
      source?: { revision: string };
    }[];
    assert.deepEqual(
      files.map((file) => [file.part, file.path, file.sha256, file.source?.revision]),
      [
        ['diffusion_model', FILE, files[0]!.sha256, undefined],
        ['vae', vae.path, vae.sha256, vae.revision],
        ['t5xxl', t5.path, t5.sha256, t5.revision],
      ],
    );
    assert.equal((await server.raw('DELETE', `/local/plans/${plan.digest}`)).status, 204);
  });

  test('a part whose licence limits commercial use states it, in a repository that names no task', async () => {
    const listing = await server.get<HubListing>('/control/discover/Bedovyy/Anima-GGUF');
    const candidate = listing.candidates.find((entry) => entry.role === 'image')!;
    assert.ok(candidate, 'a GGUF in a repository with no task is read by its layout');
    const vae = candidate.requires.find((need) => need.role === 'vae')!.options;
    const named = usual.find((part) => part.family === 'Anima' && part.role === 'vae')!;
    const option = vae.find((entry) => entry.repo === named.repo && entry.path === named.path);
    assert.equal(named.license?.commercial, false);
    assert.deepEqual(option?.license, named.license);
  });

  test('a later question that gets no answer leaves them in place', async () => {
    api.answer = null;
    await server.raw('POST', '/local/models/recommendations', {});
    assert.ok((await options('t5xxl')).length > 0);
  });
});
