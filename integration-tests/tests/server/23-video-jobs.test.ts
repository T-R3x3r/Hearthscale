/**
 * A video job on the cache's smallest video model, Wan 2.1 T2V 1.3B in 3
 * bits, at the smallest clip its family makes. The model's family sets its
 * schema: sides of a multiple of 16, lengths of 4n+1 frames, no picture to
 * start from, and the size, frames, frame rate, steps and guidance its
 * settings start from. A clip comes back as one WebM file with VP8 frames,
 * read once, with its seed, length and no sound; the job names its phase,
 * moves its progress, draws an animated preview and measures what it held;
 * the seed draws the same clip again. A length or size the family does not
 * make is refused in words, from a request and from saved settings. The
 * videos route takes the same job, and an app's backend asks for one by the
 * kind through the platform.
 * Where the memory free now cannot hold a job, the broker's refusal in words
 * is the outcome checked.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  errorOf,
  MEMORY_WORDS,
  refusedForMemory,
  startServer,
  until,
  type Cache,
  type Server,
} from '../../lib/server.ts';
import { startDaemon, type Daemon } from '../../lib/daemon.ts';
import { linkApp, writeApp } from '../../lib/fixtures.ts';
import type { Job, ModelCard, RenderState } from '../../../packages/contract/src/index.ts';

type Completed = Extract<RenderState, { state: 'completed' }>;
type Schema = {
  properties: Record<
    string,
    { default?: unknown; enum?: unknown[]; multipleOf?: number; maximum?: number }
  >;
};

/** The smallest clip the family makes, in the fewest steps. */
const SMALL = { width: 128, height: 128, frames: 5, frameRate: 16, steps: 2, seed: 7 };
const PROMPT = 'a red fox runs through deep snow, daylight';

let server: Server;
let cache: Cache;

before(async () => {
  ({ server, cache } = await startServer({ models: ['video'] }));
});

after(async () => {
  await server?.stop();
});

const settingsPath = () => `/local/models/${cache.models.video}/settings`;

/** Runs a clip to its end; none where the broker refused it for memory. */
async function clip(
  t: { diagnostic(message: string): void },
  input: Record<string, unknown>,
): Promise<{ id: string; state: Completed } | undefined> {
  const id = await server.submit({
    kind: 'video',
    model: cache.models.video,
    input: { prompt: PROMPT, ...SMALL, ...input },
    priority: 'interactive',
  });
  const state = await server.ended(id);
  if (refusedForMemory(t, state)) return undefined;
  assert.equal(state.state, 'completed', JSON.stringify(state));
  return { id, state: state as Completed };
}

/** What a WebM file's bytes state: its EBML magic, its doctype and the codec
 *  of each track. */
function webm(bytes: Buffer) {
  const text = bytes.toString('latin1');
  return {
    magic: bytes.subarray(0, 4).toString('hex'),
    doctype: text.includes('webm'),
    vp8: text.includes('V_VP8'),
    sound: text.includes('A_PCM'),
  };
}

/** A WebM file's bytes without the random id its muxer gives a track: the
 *  TrackUID element, an ID of 0x73C5 and a length of 7. */
function withoutTrackId(bytes: Buffer): Buffer {
  const copy = Buffer.from(bytes);
  const at = copy.indexOf(Buffer.from([0x73, 0xc5, 0x87]));
  if (at >= 0) copy.fill(0, at + 3, at + 10);
  return copy;
}

describe('the model’s family sets what a job takes', () => {
  test('the row is a video model, with the schema its family states', async () => {
    const row = await server.row(cache.models.video);
    assert.equal(row.role, 'video');
    const schema = row.jobs.video!.input as Schema;
    assert.deepEqual(
      Object.keys(schema.properties).sort(),
      [
        'prompt',
        'negativePrompt',
        'width',
        'height',
        'frames',
        'frameRate',
        'steps',
        'seed',
        'guidance',
        'sampler',
        'scheduler',
      ].sort(),
      'a text-to-video network takes no picture to start from',
    );
    assert.equal(schema.properties.width!.multipleOf, 16);
    assert.deepEqual(schema.properties.frames!.enum!.slice(0, 4), [5, 9, 13, 17]);
    assert.deepEqual(
      ['width', 'height', 'frames', 'frameRate', 'steps', 'guidance'].map(
        (field) => schema.properties[field]!.default,
      ),
      [832, 480, 33, 16, 20, 6],
    );
    assert.deepEqual(Object.keys(row.jobs), ['video'], 'it runs no job of another kind');
  });

  test('a length or a size the family does not make is refused in words', async () => {
    const refused = async (input: Record<string, unknown>) => {
      const answer = await server.raw('POST', '/control/renders', {
        kind: 'video',
        model: cache.models.video,
        input: { prompt: PROMPT, ...input },
        priority: 'interactive',
      });
      assert.equal(answer.status, 400, answer.text);
      return errorOf(answer).message;
    };
    assert.match(await refused({ frames: 6 }), /frames/);
    assert.match(await refused({ width: 100 }), /width/);
    assert.match(await refused({ image: { upload: 'x' } }), /image/);
    const wrong = await server.raw('POST', '/control/renders', {
      kind: 'image',
      model: cache.models.video,
      input: { prompt: PROMPT },
      priority: 'interactive',
    });
    assert.equal(wrong.status, 400, wrong.text);
    assert.match(errorOf(wrong).message, /runs no image jobs/);
  });

  test('saved settings the family does not make are refused as the job is asked for', async () => {
    await server.call('PUT', settingsPath(), { video: { frames: 6 } });
    try {
      const answer = await server.raw('POST', '/control/renders', {
        kind: 'video',
        model: cache.models.video,
        input: { prompt: PROMPT },
        priority: 'interactive',
      });
      assert.equal(answer.status, 400, answer.text);
      assert.match(errorOf(answer).message, /makes clips of 5 frames and each 4 more, not 6/);
    } finally {
      await server.call('DELETE', settingsPath());
    }
  });

  test('a saved frame rate out of range is refused in words', async () => {
    const answer = await server.raw('PUT', settingsPath(), { video: { frameRate: 500 } });
    assert.equal(answer.status, 400, answer.text);
    assert.match(errorOf(answer).message, /Frame rate must be between 1 and 60/);
  });
});

