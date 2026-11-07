/**
 * Fills the Server suite's cache, `.cache/server/`, through the Server's
 * own routes, so a run of the suite needs no network:
 *
 * - `current/`: the cache Server's root. Its first start installs the
 *   runtimes this computer takes by default; a pull of each model the
 *   tests run follows, and a read of every release source the Server
 *   checks for newer builds.
 * - `older/`: a root seeded from `current/` whose whisper.cpp is put on
 *   the release before the engine set's build through the Runtime page's
 *   install, so the update tests have two builds of one family.
 * - `cache.json`: the model of each kind, the two whisper.cpp builds, the
 *   release sources, and the engine set and stand-in answer it was filled for.
 *
 * It reads GitHub and Hugging Face and downloads about 14 GB on its first
 * run; a later run downloads only what the engine set, the stand-in answer or
 * the models below moved. No other Server may run on this computer
 * meanwhile.
 *
 *   npm run server-cache
 */
import { mkdir, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { removeTree } from './lib/repo.ts';
import {
  catalogueDigest,
  CACHE,
  CURRENT,
  engineSetDigest,
  OLDER,
  openServer,
  readJson,
  seedRoot,
  selection,
  until,
  writeCache,
  enginesOf,
  type ModelKind,
  type RuntimeRow,
  type Server,
} from './lib/server.ts';
import type { CatalogModel, HealthStatus } from '../packages/contract/src/index.ts';

/** Each model the tests run, and how the Server is asked for it: a row of
 *  its catalogue, a Hugging Face file with the companions it loads beside
 *  it, or one of its curated speech packs. The image and the music model
 *  are the smallest the Server runs: the 4-bit GGUF of Stable Diffusion 1.5
 *  and the catalogue's Stable Audio 3 Small. The edit model is the
 *  smallest that follows reference pictures: FLUX.2 klein 4B in 4 bits,
 *  with Qwen3 4B as its text encoder and the FLUX.2 VAE, about 5.3 GB. The
 *  video model is the smallest the Server runs: Wan 2.1 T2V 1.3B in 3 bits,
 *  with UMT5 in 3 bits and the Wan 2.1 VAE, about 3.8 GB. The short
 *  transcription model is Whisper tiny.en for sherpa-onnx, in 8 bits. */
const MODELS: {
  kind: ModelKind;
  catalogue?: string;
  hf?: { repo: string; file: string; companions?: { role: string; repo: string; file: string }[] };
  pack?: string;
}[] = [
  { kind: 'chat', catalogue: 'hearthscale/qwen3-0.6b' },
  { kind: 'embedding', catalogue: 'qwen/qwen3-embedding-0.6b' },
  { kind: 'transcription', hf: { repo: 'ggerganov/whisper.cpp', file: 'ggml-tiny.en.bin' } },
  {
    kind: 'short-transcription',
    hf: { repo: 'csukuangfj/sherpa-onnx-whisper-tiny.en', file: 'tiny.en-encoder.int8.onnx' },
  },
  {
    kind: 'transcribe-job',
    hf: { repo: 'handy-computer/moonshine-tiny-gguf', file: 'moonshine-tiny-Q8_0.gguf' },
  },
  {
    kind: 'transcribe-live',
    hf: {
      repo: 'handy-computer/moonshine-streaming-tiny-gguf',
      file: 'moonshine-streaming-tiny-Q8_0.gguf',
    },
  },
  { kind: 'diarization', catalogue: 'nvidia/sortformer-4spk-v2' },
  { kind: 'separation', catalogue: 'audio-cpp/htdemucs' },
  { kind: 'upscale', catalogue: 'comfy-org/real-esrgan-x4plus' },
  { kind: 'speech', pack: 'sherpa-onnx/vits-piper-en_US-amy-low-int8' },
  {
    kind: 'image',
    hf: {
      repo: 'second-state/stable-diffusion-v1-5-GGUF',
      file: 'stable-diffusion-v1-5-pruned-emaonly-Q4_0.gguf',
    },
  },
  {
    kind: 'edit',
    hf: {
      repo: 'leejet/FLUX.2-klein-4B-GGUF',
      file: 'flux-2-klein-4b-Q4_0.gguf',
      companions: [
        { role: 'llm', repo: 'unsloth/Qwen3-4B-GGUF', file: 'Qwen3-4B-Q4_K_M.gguf' },
        {
          role: 'vae',
          repo: 'Comfy-Org/Flux-2-Klein-4B',
          file: 'split_files/vae/flux2-vae.safetensors',
        },
      ],
    },
  },
  {
    kind: 'video',
    hf: {
      repo: 'samuelchristlie/Wan2.1-T2V-1.3B-GGUF',
      file: 'Wan2.1-T2V-1.3B-Q3_K_S.gguf',
      companions: [
        {
          role: 't5xxl',
          repo: 'city96/umt5-xxl-encoder-gguf',
          file: 'umt5-xxl-encoder-Q3_K_S.gguf',
        },
        {
          role: 'vae',
          repo: 'Comfy-Org/Wan_2.1_ComfyUI_repackaged',
          file: 'split_files/vae/wan_2.1_vae.safetensors',
        },
      ],
    },
  },
  { kind: 'music', catalogue: 'audio-cpp/stable-audio-3-small-music' },
];

const HOUR = 3_600_000;
/** This computer as the engine set names hosts. */
const host = { platform: process.platform, arch: process.arch };

const say = (line: string) => console.log(`server-cache: ${line}`);

/** A release tag's place among its family's, in the shapes the Server
 *  orders: `b<N>` and `master-<N>-<commit>` by N, `v<X>.<Y>.<Z>` by its
 *  numbers; none for another shape. */
function rank(tag: string): { shape: string; numbers: number[] } | undefined {
  const build = /^b(\d+)$/.exec(tag);
  if (build) return { shape: 'b', numbers: [Number(build[1])] };
  const master = /^master-(\d+)-[0-9a-f]+$/.exec(tag);
  if (master) return { shape: 'master', numbers: [Number(master[1])] };
  const version = /^v?(\d+(?:\.\d+)+)$/.exec(tag);
  if (version) return { shape: 'v', numbers: version[1]!.split('.').map(Number) };
  return undefined;
}

/** Whether a tag is older than another of the same shape. */
function precedes(tag: string, than: string): boolean {
  const a = rank(tag);
  const b = rank(than);
  if (!a || !b || a.shape !== b.shape) return false;
  for (let i = 0; i < Math.max(a.numbers.length, b.numbers.length); i++) {
    const x = a.numbers[i] ?? 0;
    const y = b.numbers[i] ?? 0;
    if (x !== y) return x < y;
  }
  return false;
}

/** Waits until a family runs a build, or fails with the words its row
 *  carries where the switch ended without it. */
async function switched(server: Server, engine: string, name: string): Promise<void> {
  await until(
    async () => {
      const runtimes = await server.runtimes();
      if (runtimes.switches[engine]) return undefined;
      if (runtimes.selected[engine] === name) return true;
      const row = runtimes.engines.find((r) => selection(r) === name);
      throw new Error(
        `${engine} did not take ${name}: ${row?.installError ?? 'no words on its row'}`,
      );
    },
    () => `${engine} to run ${name}`,
    HOUR,
  );
}

/** The runtimes this computer takes by default, each installed, selected
 *  and found able to run here. */
async function defaults(server: Server): Promise<RuntimeRow[]> {
  await until(
    async () => ((await server.catalogue()).runtimesInstalling ? undefined : true),
    () => 'the first start to install the default runtimes',
    HOUR,
  );
  await server.post('/local/models/recommendations', {});
  const runtimes = await server.runtimes();
  // A family lists its defaults in the order it prefers them; this computer
  // runs the first.
  const rows = runtimes.engines.filter(
    (r, at, all) =>
      r.default &&
      r.platform === host.platform &&
      r.cpu.arch === host.arch &&
      all.findIndex(
        (o) =>
          o.engine === r.engine &&
          o.default &&
          o.platform === host.platform &&
          o.cpu.arch === host.arch,
      ) === at,
  );
  for (const row of rows) {
    if (runtimes.selected[row.engine] !== selection(row)) {
      say(`${row.engine} moves to ${row.build}`);
      await server.post('/local/engines/install', { name: selection(row) });
      await switched(server, row.engine, selection(row));
    }
  }
  const settled = await server.runtimes();
  for (const row of rows) {
    const now = settled.engines.find((r) => selection(r) === selection(row))!;
    if (!now.installed || now.status.state !== 'compatible') {
      throw new Error(
        `${selection(row)} cannot run here: ${now.status.state} ${now.status.reason ?? ''} ${now.installError ?? ''}`,
      );
    }
  }
  return rows;
}

/** Asks for every model and waits until each is on disk. */
async function pull(server: Server): Promise<Record<ModelKind, string>> {
  const ids = {} as Record<ModelKind, string>;
  for (const model of MODELS) {
    const row = model.pack
      ? await server.post<CatalogModel>('/local/model-packs/pull', { id: model.pack })
      : await server.post<CatalogModel>(
          '/local/models/pull',
          model.catalogue ? { catalogue: model.catalogue } : { hf: model.hf },
        );
    ids[model.kind] = row.id;
    say(`${model.kind}: ${row.id} (${row.state})`);
  }
  let shown = 0;
  await until(
    async () => {
      const rows = (await server.catalogue()).models.filter((m) =>
        Object.values(ids).includes(m.id),
      );
      for (const row of rows) {
        if (row.state === 'failed' || (row.state === 'absent' && row.reason)) {
          throw new Error(`${row.id} did not download: ${row.reason ?? row.state}`);
        }
      }
      const waiting = rows.filter((m) => m.state === 'downloading' || m.state === 'absent');
      if (waiting.length === 0 && rows.length === MODELS.length) return true;
      if (Date.now() - shown > 15_000) {
        shown = Date.now();
        for (const row of waiting) {
          const p = row.progress;
          say(
            `${row.id}: ${p ? `${Math.round(p.receivedBytes / 1e6)} of ${Math.round(p.totalBytes / 1e6)} MB` : row.state}`,
          );
        }
      }
      return undefined;
    },
    () => 'every model to download',
    4 * HOUR,
  );
  return ids;
}

/** The bytes the cache holds on disk, each file once however many links
 *  it has. */
async function size(root: string, seen = new Set<string>()): Promise<number> {
  let bytes = 0;
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) bytes += await size(path, seen);
    else {
      const info = await stat(path, { bigint: true });
      const key = `${info.dev}:${info.ino}`;
      if (!seen.has(key)) {
        seen.add(key);
        bytes += Number(info.size);
      }
    }
  }
  return bytes;
}

