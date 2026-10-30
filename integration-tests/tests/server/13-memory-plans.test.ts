/**
 * One plan for a media job, which its model's card states and the job
 * meets, on the music model of the cache and a staged measurement record:
 * a stopped job's readings raise the plan, and where what it commits is
 * more than Windows can commit, the card is not ready and states the
 * plan's figures, the limit that stops it and what helps, the plan stays
 * the same between reads, and the job is refused before its process
 * starts in the same words; a later job of that size that ran to its end
 * takes the plan back to what it held, a reading taken with the graphics
 * card full is planned with the model's main weights on the card, and a
 * job the card states ready starts on that plan.
 *
 * The record is staged before the Server starts: a stopped job of 8
 * seconds that committed more than this computer's RAM and page files can
 * hold, then a job of 8 seconds that ran to its end. The cases of what
 * Windows can commit are skipped on other systems, which state no commit.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFile, writeFile } from 'node:fs/promises';
import { totalmem } from 'node:os';
import { join } from 'node:path';
import {
  CURRENT,
  dataOf,
  readJson,
  refusedForMemory,
  startServer,
  type Cache,
  type EnginesFile,
  type Measurement,
  type Server,
  type Took,
} from '../../lib/server.ts';
import type { MemoryPlan } from '../../../packages/contract/src/index.ts';

type Job = Extract<Measurement, { kind: 'job' }>;

const MiB = 1024 * 1024;
/** More than RAM and page files together can commit: Windows sizes a page
 *  file it manages up to three times the RAM. */
const BEYOND_MIB = Math.ceil(totalmem() / MiB) * 5;
const SECONDS = 8;
/** What the stopped job held: the card's and the system's readings of a
 *  job with the graphics card full of other work. */
const HELD = { graphicsMib: 999, residentMib: 1146 };

let server: Server;
let cache: Cache;
let build: string;
let mainMib: number;

/** An amount of memory as the Server's words write it. */
const amount = (mib: number) => (mib * 10 < 1024 ? `${mib} MB` : `${(mib / 1024).toFixed(1)} GB`);
const AMOUNT = String.raw`(?:\d+ MB|\d+\.\d GB)`;
const TAKES = String.raw`${AMOUNT}(?:: ${AMOUNT} of graphics memory and ${AMOUNT} of system memory| of system memory)`;

const job = (ok: boolean, took: Took, at: number): Job => ({
  kind: 'job',
  at,
  job: 'music',
  model: cache.models.music,
  build,
  units: SECONDS,
  tiled: false,
  seconds: 4,
  ok,
  planned: { graphicsMib: 1605, residentMib: 234 },
  measured: took,
});

const record = () => join(server.data, 'measurements.jsonl');
const card = async () => (await server.row(cache.models.music)).memory!;
const jobs = async () =>
  (await server.measurements()).filter(
    (l): l is Job => l.kind === 'job' && l.model === cache.models.music,
  );
const submit = () =>
  server.submit({
    kind: 'music',
    model: cache.models.music,
    input: { prompt: 'calm piano melody, 90 bpm', seconds: SECONDS },
    priority: 'interactive',
  });
const decisions = async () =>
  (await server.get<{ decisions: { text: string }[] }>('/local/memory')).decisions;

before(async () => {
  ({ server, cache } = await startServer({
    models: ['music'],
    stage: async (staged, filled) => {
      cache = filled;
      server = staged;
      const engines = await readJson<EnginesFile>(join(dataOf(CURRENT), 'engines', 'engines.json'));
      build = engines.selected['audio.cpp']!;
      const now = Math.floor(Date.now() / 1000);
      await writeFile(
        record(),
        `${JSON.stringify(job(false, { ...HELD, commitMib: BEYOND_MIB }, now - 60))}\n`,
      );
    },
  }));
  const model = await readJson<{ files: { part: string; sizeBytes: number }[] }>(
    join(server.data, 'models', ...cache.models.music.split('/'), 'model.json'),
  );
  mainMib = Math.floor(
    model.files
      .filter((f) => ['weights', 'shard', 'diffusion_model'].includes(f.part))
      .reduce((sum, f) => sum + f.sizeBytes, 0) / MiB,
  );
  await server.call('PUT', `/local/models/${cache.models.music}/settings`, {
    music: { durationSeconds: SECONDS },
  });
});

after(async () => {
  await server?.stop();
});

