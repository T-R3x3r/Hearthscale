/**
 * transcribe.cpp, a runtime whose releases hold a library and no program. The
 * Server relaunches itself as the program, one child per model. A speech GGUF
 * from the Hub is known by its pipeline tag and runs on this runtime. A model
 * that streams is live: its words come while the sound does, and a pause ends a
 * segment. Any other model answers when its segment ends. A build of another
 * header and a file the library cannot read are refused in words. The models
 * are Moonshine tiny in 8 bits, about 35 MB and 50 MB.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CACHE, refusedForMemory, startServer, type Cache, type Server } from '../../lib/server.ts';
import { joined, readWav, samplesOf, wav } from '../../lib/media.ts';
import type { RenderState } from '../../../packages/contract/src/index.ts';

const SAID = 'The lighthouse keeper lit the lamp at nine, and the ships came home.';
const WORDS = ['lighthouse', 'lamp', 'ships', 'home'];
/** The most of `WORDS` a small model may miss. */
const LEAST_HEARD = 2;
/** The length of a part of sound a stream takes here, in samples. */
const PART = 1_600;

let server: Server;
let cache: Cache;
let said: Int16Array;
let rate: number;

before(async () => {
  ({ server, cache } = await startServer({
    models: ['speech', 'transcribe-job', 'transcribe-live'],
  }));
  const id = await server.submit({
    kind: 'speech',
    model: cache.models.speech,
    input: { text: SAID },
    priority: 'interactive',
  });
  const state = await server.ended(id);
  assert.equal(state.state, 'completed', JSON.stringify(state));
  const spoken = (await server.take(id, 0)).bytes;
  rate = readWav(spoken).rate;
  said = samplesOf(spoken);
  assert.equal(rate, 16_000, 'a stream takes 16 kHz, as this voice speaks');
});

after(async () => {
  await server?.stop();
});

const heard = (text: string) => WORDS.filter((word) => text.toLowerCase().includes(word)).length;

interface Opened {
  id: string;
  live: boolean;
}

/** Sends the sound in tenths of a second, as a capture does. */
async function stream(id: string, sound: Int16Array, paced: boolean): Promise<void> {
  for (let at = 0; at < sound.length; at += PART) {
    const part = sound.subarray(at, at + PART);
    const pcm = Buffer.from(part.buffer, part.byteOffset, part.byteLength).toString('base64');
    await server.post(`/v1/audio/transcriptions/streams/${id}/audio`, { pcm });
    if (paced) await new Promise((done) => setTimeout(done, 40));
  }
}

async function listen(
  model: string,
  pauses: boolean,
  sound: Int16Array,
  paced = false,
): Promise<{ live: boolean; frames: { type: string; [field: string]: unknown }[] }> {
  const opened = await server.post<Opened>('/v1/audio/transcriptions/streams', { model, pauses });
  const events = await server.watch(`/v1/audio/transcriptions/streams/${opened.id}/events`);
  await stream(opened.id, sound, paced);
  await server.post(`/v1/audio/transcriptions/streams/${opened.id}/end`);
  const end = Date.now() + 120_000;
  while (!events.frames.some((frame) => frame.type === 'done')) {
    assert.ok(Date.now() < end, `the stream ends: ${JSON.stringify(events.frames)}`);
    await new Promise((done) => setTimeout(done, 100));
  }
  await events.stop();
  return { live: opened.live, frames: events.frames };
}

test('a speech GGUF from the Hub is a transcription model of transcribe.cpp', async () => {
  for (const kind of ['transcribe-job', 'transcribe-live'] as const) {
    const row = await server.row(cache.models[kind]);
    assert.deepEqual([row.engine, row.role], ['transcribe.cpp', 'transcription']);
  }
  const runtimes = await server.runtimes();
  assert.ok(runtimes.selected['transcribe.cpp'], 'this computer takes a build by default');
});

test('a recording is heard whole, as any transcription job', async (t) => {
  const id = await server.submit({
    kind: 'transcription',
    model: cache.models['transcribe-job'],
    input: { audio: await server.upload('audio/wav', wav(said, rate)) },
    priority: 'interactive',
  });
  const state = (await server.ended(id)) as RenderState;
  if (refusedForMemory(t, state)) return;
  assert.equal(state.state, 'completed', JSON.stringify(state));
  const text = (await server.take(id, 0)).bytes.toString('utf8');
  assert.ok(heard(text) >= LEAST_HEARD, `the model heard the words: ${text}`);
});

test('a model that does not stream answers at the end of the stream', async () => {
  const { live, frames } = await listen(cache.models['transcribe-job'], false, said);
  assert.equal(live, false);
  assert.deepEqual(
    frames.filter((frame) => frame.type === 'partial'),
    [],
    'no words come before the segment ends',
  );
  const segments = frames.filter((frame) => frame.type === 'segment');
  assert.equal(segments.length, 1, JSON.stringify(frames));
  assert.ok(heard(String(segments[0]!.text)) >= LEAST_HEARD, JSON.stringify(segments));
});

