/**
 * What a person chooses about speech, on the real library with small models:
 * the Hugging Face search by language with the facts of each card, the facts of
 * a model's own file, the words and their spellings, the voice detector, the
 * hardware a model runs on, the time it stays loaded, a recording longer than a
 * model hears at once, an engine that refuses a request and stays, and a model
 * that moves to the processor when its engine ends in the middle of a stream.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { startServer, until, type Cache, type Server } from '../../lib/server.ts';
import { joined, readWav, samplesOf, wav } from '../../lib/media.ts';
import type {
  HubRepository,
  ModelSettingsDocument,
  RenderState,
} from '../../../packages/contract/src/index.ts';

const SAID = 'The lighthouse keeper lit the lamp at nine, and the ships came home.';
const WORDS = ['lighthouse', 'lamp', 'ships', 'home'];
const LEAST_HEARD = 2;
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
});

after(async () => {
  await server?.stop();
});

const heard = (text: string) => WORDS.filter((word) => text.toLowerCase().includes(word)).length;

type Frame = { type: string; [field: string]: unknown };

async function listen(
  body: Record<string, unknown>,
  sound: Int16Array,
  during?: (at: number) => Promise<void>,
): Promise<Frame[]> {
  const opened = await server.post<{ id: string }>('/v1/audio/transcriptions/streams', {
    pauses: false,
    ...body,
  });
  const events = await server.watch(`/v1/audio/transcriptions/streams/${opened.id}/events`);
  for (let at = 0; at < sound.length; at += PART) {
    const part = sound.subarray(at, at + PART);
    const pcm = Buffer.from(part.buffer, part.byteOffset, part.byteLength).toString('base64');
    await server.post(`/v1/audio/transcriptions/streams/${opened.id}/audio`, { pcm });
    await during?.(at);
  }
  await server.post(`/v1/audio/transcriptions/streams/${opened.id}/end`);
  const end = Date.now() + 180_000;
  while (!events.frames.some((frame) => frame.type === 'done')) {
    assert.ok(Date.now() < end, `the stream ends: ${JSON.stringify(events.frames)}`);
    await new Promise((done) => setTimeout(done, 100));
  }
  await events.stop();
  return events.frames;
}

const textOf = (frames: Frame[]) =>
  frames
    .filter((frame) => frame.type === 'segment')
    .map((frame) => String(frame.text))
    .join(' ');

const settingsPath = (model: string) => `/local/models/${model}/settings`;

/** The id and command line of each process of a model's engine. */
function engineProcesses(kind: 'transcribe-job' | 'transcribe-live' = 'transcribe-live'): string[] {
  const folder = cache.models[kind].split('/').pop()!;
  const lines = execFileSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `Get-CimInstance Win32_Process -Filter "Name='hearthd.exe'" | Where-Object { $_.CommandLine -like '*transcribe-host*' -and $_.CommandLine -notlike '*--vad*' -and $_.CommandLine -like '*${folder}*' } | ForEach-Object { "$($_.ProcessId) $($_.CommandLine)" }`,
    ],
    { encoding: 'utf8' },
  );
  return lines.split(/\r?\n/).filter(Boolean);
}

test('the search by language lists speech models with the facts of their cards', async () => {
  const found = await server.get<HubRepository[]>(
    '/local/discover?task=transcription&language=de,en&sort=downloads',
  );
  assert.ok(found.length > 5, `the Hub knows models: ${found.length}`);
  for (const row of found) {
    assert.ok(
      row.formats.some((format) => ['gguf', 'ggml', 'onnx'].includes(format)),
      `${row.repo} has a file a runtime reads: ${row.formats}`,
    );
  }
  const measured = found.filter((row) => row.speech && Object.keys(row.speech.errors).length > 0);
  assert.ok(measured.length > 0, 'some cards state what was measured');
  const one = measured[0]!;
  assert.ok(one.speech!.languages.includes('de'), JSON.stringify(one.speech));
  assert.equal(typeof one.speech!.errors.de, 'number', JSON.stringify(one.speech));
  assert.ok(one.speech!.speeds.length > 0, JSON.stringify(one.speech));
  assert.equal(typeof one.speech!.streams, 'boolean', JSON.stringify(one.speech));
  const refused = await server.raw('GET', '/local/discover?task=transcription&language=German!');
  assert.equal(refused.status, 400, refused.text);
});