describe('a plan past what Windows can commit', { skip: process.platform !== 'win32' }, () => {
  let plan: MemoryPlan;

  test('the card is not ready, and states the plan’s figures, the commit limit and what helps', async () => {
    plan = await card();
    assert.equal(plan.ready, false);
    assert.equal(
      plan.graphicsMib + plan.systemMib,
      HELD.graphicsMib + HELD.residentMib,
      'the plan is what the stopped job held',
    );
    assert.equal(plan.takes, amount(plan.graphicsMib + plan.systemMib));
    assert.match(
      plan.words,
      new RegExp(
        String.raw`^It takes ${TAKES} for a clip of ${SECONDS} seconds, and Windows must commit about ${amount(BEYOND_MIB).replace('.', '\\.')} for it, its graphics memory included\. Windows' commit limit, RAM and page file together, leaves (?:nothing|${AMOUNT}) for it now, beside the 1\.0 GB the Server keeps for other programs\. Close other programs to free ${AMOUNT}, give Windows a larger page file by freeing space on its disk or setting a larger size, or choose a smaller model\.$`,
      ),
    );
    assert.ok(
      plan.words.startsWith(`It takes ${plan.takes}`),
      'the words state the figures the card states',
    );
  });

  test('the plan stays the same between reads', async () => {
    const again = await card();
    assert.deepEqual(
      [again.graphicsMib, again.systemMib, again.takes, again.ready],
      [plan.graphicsMib, plan.systemMib, plan.takes, plan.ready],
    );
  });

  test('the job is refused before its process starts, in the card’s words', async () => {
    const label = (await server.row(cache.models.music)).label;
    const before = (await jobs()).length;
    const state = await server.ended(await submit(), 60_000);
    assert.equal(state.state, 'failed');
    const words = state.state === 'failed' ? state.error : '';
    assert.ok(
      words.startsWith(`${label} takes ${plan.takes}`),
      `the job meets the card's plan: ${words}`,
    );
    assert.match(words, /Windows' commit limit, RAM and page file together/);
    assert.equal((await jobs()).length, before, 'no process ran');
    assert.ok((await decisions()).some((d) => d.text === `Refused ${label}: ${words}`));
  });
});

describe('a later job of the size that ran to its end', () => {
  const ended = { graphicsMib: 100, residentMib: 2045, commitMib: 3000 };

  before(async () => {
    await server.restart(() =>
      appendFile(record(), `${JSON.stringify(job(true, ended, Math.floor(Date.now() / 1000)))}\n`),
    );
  });

  test('takes the plan back to what it held, its main weights on the card', async (t) => {
    const plan = await card();
    assert.equal(plan.graphicsMib + plan.systemMib, ended.graphicsMib + ended.residentMib);
    assert.ok(
      !plan.words.includes(amount(BEYOND_MIB)),
      `the stopped job no longer sets the plan: ${plan.words}`,
    );
    if (!plan.ready) {
      t.diagnostic(`not ready on this computer now: ${plan.words}`);
      return;
    }
    const room = Object.values(
      (await server.get<{ headroom: { devices: Record<string, number> } }>('/local/memory'))
        .headroom.devices,
    );
    if (room.some((mib) => mib >= mainMib)) {
      assert.equal(
        plan.graphicsMib,
        mainMib,
        'a reading taken with the card full plans the main weights on the card',
      );
    }
    if (process.platform === 'win32') {
      assert.match(
        plan.words,
        new RegExp(
          String.raw`Windows commits about ${amount(ended.commitMib).replace('.', '\\.')} for it, its graphics memory included\.`,
        ),
      );
    }
  });

  test('a job the card states ready starts on the card’s plan', async (t) => {
    const plan = await card();
    if (!plan.ready) {
      t.diagnostic(`not ready on this computer now: ${plan.words}`);
      return;
    }
    const before = (await jobs()).length;
    const state = await server.ended(await submit());
    if (state.state === 'failed' && !/so the Server stopped it/.test(state.error)) {
      // The memory free moved between the card's read and the job's start.
      assert.ok(refusedForMemory(t, state), state.error);
      return;
    }
    if (state.state === 'failed') refusedForMemory(t, state);
    else assert.equal(state.state, 'completed', JSON.stringify(state));
    const ran = (await jobs()).slice(before);
    assert.equal(ran.length, 1, 'the job’s process ran');
    assert.deepEqual(ran[0]!.planned, {
      graphicsMib: mainMib,
      residentMib: ended.graphicsMib + ended.residentMib - mainMib,
      commitMib: ended.commitMib,
    });
  });
});
