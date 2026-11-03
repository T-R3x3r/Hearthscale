/**
 * Uploads and long recordings. A job's files arrive first as streamed
 * uploads: one states its media type and its size, one the disk cannot
 * hold is refused before any of it is kept, a render request names only
 * an upload of its own that no job has taken, the job takes it and it goes
 * when the job ends, a request refused once it took its uploads removes
 * them, the requester deletes one no job has taken, and every upload goes
 * as the Server starts again; the OpenAI transcription route keeps its own
 * 25 MiB. Then whole recordings
 * past that size in one job: a quarter hour of speech transcribed to its
 * last words and diarized to its end, and a three-minute stereo song
 * separated into stems as long as the song. Last, the platform's job path:
 * an app's recording goes to this computer's Server as an upload and comes
 * back transcribed, and to a paired Server over iroh as the paired
 * computer's own upload, which a request of this computer cannot name.
 * Where the memory free now cannot hold a job, the broker's refusal in
 * words is the outcome checked.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import {
  BASE,
  errorOf,
  MEMORY_WORDS,
  refusedForMemory,
  startServer,
  until,
  type Cache,
  type Server,
} from '../../lib/server.ts';
import { joined, readWav, samplesOf, stereo, tones, wav } from '../../lib/media.ts';
import { startDaemon, type Daemon } from '../../lib/daemon.ts';
import { chatApp } from '../../lib/fixtures.ts';
import type { Job, ModelCard, RenderState } from '../../../packages/contract/src/index.ts';

const MiB = 1024 * 1024;
/** What the speech of the long recording says, again and again. */
const SAID = 'The lighthouse keeper lit the lamp at nine, and the ships came home.';
/** What the long recording says last, once. */
const LAST = 'At midnight the last boat reached the harbour, and the keeper went to sleep.';
/** The words of `LAST` a small transcription model hears as spoken. */
const LAST_WORDS = ['midnight', 'boat', 'sleep'];
/** The length of the long recording, past the 25 MiB the OpenAI route takes
 *  at any rate a speech model writes. */
const LONG_SECONDS = 15 * 60;

/** How many of the words a text holds, whatever their case. */
const heard = (text: string, words: string[]) =>
  words.filter((word) => text.toLowerCase().includes(word)).length;

type Completed = Extract<RenderState, { state: 'completed' }>;

let server: Server;
let cache: Cache;
/** A quarter hour of speech that ends in `LAST`, as a WAV file. */
let meeting: Buffer;

before(async () => {
  ({ server, cache } = await startServer({
    models: ['speech', 'transcription', 'diarization', 'separation'],
  }));
  const speak = async (text: string) => {
    const id = await server.submit({
      kind: 'speech',
      model: cache.models.speech,
      input: { text },
      priority: 'interactive',
    });
    const state = await server.ended(id);
    assert.equal(state.state, 'completed', JSON.stringify(state));
    return (await server.take(id, 0)).bytes;
  };
  const said = await speak(SAID);
  const last = await speak(LAST);
  const { rate, seconds } = readWav(said);
  const times = Math.ceil(LONG_SECONDS / (seconds + 1));
  meeting = wav(
    joined([...Array<Int16Array>(times).fill(samplesOf(said)), samplesOf(last)], rate, 1),
    rate,
  );
  assert.ok(meeting.length > 25 * MiB, `${meeting.length} bytes of speech`);
});

after(async () => {
  await server?.stop();
});

/** The error a refusal states, with its status. */
const refusal = (answer: { status: number; body: unknown }) => ({
  status: answer.status,
  ...(answer.body as { error: { code: string; message: string } }).error,
});

/** One upload sent with exactly `headers`, its body `body`; where the
 *  length it states is more than the body, the request stays open until
 *  the Server answers. */
function sendUpload(
  headers: Record<string, string>,
  body: Buffer,
): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    const sent = request(
      `${BASE}/control/uploads`,
      { method: 'POST', headers: { authorization: `Bearer ${server.token}`, ...headers } },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          sent.destroy();
          resolve({
            status: res.statusCode ?? 0,
            body: JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null'),
          });
        });
      },
    );
    sent.on('error', reject);
    sent.write(body);
    const stated = headers['content-length'];
    if (stated === undefined || Number(stated) === body.length) sent.end();
  });
}

/** A transcription request on the cached model of an input. */
const transcription = (input: Record<string, unknown>) =>
  server.raw('POST', '/control/renders', {
    kind: 'transcription',
    model: cache.models.transcription,
    input,
    priority: 'interactive',
  });

/** An upload's id, as its file in the uploads folder is named. */
const fileOf = (upload: string) => `${upload}.wav`;

