/**
 * The queue of media jobs: the graphics lane runs a job while the CPU lane
 * is busy and the CPU lane's next job waits its turn; a queued job and a
 * running job cancelled, an ended one not, an unknown one refused; and on
 * a lane the interactive jobs run before the batch, each class in the
 * order it came. A long speech job holds the CPU lane; where the memory
 * free now cannot hold it, the broker's refusal in words is the outcome
 * checked.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  errorOf,
  refusedForMemory,
  startServer,
  until,
  type Cache,
  type Frame,
  type Server,
} from '../../lib/server.ts';
import { png } from '../../lib/media.ts';
import type { RenderState } from '../../../packages/contract/src/index.ts';

/** Text as long as a speech job takes, which keeps the CPU lane busy. */
const LONG = (() => {
  const sentence =
    'The keeper climbed the stairs of the lighthouse and lit the great lamp once more. ';
  return sentence.repeat(Math.floor(15_000 / sentence.length)).trim();
})();

let server: Server;
let cache: Cache;

before(async () => {
  ({ server, cache } = await startServer({ models: ['speech', 'upscale', 'transcription'] }));
});

after(async () => {
  await server?.stop();
});

const speak = (text: string, priority: 'interactive' | 'batch') =>
  server.submit({ kind: 'speech', model: cache.models.speech, input: { text }, priority });

/** Waits until a job runs or has ended, and answers its state. */
const begun = (id: string) =>
  until(
    async () => {
      const state = await server.job(id);
      return state.state === 'queued' || state.state === 'waiting' ? undefined : state;
    },
    () => `job ${id} to start`,
    120_000,
  );

/** The place of a job's first move past the queue among the frames. */
const firstMove = (frames: Frame[], id: string) =>
  frames.findIndex((f) => f.type === 'render/progress' && f.jobId === id && f.state !== 'queued');

describe('lanes and cancels', () => {
  test('a job on the graphics lane runs while the CPU lane is busy, and the CPU lane’s next job waits its turn', async (t) => {
    const unknown = await server.raw('POST', '/control/renders/0123456789abcdef/cancel');
    assert.equal(unknown.status, 404);
    assert.deepEqual(errorOf(unknown), {
      code: 'invalid_request',
      message: 'no render 0123456789abcdef',
    });

    const events = await server.watch('/control/events');
    const long = await speak(LONG, 'interactive');
    const started: RenderState = await begun(long);
    if (refusedForMemory(t, started)) {
      await events.stop();
      assert.deepEqual(await server.post(`/control/renders/${long}/cancel`), { cancelled: false });
      return;
    }
    assert.equal(started.state, 'running', JSON.stringify(started));

    const next = await speak('Next in line.', 'interactive');
    const upscale = await server.submit({
      kind: 'upscale',
      model: cache.models.upscale,
      input: { image: await server.upload('image/png', png(32, 32)) },
      priority: 'interactive',
    });
    const enlarged = await server.ended(upscale, 300_000);
    const holding = await server.job(long);
    if (refusedForMemory(t, holding)) {
      await events.stop();
      assert.deepEqual(await server.post(`/control/renders/${long}/cancel`), { cancelled: false });
      await server.post(`/control/renders/${next}/cancel`);
      await server.ended(next, 60_000);
      return;
    }
    assert.equal(holding.state, 'running', 'the long job still runs');
    assert.equal(
      (await server.job(next)).state,
      'queued',
      'the CPU lane’s next job waits its turn',
    );
    if (!refusedForMemory(t, enlarged))
      assert.equal(enlarged.state, 'completed', JSON.stringify(enlarged));

    assert.deepEqual(await server.post(`/control/renders/${next}/cancel`), { cancelled: true });
    assert.equal((await server.job(next)).state, 'cancelled', 'a queued job ends at once');

    assert.deepEqual(await server.post(`/control/renders/${long}/cancel`), { cancelled: true });
    assert.equal((await server.ended(long, 60_000)).state, 'cancelled');
    const output = await server.take(long, 0);
    assert.equal(output.status, 409);
    assert.deepEqual(errorOf(output), {
      code: 'invalid_request',
      message: `render ${long} was cancelled and has no output`,
    });
    assert.deepEqual(await server.post(`/control/renders/${long}/cancel`), { cancelled: false });

    await events.stop();
    const ended = events.frames.findIndex(
      (f) => f.type === 'render/progress' && f.jobId === long && f.state === 'cancelled',
    );
    assert.ok(
      firstMove(events.frames, upscale) < ended,
      'the upscale ran before the long job ended',
    );
    assert.equal(
      events.frames.some(
        (f) => f.type === 'render/progress' && f.jobId === next && f.state === 'running',
      ),
      false,
      'the cancelled queued job never ran',
    );
    assert.deepEqual(
      (await server.get<{ jobId: string }[]>('/local/renders')).map((r) => r.jobId),
      [],
      'no job is left on the queue',
    );
  });

  test('on a lane the interactive jobs run before the batch, each class in the order it came', async (t) => {
    const events = await server.watch('/control/events');
    const long = await speak(LONG, 'batch');
    const started = await begun(long);
    if (refusedForMemory(t, started)) {
      await events.stop();
      return;
    }
    const first = await speak('First of the batch.', 'batch');
    const second = await speak('Second of the batch.', 'batch');
    const asked = await speak('A person waits.', 'interactive');
    const also = await speak('Another person waits.', 'interactive');
    const holding = await server.job(long);
    if (refusedForMemory(t, holding)) {
      await events.stop();
      return;
    }
    assert.deepEqual(
      (await server.get<{ jobId: string; state: string }[]>('/control/renders')).map((r) => [
        r.jobId,
        r.state,
      ]),
      [
        [long, 'running'],
        [first, 'queued'],
        [second, 'queued'],
        [asked, 'queued'],
        [also, 'queued'],
      ],
    );
    await server.post(`/control/renders/${long}/cancel`);
    for (const id of [first, second, asked, also]) await server.ended(id);
    await events.stop();
    const order = [asked, also, first, second].map((id) => firstMove(events.frames, id));
    assert.ok(
      order.every((at) => at >= 0),
      JSON.stringify(order),
    );
    assert.deepEqual(
      [...order].sort((a, b) => a - b),
      order,
      'interactive jobs in their order, then the batch in theirs',
    );
  });
});
