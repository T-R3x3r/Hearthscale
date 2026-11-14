/**
 * The Hearthscale Server for one test file: the release build of
 * `apps/inference` running `hearthd run` on a data root of its own, reached
 * over loopback with the install's token, and stopped with every process it
 * started. A test's root is seeded from the suite's cache, which
 * `npm run server-cache` fills through the Server's own routes: the
 * runtimes and the models arrive as hard links of the cache's files, the
 * records the Server rewrites as copies, so a run never writes into the
 * cache. The update stamps of every runtime source, the model identities
 * and the usage data switch are written before the start, so a run reads
 * neither GitHub nor Hugging Face and records no usage event, and the
 * upgrade to faster builds is off, so a run keeps the builds its root
 * records.
 *
 * Every Server runs the one program in `.cache/server/bin`, so Windows
 * Firewall asks about it once. The roots live beside the cache, on its
 * drive, because a hard link cannot cross drives. The Server binds
 * `127.0.0.1:7283`, the one port the platform and the desktop tests
 * expect free, so this suite runs alone.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import {
  copyFile,
  link,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:net';
import { extname, join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { assertBuilt, endTree, removeTree, repo } from './repo.ts';
import { CLOSED_URL, keyring } from './daemon.ts';
import { ANSWER_FILE, fixedAnswer, sharedModelsApi, type StandInRow } from './models-api.ts';
import {
  INFERENCE_FOLDER,
  INFERENCE_TOKEN_ACCOUNT,
  INFERENCE_TOKEN_SERVICE,
  LOOPBACK_PORT,
  type CatalogModel,
  type InstallPlan,
  type ModelCatalog,
  type RenderRequest,
  type RenderState,
  type RenderUpload,
  type RuntimeSpec,
  type UploadAccepted,
} from '../../packages/contract/src/index.ts';

const inference = join(repo, 'apps', 'inference');

/** The suite's cache: the cache Server's roots and what it holds. */
export const CACHE = join(repo, 'integration-tests', '.cache', 'server');
const RUNS = join(repo, 'integration-tests', '.cache', 'runs');
/** The cache Server's own root: the runtimes this computer installs by
 *  default and every model the tests run. */
export const CURRENT = join(CACHE, 'current');
/** A second root, seeded from `CURRENT`, whose whisper.cpp runs the build
 *  before the engine set's. */
export const OLDER = join(CACHE, 'older');
const MANIFEST = join(CACHE, 'cache.json');

export const BASE = `http://127.0.0.1:${LOOPBACK_PORT}`;

/** The Server's folder under the root that `LOCALAPPDATA` names. */
export const dataOf = (root: string) => join(root, 'Hearthscale', INFERENCE_FOLDER);

const program = () => {
  const path = join(inference, 'target', 'release', 'hearthd.exe');
  assertBuilt(path, 'cargo build --release -p hearthd --bin hearthd in apps/inference');
  return path;
};

const digest = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');

/** The checkout's engine set, as the Server's build reads it. */
export const ENGINE_SET = join(inference, 'engine-set.json');
export const engineSet = (): { voiceDetector: { file: string }; engines: EngineRecord[] } =>
  JSON.parse(readFileSync(ENGINE_SET, 'utf8'));
/** The rows of the stand-in answer the suites' Servers ask. */
export const catalogue = (): { models: StandInRow[] } => ({
  models: Object.values(fixedAnswer().kinds).flat(),
});

/** The models the cache holds, by the work each is there for: one of each
 *  job kind, `edit`, an image model that reads reference pictures,
 *  `short-transcription`, a transcription model that hears at most 30 s at
 *  once, so the Server hears a longer recording in parts, and a model of
 *  transcribe.cpp that streams and one that does not. */
const MODEL_KINDS = [
  'chat',
  'embedding',
  'transcription',
  'short-transcription',
  'transcribe-job',
  'transcribe-live',
  'diarization',
  'separation',
  'upscale',
  'speech',
  'image',
  'edit',
  'video',
  'music',
] as const;
export type ModelKind = (typeof MODEL_KINDS)[number];

