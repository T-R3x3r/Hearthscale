/**
 * A stream that asks to leave out silence on a Server that cannot do it yet: a
 * computer with no build of transcribe.cpp, whose detector runs on that library,
 * and a computer that cannot reach the detector's file. The stream opens at once
 * and hears everything, and no stream installs a runtime. The words of a stream
 * and of a job are also read here: a blank term or alias is refused.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import {
  catalogue,
  readJson,
  startServer,
  writeJson,
  type Cache,
  type EnginesFile,
  type Server,
} from '../../lib/server.ts';
import { joined, samplesOf, wav } from '../../lib/media.ts';
import type { RenderState } from '../../../packages/contract/src/index.ts';

const FAMILY = 'transcribe.cpp';
const STREAMS = '/v1/audio/transcriptions/streams';
const SAID = 'The lighthouse keeper lit the lamp at nine, and the ships came home.';
const WORDS = ['lighthouse', 'lamp', 'ships', 'home'];
const LEAST_HEARD = 2;
const PART = 1_600;
const RATE = 16_000;
/** Longer than a stream takes to open, and shorter than a download's first try. */
const OPENS_WITHIN_MS = 5_000;

type Frame = { type: string; [field: string]: unknown };

const heard = (text: string) => WORDS.filter((word) => text.toLowerCase().includes(word)).length;

const textOf = (frames: Frame[]) =>
  frames
    .filter((frame) => frame.type === 'segment')
    .map((frame) => String(frame.text))
    .join(' ');

async function speech(server: Server, cache: Cache): Promise<Int16Array> {
  const id = await server.submit({
    kind: 'speech',
    model: cache.models.speech,
    input: { text: SAID },
    priority: 'interactive',
  });
  const state = (await server.ended(id)) as RenderState;
  assert.equal(state.state, 'completed', JSON.stringify(state));
  return samplesOf((await server.take(id, 0)).bytes);
}

/** Streams the sound with the filter asked for; answers what it told and how
 *  long the stream took to open. */
async function listen(
  server: Server,
  model: string,
  sound: Int16Array,
): Promise<{ frames: Frame[]; openedIn: number }> {
  const asked = Date.now();
  const opened = await server.post<{ id: string }>(STREAMS, {
    model,
    pauses: false,
    filterSilence: true,
  });
  const openedIn = Date.now() - asked;
  const events = await server.watch(`${STREAMS}/${opened.id}/events`);
  for (let at = 0; at < sound.length; at += PART) {
    const part = sound.subarray(at, at + PART);
    const pcm = Buffer.from(part.buffer, part.byteOffset, part.byteLength).toString('base64');
    await server.post(`${STREAMS}/${opened.id}/audio`, { pcm });
  }
  await server.post(`${STREAMS}/${opened.id}/end`);
  const end = Date.now() + 180_000;
  while (!events.frames.some((frame) => frame.type === 'done')) {
    assert.ok(Date.now() < end, `the stream ends: ${JSON.stringify(events.frames)}`);
    await new Promise((done) => setTimeout(done, 100));
  }
  await events.stop();
  return { frames: events.frames, openedIn };
}

describe('a computer with no build of transcribe.cpp', () => {
  let server: Server;
  let cache: Cache;
  let said: Int16Array;

  before(async () => {
    ({ server, cache } = await startServer({
      models: ['speech', 'transcription'],
      stage: async (staged) => {
        const file = join(staged.engines, 'engines.json');
        const record = await readJson<EnginesFile>(file);
        for (const spec of record.installed.filter((row) => row.engine === FAMILY)) {
          await rm(join(staged.engines, spec.path), { recursive: true, force: true });
        }
        record.installed = record.installed.filter((row) => row.engine !== FAMILY);
        delete record.selected[FAMILY];
        record.wanted = record.wanted.filter((name) => !name.startsWith(FAMILY));
        await writeJson(file, record);
      },
    }));
    said = await speech(server, cache);
  });

  after(async () => {
    await server?.stop();
  });

  test('a stream that asks to leave out silence hears everything, and installs nothing', async () => {
    const { frames, openedIn } = await listen(server, cache.models.transcription, said);
    assert.ok(openedIn < OPENS_WITHIN_MS, `the stream opened in ${openedIn} ms`);
    assert.ok(heard(textOf(frames)) >= LEAST_HEARD, JSON.stringify(frames));
    assert.ok(
      !frames.some((frame) => frame.type === 'error'),
      `no failure is told: ${JSON.stringify(frames)}`,
    );

    const runtimes = await server.runtimes();
    for (const row of runtimes.engines.filter((engine) => engine.engine === FAMILY)) {
      assert.equal(row.installed, false, row.name);
      assert.equal(row.installing, undefined, row.name);
    }
    const record = await readJson<EnginesFile>(join(server.engines, 'engines.json'));
    assert.ok(!record.wanted.some((name) => name.startsWith(FAMILY)), record.wanted.join(', '));
    assert.equal(existsSync(join(server.data, 'speech-helpers')), false, 'no file of the detector');
  });

  test('a blank term or alias is refused, on a stream and on a job', async () => {
    const model = cache.models.transcription;
    const audio = await server.upload('audio/wav', wav(said, RATE));
    for (const aliases of [{ Term: [''] }, { Term: ['  '] }, { '': ['word'] }, { ' ': ['word'] }]) {
      const stream = await server.raw('POST', STREAMS, { model, pauses: false, aliases });
      assert.equal(stream.status, 400, `${JSON.stringify(aliases)}: ${stream.text}`);
      const job = await server.raw('POST', '/control/renders', {
        kind: 'transcription',
        model,
        input: { audio, aliases },
        priority: 'interactive',
      });
      assert.equal(job.status, 400, `${JSON.stringify(aliases)}: ${job.text}`);
    }
  });
});

describe('a computer that cannot reach the voice detector’s file', () => {
  let server: Server;
  let cache: Cache;
  let said: Int16Array;

  before(async () => {
    ({ server, cache } = await startServer({
      models: ['speech', 'transcribe-job'],
      stage: (staged) => {
        staged.env = {
          HTTP_PROXY: 'http://127.0.0.1:9',
          HTTPS_PROXY: 'http://127.0.0.1:9',
        };
      },
    }));
    said = await speech(server, cache);
  });

  after(async () => {
    await server?.stop();
  });

  test('a stream that asks to leave out silence opens at once and hears everything', async () => {
    const quiet = new Int16Array(RATE * 4);
    const sound = joined([said, quiet], RATE, 0);
    const { frames, openedIn } = await listen(server, cache.models['transcribe-job'], sound);
    assert.ok(openedIn < OPENS_WITHIN_MS, `the stream opened in ${openedIn} ms`);
    assert.ok(heard(textOf(frames)) >= LEAST_HEARD, JSON.stringify(frames));
    const end = frames.find((frame) => frame.type === 'segment')!.end as number;
    assert.ok(end > sound.length / RATE - 1, `the stream kept all its sound: ${end} s`);
    const detector = catalogue().voiceDetector;
    assert.equal(existsSync(join(server.data, 'speech-helpers', detector.file)), false);
  });
});
