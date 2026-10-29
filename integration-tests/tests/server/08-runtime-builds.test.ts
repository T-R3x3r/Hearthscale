/**
 * The builds on disk at the Server's start, each case on a root staged
 * while no Server runs: an installed build no family selects and no
 * request names is removed; a build recorded under an old name is the
 * engine set's row of the same release files, in its own folder, and the
 * selection and a request that named it follow; an installed record this
 * Server cannot run is left out with its folder and its selection while
 * the Server serves; and a record of installed runtimes that does not
 * parse deletes nothing, each family taking the build on its disk.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  cachedRecord,
  CURRENT,
  enginesOf,
  linkTree,
  literal,
  OLDER,
  readJson,
  refusedForMemory,
  replaceFile,
  selection,
  startServer,
  writeJson,
  type Cache,
  type EnginesFile,
  type Server,
  type StartOptions,
} from '../../lib/server.ts';
import { tones, wav } from '../../lib/media.ts';
import type { HealthStatus, InstallPlan } from '../../../packages/contract/src/index.ts';

const FAMILY = 'whisper.cpp';

/** Runs one Server on a staged root, and stops it whatever the test did. */
async function withServer(
  options: StartOptions,
  body: (server: Server, cache: Cache) => Promise<void>,
): Promise<void> {
  const { server, cache } = await startServer(options);
  try {
    await body(server, cache);
  } finally {
    await server.stop();
  }
}

const enginesFile = (server: Server) => join(server.engines, 'engines.json');
const folders = async (server: Server) =>
  (await readdir(server.engines, { withFileTypes: true }))
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();