/** What `npm run server-cache` filled the cache with. */
export interface Cache {
  made: string;
  /** The digests of the engine set and the stand-in answer it was filled for. */
  engineSet: string;
  catalog: string;
  /** The model id of each kind. */
  models: Record<ModelKind, string>;
  /** whisper.cpp's two builds by selection name: the engine set's, which
   *  `CURRENT` runs, and the one before it, which `OLDER` runs. */
  whisper: { newer: string; older: string };
  /** Every release source the Server reads for newer builds, as
   *  `updates.json` keys them. */
  sources: string[];
}

export function writeCache(cache: Cache): Promise<void> {
  return writeFile(MANIFEST, `${JSON.stringify(cache, null, 2)}\n`);
}

export const engineSetDigest = () => digest(ENGINE_SET);
export const catalogueDigest = () => digest(ANSWER_FILE);

/** The cache, refused in words where it was never filled, was filled for
 *  another engine set or catalogue, or holds no model of a kind. */
export function readCache(): Cache {
  let cache: Cache;
  try {
    cache = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  } catch {
    throw new Error(`${MANIFEST} is missing; fill it with \`npm run server-cache\` first`);
  }
  if (cache.engineSet !== engineSetDigest() || cache.catalog !== catalogueDigest()) {
    throw new Error(
      'the Server cache was filled for another engine set or catalogue; fill it again with `npm run server-cache`',
    );
  }
  const absent = MODEL_KINDS.filter((kind) => !cache.models[kind]);
  if (absent.length > 0) {
    throw new Error(
      `the Server cache holds no ${absent.join(' or ')} model; fill it again with \`npm run server-cache\``,
    );
  }
  return cache;
}

/** One build as `engines.json` records it. */
export interface EngineRecord {
  name: string;
  engine: string;
  build: string;
  repo: string;
  path: string;
  default: boolean;
  platform: string;
  cpu: { arch: string };
  assets: { url: string; sha256: string; bytes: number }[];
  [field: string]: unknown;
}

/** `engines/engines.json`: the installed builds and each family's. */
export interface EnginesFile {
  installed: EngineRecord[];
  selected: Record<string, string>;
  wanted: string[];
  forks: Record<string, string[]>;
}

export const selection = (spec: { name: string; build: string }) => `${spec.name}@${spec.build}`;

/** A build as `GET /local/engines` lists it. */
export interface RuntimeRow extends RuntimeSpec {
  path: string;
  installed: boolean;
  fetchBytes: number;
  status: { state: string; reason?: string };
  installing?: { receivedBytes: number; totalBytes: number; phase: string | null };
  installError?: string;
  unused: boolean;
  installedBytes: number;
}

export interface RuntimeUpdate {
  from: string;
  to: string;
  build: string;
  unseen: boolean;
  installing: boolean;
  error?: string;
}

/** `GET /local/engines`. */
export interface Runtimes {
  engines: RuntimeRow[];
  selected: Record<string, string>;
  upstream: Record<string, string>;
  forks: Record<string, string[]>;
  updates: Record<string, RuntimeUpdate>;
  switches: Record<string, { to: string; update: boolean; switching: boolean }>;
}

/** What a media job takes or took, in MiB, as the measurement record
 *  states it. */
export interface Took {
  graphicsMib?: number;
  residentMib: number;
  commitMib?: number;
}

/** One line of `measurements.jsonl`. */
export type Measurement =
  | {
      kind: 'load';
      at: number;
      model: string;
      build: string;
      context: number | null;
      seconds: number;
      ok: boolean;
      planned: Record<string, unknown>;
      measured: Record<string, unknown> | null;
      baseMib: number | null;
    }
  | { kind: 'completion'; at: number; model: string; promptTokens: number; answerTokens: number }
  | {
      kind: 'job';
      at: number;
      job: string;
      model: string;
      build: string;
      units: number;
      tiled: boolean;
      seconds: number;
      ok: boolean;
      planned: Took;
      measured: Took | null;
    };

/** An answer as it came. */
export interface Answer {
  status: number;
  type: string;
  text: string;
  body: unknown;
  bytes: Buffer;
}

/** The error body every refusal of the Server carries. */
export function errorOf(answer: Answer): { code: string; message: string } {
  const error = (answer.body as { error?: { code?: unknown; message?: unknown } } | null)?.error;
  if (typeof error?.code !== 'string' || typeof error.message !== 'string') {
    throw new Error(`answer ${answer.status} carries no error body: ${answer.text.slice(0, 300)}`);
  }
  return { code: error.code, message: error.message };
}