await mkdir(CURRENT, { recursive: true });
say(`filling ${CURRENT}`);
let server = await openServer(CURRENT);
let models: Record<ModelKind, string>;
let newer: string;
let sources: string[];
try {
  const rows = await defaults(server);
  say(`runtimes: ${rows.map(selection).join(', ')}`);
  const refresh = await server.post<{ failures: { engine: string; error: string }[] }>(
    '/local/engines/refresh',
    {},
  );
  if (refresh.failures.length > 0) {
    throw new Error(`release sources not read: ${refresh.failures.map((f) => f.error).join('; ')}`);
  }
  models = await pull(server);
  const health = await server.get<HealthStatus>('/control/health');
  if (!health.ok)
    throw new Error(`the cache Server is not healthy: ${JSON.stringify(health.engines)}`);
  newer = (await server.runtimes()).selected['whisper.cpp']!;
  sources = Object.keys(
    (await readJson<{ read: Record<string, number> }>(join(enginesOf(CURRENT), 'updates.json')))
      .read,
  );
} finally {
  await server.stop();
}

say(`seeding ${OLDER}`);
await removeTree(OLDER);
await seedRoot(OLDER, { runtimes: CURRENT, models: [], sources });
server = await openServer(OLDER);
let earlier: string;
try {
  const refresh = await server.post<{ failures: { engine: string; error: string }[] }>(
    '/local/engines/refresh',
    { engine: 'whisper.cpp' },
  );
  if (refresh.failures.length > 0) {
    throw new Error(
      `whisper.cpp releases not read: ${refresh.failures.map((f) => f.error).join('; ')}`,
    );
  }
  const runtimes = await server.runtimes();
  const pinned = runtimes.engines.find((r) => selection(r) === newer)!;
  const before = runtimes.engines
    .filter(
      (r) =>
        r.engine === 'whisper.cpp' &&
        r.name === pinned.name &&
        r.repo === pinned.repo &&
        precedes(r.build, pinned.build),
    )
    .sort((a, b) => (precedes(a.build, b.build) ? 1 : -1))[0];
  if (!before) {
    throw new Error(
      `the Server lists no whisper.cpp build older than ${pinned.build} among ${pinned.repo}'s newest releases`,
    );
  }
  earlier = selection(before);
  say(`whisper.cpp: ${earlier} in the place of ${newer}`);
  await server.post('/local/engines/install', { name: earlier });
  await switched(server, 'whisper.cpp', earlier);
} finally {
  await server.stop();
}

await writeCache({
  made: new Date().toISOString(),
  engineSet: engineSetDigest(),
  catalog: catalogueDigest(),
  models,
  whisper: { newer, older: earlier },
  sources,
});
say(`done: ${((await size(CACHE)) / 1e9).toFixed(2)} GB in ${CACHE}`);
