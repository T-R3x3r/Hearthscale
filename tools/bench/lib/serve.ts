/**
 * A Server build run on this device's loopback port for one run, in place
 * of the person's own Server: `hearthd run` on a scratch data root that
 * holds the person's runtimes and models as hard links of their files and
 * copies of the records the Server rewrites, so the run measures the
 * build on the person's own files and changes none of them. The update
 * stamps keep the runtimes as they are, the usage data switch is off and
 * the account service is closed; the Server reads the person's token from
 * the keychain, as the person's own Server does.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, link, mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  INFERENCE_FOLDER,
  INFERENCE_TOKEN_ACCOUNT,
  INFERENCE_TOKEN_SERVICE,
  LOOPBACK_PORT,
  type ModelCatalog,
} from '../../../packages/contract/src/index.ts';
import { CLOSED_URL, keyring } from './daemon.ts';
import { endTree, removeTree } from './repo.ts';

const BASE = `http://127.0.0.1:${LOOPBACK_PORT}`;

/** The records of the data root a run starts from, copied as they are. */
const RECORDS = [
  'model-settings.json',
  'model-identities.json',
  'recommended-models.json',
  'asked-context.json',
];

/** What `engines/engines.json` holds of each installed build. */
interface EnginesFile {
  installed: { engine: string; repo: string; path: string }[];
  forks: Record<string, string[]>;
}

export interface ScratchServer {
  /** The build's version, as `hearthd --version` states it. */
  version: string;
  /** Copies the Server's logs and load records into `out/server`, quits
   *  the Server and removes its root. */
  stop(out: string): Promise<void>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Fails in words while another program holds the Server's port. */
async function assertPortFree(): Promise<void> {
  const probe = createServer();
  await new Promise<void>((done, fail) => {
    probe.once('error', (e: NodeJS.ErrnoException) =>
      fail(
        e.code === 'EADDRINUSE'
          ? new Error(
              `port ${LOOPBACK_PORT} is in use: quit your Hearthscale Server from the tray icon, and stop any other Server on this device, before --server starts the build there`,
            )
          : e,
      ),
    );
    probe.listen(LOOPBACK_PORT, '127.0.0.1', () => done());
  });
  await new Promise<void>((done) => probe.close(() => done()));
}

/** A folder as hard links of its files, its `*.json` records as copies of
 *  their own; with `keep`, a file `to` holds already stays as it is. */
async function linkTree(from: string, to: string, keep = false): Promise<void> {
  await mkdir(to, { recursive: true });
  for (const entry of await readdir(from, { withFileTypes: true })) {
    const source = join(from, entry.name);
    const target = join(to, entry.name);
    if (entry.isDirectory()) await linkTree(source, target, keep);
    else if (keep && existsSync(target)) continue;
    else if (entry.name.endsWith('.json')) await copyFile(source, target);
    else await link(source, target);
  }
}

const readJson = async <T>(path: string): Promise<T> =>
  JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, '')) as T;

const writeJson = (path: string, value: unknown) =>
  writeFile(path, `${JSON.stringify(value, null, 2)}\n`);

/** Seeds `data` from the person's Server data: the installed runtimes, the
 *  models but the downloads cut off part way, and the records the models'
 *  rows read. Every source of runtime builds is stamped as read now and
 *  the build's version as taken, so the Server reads no release list and
 *  keeps the person's runtimes. */
async function seed(person: string, data: string, version: string): Promise<void> {
  const engines = join(data, 'engines');
  await mkdir(engines, { recursive: true });
  const record = await readJson<EnginesFile>(join(person, 'engines', 'engines.json'));
  for (const build of record.installed)
    await linkTree(join(person, 'engines', build.path), join(engines, build.path));
  await copyFile(join(person, 'engines', 'engines.json'), join(engines, 'engines.json'));
  const runtimeCatalog = join(person, 'engines', 'runtime-catalog.json');
  if (existsSync(runtimeCatalog))
    await copyFile(runtimeCatalog, join(engines, 'runtime-catalog.json'));
  const stamps = await readJson<{
    read?: Record<string, number>;
    noticed?: Record<string, string>;
  }>(join(person, 'engines', 'updates.json')).catch(() => ({
    read: undefined,
    noticed: undefined,
  }));
  const sources = new Set(Object.keys(stamps.read ?? {}));
  for (const build of record.installed) sources.add(`${build.engine} ${build.repo}`);
  for (const [family, repos] of Object.entries(record.forks ?? {}))
    for (const repo of repos) sources.add(`${family} ${repo}`);
  const now = Math.floor(Date.now() / 1000);
  await writeJson(join(engines, 'updates.json'), {
    read: Object.fromEntries([...sources].map((source) => [source, now])),
    noticed: stamps.noticed ?? {},
    unseen: [],
    release: version,
  });
  const models = join(person, 'models');
  for (const entry of await readdir(models, { withFileTypes: true }))
    if (entry.isDirectory() && entry.name !== '.partial')
      await linkTree(join(models, entry.name), join(data, 'models', entry.name));
  for (const name of RECORDS)
    if (existsSync(join(person, name))) await copyFile(join(person, name), join(data, name));
  await mkdir(join(data, 'telemetry'), { recursive: true });
  await writeJson(join(data, 'telemetry', 'client-switch.json'), { on: false });
}