test('a model that streams sends words as they come, then the whole text', async () => {
  const { live, frames } = await listen(cache.models['transcribe-live'], false, said, true);
  assert.equal(live, true);
  const segments = frames.filter((frame) => frame.type === 'segment');
  assert.equal(segments.length, 1, JSON.stringify(frames));
  assert.ok(heard(String(segments[0]!.text)) >= LEAST_HEARD, JSON.stringify(segments));
  const partials = frames.filter((frame) => frame.type === 'partial');
  assert.ok(partials.length > 0, `words came before the end: ${JSON.stringify(frames)}`);
  assert.ok(
    frames.findIndex((frame) => frame.type === 'partial') <
      frames.findIndex((frame) => frame.type === 'segment'),
    'the words come first',
  );
});

test('with pauses, a model that streams ends a segment at each pause', async () => {
  const twice = joined([said, said], rate, 1.2);
  const { frames } = await listen(cache.models['transcribe-live'], true, twice, true);
  const segments = frames.filter((frame) => frame.type === 'segment');
  assert.equal(segments.length, 2, JSON.stringify(segments));
  for (const segment of segments) {
    assert.ok(heard(String(segment.text)) >= LEAST_HEARD, JSON.stringify(segment));
  }
});

test('quiet gives no words, whatever the model makes of it', async () => {
  const quiet = new Int16Array(rate * 3);
  for (const kind of ['transcribe-live', 'transcribe-job'] as const) {
    const { frames } = await listen(cache.models[kind], false, quiet);
    assert.deepEqual(
      frames.filter((frame) => frame.type !== 'done'),
      [],
      `${kind} told nothing`,
    );
  }
});

test('a second stream on a model that streams is refused in words, and works once the first ends', async () => {
  const model = cache.models['transcribe-live'];
  const open = async () => {
    const opened = await server.post<Opened>('/v1/audio/transcriptions/streams', {
      model,
      pauses: false,
    });
    return {
      id: opened.id,
      events: await server.watch(`/v1/audio/transcriptions/streams/${opened.id}/events`),
    };
  };
  const first = await open();
  await stream(first.id, said.subarray(0, PART * 10), false);
  const second = await open();
  await stream(second.id, said.subarray(0, PART * 2), false).catch(() => {});
  const end = Date.now() + 30_000;
  while (!second.events.frames.some((frame) => frame.type === 'error')) {
    assert.ok(Date.now() < end, `the second stream hears why: ${JSON.stringify(second.events.frames)}`);
    await new Promise((done) => setTimeout(done, 100));
  }
  assert.match(
    JSON.stringify(second.events.frames),
    /hears one stream at a time/,
    'the refusal is in words',
  );
  await second.events.stop();
  await server.post(`/v1/audio/transcriptions/streams/${first.id}/end`);
  while (!first.events.frames.some((frame) => frame.type === 'done')) {
    assert.ok(Date.now() < end, 'the first stream ends');
    await new Promise((done) => setTimeout(done, 100));
  }
  await first.events.stop();
  const { live, frames } = await listen(model, false, said);
  assert.equal(live, true);
  assert.ok(
    frames.some((frame) => frame.type === 'segment'),
    `a next stream works: ${JSON.stringify(frames)}`,
  );
});

test('words are refused, for this runtime takes none', async () => {
  const answer = await server.raw('POST', '/v1/audio/transcriptions/streams', {
    model: cache.models['transcribe-live'],
    pauses: false,
    words: ['Kowalczyk'],
  });
  assert.ok(answer.status >= 400 && answer.status < 500, answer.text);
  assert.match(answer.text, /words/);
});

test('a build of another header is refused in words, and a file the library cannot read too', async () => {
  const program = join(CACHE, 'bin', 'hearthd.exe');
  const scratch = await mkdtemp(join(tmpdir(), 'hearthscale-transcribe-'));
  try {
    await writeFile(
      join(scratch, 'contract.json'),
      JSON.stringify({ version: '9.9.9', header_hash: '0000000000000000' }),
    );
    const refused = spawnSync(program, ['transcribe-host', '--check', scratch], {
      encoding: 'utf8',
    });
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /does not read transcribe\.cpp 9\.9\.9/);

    const builds = (await readdir(server.engines)).filter((name) =>
      name.startsWith('transcribe.cpp-'),
    );
    assert.equal(builds.length, 1, `one install of the runtime: ${builds.join(', ')}`);
    const build = join(server.engines, builds[0]!);
    const checked = spawnSync(program, ['transcribe-host', '--check', build], { encoding: 'utf8' });
    assert.equal(checked.status, 0, checked.stderr);

    const broken = join(scratch, 'broken.gguf');
    await writeFile(broken, 'GGUF and nothing a model holds');
    const failed = spawnSync(
      program,
      ['transcribe-host', '--runtime', build, '--model', broken, '--port', '0', '--device', 'cpu'],
      { encoding: 'utf8', env: { ...process.env, HEARTHSCALE_ENGINE_KEY: 'key' } },
    );
    assert.equal(failed.status, 1);
    assert.match(failed.stderr, /the model did not load/);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
});