test('a model on the library states what its own file says', async () => {
  const job = await server.row(cache.models['transcribe-job']);
  const live = await server.row(cache.models['transcribe-live']);
  assert.deepEqual(job.capabilities.speech?.streams, false, JSON.stringify(job.capabilities));
  assert.deepEqual(live.capabilities.speech?.streams, true, JSON.stringify(live.capabilities));
  assert.ok(job.capabilities.speech!.languages.includes('en'), JSON.stringify(job.capabilities));
});

test('words correct the text on a model whose engine takes none, and an alias becomes its term', async () => {
  for (const kind of ['transcribe-job', 'transcribe-live'] as const) {
    const frames = await listen(
      {
        model: cache.models[kind],
        words: ['Lighthowse'],
        aliases: { Lampion: ['lamp'] },
      },
      said,
    );
    const text = textOf(frames);
    assert.ok(heard(text.replace('Lighthowse', 'lighthouse').replace('Lampion', 'lamp')) >= LEAST_HEARD, text);
    if (/lighthouse/i.test(text) || /lighthowse/i.test(text)) {
      assert.match(text, /lighthowse/i, `${kind} spells the word as asked: ${text}`);
    }
    if (/\blamp\b/i.test(text) || /lampion/i.test(text)) {
      assert.match(text, /Lampion/, `${kind} writes the term: ${text}`);
    }
  }
});

test('a recording longer than a model hears at once is heard to its end', async () => {
  const many = joined(Array.from({ length: 10 }, () => said), rate, 1.2);
  const seconds = many.length / rate;
  assert.ok(seconds > 45, `the recording takes ${seconds} s`);
  const id = await server.submit({
    kind: 'transcription',
    model: cache.models['transcribe-job'],
    input: { audio: await server.upload('audio/wav', wav(many, rate)) },
    priority: 'interactive',
  });
  const state = (await server.ended(id)) as RenderState;
  assert.equal(state.state, 'completed', JSON.stringify(state));
  const text = (await server.take(id, 0)).bytes.toString('utf8');
  const home = text.toLowerCase().split('home').length - 1;
  assert.ok(home >= 6, `the last words of most of the ten are there: ${text}`);
});

/** Words, with long quiet around them, and the quiet a voice detector leaves
 *  out of them: at least this many seconds. */
const withQuiet = () => {
  const quiet = new Int16Array(rate * 4);
  return joined([quiet, said, quiet, said, quiet], rate, 0);
};
const LEFT_OUT = 6;

const endOf = (frames: Frame[]) => frames.find((frame) => frame.type === 'segment')!.end as number;

/** Waits until a filtered stream hears less than all its sound. */
const detectorRuns = (sound: Int16Array) =>
  until(
    async () =>
      endOf(await listen({ model: cache.models['transcribe-job'], filterSilence: true }, sound)) <
      sound.length / rate - LEFT_OUT
        ? true
        : undefined,
    () => 'the voice detector to run',
    180_000,
  );

test('a stream does not wait for the voice detector, and keeps all its sound until it runs', async () => {
  const sound = withQuiet();
  const first = await listen({ model: cache.models['transcribe-job'], filterSilence: true }, sound);
  const end = endOf(first);
  assert.ok(end > sound.length / rate - LEFT_OUT, `the first stream heard all its sound: ${end} s`);
  await detectorRuns(sound);
});