describe('a clip', () => {
  test('comes back as one WebM file, read once, with its seed and length', async (t) => {
    const watch = await server.watch('/control/events');
    let made: Awaited<ReturnType<typeof clip>>;
    try {
      made = await clip(t, {});
    } finally {
      await watch.stop();
    }
    if (!made) return;
    assert.deepEqual(
      made.state.outputs.map((o) => [o.name, o.mediaType]),
      [['video.webm', 'video/webm']],
    );
    assert.deepEqual(made.state.data, {
      seed: SMALL.seed,
      frames: SMALL.frames,
      frameRate: SMALL.frameRate,
      seconds: SMALL.frames / SMALL.frameRate,
      sound: false,
    });
    const first = await server.take(made.id, 0);
    assert.equal(first.status, 200, first.text);
    assert.equal(first.bytes.length, made.state.outputs[0]!.bytes);
    assert.deepEqual(webm(first.bytes), {
      magic: '1a45dfa3',
      doctype: true,
      vp8: true,
      sound: false,
    });
    assert.equal((await server.take(made.id, 0)).status, 410);

    const progress = watch.frames.filter(
      (f) => f.type === 'render/progress' && f.jobId === made.id && f.state === 'running',
    );
    assert.ok(
      progress.some((f) => f.phase === 'Sampling'),
      'the job names its sampling',
    );
    assert.ok(
      progress.some((f) => f.phase === 'Decoding'),
      'the job names its decoding',
    );
    assert.ok(
      progress.some((f) => (f.progress as number) > 0 && (f.progress as number) <= 1),
      `the job moves its progress: ${JSON.stringify(progress.map((f) => f.progress))}`,
    );

    const measured = (await server.measurements()).find(
      (m) => m.kind === 'job' && m.job === 'video' && m.model === cache.models.video,
    );
    assert.ok(measured, 'the job is measured');
    assert.equal(
      measured.kind === 'job' && measured.units,
      SMALL.width * SMALL.height * SMALL.frames,
    );
    assert.ok(measured.kind === 'job' && measured.ok);
  });

  test('draws an animated preview as it samples', async (t) => {
    const id = await server.submit({
      kind: 'video',
      model: cache.models.video,
      input: { prompt: PROMPT, ...SMALL, steps: 6 },
      priority: 'interactive',
    });
    let shown: Buffer | undefined;
    await until(
      async () => {
        const state = await server.get<RenderState>(`/control/renders/${id}`);
        if (state.state === 'running' && state.preview && !shown) {
          const preview = await server.raw('GET', `/control/renders/${id}/preview`);
          if (preview.status === 200) {
            assert.equal(preview.type, 'image/webp');
            shown = preview.bytes;
          }
        }
        return ['completed', 'failed', 'cancelled'].includes(state.state) ? true : undefined;
      },
      () => `job ${id} to end`,
      600_000,
    );
    if (refusedForMemory(t, await server.ended(id))) return;
    assert.ok(shown, 'the running job shows a preview');
    assert.equal(shown.subarray(0, 4).toString('latin1'), 'RIFF');
    assert.equal(shown.subarray(8, 12).toString('latin1'), 'WEBP');
    assert.equal(shown.readUInt32LE(4) + 8, shown.length, 'the preview is a whole file');
  });

  test('a seed draws the same clip again, and another seed another clip', async (t) => {
    const read = async (seed: number) => {
      const made = await clip(t, { seed });
      return made && withoutTrackId((await server.take(made.id, 0)).bytes);
    };
    // A clip drawn in tiles differs a little from one drawn whole, so the
    // plan's choice between them, which follows the memory free, is settled.
    await server.call('PUT', settingsPath(), { image: { vaeTiling: true } });
    let first, again, other;
    try {
      first = await read(11);
      again = await read(11);
      other = await read(12);
    } finally {
      await server.call('DELETE', settingsPath());
    }
    if (!first || !again || !other) return;
    assert.ok(first.equals(again), 'one seed draws one clip');
    assert.ok(!first.equals(other), 'another seed draws another clip');
  });

  test('the videos route answers a job of the same kind', async (t) => {
    const answer = await server.post<{ jobId: string }>('/v1/videos/generations', {
      prompt: PROMPT,
      size: '128x128',
      frames: 5,
      frame_rate: 16,
      steps: 2,
      seed: -1,
    });
    const state = await server.ended(answer.jobId);
    if (refusedForMemory(t, state)) return;
    assert.equal(state.state, 'completed', JSON.stringify(state));
    const output = await server.take(answer.jobId, 0);
    assert.equal(webm(output.bytes).magic, '1a45dfa3');
  });

  test('a cancelled clip ends as cancelled and leaves no output', async () => {
    const id = await server.submit({
      kind: 'video',
      model: cache.models.video,
      input: { prompt: PROMPT, width: 832, height: 480, frames: 81, steps: 50 },
      priority: 'interactive',
    });
    await until(
      async () => {
        const state = await server.get<RenderState>(`/control/renders/${id}`);
        return state.state === 'running' || state.state === 'failed' ? true : undefined;
      },
      () => 'the long clip to start',
      120_000,
    );
    await server.post(`/control/renders/${id}/cancel`, {});
    const state = await server.ended(id);
    assert.ok(
      state.state === 'cancelled' || state.state === 'failed',
      `a job that ends without its clip: ${JSON.stringify(state)}`,
    );
    assert.equal((await server.take(id, 0)).status === 200, false);
  });
});

