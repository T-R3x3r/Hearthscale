/**
 * An image model's family, read from its weights' layout, sets the size,
 * steps and guidance its settings start from, and a job's schema states a
 * model's resolved settings as its defaults, against the cache's Stable
 * Diffusion 1.5 checkpoint, FLUX.2 klein and its voice and music models,
 * and the Server's own Z-Image-Turbo row: a family's values, a row's own
 * values over them, a saved setting over both, which a job that leaves the
 * field out draws with, and the family's values again once the setting is
 * cleared. An image model's model arguments take the keys the selected
 * build lists for `--model-args`, others are refused in words, and a job
 * runs with them on its command line. Nothing is downloaded.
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
import { pngSize } from '../../lib/media.ts';

/** The Server's own row of a family whose files the cache never holds. */
const Z_IMAGE = 'leejet/z-image-turbo';

let server: Server;
let cache: Cache;

before(async () => {
  ({ server, cache } = await startServer({ models: ['image', 'edit', 'speech', 'music'] }));
});

after(async () => {
  await server?.stop();
});

type Schema = { properties: Record<string, { default?: unknown }> };

const schemaOf = async (model: string, kind: string) =>
  (await server.row(model)).jobs[kind]!.input as Schema;
const defaults = async (model: string, kind: string, fields: string[]) => {
  const schema = await schemaOf(model, kind);
  return Object.fromEntries(fields.map((field) => [field, schema.properties[field]?.default]));
};
const IMAGE = ['width', 'height', 'steps', 'guidance'];
const settingsPath = (model: string) => `/local/models/${model}/settings`;

describe('the family of an image model', () => {
  test('a Stable Diffusion 1.x checkpoint starts from 512 by 512, 20 steps and guidance 7.5', async () => {
    assert.deepEqual(await defaults(cache.models.image, 'image', IMAGE), {
      width: 512,
      height: 512,
      steps: 20,
      guidance: 7.5,
    });
    const document = await server.get<{ effective: { image: Record<string, unknown> } }>(
      settingsPath(cache.models.image),
    );
    assert.deepEqual(
      [
        document.effective.image.width,
        document.effective.image.height,
        document.effective.image.steps,
        document.effective.image.cfgScale,
      ],
      [512, 512, 20, 7.5],
      'the settings document states the same',
    );
  });

  test('FLUX.2 klein starts from 1024 by 1024, and the steps and guidance every release of its layout draws with', async () => {
    assert.deepEqual(await defaults(cache.models.edit, 'image', IMAGE), {
      width: 1024,
      height: 1024,
      steps: 20,
      guidance: 1,
    });
  });

  test('a row of the Server’s own list states its own values over its family’s', async () => {
    assert.deepEqual(await defaults(Z_IMAGE, 'image', IMAGE), {
      width: 1024,
      height: 1024,
      steps: 8,
      guidance: 1,
    });
  });
});

describe('saved settings as a schema’s defaults', () => {
  test('a saved size and steps are the defaults a job without them draws with, and the family’s come back once cleared', async (t) => {
    const model = cache.models.image;
    await server.call('PUT', settingsPath(model), { image: { width: 640, steps: 6 } });
    try {
      assert.deepEqual(await defaults(model, 'image', IMAGE), {
        width: 640,
        height: 512,
        steps: 6,
        guidance: 7.5,
      });
      const id = await server.submit({
        kind: 'image',
        model,
        input: { prompt: 'a red apple on a wooden table, photo', seed: 11 },
        priority: 'interactive',
      });
      const state = await server.ended(id);
      if (!refusedForMemory(t, state)) {
        assert.equal(state.state, 'completed', JSON.stringify(state));
        const output = await server.take(id, 0);
        assert.equal(output.status, 200, output.text);
        assert.deepEqual(pngSize(output.bytes), { width: 640, height: 512 });
        const planned = (await server.measurements()).find(
          (m) => m.kind === 'job' && m.model === model,
        );
        assert.equal(planned?.kind === 'job' && planned.units, 640 * 512);
      }
    } finally {
      await server.call('DELETE', settingsPath(model));
    }
    assert.deepEqual(await defaults(model, 'image', IMAGE), {
      width: 512,
      height: 512,
      steps: 20,
      guidance: 7.5,
    });
  });

  test('model arguments take the keys the build lists, refuse others in words, and reach a job’s command line', async (t) => {
    const model = cache.models.image;
    const document = await server.get<{
      supportedValues: Record<string, string[]>;
      unavailableSettings: Record<string, string>;
    }>(settingsPath(model));
    assert.equal(document.unavailableSettings['image.modelArgs'], undefined);
    assert.deepEqual(document.supportedValues['image.modelArgs'], [
      'chroma_use_dit_mask',
      'chroma_use_t5_mask',
      'chroma_t5_mask_pad',
      'qwen_image_zero_cond_t',
      'qwen_image_2_1_prefix_cache',
      'qwen_image_2_1_prefix_cache_type',
    ]);

    const refused = async (modelArgs: Record<string, string>) => {
      const answer = await server.raw('PUT', settingsPath(model), { image: { modelArgs } });
      assert.equal(answer.status, 400, answer.text);
      return errorOf(answer).message;
    };
    assert.equal(
      await refused({ sharpness: '2' }),
      'The selected image runtime takes no model argument sharpness',
    );
    assert.match(
      await refused({ qwen_image_zero_cond_t: 'true,x=1' }),
      /^Model arguments take keys of lowercase letters/,
    );

    await server.call('PUT', settingsPath(model), {
      image: { modelArgs: { qwen_image_zero_cond_t: 'true' } },
    });
    try {
      const saved = await server.get<{ effective: { image: { modelArgs?: unknown } } }>(
        settingsPath(model),
      );
      assert.deepEqual(saved.effective.image.modelArgs, { qwen_image_zero_cond_t: 'true' });
      const id = await server.submit({
        kind: 'image',
        model,
        input: { prompt: 'a green pear on a plate', width: 256, height: 256, steps: 4, seed: 5 },
        priority: 'interactive',
      });
      const state = await server.ended(id);
      if (!refusedForMemory(t, state)) {
        assert.equal(
          state.state,
          'completed',
          `the runtime takes the model arguments: ${JSON.stringify(state)}`,
        );
      }
    } finally {
      await server.call('DELETE', settingsPath(model));
    }
  });

  test('a voice’s saved speed and a music model’s saved length are their schemas’ defaults', async () => {
    await server.call('PUT', settingsPath(cache.models.speech), { audio: { speed: 1.5 } });
    await server.call('PUT', settingsPath(cache.models.music), {
      music: { durationSeconds: 6 },
    });
    try {
      assert.equal((await defaults(cache.models.speech, 'speech', ['speed'])).speed, 1.5);
      assert.equal((await defaults(cache.models.music, 'music', ['seconds'])).seconds, 6);
    } finally {
      await server.call('DELETE', settingsPath(cache.models.speech));
      await server.call('DELETE', settingsPath(cache.models.music));
    }
    assert.equal((await defaults(cache.models.speech, 'speech', ['speed'])).speed, undefined);
  });
});