test('the voice detector leaves out what holds no voice, and keeps the words', async () => {
  const sound = withQuiet();
  await detectorRuns(sound);
  for (const kind of ['transcribe-job', 'transcribe-live'] as const) {
    const whole = await listen({ model: cache.models[kind] }, sound);
    const gated = await listen({ model: cache.models[kind], filterSilence: true }, sound);
    const text = textOf(gated);
    assert.ok(heard(text) >= heard(textOf(whole)) - 1, `${kind} keeps the words: ${text}`);
    if (kind === 'transcribe-job') {
      const end = endOf(gated);
      assert.ok(end < sound.length / rate - LEFT_OUT, `${kind} heard less sound: ${end} s`);
    }
  }
  const nothing = await listen(
    { model: cache.models['transcribe-job'], filterSilence: true },
    new Int16Array(rate * 3),
  );
  assert.deepEqual(
    nothing.filter((frame) => frame.type !== 'done'),
    [],
    'only silence gives no segment',
  );
});

test('with pauses, what the voice detector leaves out ends a segment, also in a hum louder than quiet', async () => {
  await detectorRuns(withQuiet());
  const hum = Int16Array.from({ length: rate * 3 }, (_, at) =>
    Math.round(450 * Math.sin((2 * Math.PI * 120 * at) / rate)),
  );
  const frames = await listen(
    { model: cache.models['transcribe-job'], pauses: true, filterSilence: true },
    joined([said, hum, said], rate, 0),
  );
  const segments = frames.filter((frame) => frame.type === 'segment');
  assert.equal(segments.length, 2, JSON.stringify(segments));
});

test('a stream asks a model that does not translate for English, and hears what it hears', async () => {
  for (const kind of ['transcribe-job', 'transcribe-live'] as const) {
    const frames = await listen({ model: cache.models[kind], translate: true }, said);
    assert.ok(heard(textOf(frames)) >= LEAST_HEARD, `${kind}: ${JSON.stringify(frames)}`);
  }
});

test('an engine that refuses what it was sent stays on the graphics device', async (t) => {
  const job = cache.models['transcribe-job'];
  const live = cache.models['transcribe-live'];
  await server.raw('PUT', settingsPath(job), {});
  await server.raw('PUT', settingsPath(live), {});
  const transcribe = async (bytes: Buffer) => {
    const id = await server.submit({
      kind: 'transcription',
      model: job,
      input: { audio: await server.upload('audio/wav', bytes) },
      priority: 'interactive',
    });
    return (await server.ended(id)) as RenderState;
  };
  await transcribe(wav(said, rate));
  await listen({ model: live }, said.subarray(0, PART * 5));
  const before = [...engineProcesses('transcribe-job'), ...engineProcesses('transcribe-live')];
  if (before.length < 2 || before.some((line) => /--device cpu/.test(line))) {
    t.skip('this computer ran the models on the processor from the start');
    return;
  }

  // A file the Server takes and the engine does not: its sound before its format.
  const file = wav(said, rate);
  const format = file.subarray(12, 36);
  const sound = file.subarray(36);
  const refused = await transcribe(Buffer.concat([file.subarray(0, 12), sound, format]));
  assert.equal(refused.state, 'failed', JSON.stringify(refused));
  await listen({ model: live, language: 'zz' }, said.subarray(0, PART * 5));

  assert.deepEqual(
    [...engineProcesses('transcribe-job'), ...engineProcesses('transcribe-live')],
    before,
    'the same engines run',
  );
});

