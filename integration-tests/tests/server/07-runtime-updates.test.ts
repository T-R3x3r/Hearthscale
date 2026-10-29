/**
 * Runtime updates with no network. whisper.cpp runs the release before the
 * engine set's build, and the engine set's build is on disk because an
 * app's install request that waits names it, as a build a request keeps.
 * The newer build is noticed once per version, in the health and the
 * runtime listing, until seen; an update to a build that cannot run is
 * refused in words and the build in use stays; an update cancelled before
 * its switch leaves both builds as they were; an update puts the newer
 * build in the old one's place, downloading nothing, and removes the old
 * build; and after a restart the same version raises no notice, while a
 * newer one raises one again.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { link, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import {
  cachedRecord,
  CURRENT,
  enginesOf,
  errorOf,
  linkTree,
  literal,
  OLDER,
  readJson,
  refusedForMemory,
  replaceFile,
  startServer,
  until,
  writeJson,
  type Cache,
  type EngineRecord,
  type RuntimeUpdate,
  type Server,
} from '../../lib/server.ts';
import { tones, wav } from '../../lib/media.ts';
import type { HealthStatus, InstallPlan } from '../../../packages/contract/src/index.ts';

const FAMILY = 'whisper.cpp';
const SLOT = { kind: 'app', app: 'com.example.meetings', slot: 'transcription' };

let server: Server;
let cache: Cache;
let newer: EngineRecord;
let older: EngineRecord;

before(async () => {
  ({ server, cache } = await startServer({ runtimes: 'older', models: ['transcription'] }));
  newer = await cachedRecord(CURRENT, cache.whisper.newer);
  older = await cachedRecord(OLDER, cache.whisper.older);
  const plan = await server.post<InstallPlan>('/local/plans/prepare', {
    owner: SLOT,
    catalogue: cache.models.transcription,
    runtime: { repo: newer.repo, build: newer.build },
  });
  assert.equal(plan.state, 'prepared');
  assert.equal(plan.install, true, 'the request names a build not on disk yet');
  await server.restart(() =>
    linkTree(join(enginesOf(CURRENT), newer.path), join(server.engines, newer.path)),
  );
});

after(async () => {
  await server?.stop();
});

const health = () => server.get<HealthStatus>('/control/health');

/** Waits until no switch of the family is under way, and answers the
 *  listing then. */
const settled = () =>
  until(
    async () => {
      const runtimes = await server.runtimes();
      return runtimes.switches[FAMILY] ? undefined : runtimes;
    },
    () => `${FAMILY} to settle`,
    180_000,
  );

const update = () => server.raw('POST', '/local/engines/update', { engine: FAMILY });

/** A file of the newer build in this root, and the same file in the cache. */
const program = (name: string) =>
  [join(server.engines, newer.path, name), join(enginesOf(CURRENT), newer.path, name)] as const;

