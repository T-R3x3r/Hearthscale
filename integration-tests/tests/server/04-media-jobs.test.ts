/**
 * One real job of each kind on the cached models, each output handed over
 * once: speech, its transcript with timed segments and its speaker turns;
 * the OpenAI speech and transcription routes; a separation into stems, all
 * of them or the ones asked for; an upscale; a picture at the size and
 * seed asked, also through the images route; a music clip; and the jobs
 * the Server cannot take, refused in words before they queue. Where the
 * memory free now cannot hold a job, the broker's refusal in words is the
 * outcome checked.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  errorOf,
  refusedForMemory,
  startServer,
  type Cache,
  type Server,
} from '../../lib/server.ts';
import { png, pngSize, readWav, tones, wav } from '../../lib/media.ts';
import type { RenderState } from '../../../packages/contract/src/index.ts';

const SPOKEN = 'The lighthouse keeper lit the lamp at nine, and the ships came home.';
/** The words of `SPOKEN` a small transcription model hears as spoken. */
const CONTENT = ['lighthouse', 'keeper', 'lamp', 'nine', 'ships', 'home'];

/** How many of the words a text holds, whatever their case. */
const heard = (text: string, words: string[]) =>
  words.filter((word) => text.toLowerCase().includes(word)).length;

type Completed = Extract<RenderState, { state: 'completed' }>;

let server: Server;
let cache: Cache;

before(async () => {
  ({ server, cache } = await startServer({
    models: ['speech', 'transcription', 'diarization', 'separation', 'upscale', 'image', 'music'],
  }));
});

after(async () => {
  await server?.stop();
});

/** Runs a job to its end; none where the broker refused it for memory,
 *  whose job then hands over no output and says why. */
async function run(
  t: { diagnostic(message: string): void },
  kind: string,
  model: string,
  input: Record<string, unknown>,
): Promise<{ id: string; state: Completed } | undefined> {
  const id = await server.submit({ kind, model, input, priority: 'interactive' });
  const state = await server.ended(id);
  if (refusedForMemory(t, state)) {
    const output = await server.take(id, 0);
    assert.equal(output.status, 409);
    assert.deepEqual(errorOf(output), {
      code: 'invalid_request',
      message: `render ${id} failed and has no output: ${state.state === 'failed' ? state.error : ''}`,
    });
    return undefined;
  }
  assert.equal(state.state, 'completed', JSON.stringify(state));
  return { id, state: state as Completed };
}

/** Reads an output once, and checks that a second read is refused. */
async function takeOnce(id: string, index: number): Promise<Buffer> {
  const first = await server.take(id, index);
  assert.equal(first.status, 200, first.text);
  const again = await server.take(id, index);
  assert.equal(again.status, 410);
  assert.deepEqual(errorOf(again), {
    code: 'invalid_request',
    message: `output ${index} of render ${id} was already read`,
  });
  return first.bytes;
}

describe('speech and what is heard in it', () => {
  test('speech, then its transcript with timed segments, then its speaker turns', async (t) => {
    const spoken = await run(t, 'speech', cache.models.speech, { text: SPOKEN });
    if (!spoken) return;
    assert.deepEqual(
      spoken.state.outputs.map((o) => [o.name, o.mediaType]),
      [['speech.wav', 'audio/wav']],
    );
    const audio = await takeOnce(spoken.id, 0);
    assert.equal(audio.length, spoken.state.outputs[0]!.bytes);
    const header = readWav(audio);
    assert.deepEqual([header.format, header.channels, header.bits], [1, 1, 16]);
    assert.ok(header.seconds > 2 && header.seconds < 15, `${header.seconds} s of speech`);
    const beyond = await server.take(spoken.id, 1);
    assert.equal(beyond.status, 404);
    assert.equal(errorOf(beyond).message, `render ${spoken.id} has no output 1`);

    const listened = await run(t, 'transcription', cache.models.transcription, {
      audio: await server.upload('audio/wav', audio),
    });
    if (!listened) return;
    assert.deepEqual(
      listened.state.outputs.map((o) => [o.name, o.mediaType]),
      [['transcript.txt', 'text/plain; charset=utf-8']],
    );
    const transcript = (await takeOnce(listened.id, 0)).toString('utf8');
    assert.ok(
      heard(transcript, CONTENT) >= 2,
      `the transcript holds the words spoken: ${transcript}`,
    );
    const segments = (
      listened.state.data as { segments: { start: number; end: number; text: string }[] }
    ).segments;
    assert.ok(segments.length > 0);
    for (const segment of segments) {
      assert.ok(segment.start >= 0 && segment.start <= segment.end, JSON.stringify(segment));
      assert.ok(segment.end <= header.seconds + 1, JSON.stringify(segment));
    }
    assert.ok(
      heard(segments.map((s) => s.text).join(' '), CONTENT) >= 2,
      'the segments hold the words spoken',
    );

    const turns = await run(t, 'diarization', cache.models.diarization, {
      audio: await server.upload('audio/wav', audio),
    });
    if (!turns) return;
    assert.deepEqual(turns.state.outputs, []);
    const spans = (turns.state.data as { turns: { start: number; end: number; speaker: number }[] })
      .turns;
    assert.ok(spans.length > 0, 'the recording holds a speaker');
    for (const turn of spans) {
      assert.ok(
        turn.start >= 0 && turn.start < turn.end && turn.end <= header.seconds + 1,
        JSON.stringify(turn),
      );
      assert.ok(Number.isInteger(turn.speaker) && turn.speaker >= 1, JSON.stringify(turn));
    }
  });

  test('the OpenAI speech route answers the recording and the transcription route its text, at once', async (t) => {
    const speech = await server.raw('POST', '/v1/audio/speech', {
      model: cache.models.speech,
      input: 'Good morning to the keeper of the light.',
    });
    if (refusedForMemory(t, speech)) return;
    assert.equal(speech.status, 200, speech.text);
    assert.equal(speech.type, 'audio/wav');
    assert.equal(readWav(speech.bytes).channels, 1);

    const form = new FormData();
    form.set('model', cache.models.transcription);
    form.set('file', new Blob([new Uint8Array(speech.bytes)], { type: 'audio/wav' }), 'speech.wav');
    const answer = await server.raw('POST', '/v1/audio/transcriptions', form);
    if (refusedForMemory(t, answer)) return;
    assert.equal(answer.status, 200, answer.text);
    const { text } = answer.body as { text: string };
    assert.ok(
      heard(text, ['good', 'morning', 'keeper', 'light']) >= 1,
      `the text holds the words spoken: ${text}`,
    );
  });
});

