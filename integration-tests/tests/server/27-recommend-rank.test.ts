/**
 * The ranking of the api's recommendations, on the first data with the files the
 * recipes read: which models each computer is offered at first install, that a
 * graphics card is offered the rows it holds whole and those its processor runs
 * alone, never less than with no card, and what an admin's pin, hidden row and
 * floors change. It needs neither a
 * Server nor a database.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makerOf, parentOf } from '../../../apps/api/src/models/maker.ts';
import { recommend, type RankedRow } from '../../../apps/api/src/models/rank.ts';

const first = JSON.parse(
  readFileSync(
    fileURLToPath(new URL('../../../apps/api/src/models/first-data.json', import.meta.url)),
    'utf8',
  ),
) as { ranking: Parameters<typeof recommend>[1]; rows: (Partial<RankedRow> & { id: string })[] };

const GB = 1e9;
const file = (path: string, part: string, gb: number) => ({
  path,
  part,
  sizeBytes: gb * GB,
  sha256: 'a'.repeat(64),
});
const source = { type: 'huggingface' as const, repo: 'someone/some', revision: 'b'.repeat(40) };
const variant = (quantization: string, weights: number, projector = 0, part = 'weights') => ({
  quantization,
  source,
  files: [
    file('weights.gguf', part, weights),
    ...(projector ? [file('mmproj.gguf', 'projector', projector)] : []),
  ],
});

/** The files the recipes of the first data read on Hugging Face. */
const FILES: Record<string, RankedRow['variants']> = {
  'qwen/qwen3.8-27b': [variant('Q4_1', 17.54, 0.92), variant('Q4_0', 16.06, 0.92)],
  'conwayresearch/underdog-saluki-27b-1.0': [variant('IQ2-mix', 7.9, 0.93)],
  'qwen/qwen3.5-9b': [variant('Q4_K_M', 5.68, 0.92)],
  'qwen/qwen3.5-4b': [variant('Q4_K_M', 2.74)],
  'qwen/qwen3.5-2b': [variant('Q4_K_M', 1.28)],
  'leejet/z-image-turbo': [
    variant('Q8_0', 9.4, 0, 'diffusion_model'),
    variant('Q4_K', 6.7, 0, 'diffusion_model'),
    variant('Q2_K', 5.4, 0, 'diffusion_model'),
  ],
  'leejet/flux.2-klein-4b': [
    variant('Q8_0', 7.1, 0, 'diffusion_model'),
    variant('Q4_0', 5.3, 0, 'diffusion_model'),
  ],
};

const rows = (): RankedRow[] =>
  first.rows.map((row) => ({
    quality: null,
    released: null,
    params: null,
    activeParams: null,
    licenseName: null,
    licenseCommercial: true,
    pin: null,
    hidden: false,
    graphicsFloorMib: null,
    ...row,
    id: row.id,
    kind: row.kind!,
    base: row.base!,
    variants: FILES[row.id] ?? row.variants!,
  }));

const RUNTIMES = ['llama.cpp', 'stable-diffusion.cpp', 'audio.cpp', 'nemo-speech'];
const computer = (systemMib: number, graphicsMib: number, sharedMemory = false) => ({
  systemMib,
  graphicsMib,
  sharedMemory,
  runtimes: RUNTIMES,
});
const firstInstall = (given: RankedRow[], ask: ReturnType<typeof computer>) =>
  recommend(given, first.ranking, ask, 'v').firstInstall.map(
    ({ role, id, ticked }) => `${role}: ${id}${ticked ? '' : ' (not ticked)'}`,
  );

test('24 GB of graphics memory takes Qwen 3.8 27B at its best Q4', () => {
  const answer = recommend(rows(), first.ranking, computer(65536, 24564), 'v');
  assert.equal(answer.kinds.chat![0]!.id, 'qwen/qwen3.8-27b');
  assert.equal(answer.kinds.chat![0]!.quantization, 'Q4_1');
  assert.deepEqual(firstInstall(rows(), computer(65536, 24564)), [
    'chat: qwen/qwen3.8-27b',
    'utility: qwen/qwen3.5-4b',
    'image: leejet/z-image-turbo (not ticked)',
  ]);
});