describe('uploads', () => {
  test('an upload states its media type and its size, and one the disk cannot hold is refused before any of it is kept', async () => {
    const bytes = wav(tones(1, 16000), 16000);
    assert.deepEqual(refusal(await sendUpload({ 'content-length': String(bytes.length) }, bytes)), {
      status: 400,
      code: 'invalid_request',
      message: 'An upload names its media type in Content-Type',
    });
    assert.deepEqual(refusal(await sendUpload({ 'content-type': 'audio/wav' }, bytes)), {
      status: 400,
      code: 'invalid_request',
      message: 'An upload states its size in Content-Length',
    });
    const full = refusal(
      await sendUpload({ 'content-type': 'audio/wav', 'content-length': String(2 ** 50) }, bytes),
    );
    assert.equal(full.status, 507);
    assert.equal(full.code, 'disk_full');
    assert.match(
      full.message,
      /^The upload holds \d[\d.]* [MG]B, and the Server's disk has room for \d[\d.]* [MG]B more\. Free up space on the Server's computer, or send a smaller file\.$/,
    );
    assert.deepEqual(await server.uploadFiles(), [], 'no part of a refused upload is kept');
  });

  test('a render request names only an upload of its own that no job has taken; the job takes it, and it goes when the job ends', async (t) => {
    const nobody = '0123456789abcdef0123456789abcdef';
    const unknown = await transcription({ audio: { upload: nobody } });
    assert.equal(unknown.status, 400);
    assert.deepEqual(errorOf(unknown), { code: 'invalid_request', message: `no upload ${nobody}` });

    const audio = await server.upload('audio/wav', wav(tones(60, 16000), 16000));
    assert.ok(
      (await server.uploadFiles()).includes(fileOf(audio.upload)),
      'the upload is kept as a WAV file',
    );
    const first = await transcription({ audio });
    assert.equal(first.status, 200, first.text);
    const { jobId } = first.body as { jobId: string };
    const again = await transcription({ audio });
    assert.equal(again.status, 400);
    assert.deepEqual(errorOf(again), {
      code: 'invalid_request',
      message: `upload ${audio.upload} is the input of another job`,
    });
    const held = await server.raw('DELETE', `/control/uploads/${audio.upload}`);
    assert.equal(held.status, 400);
    assert.deepEqual(errorOf(held), {
      code: 'invalid_request',
      message: `upload ${audio.upload} is the input of a job`,
    });

    const end = await server.ended(jobId);
    if (!refusedForMemory(t, end)) assert.equal(end.state, 'completed', JSON.stringify(end));
    assert.equal(
      (await server.uploadFiles()).includes(fileOf(audio.upload)),
      false,
      'the upload went with its job',
    );
    const gone = await transcription({ audio });
    assert.equal(gone.status, 400);
    assert.deepEqual(errorOf(gone), {
      code: 'invalid_request',
      message: `no upload ${audio.upload}`,
    });
  });

  test('a request refused for an input that does not fit keeps its uploads, one refused after it took them removes them, and the requester deletes an upload no job has taken', async () => {
    const audio = await server.upload('audio/wav', wav(tones(1, 16000), 16000));
    const unfit = await transcription({ audio, tempo: 1 });
    assert.equal(unfit.status, 400, unfit.text);
    assert.ok(
      (await server.uploadFiles()).includes(fileOf(audio.upload)),
      'an input that does not fit leaves its upload',
    );
    const removed = await server.raw('DELETE', `/control/uploads/${audio.upload}`);
    assert.equal(removed.status, 204, removed.text);
    assert.equal(
      (await server.uploadFiles()).includes(fileOf(audio.upload)),
      false,
      'the deleted upload is gone',
    );
    const again = await server.raw('DELETE', `/control/uploads/${audio.upload}`);
    assert.equal(again.status, 400);
    assert.deepEqual(errorOf(again), {
      code: 'invalid_request',
      message: `no upload ${audio.upload}`,
    });

    const twoChannels = await server.upload('audio/wav', wav(stereo(tones(1, 16000)), 16000, 2));
    const refused = await transcription({ audio: twoChannels });
    assert.equal(refused.status, 400);
    assert.deepEqual(errorOf(refused), {
      code: 'invalid_request',
      message: 'upload a mono, 16-bit PCM WAV file',
    });
    assert.equal(
      (await server.uploadFiles()).includes(fileOf(twoChannels.upload)),
      false,
      'the refused request removed its upload',
    );
  });

  test('the OpenAI transcription route keeps its own 25 MiB', async () => {
    const seconds = (bytes: number) => (bytes - 44) / 2 / 16000;
    const form = new FormData();
    form.set('model', cache.models.transcription);
    const long = new Uint8Array(wav(tones(seconds(25 * MiB + 4096), 16000), 16000));
    form.set('file', new Blob([long], { type: 'audio/wav' }), 'long.wav');
    const route = await server.raw('POST', '/v1/audio/transcriptions', form);
    assert.equal(route.status, 400);
    assert.deepEqual(errorOf(route), { code: 'invalid_request', message: 'audio exceeds 25 MB' });
  });

  test('an upload no job took goes as the Server starts again', async () => {
    const audio = await server.upload('audio/wav', wav(tones(1, 16000), 16000));
    await server.restart();
    assert.deepEqual(await server.uploadFiles(), [], 'the uploads folder is empty after the start');
    const gone = await transcription({ audio });
    assert.equal(gone.status, 400);
    assert.deepEqual(errorOf(gone), {
      code: 'invalid_request',
      message: `no upload ${audio.upload}`,
    });
  });
});

