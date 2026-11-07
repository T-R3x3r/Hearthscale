/**
 * The Server's handshake and what it says of itself: `/hello` with the
 * contract's version and with another major version, the install's token
 * on every route, the health with each selected runtime and no runtime
 * update on a fresh root, the endpoint and the host, the catalogue
 * document with every cached model and the jobs it runs, `/v1/models`, the
 * Server's id and endpoint across a restart, and a selected runtime that
 * cannot run, which leaves the health degraded in words.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import {
  catalogue,
  errorOf,
  readJson,
  replaceFile,
  selection,
  startServer,
  type Cache,
  type EnginesFile,
  type ModelKind,
  type Server,
} from '../../lib/server.ts';
import {
  CONTRACT_VERSION,
  type HealthStatus,
  type HelloResponse,
} from '../../../packages/contract/src/index.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** The kinds of media job each cached model runs. */
const JOBS: Record<ModelKind, string[]> = {
  chat: [],
  embedding: [],
  transcription: ['transcription'],
  'short-transcription': ['transcription'],
  'transcribe-job': ['transcription'],
  'transcribe-live': ['transcription'],
  diarization: ['diarization'],
  separation: ['separation'],
  upscale: ['upscale'],
  speech: ['speech'],
  image: ['image'],
  edit: ['image'],
  video: ['video'],
  music: ['music'],
};

/** The Hugging Face task each cached model's row states for its kind,
 *  whichever repository it came from, so that a need that names the task
 *  sees it. */
const TASKS: Record<ModelKind, string> = {
  chat: 'text-generation',
  embedding: 'feature-extraction',
  transcription: 'automatic-speech-recognition',
  'short-transcription': 'automatic-speech-recognition',
  'transcribe-job': 'automatic-speech-recognition',
  'transcribe-live': 'automatic-speech-recognition',
  diarization: 'voice-activity-detection',
  separation: 'audio-to-audio',
  upscale: 'image-to-image',
  speech: 'text-to-speech',
  image: 'text-to-image',
  edit: 'text-to-image',
  video: 'text-to-video',
  music: 'text-to-audio',
};

/** The role of each cached model's row, where it is not its kind. */
const ROLES: Partial<Record<ModelKind, string>> = {
  'short-transcription': 'transcription',
  'transcribe-job': 'transcription',
  'transcribe-live': 'transcription',
  edit: 'image',
};

interface Host {
  endpointId: string;
  version: string;
  catalogVersion: string;
  engines: unknown[];
  devices: unknown[];
  memoryMib: number;
  modelsDir: string;
  platformDiscoveryFile: string;
}

let server: Server;
let cache: Cache;

before(async () => {
  ({ server, cache } = await startServer());
});

after(async () => {
  await server?.stop();
});

const health = () => server.get<HealthStatus>('/control/health');

describe('the handshake', () => {
  test('a requester of the contract’s major version is answered with the Server’s id, and one of another major is told to update', async () => {
    const hello = await server.post<HelloResponse>('/hello', { contractVersion: CONTRACT_VERSION });
    assert.equal(hello.contractVersion, CONTRACT_VERSION);
    assert.equal(hello.outdated, undefined);
    assert.match(hello.serverId, UUID);

    const [major] = CONTRACT_VERSION.split('.');
    const minor = await server.post<HelloResponse>('/hello', { contractVersion: `${major}.99.0` });
    assert.equal(minor.outdated, undefined);

    const older = await server.post<HelloResponse>('/hello', { contractVersion: '4.2.0' });
    assert.equal(older.contractVersion, CONTRACT_VERSION);
    assert.equal(
      older.outdated,
      `contract 4.2.0 is not ${CONTRACT_VERSION}; update this requester`,
    );
    assert.equal(older.serverId, hello.serverId);
  });

  test('every route on loopback asks for the install’s token, in words', async () => {
    const routes: [string, string, unknown?][] = [
      ['POST', '/hello', { contractVersion: CONTRACT_VERSION }],
      ['GET', '/control/health'],
      ['GET', '/control/models'],
      ['GET', '/v1/models'],
      ['GET', '/local/engines'],
      ['POST', '/local/quit'],
    ];
    for (const [method, path, body] of routes) {
      for (const token of [null, 'not-the-token']) {
        const answer = await server.raw(method, path, body, { token });
        assert.equal(answer.status, 401, `${method} ${path} with ${token ?? 'no token'}`);
        assert.deepEqual(errorOf(answer), {
          code: 'not_approved',
          message: "this route needs the install's bearer token",
        });
      }
    }
    assert.equal((await health()).ok, true);
  });
});