test('16 GB of graphics memory takes Underdog Saluki, with its licence', () => {
  const answer = recommend(rows(), first.ranking, computer(32768, 16376), 'v');
  assert.equal(answer.kinds.chat![0]!.id, 'conwayresearch/underdog-saluki-27b-1.0');
  assert.deepEqual(answer.kinds.chat![0]!.license, { name: 'CC BY-NC 4.0', commercial: false });
  assert.equal(answer.firstInstall[1]!.id, 'qwen/qwen3.5-4b');
});

test('10 GB of graphics memory takes Qwen 3.5 9B, and an image model that leaves room', () => {
  const answer = recommend(rows(), first.ranking, computer(32678, 10240), 'v');
  assert.deepEqual(firstInstall(rows(), computer(32678, 10240)), [
    'chat: qwen/qwen3.5-9b',
    'utility: qwen/qwen3.5-4b',
    'image: leejet/z-image-turbo (not ticked)',
  ]);
  assert.equal(answer.kinds.image![0]!.quantization, 'Q4_K');
});

test('no graphics card with 16 GB of memory takes Qwen 3.5 9B and offers no image model', () => {
  assert.deepEqual(firstInstall(rows(), computer(16384, 0)), [
    'chat: qwen/qwen3.5-9b',
    'utility: qwen/qwen3.5-4b',
  ]);
});

/** A text row of the refresh job's kind, with its variants best first and the
 *  floor of graphics memory the job gives it. */
const auto = (id: string, params: number, activeParams: number, ...sizes: number[]): RankedRow => ({
  id,
  kind: 'chat',
  base: { ...rows().find((row) => row.id === 'qwen/qwen3.5-9b')!.base, id, name: id },
  variants: sizes.map((gb, at) => variant(`Q${8 - at}_0`, gb)),
  quality: 50,
  released: '2026-10',
  params,
  activeParams,
  licenseName: null,
  licenseCommercial: true,
  pin: null,
  hidden: false,
  graphicsFloorMib: Math.round(activeParams * first.ranking.graphicsMibPerBillion),
});

test('a graphics card is offered what it holds whole, and what its processor runs alone', () => {
  const given = [
    ...rows(),
    auto('someone/big-moe', 35, 3, 25.8),
    auto('someone/fourteen', 14, 14, 13.8),
    auto('someone/twelve-small', 12, 12, 13.8, 8.1),
    auto('someone/brimming', 12, 12, 10.0, 7.0),
  ];
  const ten = recommend(given, first.ranking, computer(32678, 10240), 'v');
  const ids = ten.kinds.chat!.map((model) => model.id);
  assert.ok(!ids.includes('someone/big-moe'), ids.join(', '));
  assert.ok(!ids.includes('someone/fourteen'), ids.join(', '));
  assert.equal(ten.kinds.chat!.find((m) => m.id === 'someone/twelve-small')?.quantization, 'Q7_0');
  assert.equal(
    ten.kinds.chat!.find((m) => m.id === 'someone/brimming')?.quantization,
    'Q7_0',
    'a file that fills the card leaves no room for its context',
  );
  assert.equal(
    recommend(given, first.ranking, computer(32768, 8192), 'v').kinds.chat![0]!.id,
    'qwen/qwen3.5-9b',
  );
  for (const memory of [32678, 65536]) {
    const card = recommend(given, first.ranking, computer(memory, 10240), 'v');
    assert.ok(
      !card.kinds.chat!.some((m) => m.id === 'someone/big-moe'),
      'a row with a floor of graphics memory is not offered on the processor alone',
    );
  }
  const free = given.map((row) =>
    row.id === 'someone/big-moe' ? { ...row, graphicsFloorMib: null } : row,
  );
  for (const graphics of [0, 10240]) {
    assert.equal(
      recommend(free, first.ranking, computer(65536, graphics), 'v').kinds.chat!.find(
        (m) => m.id === 'someone/big-moe',
      )?.quantization,
      'Q8_0',
      'a row with no floor the processor runs fast enough in half of the memory is offered with a card or without',
    );
  }
});