describe('runtime updates', () => {
  test('a build a waiting install request names stays on disk at the start, and the family’s newer build is noticed until seen', async () => {
    const runtimes = await server.runtimes();
    assert.equal(runtimes.selected[FAMILY], cache.whisper.older);
    assert.equal(
      runtimes.engines.find((r) => `${r.name}@${r.build}` === cache.whisper.newer)?.installed,
      true,
    );
    assert.match(
      await server.log(),
      new RegExp(`${literal(cache.whisper.newer)} stays installed: an installation plan names it`),
    );
    const expected: RuntimeUpdate = {
      from: cache.whisper.older,
      to: cache.whisper.newer,
      build: newer.build,
      unseen: true,
      installing: false,
    };
    assert.deepEqual(runtimes.updates, { [FAMILY]: expected });
    assert.deepEqual(await server.get('/local/engines/updates'), { [FAMILY]: expected });
    assert.deepEqual((await health()).runtimeUpdates, [FAMILY]);

    assert.equal((await server.raw('POST', '/local/engines/updates/seen')).status, 204);
    assert.deepEqual((await health()).runtimeUpdates, []);
    assert.deepEqual((await server.runtimes()).updates[FAMILY], { ...expected, unseen: false });
  });

  test('an update to a newer build that cannot run is refused in words, and the build in use stays', async () => {
    const [serving] = program('whisper-server.exe');
    await replaceFile(serving, 'this is not a program');
    try {
      const started = await update();
      assert.equal(started.status, 202, started.text);
      assert.deepEqual(started.body, { to: cache.whisper.newer });
      const runtimes = await settled();
      assert.equal(runtimes.selected[FAMILY], cache.whisper.older);
      const words = runtimes.updates[FAMILY]?.error ?? '';
      assert.match(
        words,
        new RegExp(
          `^${literal(newer.build)} cannot run on this computer \\(.+\\)\\. ${literal(older.build)} stays in use\\.$`,
        ),
      );
      assert.equal(runtimes.updates[FAMILY]?.installing, false);
      assert.ok(existsSync(join(server.engines, older.path)), 'the build in use stays on disk');
      assert.ok(
        existsSync(join(server.engines, newer.path)),
        'a build this update did not fetch stays',
      );
    } finally {
      const [path, cached] = program('whisper-server.exe');
      await rm(path, { force: true });
      await link(cached, path);
    }
  });

  test('an update cancelled before its switch leaves the build in use and the newer build as they were', async (t) => {
    const busy = await server.submit({
      kind: 'transcription',
      model: cache.models.transcription,
      input: { audio: await server.upload('audio/wav', wav(tones(600, 16000), 16000)) },
      priority: 'interactive',
    });
    const working = await until(
      async () => {
        const state = await server.job(busy);
        return state.state === 'queued' || state.state === 'waiting' ? undefined : state;
      },
      () => 'the long transcription to start',
    );
    if (refusedForMemory(t, working))
      t.diagnostic('whisper.cpp is idle, so the cancel races the switch');

    const started = await update();
    assert.equal(started.status, 202, started.text);
    const cancel = await server.raw('POST', '/local/engines/cancel', { engine: FAMILY });
    assert.equal(cancel.status, 204, cancel.text);
    const runtimes = await settled();
    assert.equal(runtimes.selected[FAMILY], cache.whisper.older);
    assert.equal(runtimes.updates[FAMILY]?.installing, false);
    assert.equal(runtimes.updates[FAMILY]?.error, undefined, 'a cancel leaves no words of failure');
    assert.ok(existsSync(join(server.engines, older.path)));
    assert.ok(existsSync(join(server.engines, newer.path)));

    const again = await server.raw('POST', '/local/engines/cancel', { engine: FAMILY });
    assert.equal(again.status, 400);
    assert.deepEqual(errorOf(again), {
      code: 'invalid_request',
      message: `${FAMILY} has no install or update under way`,
    });
    await server.post(`/control/renders/${busy}/cancel`);
    await server.ended(busy, 60_000);
  });

  test('an update puts the newer build in the old one’s place, downloading nothing, and removes the old build', async (t) => {
    const [path, cached] = program('whisper-cli.exe');
    const cachedFile = await stat(cached, { bigint: true });
    const started = await update();
    assert.equal(started.status, 202, started.text);
    const runtimes = await settled();
    assert.equal(
      runtimes.selected[FAMILY],
      cache.whisper.newer,
      runtimes.updates[FAMILY]?.error ?? 'the update left no words',
    );
    assert.equal(runtimes.updates[FAMILY], undefined);
    assert.equal(
      runtimes.engines.find((r) => `${r.name}@${r.build}` === cache.whisper.older)?.installed ??
        false,
      false,
    );
    assert.equal(existsSync(join(server.engines, older.path)), false, 'the old build is removed');
    assert.equal(
      (await stat(path, { bigint: true })).ino,
      cachedFile.ino,
      'the newer build is the file on disk, not a download',
    );
    const log = await server.log();
    assert.match(
      log,
      new RegExp(
        `${FAMILY}: ${literal(cache.whisper.newer)} is in use in the place of ${literal(cache.whisper.older)}`,
      ),
    );
    assert.match(
      log,
      new RegExp(
        `${literal(cache.whisper.older)} removed: no family uses it and no installation plan names it`,
      ),
    );
    const file = await readJson<{ installed: EngineRecord[]; selected: Record<string, string> }>(
      join(server.engines, 'engines.json'),
    );
    assert.equal(file.selected[FAMILY], cache.whisper.newer);
    assert.deepEqual(
      file.installed.filter((r) => r.engine === FAMILY).map((r) => `${r.name}@${r.build}`),
      [cache.whisper.newer],
    );
    const engine = (await health()).engines.find((e) => e.name === FAMILY)!;
    assert.equal(engine.version, newer.build);

    const id = await server.submit({
      kind: 'transcription',
      model: cache.models.transcription,
      input: { audio: await server.upload('audio/wav', wav(tones(3, 16000), 16000)) },
      priority: 'interactive',
    });
    const state = await server.ended(id);
    if (refusedForMemory(t, state)) return;
    assert.equal(state.state, 'completed', JSON.stringify(state));
    const last = (await server.measurements()).filter((l) => l.kind === 'job').at(-1);
    assert.ok(last?.kind === 'job');
    assert.equal(last.build, cache.whisper.newer, 'the job ran on the newer build');
  });

  test('after a restart the version noticed raises no notice, and a newer version raises one again', async () => {
    await server.restart();
    assert.deepEqual((await health()).runtimeUpdates, []);
    assert.equal((await server.runtimes()).updates[FAMILY], undefined);

    const later = 'b99999';
    await server.restart(async () => {
      const file = join(server.engines, 'runtime-catalog.json');
      const listed = await readJson<EngineRecord[]>(file);
      await writeJson(file, [
        ...listed,
        {
          ...newer,
          build: later,
          default: false,
          path: newer.path.replace(newer.build, later),
          assets: newer.assets.map((a) => ({
            ...a,
            url: a.url.replace(`/download/${newer.build}/`, `/download/${later}/`),
            sha256: 'e'.repeat(64),
          })),
        },
      ]);
    });
    assert.deepEqual((await health()).runtimeUpdates, [FAMILY]);
    assert.deepEqual((await server.runtimes()).updates[FAMILY], {
      from: cache.whisper.newer,
      to: `${newer.name}@${later}`,
      build: later,
      unseen: true,
      installing: false,
    });
  });
});