/** An app's backend, as an app is written: it asks which lengths the model
 *  of its kind makes, picks the shortest and asks for a clip by the kind. */
const MAKER = `'use strict';
let ctx;
module.exports = {
  activate(context) {
    ctx = context;
  },
  tools: {
    make: async (input) => {
      const { cards } = await ctx.models.list({ kind: 'video' });
      const lengths = cards[0].jobs.video.input.properties.frames.enum;
      let job = await ctx.jobs.submit({
        kind: 'video',
        input: { prompt: input.prompt, ...input.size, frames: lengths[0] },
      });
      while (job.status === 'queued' || job.status === 'running') {
        await new Promise((resolve) => setTimeout(resolve, 250));
        job = await ctx.jobs.get(job.id);
      }
      return job;
    },
  },
};
`;

describe('an app', () => {
  let daemon: Daemon;

  before(async () => {
    daemon = await startDaemon({ server: true });
    await linkApp(
      daemon,
      await writeApp(
        daemon,
        {
          id: 'clips',
          name: 'Clips',
          version: '1.0.0',
          description: 'A backend that makes clips.',
          environment: { kind: 'process' },
          uses: ['models', 'jobs'],
          models: { video: { required: false } },
          tools: [
            {
              name: 'make',
              title: 'make',
              description: 'Makes a clip.',
              input: { type: 'object', properties: {} },
              mutating: false,
              outbound: false,
            },
          ],
          capabilities: { tools: ['make'] },
        },
        { 'backend.js': MAKER },
      ),
    );
  });

  after(async () => {
    await daemon?.stop();
  });

  test('asks for a clip by the kind from its backend, and reads the clip as an asset', async (t) => {
    await until(
      async () =>
        (await daemon.client.models.cards({ app: 'clips', kind: 'video' })).cards.find(
          (row: ModelCard) => row.provider === 'hearthd' && row.state === 'ready',
        ),
      () => 'a ready video card',
      120_000,
    );
    const { width, height, frameRate, steps, seed } = SMALL;
    const answer = await daemon.client.capabilities.call('clips', 'clips_make', {
      prompt: PROMPT,
      size: { width, height, frameRate, steps, seed },
    });
    const done = answer.structured as unknown as Job;
    if (done.status === 'failed' && MEMORY_WORDS.test(done.error ?? '')) {
      t.diagnostic(`refused for this computer's memory: ${done.error}`);
      return;
    }
    assert.equal(done.status, 'completed', JSON.stringify(done));
    const output = done.outputs![0]!;
    assert.deepEqual([output.name, output.mediaType], ['video.webm', 'video/webm']);
    assert.equal((done.data as { frames: number }).frames, SMALL.frames);
    const clip = await daemon.raw('GET', `/assets/${output.asset}`);
    assert.equal(clip.status, 200);
  });
});