test('a graphics card never gives less than no graphics card', () => {
  const wide = { ...first.ranking, limit: 1000 };
  const given = [
    ...rows(),
    auto('someone/big-moe', 35, 3, 25.8),
    { ...auto('someone/big-moe-free', 35, 3, 25.8), graphicsFloorMib: null },
  ];
  for (const memory of [16384, 32768, 65536]) {
    const none = recommend(given, wide, computer(memory, 0), 'v');
    for (const graphics of [1024, 2048, 4096, 8192, 10240, 16384, 24576]) {
      const card = recommend(given, wide, computer(memory, graphics), 'v');
      for (const [kind, models] of Object.entries(none.kinds)) {
        const held = new Set(card.kinds[kind]?.map((model) => model.id));
        const lost = models.filter((model) => !held.has(model.id)).map((model) => model.id);
        assert.deepEqual(lost, [], `${graphics} MiB of graphics, ${memory} MiB of memory, ${kind}`);
      }
    }
  }
});

test('a small card takes what it holds and what the processor runs, the same first install as no card', () => {
  for (const graphics of [1024, 2048, 4096]) {
    const answer = recommend(rows(), first.ranking, computer(16384, graphics), 'v');
    const ids = answer.kinds.chat!.map((model) => model.id);
    assert.ok(ids.includes('qwen/qwen3.5-2b') && ids.includes('qwen/qwen3.5-9b'), ids.join(', '));
    assert.deepEqual(firstInstall(rows(), computer(16384, graphics)), [
      'chat: qwen/qwen3.5-9b',
      'utility: qwen/qwen3.5-4b',
    ]);
  }
});

test('on the processor alone a job takes the smallest variant that fits', () => {
  assert.equal(
    recommend(rows(), first.ranking, computer(16384, 0), 'v').kinds.image![0]!.quantization,
    'Q2_K',
  );
  assert.equal(
    recommend(rows(), first.ranking, computer(16384, 4096), 'v').kinds.image![0]!.quantization,
    'Q2_K',
  );
  assert.equal(
    recommend(rows(), first.ranking, computer(32678, 10240), 'v').kinds.image![0]!.quantization,
    'Q4_K',
    'a card that holds a variant whole takes the best it holds',
  );
});

test('a shared memory counts as system memory, half of it for a model', () => {
  const answer = recommend(rows(), first.ranking, computer(32768, 32768, true), 'v');
  assert.equal(answer.kinds.chat![0]!.id, 'conwayresearch/underdog-saluki-27b-1.0');
  assert.equal(answer.kinds.image![0]!.quantization, 'Q8_0');
});

test('a small computer where big and small are one model is offered that one for both', () => {
  const answer = recommend(rows(), first.ranking, computer(8192, 0), 'v');
  assert.equal(answer.kinds.chat![0]!.id, 'qwen/qwen3.5-4b');
  assert.deepEqual(new Set(answer.firstInstall.map((offer) => offer.id)).size, 1);
});

test('a computer too small for the small model is offered the next one down', () => {
  const answer = recommend(rows(), first.ranking, computer(4096, 0), 'v');
  assert.deepEqual(
    answer.firstInstall.map((offer) => offer.id),
    ['qwen/qwen3.5-2b', 'qwen/qwen3.5-2b'],
  );
});

test('a computer with too little memory for any model is offered none', () => {
  const answer = recommend(rows(), first.ranking, computer(2048, 0), 'v');
  assert.deepEqual(answer.firstInstall, []);
  assert.equal(answer.kinds.chat, undefined);
});

test('a runtime the Server does not have takes its models out', () => {
  const answer = recommend(
    rows(),
    first.ranking,
    { ...computer(32678, 10240), runtimes: ['llama.cpp'] },
    'v',
  );
  assert.equal(answer.kinds.image, undefined);
  assert.equal(answer.kinds.music, undefined);
  assert.ok(answer.kinds.chat);
});

test('a question that names kinds is answered with those kinds', () => {
  const answer = recommend(
    rows(),
    first.ranking,
    { ...computer(32678, 10240), kinds: ['upscale'] },
    'v',
  );
  assert.deepEqual(Object.keys(answer.kinds), ['upscale']);
});