/** The words of the memory broker where it refused a load or a job for
 *  the memory this computer has, or stopped a job that held more: every
 *  such answer tells the person to choose a smaller model or to let a
 *  model kept loaded go. */
export const MEMORY_WORDS = /choose a smaller model|Let one of them unload/;

/** Whether a job, a load or a request ended refused for the memory this
 *  computer has free now, which the broker documents as the outcome where
 *  it cannot hold the work; the test reports the words as a diagnostic
 *  and checks no more of the work. Any other failure is the test's to
 *  judge. */
export function refusedForMemory(
  t: { diagnostic(message: string): void },
  outcome: RenderState | Answer,
): boolean {
  const words =
    'state' in outcome
      ? outcome.state === 'failed'
        ? outcome.error
        : undefined
      : outcome.status === 409 &&
          (outcome.body as { error?: { code?: string } } | null)?.error?.code ===
            'model_unavailable'
        ? errorOf(outcome).message
        : undefined;
  if (words === undefined || !MEMORY_WORDS.test(words)) return false;
  t.diagnostic(`refused for this computer's memory: ${words}`);
  return true;
}

/** A text as a regular expression matches it, character for character. */
export const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Polls until the probe answers a value. */
export async function until<T>(
  probe: () => Promise<T | undefined> | T | undefined,
  what: () => string,
  ms = 60_000,
): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const value = await probe();
    if (value !== undefined) return value;
    if (Date.now() > end) throw new Error(`timed out after ${ms} ms waiting for ${what()}`);
    await sleep(200);
  }
}

/** Fails in words where another program holds the Server's port. */
async function assertPortFree(): Promise<void> {
  const probe = createServer();
  await new Promise<void>((done, fail) => {
    probe.once('error', (e: NodeJS.ErrnoException) =>
      fail(
        e.code === 'EADDRINUSE'
          ? new Error(
              `port ${LOOPBACK_PORT} is in use: quit the Hearthscale Server and every test that holds the port before the Server tests`,
            )
          : e,
      ),
    );
    probe.listen(LOOPBACK_PORT, '127.0.0.1', () => done());
  });
  await new Promise<void>((done) => probe.close(() => done()));
}

/** Copies a folder as hard links of its files, the records the Server
 *  rewrites (`*.json`) as copies of their own. */
export async function linkTree(from: string, to: string): Promise<void> {
  await mkdir(to, { recursive: true });
  for (const entry of await readdir(from, { withFileTypes: true })) {
    const source = join(from, entry.name);
    const target = join(to, entry.name);
    if (entry.isDirectory()) await linkTree(source, target);
    else if (entry.name.endsWith('.json')) await copyFile(source, target);
    else await link(source, target);
  }
}

/** Replaces a file of a root with new bytes, never writing through a hard
 *  link into the cache. */
export async function replaceFile(path: string, bytes: Buffer | string): Promise<void> {
  await rm(path, { force: true });
  await writeFile(path, bytes);
}

export const readJson = async <T>(path: string): Promise<T> =>
  JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, '')) as T;

export const writeJson = (path: string, value: unknown) =>
  replaceFile(path, `${JSON.stringify(value, null, 2)}\n`);

/** The Server's runtime records under a root. */
export const enginesOf = (root: string) => join(dataOf(root), 'engines');

/** A cache root's record of one build, by selection name. */
export async function cachedRecord(root: string, name: string): Promise<EngineRecord> {
  const file = await readJson<EnginesFile>(join(enginesOf(root), 'engines.json'));
  const record = file.installed.find((r) => selection(r) === name);
  if (!record) throw new Error(`${root} records no build ${name}`);
  return record;
}

/** The version of the Server's build, as its Cargo manifest names it. */
const serverVersion = () =>
  /^version = "([^"]+)"/m.exec(readFileSync(join(inference, 'hearthd', 'Cargo.toml'), 'utf8'))![1];

/** Each release source stamped as read now, so the Server reads none of
 *  them at its start, and this version's shipped builds as taken, so a
 *  root that runs an older build keeps it until an update installs one. */
async function writeStamps(engines: string, sources: string[]): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  const keys = new Set(sources);
  for (const spec of engineSet().engines) keys.add(`${spec.engine} ${spec.repo}`);
  await writeJson(join(engines, 'updates.json'), {
    read: Object.fromEntries([...keys].map((key) => [key, now])),
    noticed: {},
    unseen: [],
    release: serverVersion(),
  });
}

