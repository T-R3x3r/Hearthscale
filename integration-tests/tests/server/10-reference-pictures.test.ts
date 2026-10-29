/**
 * Reference pictures in image jobs: a model that loads as a diffusion
 * model beside its encoders takes `references` and `imageGuidance` where
 * the selected stable-diffusion.cpp build publishes them, and a complete
 * checkpoint takes neither; an input that does not fit is refused in
 * words before it queues; and a real edit job on the cached edit model
 * draws from two pictures at the size and seed asked, its measurement
 * counting each reference beside the picture. Where the memory free now
 * cannot hold the job, the broker's refusal in words is the outcome
 * checked.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  errorOf,
  refusedForMemory,
  startServer,
  type Cache,
  type Measurement,
  type Server,
} from '../../lib/server.ts';
import { png, pngSize } from '../../lib/media.ts';
import type { RenderState } from '../../../packages/contract/src/index.ts';

/** An image job's input schema, as far as these tests read it. */
interface Schema {
  properties: Record<string, Record<string, unknown>>;
  dependencies?: Record<string, string[]>;
}

type Completed = Extract<RenderState, { state: 'completed' }>;

let server: Server;
let cache: Cache;

before(async () => {
  ({ server, cache } = await startServer({ models: ['image', 'edit'] }));
});

after(async () => {
  await server?.stop();
});

const schemaOf = async (model: string) =>
  (await server.row(model)).jobs.image!.input as unknown as Schema;

const submit = (model: string, input: Record<string, unknown>) =>
  server.raw('POST', '/control/renders', { kind: 'image', model, input, priority: 'interactive' });

/** Checks that an image job's input is refused before it queues, with
 *  the problem the Server names. */
async function refused(
  model: string,
  input: Record<string, unknown>,
  problem: string,
): Promise<void> {
  const label = (await server.row(model)).label;
  const answer = await submit(model, input);
  assert.equal(answer.status, 400, answer.text.slice(0, 500));
  assert.deepEqual(errorOf(answer), {
    code: 'invalid_request',
    message: `The image job's input does not fit ${label}: ${problem}`,
  });
}

describe('the schema of an image model', () => {
  test('a model that loads beside its encoders takes references and image guidance, and a complete checkpoint takes neither', async () => {
    const edit = await schemaOf(cache.models.edit);
    const references = edit.properties.references;
    assert.ok(references, 'the edit model takes references');
    assert.equal(references.type, 'array');
    assert.equal(references.minItems, 1);
    assert.equal(references.maxItems, 10);
    const item = references.items as Record<string, unknown>;
    assert.deepEqual(
      [item.type, item.format, item.contentMediaType],
      ['string', 'asset', 'image/*'],
    );
    assert.equal(edit.properties.imageGuidance?.type, 'number');
    assert.deepEqual(edit.dependencies?.imageGuidance, ['references']);

    const complete = await schemaOf(cache.models.image);
    for (const field of ['prompt', 'width', 'height', 'steps', 'seed', 'guidance']) {
      assert.ok(field in complete.properties && field in edit.properties, `both take ${field}`);
    }
    assert.equal('references' in complete.properties, false);
    assert.equal('imageGuidance' in complete.properties, false);
    assert.equal(complete.dependencies?.imageGuidance, undefined);
  });
});

describe('references that do not fit', () => {
  test('references on a model that reads none, too many, none at all, image guidance alone and a picture of another type are refused in words, and nothing queues', async () => {
    const picture = await server.upload('image/png', png(64, 64));
    await refused(
      cache.models.image,
      { prompt: 'a lighthouse', references: [picture] },
      "Additional properties are not allowed ('references' was unexpected)",
    );
    await refused(
      cache.models.edit,
      { prompt: 'a lighthouse', references: Array.from({ length: 11 }, () => picture) },
      '/references: the value has more than 10 items',
    );
    await refused(
      cache.models.edit,
      { prompt: 'a lighthouse', references: [] },
      '/references: the value has less than 1 item',
    );
    await refused(
      cache.models.edit,
      { prompt: 'a lighthouse', imageGuidance: 2 },
      '"references" is a required property',
    );

    const webp = await submit(cache.models.edit, {
      prompt: 'a lighthouse',
      references: [picture, await server.upload('image/webp', Buffer.from('RIFF\0\0\0\0WEBPVP8 '))],
    });
    assert.equal(webp.status, 400, webp.text.slice(0, 500));
    assert.deepEqual(errorOf(webp), {
      code: 'invalid_request',
      message: 'stable-diffusion.cpp reads PNG and JPEG pictures, not image/webp',
    });

    assert.deepEqual(await server.get<unknown[]>('/control/renders'), []);
  });
});

describe('an edit job', () => {
  test('a job draws from two reference pictures at the size and seed asked, and its measurement counts each reference', async (t) => {
    const id = await server.submit({
      kind: 'image',
      model: cache.models.edit,
      input: {
        prompt:
          'the first picture with its dark square painted bright red, in the colours of the second',
        references: [
          await server.upload('image/png', png(512, 512)),
          await server.upload('image/png', png(256, 256)),
        ],
        imageGuidance: 1,
        guidance: 1,
        width: 512,
        height: 512,
        steps: 4,
        seed: 5,
      },
      priority: 'interactive',
    });
    const state = await server.ended(id);
    if (refusedForMemory(t, state)) return;
    assert.equal(state.state, 'completed', JSON.stringify(state));
    const done = state as Completed;
    assert.deepEqual(
      done.outputs.map((o) => [o.name, o.mediaType]),
      [['image-1.png', 'image/png']],
    );
    assert.deepEqual((done.data as { seeds: number[] }).seeds, [5]);
    const output = await server.take(id, 0);
    assert.equal(output.status, 200, output.text);
    assert.deepEqual(pngSize(output.bytes), { width: 512, height: 512 });

    const measured = (await server.measurements()).filter(
      (m): m is Extract<Measurement, { kind: 'job' }> =>
        m.kind === 'job' && m.model === cache.models.edit,
    );
    assert.deepEqual(
      measured.map((m) => [m.job, m.ok, m.units]),
      [['image', true, 512 * 512 * 3]],
      'one measured image job: the picture and each of its two references',
    );
  });
});