test('a pin ranks first where the row runs, and a floor of graphics memory keeps it out', () => {
  const given = rows().map((row) => (row.id === 'qwen/qwen3.5-4b' ? { ...row, pin: 0 } : row));
  assert.equal(
    recommend(given, first.ranking, computer(32678, 10240), 'v').kinds.chat![0]!.id,
    'qwen/qwen3.5-4b',
  );
  const floored = given.map((row) =>
    row.id === 'qwen/qwen3.5-4b' ? { ...row, graphicsFloorMib: 20000 } : row,
  );
  assert.equal(
    recommend(floored, first.ranking, computer(32678, 10240), 'v').kinds.chat![0]!.id,
    'qwen/qwen3.5-9b',
  );
});

test('a hidden row is not offered', () => {
  const given = rows().map((row) =>
    row.id === 'qwen/qwen3.5-9b' ? { ...row, hidden: true } : row,
  );
  assert.equal(
    recommend(given, first.ranking, computer(32678, 10240), 'v').kinds.chat![0]!.id,
    'qwen/qwen3.5-4b',
  );
});

test('with no pin the quality score ranks, then the newest', () => {
  const free = rows()
    .filter((row) => row.kind === 'chat')
    .map((row) => ({ ...row, pin: null, graphicsFloorMib: null }));
  const scored = free.map((row) =>
    row.id === 'qwen/qwen3.5-9b'
      ? { ...row, quality: 40 }
      : row.id === 'qwen/qwen3.5-4b'
        ? { ...row, quality: 40, released: '2026-10' }
        : row,
  );
  const answer = recommend(scored, first.ranking, computer(65536, 24564), 'v');
  assert.deepEqual(
    answer.kinds.chat!.slice(0, 2).map((model) => model.id),
    ['qwen/qwen3.5-4b', 'qwen/qwen3.5-9b'],
  );
});

test('the speed floor drops the quantizations a computer runs too slowly', () => {
  const slow = { ...first.ranking, floorTokensPerSecond: 10 };
  const answer = recommend(rows(), slow, computer(16384, 0), 'v');
  assert.equal(answer.kinds.chat![0]!.id, 'qwen/qwen3.5-4b');
});

test('a quantizer’s copy under the model’s name wears the maker’s logo', async () => {
  const hub: Record<string, { tags: string[]; cardData: { base_model: string } }> = {
    'unsloth/Qwen3.8-27B-GGUF': {
      tags: ['gguf', 'base_model:Qwen/Qwen3.8-27B', 'base_model:quantized:Qwen/Qwen3.8-27B'],
      cardData: { base_model: 'Qwen/Qwen3.8-27B' },
    },
    'Qwen/Qwen3.8-27B': { tags: [], cardData: { base_model: '' } },
  };
  const maker = await makerOf('unsloth/Qwen3.8-27B-GGUF', async (repo) => hub[repo]!);
  assert.deepEqual(maker, { publisher: 'Qwen', repository: 'Qwen/Qwen3.8-27B' });
});

test('a finetune or a copy under another name keeps its own publisher', () => {
  const quantized = ['base_model:quantized:Qwen/Qwen3.8-27B'];
  assert.equal(
    parentOf('someone/Qwen3.8-27B-abliterated-GGUF', quantized, {
      base_model: 'Qwen/Qwen3.8-27B',
    }),
    'Qwen/Qwen3.8-27B',
    'the name holds the model’s name, as the Server’s rule reads it',
  );
  assert.equal(
    parentOf('ConwayResearch/Underdog-Saluki-27B-1.0', ['base_model:finetune:Qwen/Qwen3.8-27B'], {
      base_model: 'Qwen/Qwen3.8-27B',
    }),
    null,
  );
  assert.equal(
    parentOf('someone/Other-Name-GGUF', quantized, { base_model: 'Qwen/Qwen3.8-27B' }),
    null,
  );
  assert.equal(parentOf('someone/No-Base-GGUF', [], undefined), null);
});