describe('the builds on disk at the start', () => {
  test('an installed build no family selects and no request names is removed at the start', async () => {
    let newerPath = '';
    await withServer(
      {
        runtimes: 'older',
        models: [],
        stage: async (server, cache) => {
          newerPath = (await cachedRecord(CURRENT, cache.whisper.newer)).path;
          await linkTree(join(enginesOf(CURRENT), newerPath), join(server.engines, newerPath));
        },
      },
      async (server, cache) => {
        const runtimes = await server.runtimes();
        assert.equal(runtimes.selected[FAMILY], cache.whisper.older);
        assert.equal(existsSync(join(server.engines, newerPath)), false);
        assert.equal(
          runtimes.engines.find((r) => selection(r) === cache.whisper.newer)?.installed,
          false,
        );
        assert.ok(
          existsSync(join(server.engines, (await cachedRecord(OLDER, cache.whisper.older)).path)),
        );
        assert.match(
          await server.log(),
          new RegExp(
            `${literal(cache.whisper.newer)} removed: no family uses it and no installation plan names it`,
          ),
        );
      },
    );
  });

  test('a build recorded under an old name is the engine set’s row of its release files, in its own folder, and its selection and requests follow', async (t) => {
    const { server, cache } = await startServer({ models: ['transcription'] });
    try {
      const record = await cachedRecord(CURRENT, cache.whisper.newer);
      const plan = await server.post<InstallPlan>('/local/plans/prepare', {
        owner: { kind: 'app', app: 'com.example.meetings', slot: 'transcription' },
        catalogue: cache.models.transcription,
        runtime: { repo: record.repo, build: record.build },
      });
      const oldName = 'whisper.cpp-win32-x64';
      const oldPath = `whisper.cpp-${record.build}-x64`;
      await server.restart(async () => {
        await rename(join(server.engines, record.path), join(server.engines, oldPath));
        const file = await readJson<EnginesFile>(enginesFile(server));
        for (const spec of file.installed.filter((r) => r.engine === FAMILY)) {
          spec.name = oldName;
          spec.path = oldPath;
        }
        file.selected[FAMILY] = `${oldName}@${record.build}`;
        await writeJson(enginesFile(server), file);
        const planFile = join(server.data, 'plans', `${plan.digest}.json`);
        const recorded = await readJson<{ runtime: { name: string; path: string } }>(planFile);
        await writeJson(planFile, {
          ...recorded,
          runtime: { ...recorded.runtime, name: oldName, path: oldPath },
        });
      });

      const runtimes = await server.runtimes();
      assert.equal(runtimes.selected[FAMILY], cache.whisper.newer);
      const row = runtimes.engines.find((r) => selection(r) === cache.whisper.newer)!;
      assert.equal(row.installed, true);
      assert.equal(row.path, oldPath, 'the build keeps the folder it was installed in');
      assert.equal(
        runtimes.engines.some((r) => r.name === oldName),
        false,
        'the build is listed once',
      );
      assert.equal(
        existsSync(join(server.engines, record.path)),
        false,
        'nothing was installed again',
      );
      assert.match(
        await server.log(),
        new RegExp(
          `${literal(`${oldName}@${record.build}`)} is listed as ${literal(cache.whisper.newer)}`,
        ),
      );
      const followed = (await server.plans()).find((p) => p.digest === plan.digest)!;
      assert.equal(selection(followed.runtime), cache.whisper.newer);

      const id = await server.submit({
        kind: 'transcription',
        model: cache.models.transcription,
        input: { audio: await server.upload('audio/wav', wav(tones(3, 16000), 16000)) },
        priority: 'interactive',
      });
      const state = await server.ended(id);
      if (!refusedForMemory(t, state))
        assert.equal(state.state, 'completed', JSON.stringify(state));
    } finally {
      await server.stop();
    }
  });

  test('an installed record this Server cannot run is left out with its folder and its selection, and the Server serves', async () => {
    const broken = 'b4000';
    let outside = '';
    await withServer(
      {
        models: [],
        stage: async (server, cache) => {
          const file = await readJson<EnginesFile>(enginesFile(server));
          const whisper = await cachedRecord(CURRENT, cache.whisper.newer);
          const unchecked = {
            ...whisper,
            build: broken,
            path: `whisper.cpp-${broken}-win32-x64-cpu`,
            assets: whisper.assets.map((a) => ({ ...a, sha256: 'not a checksum' })),
          };
          await linkTree(join(server.engines, whisper.path), join(server.engines, unchecked.path));
          outside = join(server.data, 'outside');
          await mkdir(outside, { recursive: true });
          await writeFile(join(outside, 'marker.txt'), 'a folder outside the runtimes');
          const escaping = { ...whisper, build: 'b3000', path: '..\\outside' };
          file.installed.push(unchecked, escaping);
          file.selected[FAMILY] = selection(unchecked);
          await writeJson(enginesFile(server), file);
        },
      },
      async (server, cache) => {
        const health = await server.get<HealthStatus>('/control/health');
        assert.equal(health.ok, true, JSON.stringify(health.engines));
        const runtimes = await server.runtimes();
        assert.equal(
          runtimes.engines.some((r) => r.build === broken || r.build === 'b3000'),
          false,
        );
        assert.equal(
          existsSync(join(server.engines, `whisper.cpp-${broken}-win32-x64-cpu`)),
          false,
        );
        assert.ok(
          existsSync(join(outside, 'marker.txt')),
          'a record whose folder is not one segment removes nothing',
        );
        assert.equal(
          runtimes.selected[FAMILY],
          cache.whisper.newer,
          'the family takes the build on its disk',
        );
        const log = await server.log();
        assert.match(
          log,
          new RegExp(
            `${literal(`whisper.cpp-win32-x64-cpu@${broken}`)} is left out, since this Server cannot run it: runtime has an invalid release asset or checksum`,
          ),
        );
        assert.match(
          log,
          new RegExp(
            `${literal('whisper.cpp-win32-x64-cpu@b3000')} is left out, since this Server cannot run it: runtime has an invalid directory name`,
          ),
        );
      },
    );
  });

  test('a record of installed runtimes that does not parse deletes nothing, and each family takes the build on its disk', async () => {
    let staged: string[] = [];
    await withServer(
      {
        runtimes: 'older',
        models: [],
        stage: async (server, cache) => {
          const newer = await cachedRecord(CURRENT, cache.whisper.newer);
          const older = await cachedRecord(OLDER, cache.whisper.older);
          await linkTree(join(enginesOf(CURRENT), newer.path), join(server.engines, newer.path));
          await writeJson(join(server.engines, 'runtime-catalog.json'), [older]);
          await replaceFile(enginesFile(server), '{ "installed": [ this is not JSON');
          staged = await folders(server);
        },
      },
      async (server, cache) => {
        assert.deepEqual(await folders(server), staged, 'every build stays on disk');
        assert.match(
          await server.log(),
          /reading installed runtimes failed, so each family takes the build on its disk/,
        );
        const runtimes = await server.runtimes();
        assert.equal(runtimes.selected[FAMILY], cache.whisper.newer, 'the newest build on disk');
        for (const [family, name] of Object.entries(runtimes.selected)) {
          const row = runtimes.engines.find((r) => selection(r) === name)!;
          assert.equal(row.installed, true, `${family} runs a build on its disk`);
        }
        const file = await readJson<EnginesFile>(enginesFile(server));
        assert.deepEqual(
          file.selected,
          runtimes.selected,
          'the record is written again in its shape',
        );
        assert.equal((await server.get<HealthStatus>('/control/health')).ok, true);
      },
    );
  });
});