describe('music, pictures and stems', () => {
  test('a separation writes a recording of each stem, or of the stems asked for', async (t) => {
    const recording = wav(tones(4, 44100), 44100);
    const all = await run(t, 'separation', cache.models.separation, {
      audio: await server.upload('audio/wav', recording),
    });
    if (!all) return;
    const names = all.state.outputs.map((o) => o.name);
    assert.ok(names.length >= 2, names.join(', '));
    assert.ok(names.includes('vocals.wav'), names.join(', '));
    for (const [index, output] of all.state.outputs.entries()) {
      assert.match(output.name, /^[a-z][a-z0-9_]*\.wav$/);
      assert.equal(output.mediaType, 'audio/wav');
      const header = readWav(await takeOnce(all.id, index));
      assert.equal(header.rate, 44100);
      assert.ok(Math.abs(header.seconds - 4) < 0.5, `${output.name}: ${header.seconds} s`);
    }

    const one = await run(t, 'separation', cache.models.separation, {
      audio: await server.upload('audio/wav', recording),
      stems: ['vocals'],
    });
    if (!one) return;
    assert.deepEqual(
      one.state.outputs.map((o) => o.name),
      ['vocals.wav'],
    );
  });

  test('a recording to separate at another rate is refused in words before it queues', async () => {
    const answer = await server.raw('POST', '/control/renders', {
      kind: 'separation',
      model: cache.models.separation,
      input: { audio: await server.upload('audio/wav', wav(tones(1, 16000), 16000)) },
      priority: 'interactive',
    });
    assert.equal(answer.status, 400);
    assert.deepEqual(errorOf(answer), {
      code: 'invalid_request',
      message:
        'Separation reads 44.1 kHz recordings, and this one is 16000 Hz. Convert it to 44.1 kHz first.',
    });
  });

  test('an upscale enlarges a picture four times', async (t) => {
    const done = await run(t, 'upscale', cache.models.upscale, {
      image: await server.upload('image/png', png(32, 32)),
    });
    if (!done) return;
    assert.deepEqual(
      done.state.outputs.map((o) => [o.name, o.mediaType]),
      [['image.png', 'image/png']],
    );
    assert.deepEqual(pngSize(await takeOnce(done.id, 0)), { width: 128, height: 128 });
  });

  test('an image job draws the picture at the size and seed asked, and the images route queues one too', async (t) => {
    const schema = (await server.row(cache.models.image)).jobs.image!.input as {
      properties: Record<string, unknown>;
    };
    for (const field of ['prompt', 'width', 'height', 'steps', 'seed']) {
      assert.ok(field in schema.properties, `the image input takes ${field}`);
    }
    const drawn = await run(t, 'image', cache.models.image, {
      prompt: 'a red apple on a wooden table, photo',
      width: 256,
      height: 256,
      steps: 4,
      seed: 7,
    });
    if (!drawn) return;
    assert.equal(drawn.state.outputs.length, 1);
    assert.match(drawn.state.outputs[0]!.name, /^image(-\d+)?\.png$/);
    assert.equal(drawn.state.outputs[0]!.mediaType, 'image/png');
    assert.deepEqual((drawn.state.data as { seeds: number[] }).seeds, [7]);
    assert.deepEqual(pngSize(await takeOnce(drawn.id, 0)), { width: 256, height: 256 });

    const queued = await server.post<{ jobId: string }>('/v1/images/generations', {
      model: cache.models.image,
      prompt: 'a green pear on a plate',
      size: '256x256',
      steps: 4,
      seed: 9,
    });
    const state = await server.ended(queued.jobId);
    if (refusedForMemory(t, state)) return;
    assert.equal(state.state, 'completed', JSON.stringify(state));
    assert.deepEqual(((state as Completed).data as { seeds: number[] }).seeds, [9]);
    assert.deepEqual(pngSize(await takeOnce(queued.jobId, 0)), { width: 256, height: 256 });
  });

  test('a music job writes a clip no longer than it was asked for', async (t) => {
    const schema = (await server.row(cache.models.music)).jobs.music!.input as {
      properties: Record<string, unknown>;
    };
    assert.ok('seconds' in schema.properties, 'the music input takes a length');
    const done = await run(t, 'music', cache.models.music, {
      prompt: 'calm piano melody, 90 bpm',
      seconds: 3,
      ...('seed' in schema.properties && { seed: 3 }),
    });
    if (!done) return;
    assert.equal(done.state.outputs.length, 1);
    assert.match(done.state.outputs[0]!.name, /^music(-\d+)?\.wav$/);
    const header = readWav(await takeOnce(done.id, 0));
    assert.ok(header.seconds > 0 && header.seconds <= 3.5, `${header.seconds} s of music`);
  });

  test('a music clip longer than its model makes at once is refused in words before it queues', async () => {
    const row = await server.row(cache.models.music);
    const { seconds, audio } = (
      row.jobs.music!.input as {
        properties: Record<string, { maximum?: number; description?: string }>;
      }
    ).properties;
    const longest = seconds!.maximum!;
    const window = audio?.description?.match(/at most (\d+) seconds/)?.[1];
    if (window) assert.equal(Math.floor(longest), Number(window), 'the length ends at the window');
    const answer = await server.raw('POST', '/control/renders', {
      kind: 'music',
      model: cache.models.music,
      input: { prompt: 'calm piano melody, 90 bpm', seconds: longest + 1 },
      priority: 'interactive',
    });
    assert.equal(answer.status, 400);
    const { code, message } = errorOf(answer);
    assert.equal(code, 'invalid_request');
    assert.ok(
      message.startsWith(`The music job's input does not fit ${row.label}: /seconds: `),
      message,
    );
  });
});

