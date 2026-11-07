/**
 * The Hugging Face reader tells a video model's family from its file's
 * header and lists the companions it loads beside it, whatever its
 * repository's task says: Wan 2.1 T2V 1.3B takes a VAE and a T5 encoder, Wan
 * 2.2 TI2V 5B the same, Wan 2.2 A14B its low-noise file and a high-noise file
 * beside it, which is never offered alone, HunyuanVideo 1.5 a VAE, an encoder
 * and a ByT5 encoder, LTX-2.3 a VAE, an audio VAE, an encoder and its
 * connectors, and MiniMax-H3 a VAE, an audio VAE and an encoder, and offers
 * its vision part. An install of Wan 2.2 TI2V 5B with its companions is
 * prepared as a plan that names each file in its part, and nothing is
 * downloaded. These models are too large for the cache, so no clip is made.
 *
 * Every case reads Hugging Face, so this file needs the network.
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
const needs = (candidate: HubListing['candidates'][number]) =>
  candidate.requires.map((need) => need.role);

describe('families read from a file’s header', () => {
  test('Wan 2.1 T2V 1.3B in GGUF is a video model beside a VAE and a T5 encoder', async () => {
    const found = await listing('samuelchristlie/Wan2.1-T2V-1.3B-GGUF');
    assert.ok(found.candidates.length > 0, 'the repository lists its quantisations');
    for (const candidate of found.candidates) {
      assert.equal(candidate.reason, undefined, `${candidate.path}: ${candidate.reason}`);
      assert.deepEqual([candidate.role, candidate.engine], ['video', SD]);
      assert.deepEqual(needs(candidate), ['vae', 't5xxl']);
    }
  });

  test('Wan 2.2 TI2V 5B finds its own VAE in its repository', async () => {
    const found = await listing('QuantStack/Wan2.2-TI2V-5B-GGUF');
    const candidate = found.candidates.find((c) => c.path === 'Wan2.2-TI2V-5B-Q4_K_M.gguf')!;
    assert.equal(candidate.reason, undefined, candidate.reason);
    assert.equal(candidate.role, 'video');
    const vae = candidate.requires.find((need) => need.role === 'vae');
    assert.ok(
      vae?.options.some((option) => option.path === 'VAE/Wan2.2_VAE.safetensors'),
      JSON.stringify(vae),
    );
  });

  test('a Wan 2.2 A14B low-noise file asks for a high-noise file, which is never offered alone', async () => {
    const found = await listing('QuantStack/Wan2.2-T2V-A14B-GGUF');
    const low = found.candidates.find((c) => c.path.includes('LowNoise-Q4_K_M'))!;
    assert.equal(low.reason, undefined, low.reason);
    assert.deepEqual(needs(low).sort(), ['high_noise_diffusion_model', 't5xxl', 'vae']);
    const pair = low.requires.find((need) => need.role === 'high_noise_diffusion_model');
    assert.ok(
      pair?.options.some((option) => option.path.includes('HighNoise')),
      JSON.stringify(pair),
    );
    assert.ok(
      !found.candidates.some((c) => c.path.includes('HighNoise')),
      'a high-noise file is no model of its own',
    );
  });

  test('LTX-2.3 asks for a VAE, an audio VAE, an encoder and its connectors', async () => {
    const found = await listing('unsloth/LTX-2.3-GGUF');
    const candidate = found.candidates.find((c) => c.path.endsWith('dev-Q4_K_M.gguf'))!;
    assert.equal(candidate.reason, undefined, candidate.reason);
    assert.equal(candidate.role, 'video');
    assert.deepEqual(
      [
        ...candidate.requires.map((need) => need.role),
        ...candidate.components.map((part) => part.role),
      ].sort(),
      ['audio_vae', 'embeddings_connectors', 'llm', 'vae'],
    );
    assert.ok(
      !found.candidates.some((c) => /vae|connector/i.test(c.path)),
      'its VAEs and connectors are no models of their own',
    );
  });

  test('MiniMax-H3 asks for a VAE, an audio VAE and an encoder, and offers its vision part', async () => {
    const found = await listing('leejet/MiniMax-H3-GGUF');
    const candidate = found.candidates.find((c) => c.path === 'minimax_h3_fl2va-Q4_K_M.gguf')!;
    assert.equal(candidate.reason, undefined, candidate.reason);
    assert.equal(candidate.role, 'video');
    assert.deepEqual(needs(candidate).sort(), ['audio_vae', 'llm', 'vae']);
    assert.deepEqual(
      candidate.offers.map((need) => need.role),
      ['llm_vision'],
    );
  });

  test('HunyuanVideo 1.5 in its single files asks for a VAE and two encoders', async () => {
    const found = await listing('Comfy-Org/HunyuanVideo_1.5_repackaged');
    const candidate = found.candidates.find((c) => c.path.includes('720p_t2v_fp16'))!;
    assert.equal(candidate.reason, undefined, candidate.reason);
    assert.equal(candidate.role, 'video');
    assert.deepEqual(
      [
        ...candidate.requires.map((need) => need.role),
        ...candidate.components.map((part) => part.role),
      ].sort(),
      ['llm', 't5xxl', 'vae'],
    );
  });
});

describe('an install', () => {
  test('of Wan 2.2 TI2V 5B with its companions names each file in its part', async () => {
    const answer = await server.raw('POST', '/local/plans/prepare', {
      hf: {
        repo: 'QuantStack/Wan2.2-TI2V-5B-GGUF',
        file: 'Wan2.2-TI2V-5B-Q4_K_M.gguf',
        companions: [
          {
            role: 'vae',
            repo: 'QuantStack/Wan2.2-TI2V-5B-GGUF',
            file: 'VAE/Wan2.2_VAE.safetensors',
          },
          {
            role: 't5xxl',
            repo: 'city96/umt5-xxl-encoder-gguf',
            file: 'umt5-xxl-encoder-Q4_K_M.gguf',
          },
        ],
      },
    });
    assert.equal(answer.status, 200, answer.text);
    const plan = answer.body as InstallPlan;
    assert.deepEqual(
      plan.model.files.map((file) => [file.part, file.path]),
      [
        ['diffusion_model', 'Wan2.2-TI2V-5B-Q4_K_M.gguf'],
        ['vae', 'VAE/Wan2.2_VAE.safetensors'],
        ['t5xxl', 'umt5-xxl-encoder-Q4_K_M.gguf'],
      ],
    );
    assert.equal(plan.model.role, 'video');
    assert.equal((await server.raw('DELETE', `/local/plans/${plan.digest}`)).status, 204);
  });
});