describe('whole recordings in one job', () => {
  test('a quarter hour of speech, past 25 MiB, is transcribed to its last words', async (t) => {
    const audio = await server.upload('audio/wav', meeting);
    const id = await server.submit({
      kind: 'transcription',
      model: cache.models.transcription,
      input: { audio },
      priority: 'interactive',
    });
    const state = await server.ended(id);
    if (refusedForMemory(t, state)) return;
    assert.equal(state.state, 'completed', JSON.stringify(state));
    const { seconds } = readWav(meeting);
    const segments = (
      (state as Completed).data as { segments: { start: number; end: number; text: string }[] }
    ).segments;
    const lastMinute = segments.filter((s) => s.end > seconds - 60);
    assert.ok(
      lastMinute.length > 0,
      `segments reach the end of ${seconds} s: ${JSON.stringify(segments.at(-1))}`,
    );
    assert.ok(
      heard(lastMinute.map((s) => s.text).join(' '), LAST_WORDS) >= 2,
      `the last minute holds the last words: ${JSON.stringify(lastMinute)}`,
    );
    const transcript = (await server.take(id, 0)).bytes.toString('utf8');
    assert.ok(heard(transcript, LAST_WORDS) >= 2, 'the transcript ends with the last words');
    assert.equal((await server.uploadFiles()).includes(fileOf(audio.upload)), false);
  });

  test('a quarter hour of speech is diarized to its end, and the schema states the speakers the model tells apart', async (t) => {
    const schema = (await server.row(cache.models.diarization)).jobs.diarization!.input as {
      properties: { audio: { description: string } };
    };
    assert.match(
      schema.properties.audio.description,
      /of any length, in which the model tells up to \d+ speakers apart\.$/,
    );
    const id = await server.submit({
      kind: 'diarization',
      model: cache.models.diarization,
      input: { audio: await server.upload('audio/wav', meeting) },
      priority: 'interactive',
    });
    const state = await server.ended(id);
    if (refusedForMemory(t, state)) return;
    assert.equal(state.state, 'completed', JSON.stringify(state));
    const { seconds } = readWav(meeting);
    const turns = (
      (state as Completed).data as { turns: { start: number; end: number; speaker: number }[] }
    ).turns;
    assert.ok(turns.length > 0, 'the recording holds a speaker');
    assert.ok(
      turns.at(-1)!.end > seconds - 60,
      `turns reach the end of ${seconds} s: ${JSON.stringify(turns.at(-1))}`,
    );
    for (const turn of turns) {
      assert.ok(
        turn.start >= 0 && turn.start < turn.end && turn.end <= seconds + 1,
        JSON.stringify(turn),
      );
      assert.ok(Number.isInteger(turn.speaker) && turn.speaker >= 1, JSON.stringify(turn));
    }
  });

  test('a three-minute stereo song, past 25 MiB, is separated into stems as long as the song', async (t) => {
    const song = wav(stereo(tones(180, 44100)), 44100, 2);
    assert.ok(song.length > 25 * MiB);
    const schema = (await server.row(cache.models.separation)).jobs.separation!.input as {
      properties: { audio: { description: string } };
    };
    assert.match(schema.properties.audio.description, /of any length\.$/);
    const id = await server.submit({
      kind: 'separation',
      model: cache.models.separation,
      input: { audio: await server.upload('audio/wav', song) },
      priority: 'interactive',
    });
    const state = await server.ended(id);
    if (refusedForMemory(t, state)) return;
    assert.equal(state.state, 'completed', JSON.stringify(state));
    const outputs = (state as Completed).outputs;
    assert.ok(outputs.length >= 2, outputs.map((o) => o.name).join(', '));
    for (const [index, output] of outputs.entries()) {
      const header = readWav((await server.take(id, index)).bytes);
      assert.equal(header.rate, 44100, output.name);
      assert.ok(Math.abs(header.seconds - 180) < 1, `${output.name}: ${header.seconds} s`);
    }
  });
});