describe('jobs the Server cannot take', () => {
  test('a job of no kind, of a kind its model does not run, or with an input that does not fit is refused in words', async () => {
    const label = (await server.row(cache.models.speech)).label;
    const submit = (body: Record<string, unknown>) => server.raw('POST', '/control/renders', body);

    const painting = await submit({
      kind: 'painting',
      model: cache.models.speech,
      input: {},
      priority: 'interactive',
    });
    assert.equal(painting.status, 400);
    assert.deepEqual(errorOf(painting), {
      code: 'invalid_request',
      message: 'The Server runs no painting jobs',
    });

    const other = await submit({
      kind: 'transcription',
      model: cache.models.speech,
      input: { audio: await server.upload('audio/wav', wav(tones(1, 16000), 16000)) },
      priority: 'interactive',
    });
    assert.equal(other.status, 400);
    assert.deepEqual(errorOf(other), {
      code: 'invalid_request',
      message: `${label} runs no transcription jobs`,
    });

    for (const input of [{ text: '' }, { text: 'Hello.', loudness: 3 }, {}]) {
      const misfit = await submit({
        kind: 'speech',
        model: cache.models.speech,
        input,
        priority: 'interactive',
      });
      assert.equal(misfit.status, 400, JSON.stringify(input));
      assert.equal(errorOf(misfit).code, 'invalid_request');
      assert.ok(
        errorOf(misfit).message.startsWith(`The speech job's input does not fit ${label}: `),
        errorOf(misfit).message,
      );
    }

    const unknown = await submit({
      kind: 'speech',
      model: 'nobody/none',
      input: { text: 'Hi.' },
      priority: 'interactive',
    });
    assert.equal(unknown.status, 404);
    assert.deepEqual(errorOf(unknown), {
      code: 'model_unknown',
      message: 'no model named nobody/none',
    });

    const unranked = await submit({
      kind: 'speech',
      model: cache.models.speech,
      input: { text: 'Hi.' },
    });
    assert.equal(unranked.status, 400);
    assert.match(
      errorOf(unranked).message,
      /^The media job request is not valid: missing field `priority`/,
    );

    const never = await server.raw('GET', '/control/renders/0123456789abcdef');
    assert.equal(never.status, 404);
    assert.deepEqual(errorOf(never), {
      code: 'invalid_request',
      message: 'no render 0123456789abcdef',
    });
  });
});