/** Every Hugging Face repository the library names, the catalogue's
 *  rows absent from disk included, as resolved now, so the Server's start
 *  asks the Hub for none. */
async function writeIdentities(data: string, models: string[]): Promise<void> {
  type Cached = { identity: { publisher: string; repository: string | null }; checked_at: number };
  let known: Record<string, Cached> = {};
  try {
    known = await readJson(join(dataOf(CURRENT), 'model-identities.json'));
  } catch {
    // The cache Server resolved none.
  }
  const repos = new Set(
    catalogue()
      .models.filter((m) => m.source.type === 'huggingface')
      .map((m) => m.source.repo),
  );
  for (const id of models) {
    const record = await readJson<{ source: { type: string; repo: string } }>(
      join(data, 'models', ...id.split('/'), 'model.json'),
    );
    if (record.source.type === 'huggingface') repos.add(record.source.repo);
  }
  const now = Math.floor(Date.now() / 1000);
  await writeJson(
    join(data, 'model-identities.json'),
    Object.fromEntries(
      [...repos].map((repo) => [
        repo,
        {
          identity: known[repo]?.identity ?? { publisher: repo.split('/')[0]!, repository: repo },
          checked_at: now,
        },
      ]),
    ),
  );
}

/** Publishers' pictures kept as checked now, by owner: a picture's bytes
 *  and media type, or null for an owner the Hub names no picture for, so
 *  the Server reads none of them from the Hub. */
export async function writePictures(
  data: string,
  pictures: Record<string, { type: string; bytes: Buffer } | null>,
): Promise<void> {
  const folder = join(data, 'publisher-pictures');
  await mkdir(folder, { recursive: true });
  const now = Math.floor(Date.now() / 1000);
  for (const [owner, picture] of Object.entries(pictures))
    if (picture) await replaceFile(join(folder, `${owner.toLowerCase()}.picture`), picture.bytes);
  await writeJson(
    join(folder, 'index.json'),
    Object.fromEntries(
      Object.entries(pictures).map(([owner, picture]) => [
        owner.toLowerCase(),
        { media_type: picture?.type ?? null, checked_at: now },
      ]),
    ),
  );
}

/** The usage data switch off before the Server reads its record, as the
 *  desktop client leaves it, so the Server records and sends nothing. */
async function quiet(data: string): Promise<void> {
  await mkdir(join(data, 'telemetry'), { recursive: true });
  await writeJson(join(data, 'telemetry', 'client-switch.json'), { on: false });
}

/** The upgrade to faster builds off before the Server reads its settings,
 *  beside the settings a test changed, so the Server downloads no build. */
async function keepBuilds(data: string): Promise<void> {
  const file = join(data, 'settings.json');
  const settings = existsSync(file) ? await readJson<Record<string, unknown>>(file) : {};
  await writeJson(file, { ...settings, upgradeRuntimes: false });
}

/** Links the files a model's record keeps among the shared weights of
 *  `CURRENT`, named by their checksums, into a root's own. */
async function linkShared(folder: string, data: string): Promise<void> {
  const { files } = await readJson<{
    files: { shared?: boolean; sha256?: string; path: string }[];
  }>(join(folder, 'model.json'));
  const shared = join(data, 'models', '.shared');
  for (const file of files.filter((f) => f.shared)) {
    const name = `${file.sha256!.toLowerCase()}${extname(file.path).toLowerCase()}`;
    const source = join(dataOf(CURRENT), 'models', '.shared', name);
    const target = join(shared, name);
    if (existsSync(source) && !existsSync(target)) {
      await mkdir(shared, { recursive: true });
      await link(source, target);
    }
  }
}

/** Seeds a root: the runtimes a cache root records, the models of
 *  `CURRENT` named, fresh update stamps and identities. */