describe('the platform’s jobs', () => {
  let daemon: Daemon;

  before(async () => {
    daemon = await startDaemon({ server: true });
    await chatApp(daemon, 'notes');
  });

  after(async () => {
    await daemon?.stop();
  });

  /** The ready transcription card of a provider, once the platform lists it. */
  const cardOf = (provider: string) =>
    until(
      async () =>
        (await daemon.client.models.cards({ app: 'notes', kind: 'transcription' })).cards.find(
          (card: ModelCard) => card.provider === provider && card.state === 'ready',
        ),
      () => `a ready transcription card of ${provider}`,
      120_000,
    );

  /** Submits a transcription of a recording the app's conversation holds. */
  const submit = async (card: ModelCard, recording: Buffer) => {
    const session = await daemon.client.sessions.create({ app: 'notes' });
    const asset = await daemon.client.assets.upload(
      session.id,
      'meeting.wav',
      'audio/wav',
      recording,
    );
    return daemon.client.jobs.submit({
      kind: 'transcription',
      input: { audio: asset.id },
      model: card.id,
      app: 'notes',
      session: session.id,
    });
  };

  /** Polls a platform job until it has ended. */
  const ended = (id: string) =>
    until(
      async () => {
        const job = await daemon.client.jobs.get(id);
        return job.status === 'queued' || job.status === 'running' ? undefined : job;
      },
      () => `job ${id} to end`,
      600_000,
    );

  /** Whether a job failed for this computer's memory, reported then. */
  const failedForMemory = (t: { diagnostic(message: string): void }, job: Job) => {
    if (job.status !== 'failed' || !MEMORY_WORDS.test(job.error ?? '')) return false;
    t.diagnostic(`refused for this computer's memory: ${job.error}`);
    return true;
  };

  test('an app’s recording past 25 MiB goes to this computer’s Server as an upload and comes back transcribed, and the upload goes with the job', async (t) => {
    const card = await cardOf('hearthd');
    const job = await submit(card, meeting);
    const done = await ended(job.id);
    if (failedForMemory(t, done)) return;
    assert.equal(done.status, 'completed', JSON.stringify(done));
    const transcript = await daemon.raw('GET', `/assets/${done.outputs![0]!.asset}`);
    assert.ok(
      heard(transcript.text, LAST_WORDS) >= 2,
      `the transcript ends with the last words: ${transcript.text.slice(-300)}`,
    );
    const segments = (done.data as { segments: { end: number }[] }).segments;
    assert.ok(segments.at(-1)!.end > readWav(meeting).seconds - 60);
    assert.deepEqual(await server.uploadFiles(), [], 'the upload went with its job');
  });

  test('a paired Server takes the upload over iroh as the paired computer’s own, and a request of this computer cannot name it', async (t) => {
    const { endpointId } = await server.get<{ endpointId: string }>('/local/host');
    const provider = await daemon.client.providers.create({
      kind: 'hearthd',
      label: 'Paired Server',
      remote: { endpointId, name: 'Paired Server' },
    });
    const knock = await until(
      async () =>
        (await server.get<{ endpointId: string; approved?: boolean }[]>('/local/knocks')).find(
          (k) => k.approved === undefined,
        ),
      () => 'the platform to knock on the Server',
      120_000,
    );
    await server.post(`/local/knocks/${knock.endpointId}`, { approve: true, manage: false });
    await daemon.client.providers.check(provider.id);
    const card = await cardOf(provider.id);

    const job = await submit(card, wav(tones(600, 16000), 16000));
    const upload = await until(
      async () => {
        const kept = (await server.uploadFiles()).find((name) => name.endsWith('.wav'));
        return kept?.slice(0, -'.wav'.length);
      },
      () => 'the paired computer’s upload to arrive',
      120_000,
    );
    const theirs = await transcription({ audio: { upload } });
    assert.equal(theirs.status, 400);
    assert.deepEqual(errorOf(theirs), { code: 'invalid_request', message: `no upload ${upload}` });

    const done = await ended(job.id);
    if (failedForMemory(t, done)) return;
    assert.equal(done.status, 'completed', JSON.stringify(done));
    assert.deepEqual(await server.uploadFiles(), [], 'the upload went with its job');
  });
});