/** Starts the Server of `folder` on a scratch root seeded from the
 *  person's Server data, with the models of another Server data root
 *  `models` names that the person's lacks, and waits until it answers
 *  about its models. */
export async function startServer(folder: string, models?: string): Promise<ScratchServer> {
  if (process.platform !== 'win32') throw new Error('--server runs on Windows');
  const exe = join(folder, 'hearthd.exe');
  if (!existsSync(exe)) throw new Error(`${folder} holds no hearthd.exe`);
  const stated = spawnSync(exe, ['--version'], { encoding: 'utf8', windowsHide: true }).stdout;
  const version = /^hearthd (\S+)/.exec(stated)?.[1];
  if (!version) throw new Error(`${exe} --version answered "${stated.trim()}"`);
  const person = join(process.env.LOCALAPPDATA!, 'Hearthscale', INFERENCE_FOLDER);
  if (!existsSync(join(person, 'engines', 'engines.json')))
    throw new Error(`${person} holds no installed runtimes: install the Hearthscale Server first`);
  const token = new keyring.Entry(INFERENCE_TOKEN_SERVICE, INFERENCE_TOKEN_ACCOUNT).getPassword();
  if (!token)
    throw new Error(
      'the keychain holds no inference token: the Hearthscale Server has never run on this device',
    );
  await assertPortFree();
  const root = await mkdtemp(join(tmpdir(), 'hs-bench-server-'));
  const data = join(root, 'Hearthscale', INFERENCE_FOLDER);
  try {
    await seed(person, data, version);
    if (models) {
      for (const entry of await readdir(join(models, 'models'), { withFileTypes: true }))
        if (entry.isDirectory() && entry.name !== '.partial')
          await linkTree(
            join(models, 'models', entry.name),
            join(data, 'models', entry.name),
            true,
          );
    }
  } catch (e) {
    await removeTree(root);
    throw new Error(
      `the scratch Server's root ${root} cannot hold links of ${person}; both must lie on one drive: ${String(e)}`,
    );
  }
  const output: string[] = [];
  const child: ChildProcess = spawn(exe, ['run'], {
    cwd: root,
    env: { ...process.env, LOCALAPPDATA: root, HEARTHSCALE_API: CLOSED_URL },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  child.stdout!.on('data', (chunk: Buffer) => output.push(chunk.toString('utf8')));
  child.stderr!.on('data', (chunk: Buffer) => output.push(chunk.toString('utf8')));
  // A run that ends by an error or Ctrl+C leaves no Server on the port;
  // its root stays, and the console names it.
  const orphan = () => {
    if (child.exitCode === null) {
      child.kill();
      console.error(`the scratch Server stopped; remove ${root} by hand`);
    }
  };
  const interrupted = () => process.exit(130);
  process.once('exit', orphan);
  process.once('SIGINT', interrupted);
  const get = async <T>(path: string): Promise<T | null> => {
    const answer = await fetch(`${BASE}${path}`, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    return answer?.ok ? ((await answer.json()) as T) : null;
  };
  const end = Date.now() + 180_000;
  for (;;) {
    if (child.exitCode !== null)
      throw new Error(
        `${exe} exited with ${child.exitCode} before it answered:\n${output.join('')}`,
      );
    const models = await get<ModelCatalog>('/control/models');
    if (models && !models.runtimesInstalling) break;
    if (Date.now() > end) {
      await endTree(child);
      throw new Error(`${exe} did not answer about its models in 180 s:\n${output.join('')}`);
    }
    await sleep(500);
  }
  return {
    version,
    async stop(out: string) {
      const kept = join(out, 'server');
      await mkdir(kept, { recursive: true });
      const logs = join(data, 'logs');
      for (const name of existsSync(logs) ? await readdir(logs) : [])
        await copyFile(join(logs, name), join(kept, name));
      const loads = join(data, 'measurements.jsonl');
      if (existsSync(loads)) await copyFile(loads, join(kept, 'measurements.jsonl'));
      const exited = new Promise<void>((done) => child.once('exit', () => done()));
      const quit = await fetch(`${BASE}/local/quit`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}` },
      }).catch(() => null);
      if (quit?.status !== 204 || !(await Promise.race([exited.then(() => true), sleep(30_000)])))
        await endTree(child);
      process.removeListener('exit', orphan);
      process.removeListener('SIGINT', interrupted);
      await removeTree(root);
    },
  };
}