export async function seedRoot(
  root: string,
  from: { runtimes: string; models: string[]; sources: string[] },
): Promise<void> {
  const data = dataOf(root);
  const engines = enginesOf(root);
  const cached = enginesOf(from.runtimes);
  await mkdir(engines, { recursive: true });
  const record = await readJson<EnginesFile>(join(cached, 'engines.json'));
  for (const spec of record.installed)
    await linkTree(join(cached, spec.path), join(engines, spec.path));
  await copyFile(join(cached, 'engines.json'), join(engines, 'engines.json'));
  await writeStamps(engines, from.sources);
  for (const id of from.models) {
    const path = id.split('/');
    const folder = join(dataOf(CURRENT), 'models', ...path);
    await linkTree(folder, join(data, 'models', ...path));
    await linkShared(folder, data);
  }
  await writeIdentities(data, from.models);
}

/** Where every Server of the suite runs from, the cache's included: one
 *  path, so Windows Firewall asks about the program once, when it first
 *  listens on the network. */
const BIN = join(CACHE, 'bin');

/** Whether two files hold the same bytes. */
async function same(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([stat(a, { bigint: true }), stat(b, { bigint: true })]);
  if (x.dev === y.dev && x.ino === y.ino) return true;
  if (x.size !== y.size) return false;
  const [p, q] = await Promise.all([readFile(a), readFile(b)]);
  return p.equals(q);
}

/** The program in `BIN`, beside the catalogue the Server reads from its
 *  own folder: a hard link of the release build, linked again only where
 *  the build's bytes differ from the program there. */
async function placeProgram(): Promise<string> {
  await mkdir(BIN, { recursive: true });
  const exe = join(BIN, 'hearthd.exe');
  const build = program();
  if (!existsSync(exe) || !(await same(build, exe))) {
    await rm(exe, { force: true });
    try {
      await link(build, exe);
    } catch (e) {
      throw new Error(
        `the Server's build cannot be linked into ${BIN}; the checkout and its target folder must be on one drive: ${String(e)}`,
      );
    }
  }
  return exe;
}

/** One frame of an event stream, as its data line reads. */
export type Frame = { type: string; [field: string]: unknown };

/** An event stream read while a test runs. */
export interface Watch {
  frames: Frame[];
  stop(): Promise<void>;
}

export class Server {
  /** The root `LOCALAPPDATA` names for the Server. */
  readonly root: string;
  /** `<root>/Hearthscale/inference`. */
  readonly data: string;
  readonly engines: string;
  token = '';
  /** Environment over the Server's own: `HEARTHSCALE_API` names the
   *  account service it links to, which no test names is closed. */
  env: Record<string, string> = {};
  /** The address of the setup page `run --setup` serves; none without. */
  setup: string | null = null;
  /** Everything the Server printed since its last start. */
  output: string[] = [];
  private child: ChildProcess | null = null;

  constructor(
    root: string,
    private readonly removeOnStop: boolean,
  ) {
    this.root = root;
    this.data = dataOf(root);
    this.engines = enginesOf(root);
  }

