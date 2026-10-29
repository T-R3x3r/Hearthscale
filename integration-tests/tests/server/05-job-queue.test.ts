/**
 * The queue of media jobs: the graphics lane runs a job while the CPU lane
 * is busy and the CPU lane's next job waits its turn; a queued job and a
 * running job cancelled, an ended one not, an unknown one refused; on a
 * lane the interactive jobs run before the batch, each class in the order
 * it came; and the request limit, 25 MiB of audio, refused in words past
 * it and taken at it. A long speech job holds the CPU lane; where the
 * memory free now cannot hold it, the broker's refusal in words is the
 * outcome checked.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  asset,
  errorOf,
  refusedForMemory,
  startServer,
  until,
  type Cache,
  type Frame,
  type Server,
} from '../../lib/server.ts';
import { png, tones, wav } from '../../lib/media.ts';
import type { RenderState } from '../../../packages/contract/src/index.ts';

/** Text as long as a speech job takes, which keeps the CPU lane busy. */
const LONG = (() => {
  const sentence =
    'The keeper climbed the stairs of the lighthouse and lit the great lamp once more. ';
  return sentence.repeat(Math.floor(15_000 / sentence.length)).trim();
})();
const MiB = 1024 * 1024;
/** A recording just past what one request carries: 25 MiB of audio and
 *  the room the rest of a request takes beside it, so the Server stops
 *  reading a few kilobytes short of its end. */
const PAST = 25 * MiB + 51 * 1024;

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
      input: { image: asset('image/png', png(32, 32)) },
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

describe('the request limit', () => {
  test('a request past 25 MiB of audio is refused in words, and one of 25 MiB is taken', async (t) => {
    const seconds = (bytes: number) => (bytes - 44) / 2 / 16000;
    const over = wav(tones(seconds(PAST), 16000), 16000);
    const refused = await server.raw('POST', '/control/renders', {
      kind: 'transcription',
      model: cache.models.transcription,
      input: { audio: asset('audio/wav', over) },
      priority: 'interactive',
    });
    assert.equal(refused.status, 413);
    assert.deepEqual(errorOf(refused), {
      code: 'invalid_request',
      message:
        'The request is larger than the Server takes: a file it carries holds at most 25 MiB. Send a smaller file.',
    });

    const form = new FormData();
    form.set('model', cache.models.transcription);
    const long = new Uint8Array(wav(tones(seconds(25 * MiB + 4096), 16000), 16000));
    form.set('file', new Blob([long], { type: 'audio/wav' }), 'long.wav');
    const route = await server.raw('POST', '/v1/audio/transcriptions', form);
    assert.equal(route.status, 400);
    assert.deepEqual(errorOf(route), { code: 'invalid_request', message: 'audio exceeds 25 MB' });

    const at = wav(tones(seconds(25 * MiB), 16000), 16000);
    assert.equal(at.length, 25 * MiB);
    const taken = await server.raw('POST', '/control/renders', {
      kind: 'transcription',
      model: cache.models.transcription,
      input: { audio: asset('audio/wav', at) },
      priority: 'batch',
    });
    assert.equal(taken.status, 200, taken.text);
    const { jobId } = taken.body as { jobId: string };
    const cancel = await server.post<{ cancelled: boolean }>(`/control/renders/${jobId}/cancel`);
    const end = await server.ended(jobId, 60_000);
    if (refusedForMemory(t, end)) return;
    assert.deepEqual(cancel, { cancelled: true });
    assert.equal(end.state, 'cancelled');
  });
});
