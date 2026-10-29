/**
 * The memory broker through its routes: the Memory view states the
 * computer's memory and what the Server keeps free; a job past the limit
 * in Model defaults is refused before its process starts, in the broker's
 * words, the catalogue saying the same first; a job's measurement is
 * recorded and the next job of its size is planned from it, as the
 * catalogue plans the model from then on; and a language model's load is
 * measured and held in the ledger while it is loaded. Where the memory
 * free now cannot hold a job, the broker's refusal in words is the outcome
 * checked.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  refusedForMemory,
  startServer,
  type Cache,
  type Measurement,
  type Server,
} from '../../lib/server.ts';
import { tones, wav } from '../../lib/media.ts';
import type { MemoryPlan } from '../../../packages/contract/src/index.ts';

interface MemoryView {
  devices: { id: string }[];
  system: { totalMib: number; availableMib: number; commitMib?: number };
  reserveMib: number;
  systemReserveMib: number;
  headroom: { devices: Record<string, number>; systemMib: number };
  models: { id: string; name: string; busy: boolean; pinned: boolean }[];
  decisions: { at: number; text: string }[];
}

type Job = Extract<Measurement, { kind: 'job' }>;

let server: Server;
let cache: Cache;

before(async () => {
  ({ server, cache } = await startServer({ models: ['speech', 'transcription', 'chat'] }));
});

after(async () => {
  await server?.stop();
});

const view = () => server.get<MemoryView>('/local/memory');
const settings = (patch: Record<string, unknown>) => server.call('PATCH', '/local/settings', patch);
const jobs = async (model: string) =>
  (await server.measurements()).filter((l): l is Job => l.kind === 'job' && l.model === model);

describe('the memory view', () => {
  test('it states the computer’s memory, what the Server keeps free, and no model held on a fresh start', async () => {
    const memory = await view();
    assert.ok(memory.system.totalMib > 0);
    assert.ok(memory.system.availableMib <= memory.system.totalMib);
    assert.equal(memory.systemReserveMib, Math.max(Math.floor(memory.system.totalMib / 10), 2048));
    assert.equal(typeof memory.reserveMib, 'number');
    assert.equal(typeof memory.headroom.systemMib, 'number');
    assert.ok(Array.isArray(memory.devices));
    assert.deepEqual(memory.models, []);
    assert.ok(Array.isArray(memory.decisions));
  });
});

describe('plans of media jobs', () => {
  test('a job past the limit in Model defaults is refused before its process starts, in the broker’s words', async () => {
    const label = (await server.row(cache.models.speech)).label;
    await settings({ systemLimitMib: 1 });
    try {
      const plan = (await server.row(cache.models.speech)).memory!;
      assert.equal(plan.ready, false);
      assert.match(
        plan.words,
        /more than the 1 MB limit in Model defaults allows\. Raise the limit, or choose a smaller model\.$/,
      );

      const id = await server.submit({
        kind: 'speech',
        model: cache.models.speech,
        input: { text: 'Hello there.' },
        priority: 'interactive',
      });
      const state = await server.ended(id, 60_000);
      assert.equal(state.state, 'failed');
      const words = state.state === 'failed' ? state.error : '';
      assert.match(
        words,
        new RegExp(
          `^.+ needs about [\\d.]+ [MG]B of system memory, more than the 1 MB limit in Model defaults allows\\. Raise the limit, or choose a smaller model\\.$`,
        ),
      );
      assert.ok(
        (await view()).decisions.some((d) => d.text === `Refused ${label}: ${words}`),
        'the Memory view lists the refusal',
      );
      assert.deepEqual(
        await jobs(cache.models.speech),
        [],
        'a job that never ran has no measurement',
      );
    } finally {
      await settings({ systemLimitMib: null });
    }
    assert.equal(
      (await server.get<{ systemLimitMib: number | null }>('/local/settings')).systemLimitMib,
      null,
    );
  });

  test('a job’s measurement is recorded, and the next job of its size is planned at what it held', async (t) => {
    const model = cache.models.transcription;
    const before = (await server.row(model)).memory!;
    const bytes = wav(tones(5, 16000), 16000);
    const recording = async () => ({ audio: await server.upload('audio/wav', bytes) });
    const first = await server.ended(
      await server.submit({
        kind: 'transcription',
        model,
        input: await recording(),
        priority: 'interactive',
      }),
    );
    if (refusedForMemory(t, first)) return;
    assert.equal(first.state, 'completed', JSON.stringify(first));

    const [measured] = await jobs(model);
    assert.ok(measured, 'the job is recorded');
    assert.equal(measured.job, 'transcription');
    assert.equal(measured.build, (await server.runtimes()).selected['whisper.cpp']);
    assert.equal(measured.units, 5);
    assert.equal(measured.tiled, false);
    assert.equal(measured.ok, true);
    assert.ok(measured.seconds > 0);
    assert.equal(
      measured.planned.residentMib,
      before.systemMib,
      'the first job ran on the plan the catalogue stated',
    );
    assert.equal(measured.planned.commitMib, undefined, 'no earlier job measured what it commits');
    assert.ok(measured.measured, 'the system reported what the process held');
    const held = measured.measured.residentMib + (measured.measured.graphicsMib ?? 0);

    const after = (await server.row(model)).memory!;
    assert.equal(after.systemMib, held, 'the catalogue plans the model at what its job held');
    assert.equal(after.graphicsMib, 0);

    const second = await server.ended(
      await server.submit({
        kind: 'transcription',
        model,
        input: await recording(),
        priority: 'interactive',
      }),
    );
    if (refusedForMemory(t, second)) return;
    assert.equal(second.state, 'completed', JSON.stringify(second));
    const [, next] = await jobs(model);
    assert.ok(next, 'the second job is recorded');
    assert.equal(next.planned.residentMib, held);
    assert.equal(next.planned.commitMib, measured.measured.commitMib);
  });
});

describe('a language model’s load', () => {
  test('a load is measured, held in the ledger while the model is loaded, and let go when it unloads', async (t) => {
    const model = cache.models.chat;
    const estimate = await server.post<MemoryPlan>('/local/models/estimate', { id: model });
    assert.equal(typeof estimate.words, 'string');
    assert.ok(estimate.graphicsMib + estimate.systemMib > 0);

    const answer = await server.raw('POST', '/v1/chat/completions', {
      model,
      messages: [{ role: 'user', content: 'Say yes.' }],
      max_tokens: 4,
      reasoning_effort: 'none',
    });
    if (refusedForMemory(t, answer)) return;
    assert.equal(answer.status, 200, answer.text);

    const load = (await server.measurements()).find((l) => l.kind === 'load' && l.model === model);
    assert.ok(load && load.kind === 'load');
    assert.equal(load.ok, true);
    assert.ok(load.measured, 'the system reported what the loaded model held');
    assert.equal(load.build, (await server.runtimes()).selected['llama.cpp']);

    const held = (await view()).models.find((m) => m.id === model);
    assert.ok(held, 'the ledger holds the loaded model');
    assert.equal(held.busy, false);
    assert.equal(held.pinned, false);

    const unloaded = await server.raw('POST', '/local/models/unload', { id: model });
    assert.equal(unloaded.status, 204);
    assert.equal(
      (await view()).models.some((m) => m.id === model),
      false,
    );
    assert.equal((await server.row(model)).state, 'present');
  });
});