  /** Starts `hearthd run` on the root and waits until it answers its
   *  health with the install's token. */
  async launch(): Promise<void> {
    await assertPortFree();
    const exe = await placeProgram();
    await quiet(this.data);
    await keepBuilds(this.data);
    this.output = [];
    const child = spawn(exe, ['run', ...(this.setup ? ['--setup', this.setup] : [])], {
      cwd: this.root,
      env: {
        ...process.env,
        LOCALAPPDATA: this.root,
        HEARTHSCALE_API: CLOSED_URL,
        HEARTHSCALE_MODELS_API: (await sharedModelsApi()).url,
        ...this.env,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.child = child;
    child.stdout!.on('data', (chunk: Buffer) => this.output.push(chunk.toString('utf8')));
    child.stderr!.on('data', (chunk: Buffer) => this.output.push(chunk.toString('utf8')));
    const end = Date.now() + 180_000;
    for (;;) {
      if (child.exitCode !== null) {
        throw new Error(
          `hearthd exited with ${child.exitCode} before it answered:\n${this.printed()}`,
        );
      }
      const token = new keyring.Entry(
        INFERENCE_TOKEN_SERVICE,
        INFERENCE_TOKEN_ACCOUNT,
      ).getPassword();
      if (token) {
        const answer = await fetch(`${BASE}/control/health`, {
          headers: { authorization: `Bearer ${token}` },
        }).catch(() => null);
        if (answer?.ok) {
          this.token = token;
          await this.answered(child, end);
          return;
        }
      }
      if (Date.now() > end) {
        await endTree(child);
        throw new Error(`hearthd did not answer its health in 180 s:\n${this.printed()}`);
      }
      await sleep(250);
    }
  }

  /** Waits for the Server's first answer about models, kept once its text
   *  engine is in and the first install's chat rows are checked: a test
   *  reads the rows of that answer, while other chat rows may still be
   *  checked. A Server still installing its runtimes may ask later, and a
   *  test that starts one reads that for itself. */
  private async answered(child: ChildProcess, end: number): Promise<void> {
    while (child.exitCode === null && Date.now() < end) {
      const document = (await (
        await fetch(`${BASE}/control/models`, {
          headers: { authorization: `Bearer ${this.token}` },
        })
      ).json()) as ModelCatalog;
      const { ranked = {}, problem } = document.recommendations ?? {};
      if (Object.keys(ranked).length > 0 || problem || document.runtimesInstalling) return;
      await sleep(100);
    }
  }

  /** What the Server printed, without its colours. */
  printed(): string {
    return stripVTControlCharacters(this.output.join(''));
  }

  /** The Server's log file, as it stands. */
  async log(): Promise<string> {
    return readFile(join(this.data, 'logs', 'hearthd.log'), 'utf8').catch(() => '');
  }

  /** Every line of the measurement record, oldest first. */
  async measurements(): Promise<Measurement[]> {
    const text = await readFile(join(this.data, 'measurements.jsonl'), 'utf8').catch(() => '');
    return text
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Measurement);
  }

  /** Asks the Server to quit, ends what is left of its process tree, and
   *  removes the root unless `keep` asks to start it again. */
  async stop(options: { keep?: boolean } = {}): Promise<void> {
    const child = this.child;
    this.child = null;
    if (child && child.exitCode === null && child.signalCode === null) {
      const exited = new Promise<void>((done) => child.once('exit', () => done()));
      const asked =
        this.token !== '' &&
        (await this.raw('POST', '/local/quit').catch(() => null))?.status === 204;
      const quit =
        asked && (await Promise.race([exited.then(() => true), sleep(30_000).then(() => false)]));
      if (!quit) await endTree(child);
    }
    if (this.removeOnStop && !options.keep) await removeTree(this.root);
  }

  /** Stops the Server keeping its root, lets `stage` change the root, and
   *  starts it again. */
  async restart(stage?: () => Promise<void> | void): Promise<void> {
    await this.stop({ keep: true });
    await stage?.();
    await this.launch();
  }

  /** One request with the install's token, or with `token` where it names
   *  another (null sends none). `body` goes as JSON, except bytes and text,
   *  which go as they are under `type`, and a form, which goes as its
   *  multipart encoding. */
  async raw(
    method: string,
    path: string,
    body?: unknown,
    options: { token?: string | null; type?: string; signal?: AbortSignal } = {},
  ): Promise<Answer> {
    const token = options.token === undefined ? this.token : options.token;
    const form = body instanceof FormData;
    const verbatim = body instanceof Uint8Array || typeof body === 'string';
    const headers: Record<string, string> = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (body !== undefined && !form) headers['content-type'] = options.type ?? 'application/json';
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      ...(body !== undefined && {
        body: form || verbatim ? (body as BodyInit) : JSON.stringify(body),
      }),
      ...(options.signal && { signal: options.signal }),
    });
    const raw = Buffer.from(await res.arrayBuffer());
    const type = res.headers.get('content-type') ?? '';
    const text =
      type.startsWith('application/json') || type.startsWith('text/') ? raw.toString('utf8') : '';
    let parsed: unknown = null;
    if (type.startsWith('application/json') && text) parsed = JSON.parse(text);
    return { status: res.status, type, text, body: parsed, bytes: raw };
  }