describe('what the Server says of itself', () => {
  test('the health names each selected runtime running on the engine set’s build, with no runtime update on a fresh root', async () => {
    const state = await health();
    const runtimes = await server.runtimes();
    assert.equal(state.ok, true, JSON.stringify(state.engines));
    assert.equal(state.degraded, undefined);
    assert.equal(state.detail, `hearthd ${state.version}`);
    assert.deepEqual(state.runtimeUpdates, []);
    assert.deepEqual(
      state.engines.map((e) => e.name).sort(),
      Object.keys(runtimes.selected).sort(),
    );
    for (const engine of state.engines) {
      assert.equal(engine.state, 'running', JSON.stringify(engine));
      const row = runtimes.engines.find((r) => selection(r) === runtimes.selected[engine.name])!;
      assert.equal(engine.version, row.build);
      assert.equal(
        row.default,
        true,
        `${engine.name} runs the build this computer takes by default`,
      );
    }
    assert.deepEqual(runtimes.updates, {});
    assert.deepEqual(runtimes.switches, {});
  });

  test('the endpoint and the host name one Server, on this root and the release’s catalogue', async () => {
    const { endpointId } = await server.get<{ endpointId: string }>('/control/endpoint');
    const host = await server.get<Host>('/local/host');
    const state = await health();
    assert.match(endpointId, /^[0-9a-f]{64}$/);
    assert.equal(host.endpointId, endpointId);
    assert.equal(host.version, state.version);
    assert.equal(host.catalogVersion, catalogue().catalogVersion);
    assert.equal(host.modelsDir, join(server.data, 'models'));
    assert.equal(
      host.platformDiscoveryFile,
      join(server.root, 'Hearthscale', 'platform', 'hearthp.json'),
    );
    assert.ok(host.memoryMib > 0);
  });

  test('the catalogue document lists every cached model as present with the jobs it runs and the task of its kind, and a curated row not on disk as absent', async () => {
    const document = await server.catalogue();
    assert.equal(document.catalogVersion, catalogue().catalogVersion);
    assert.equal(document.runtimesInstalling, false);
    assert.equal(typeof document.recommended.chat, 'string');
    for (const [kind, id] of Object.entries(cache.models) as [ModelKind, string][]) {
      const row = document.models.find((m) => m.id === id);
      assert.ok(row, `the catalogue lists ${id}`);
      assert.equal(row.state, 'present', `${id}: ${row.reason ?? ''}`);
      assert.deepEqual(Object.keys(row.jobs).sort(), JOBS[kind], id);
      assert.equal(row.location, 'device');
      assert.ok(row.label.length > 0);
      if (kind !== 'chat') assert.equal(row.role, ROLES[kind] ?? kind);
      assert.ok(
        row.capabilities.tasks.includes(TASKS[kind]),
        `${id} states ${TASKS[kind]}: ${row.capabilities.tasks.join(', ')}`,
      );
    }
    const curated = catalogue().models.find((m) => !Object.values(cache.models).includes(m.id))!;
    const absent = document.models.find((m) => m.id === curated.id)!;
    assert.equal(absent.state, 'absent');
    assert.equal(absent.curated, true);
  });

  test('/v1/models lists the downloaded models a request may name', async () => {
    const list = await server.get<{
      object: string;
      data: { id: string; object: string; owned_by: string }[];
    }>('/v1/models');
    assert.equal(list.object, 'list');
    assert.deepEqual(list.data.map((m) => m.id).sort(), Object.values(cache.models).sort());
    for (const model of list.data) {
      assert.equal(model.object, 'model');
      assert.equal(model.owned_by, 'hearthscale');
    }
  });

  test('the Server keeps its id and its endpoint across a restart', async () => {
    const hello = await server.post<HelloResponse>('/hello', { contractVersion: CONTRACT_VERSION });
    const { endpointId } = await server.get<{ endpointId: string }>('/control/endpoint');
    await server.restart();
    const again = await server.post<HelloResponse>('/hello', { contractVersion: CONTRACT_VERSION });
    assert.equal(again.serverId, hello.serverId);
    assert.equal(
      (await server.get<{ endpointId: string }>('/control/endpoint')).endpointId,
      endpointId,
    );
  });

  test('a selected runtime whose program cannot run leaves the health degraded and says why, and the others run', async () => {
    const record = (
      await readJson<EnginesFile>(join(server.engines, 'engines.json'))
    ).installed.find((r) => r.engine === 'nemo-speech')!;
    await server.restart(() =>
      replaceFile(
        join(server.engines, record.path, 'bin', 'nemo-speech.exe'),
        'this is not a program',
      ),
    );
    const state = await health();
    assert.equal(state.ok, false);
    assert.equal(state.degraded, true);
    const nemo = state.engines.find((e) => e.name === 'nemo-speech')!;
    assert.equal(nemo.state, 'failed');
    assert.match(nemo.reason ?? '', /^nemo-speech-[\w.-]+: \w+ \(.*could not start.*\)$/);
    for (const engine of state.engines.filter((e) => e.name !== 'nemo-speech')) {
      assert.equal(engine.state, 'running', JSON.stringify(engine));
    }
  });
});