test('a model takes the hardware the person names, and a runtime lists its devices', async () => {
  const model = cache.models['transcribe-live'];
  const document = await server.get<ModelSettingsDocument>(settingsPath(model));
  assert.ok(Array.isArray(document.hardware), JSON.stringify(document.hardware));
  const answer = await server.raw('PUT', settingsPath(model), { audio: { hardware: 'cpu' } });
  assert.equal(answer.status, 200, answer.text);
  const frames = await listen({ model }, said);
  assert.ok(heard(textOf(frames)) >= LEAST_HEARD, JSON.stringify(frames));
  assert.ok(
    engineProcesses().some((line) => /--device cpu/.test(line)),
    'the engine runs on the processor',
  );
  const whisper = await server.raw('PUT', settingsPath(cache.models.speech), {
    audio: { hardware: 'cpu' },
  });
  assert.ok(whisper.status >= 400, 'a model that is not a resident transcriber takes none');
  for (const device of document.hardware) {
    const named = await server.raw('PUT', settingsPath(model), { audio: { hardware: device.id } });
    assert.equal(named.status, 200, named.text);
    const onCard = await listen({ model }, said);
    assert.ok(heard(textOf(onCard)) >= LEAST_HEARD, `${device.name}: ${JSON.stringify(onCard)}`);
    assert.ok(
      engineProcesses().some((line) => line.includes(`--device ${device.id}`)),
      `the engine runs on ${device.name}`,
    );
  }
  const missing = await server.raw('PUT', settingsPath(model), {
    audio: { hardware: 'vulkan:not-a-device' },
  });
  assert.equal(missing.status, 200, missing.text);
  const refused = await listen({ model }, said);
  assert.ok(
    refused.some((frame) => frame.type === 'error' && /not on this computer/.test(String(frame.message))),
    `a device that is gone is told in words: ${JSON.stringify(refused)}`,
  );
  await server.raw('PUT', settingsPath(model), {});
});

test('hardware named while the model hears holds from its next use', async (t) => {
  const model = cache.models['transcribe-live'];
  const document = await server.get<ModelSettingsDocument>(settingsPath(model));
  const device = document.hardware[0];
  if (!device) {
    t.skip('this computer has no graphics device');
    return;
  }
  await server.raw('PUT', settingsPath(model), { audio: { hardware: 'cpu' } });
  let named = false;
  await listen({ model }, said, async () => {
    if (named) return;
    named = true;
    const answer = await server.raw('PUT', settingsPath(model), {
      audio: { hardware: device.id },
    });
    assert.equal(answer.status, 200, answer.text);
  });
  const frames = await listen({ model }, said);
  assert.ok(heard(textOf(frames)) >= LEAST_HEARD, JSON.stringify(frames));
  assert.ok(
    engineProcesses().some((line) => line.includes(`--device ${device.id}`)),
    `the engine runs on ${device.name}: ${engineProcesses().join('\n')}`,
  );
  await server.raw('PUT', settingsPath(model), {});
});

test('a model stays loaded for the time the person names', async () => {
  const model = cache.models['transcribe-live'];
  await server.raw('PUT', settingsPath(model), { audio: { unloadSeconds: 0 } });
  await listen({ model }, said);
  const end = Date.now() + 150_000;
  while (engineProcesses().length > 0) {
    assert.ok(Date.now() < end, 'the idle engine stops');
    await new Promise((done) => setTimeout(done, 500));
  }
  await server.raw('PUT', settingsPath(model), {});
});

test('a stream whose engine fails on the graphics device goes on, on the processor', async (t) => {
  const model = cache.models['transcribe-live'];
  await server.raw('PUT', settingsPath(model), {});
  let killed = false;
  const frames = await listen({ model }, said, async (at) => {
    if (killed || at < PART * 10) return;
    const lines = engineProcesses();
    if (lines.length === 0) return;
    if (/--device cpu/.test(lines[0]!)) return;
    killed = true;
    process.kill(Number(lines[0]!.split(' ')[0]));
  });
  if (!killed) {
    t.skip('this computer ran the model on the processor from the start');
    return;
  }
  assert.ok(
    !frames.some((frame) => frame.type === 'error'),
    `no failure is told: ${JSON.stringify(frames)}`,
  );
  assert.ok(heard(textOf(frames)) >= LEAST_HEARD, JSON.stringify(frames));
  assert.ok(
    engineProcesses().some((line) => /--device cpu/.test(line)),
    'the engine moved to the processor',
  );
});