  /** The JSON of a request that must succeed; a refusal throws its words. */
  async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const answer = await this.raw(method, path, body);
    if (answer.status >= 300) {
      throw new Error(`${method} ${path} answered ${answer.status}: ${answer.text.slice(0, 500)}`);
    }
    return answer.body as T;
  }

  get = <T>(path: string) => this.call<T>('GET', path);
  post = <T>(path: string, body?: unknown) => this.call<T>('POST', path, body);

  catalogue = () => this.get<ModelCatalog>('/control/models');

  async row(id: string): Promise<CatalogModel> {
    const row = (await this.catalogue()).models.find((m) => m.id === id);
    if (!row) throw new Error(`the catalogue has no row ${id}`);
    return row;
  }

  runtimes = () => this.get<Runtimes>('/local/engines');

  async plans(plane: 'local' | 'control' = 'local'): Promise<InstallPlan[]> {
    return (await this.get<{ plans: InstallPlan[] }>(`/${plane}/plans`)).plans;
  }

  /** Sends a file as an upload and answers the asset field that names it
   *  in a render request. */
  async upload(mediaType: string, bytes: Buffer): Promise<RenderUpload> {
    const answer = await this.raw('POST', '/control/uploads', bytes, { type: mediaType });
    if (answer.status !== 200) {
      throw new Error(`the upload answered ${answer.status}: ${answer.text.slice(0, 500)}`);
    }
    const accepted = answer.body as UploadAccepted;
    if (accepted.bytes !== bytes.length) {
      throw new Error(`the Server holds ${accepted.bytes} of the upload's ${bytes.length} bytes`);
    }
    return { upload: accepted.upload };
  }

  /** The files the Server's uploads folder holds now. */
  async uploadFiles(): Promise<string[]> {
    return readdir(join(this.data, 'uploads')).catch(() => []);
  }

  /** Queues a media job and answers its id. */
  async submit(request: RenderRequest): Promise<string> {
    return (await this.post<{ jobId: string }>('/control/renders', request)).jobId;
  }

  job = (id: string) => this.get<RenderState>(`/control/renders/${id}`);

  /** Polls a job until it has ended. */
  async ended(id: string, ms = 600_000): Promise<RenderState> {
    return until(
      async () => {
        const state = await this.job(id);
        return ['completed', 'failed', 'cancelled'].includes(state.state) ? state : undefined;
      },
      () => `job ${id} to end`,
      ms,
    );
  }

  /** One output of a completed job, which the Server hands over once. */
  take = (id: string, index: number) => this.raw('GET', `/control/renders/${id}/outputs/${index}`);

  /** Reads an event stream from the moment it answers until `stop`. */
  async watch(path: string): Promise<Watch> {
    const controller = new AbortController();
    const frames: Frame[] = [];
    const res = await fetch(`${BASE}${path}`, {
      headers: { authorization: `Bearer ${this.token}` },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`${path} answered ${res.status}`);
    const reading = (async () => {
      try {
        const reader = res.body!.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let cut;
          while ((cut = buffer.indexOf('\n\n')) !== -1) {
            const event = buffer.slice(0, cut);
            buffer = buffer.slice(cut + 2);
            const data = event
              .split('\n')
              .filter((line) => line.startsWith('data:'))
              .map((line) => line.slice(5).trimStart())
              .join('\n');
            if (data) frames.push(JSON.parse(data) as Frame);
          }
        }
      } catch {
        // Aborted at stop.
      }
    })();
    return {
      frames,
      stop: async () => {
        await sleep(300);
        controller.abort();
        await reading;
      },
    };
  }
}

export interface StartOptions {
  /** The cache root whose runtimes the root holds: `current`, the engine
   *  set's builds, or `older`, whose whisper.cpp runs the build before. */
  runtimes?: 'current' | 'older';
  /** The cached models the root holds, by kind; every one when absent. */
  models?: ModelKind[];
  /** Changes the seeded root before the Server's first start. */
  stage?: (server: Server, cache: Cache) => Promise<void> | void;
}

/** A Server on a fresh root seeded from the cache, for one test file. */
export async function startServer(
  options: StartOptions = {},
): Promise<{ server: Server; cache: Cache }> {
  const cache = readCache();
  await mkdir(RUNS, { recursive: true });
  const root = await mkdtemp(join(RUNS, 'run-'));
  const server = new Server(root, true);
  try {
    const kinds = options.models ?? (Object.keys(cache.models) as ModelKind[]);
    await seedRoot(root, {
      runtimes: options.runtimes === 'older' ? OLDER : CURRENT,
      models: kinds.map((kind) => cache.models[kind]),
      sources: cache.sources,
    });
    await options.stage?.(server, cache);
    await server.launch();
    return { server, cache };
  } catch (e) {
    await server.stop();
    throw e;
  }
}

/** A Server on a root of its own that stays when it stops: the cache's. */
export async function openServer(root: string): Promise<Server> {
  const server = new Server(root, false);
  await server.launch();
  return server;
}
