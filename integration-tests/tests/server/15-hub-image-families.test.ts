/**
 * The Hugging Face reader tells an image model's family from its file's
 * header, a GGUF's tensor directory or a safetensors header, and lists the
 * companions the family loads beside it: Z-Image-Turbo in GGUF takes a
 * VAE and a language model encoder, FLUX.1 schnell a VAE, CLIP-L and
 * T5-XXL, Qwen-Image-Edit a VAE and an encoder and offers the encoder's
 * vision projector, and a complete Stable Diffusion 1.5 checkpoint in
 * safetensors none, while a .ckpt file, which has no header to read, is
 * refused in words; an install of Z-Image-Turbo with its two companions,
 * and of Qwen-Image-Edit with and without the vision projector, is
 * prepared as a plan that names each file in its part, and nothing is
 * downloaded. A Qwen-Image-Edit job itself is too large for the cache and
 * this computer, so no edit is drawn.
 *
 * Every case reads Hugging Face, so this file needs the network: each
 * listing reads the start of every weights file of its repository.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, type Server } from '../../lib/server.ts';
import type { HubListing, InstallPlan } from '../../../packages/contract/src/index.ts';

let server: Server;

before(async () => {
  ({ server } = await startServer({ models: [] }));
});

after(async () => {
  await server?.stop();
});

const listing = (repo: string) => server.get<HubListing>(`/control/discover/${repo}`);
const SD = 'stable-diffusion.cpp';

describe('families read from a file’s header', () => {
  test('Z-Image-Turbo in GGUF loads beside a VAE and a language model encoder', async () => {
    const found = await listing('unsloth/Z-Image-Turbo-GGUF');
    assert.ok(found.candidates.length > 0, 'the repository lists its quantisations');
    for (const candidate of found.candidates) {
      assert.equal(candidate.reason, undefined, `${candidate.path}: ${candidate.reason}`);
      assert.deepEqual([candidate.role, candidate.engine], ['image', SD]);
      assert.deepEqual(
        candidate.requires.map((need) => [need.role, need.label]),
        [
          ['vae', 'VAE'],
          ['llm', 'Language model text encoder'],
        ],
      );
      assert.deepEqual(
        candidate.offers,
        [],
        'Z-Image reads no reference picture through its encoder',
      );
    }
  });

  test('Qwen-Image-Edit in GGUF loads beside a VAE and an encoder, and offers the encoder’s vision projector', async () => {
    const found = await listing('unsloth/Qwen-Image-Edit-2509-GGUF');
    assert.ok(found.candidates.length > 0);
    for (const candidate of found.candidates) {
      assert.equal(candidate.reason, undefined, `${candidate.path}: ${candidate.reason}`);
      assert.deepEqual(
        candidate.requires.map((need) => need.role),
        ['vae', 'llm'],
      );
      assert.deepEqual(
        candidate.offers.map((offer) => [offer.role, offer.label]),
        [['llm_vision', 'Language model vision projector']],
      );
    }
  });

  test('FLUX.1 schnell in GGUF loads beside a VAE, CLIP-L and T5-XXL', async () => {
    const found = await listing('city96/FLUX.1-schnell-gguf');
    assert.ok(found.candidates.length > 0);
    for (const candidate of found.candidates) {
      assert.equal(candidate.reason, undefined, `${candidate.path}: ${candidate.reason}`);
      assert.deepEqual(
        candidate.requires.map((need) => need.role),
        ['vae', 'clip_l', 't5xxl'],
      );
    }
  });

  test('a complete checkpoint in safetensors takes no companion, and a .ckpt is refused in words', async () => {
    const found = await listing('stable-diffusion-v1-5/stable-diffusion-v1-5');
    const safetensors = found.candidates.filter((c) => c.path.endsWith('.safetensors'));
    assert.ok(safetensors.length > 0, 'the repository lists its safetensors checkpoints');
    for (const candidate of safetensors) {
      assert.equal(candidate.reason, undefined, `${candidate.path}: ${candidate.reason}`);
      assert.deepEqual([candidate.requires, candidate.components], [[], []]);
    }
    const ckpt = found.candidates.filter((c) => c.path.endsWith('.ckpt'));
    assert.ok(ckpt.length > 0, 'the repository lists its .ckpt files');
    for (const candidate of ckpt) {
      assert.equal(
        candidate.reason,
        "The Server tells an image model's family from its file's header, which a .ckpt file does not have; choose its .safetensors or GGUF file",
      );
    }
  });
});

describe('an install of a family that loads beside companions', () => {
  test('Z-Image-Turbo with a VAE and a language model encoder is prepared as one plan', async () => {
    const answer = await server.raw('POST', '/local/plans/prepare', {
      hf: {
        repo: 'unsloth/Z-Image-Turbo-GGUF',
        file: 'z-image-turbo-Q2_K.gguf',
        companions: [
          {
            role: 'llm',
            repo: 'unsloth/Qwen3-4B-Instruct-2507-GGUF',
            file: 'Qwen3-4B-Instruct-2507-Q4_K_M.gguf',
          },
          { role: 'vae', repo: 'Comfy-Org/Z-Image-Turbo', file: 'split_files/vae/ae.safetensors' },
        ],
      },
    });
    assert.equal(answer.status, 200, answer.text);
    const plan = answer.body as InstallPlan;
    assert.equal(plan.state, 'prepared');
    assert.deepEqual([plan.model.role, plan.model.engine], ['image', SD]);
    assert.deepEqual(
      plan.model.files.map((file) => [file.part, file.path]),
      [
        ['diffusion_model', 'z-image-turbo-Q2_K.gguf'],
        ['vae', 'split_files/vae/ae.safetensors'],
        ['llm', 'Qwen3-4B-Instruct-2507-Q4_K_M.gguf'],
      ],
    );
    assert.ok(plan.cost.fetchBytes > 0, 'the plan names what it would fetch');
    assert.equal((await server.raw('DELETE', `/local/plans/${plan.digest}`)).status, 204);
  });

  test('Qwen-Image-Edit takes its encoder’s vision projector where the install names one, and installs without it', async () => {
    const ENCODER = 'unsloth/Qwen2.5-VL-7B-Instruct-GGUF';
    const companions = [
      { role: 'llm', repo: ENCODER, file: 'Qwen2.5-VL-7B-Instruct-Q4_K_M.gguf' },
      {
        role: 'vae',
        repo: 'Comfy-Org/Qwen-Image',
        file: 'split_files/vae/qwen_image_vae.safetensors',
      },
    ];
    const prepare = async (extra: { role: string; repo: string; file: string }[]) => {
      const answer = await server.raw('POST', '/local/plans/prepare', {
        hf: {
          repo: 'unsloth/Qwen-Image-Edit-2509-GGUF',
          file: 'qwen-image-edit-2509-Q2_K.gguf',
          companions: [...companions, ...extra],
        },
      });
      assert.equal(answer.status, 200, answer.text);
      const plan = answer.body as InstallPlan;
      assert.equal((await server.raw('DELETE', `/local/plans/${plan.digest}`)).status, 204);
      return plan.model.files.map((file) => file.part);
    };
    assert.deepEqual(
      await prepare([{ role: 'llm_vision', repo: ENCODER, file: 'mmproj-F16.gguf' }]),
      ['diffusion_model', 'vae', 'llm', 'llm_vision'],
    );
    assert.deepEqual(await prepare([]), ['diffusion_model', 'vae', 'llm']);
  });
});
