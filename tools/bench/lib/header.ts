/**
 * The facts a run is read against: the platform's commit, the checkout's
 * uncommitted changes and when `hearthp` was built, the app and its
 * version, the model card and what the platform and the Server know of it,
 * the Server's version and the machine.
 */
import { statSync } from 'node:fs';
import { mkdtemp, readFile } from 'node:fs/promises';
import { arch, cpus, release, tmpdir, type } from 'node:os';
import { join } from 'node:path';
import { startDaemon, type Daemon } from './daemon.ts';
import type { Reasoning } from '../../../packages/contract/src/index.ts';
import { changesOf, commitOf, platformProgram, removeTree, repo } from './repo.ts';
import { serverChatCards, serverHost } from './server.ts';

export interface Header {
  kind: 'header';
  label?: string;
  date: string;
  set: string;
  tasks: string[];
  trials: number;
  variants: boolean;
  /** The thinking level each conversation was set to. */
  reasoning?: Reasoning;
  platformCommit: string;
  /** The checkout's uncommitted changes, as `git status --porcelain`
   *  lists them. */
  platformChanges?: string[];
  /** When `hearthp` was last built. */
  platformBuilt?: string;
  app: { id: string; version: string; folder: string };
  with: { id: string; version: string; folder: string }[];
  model: {
    card: string;
    label: string;
    contextTokens?: number;
    vision?: boolean;
    tools?: boolean;
    reasoning?: boolean;
    reasoningLevels?: Reasoning[];
    reasoningLevel?: Reasoning;
    params?: number;
    sizeBytes?: number;
    quantisation: string | null;
    files: string[];
    settings: unknown;
  };
  /** The Server's version, and the folder of the build `--server` ran. */
  server: { version: string; build?: string };
  machine: { os: string; cpu: string; gpus: string[]; ramMib: number };
}

const QUANT = /\b(I?Q\d(?:_[A-Z0-9]+)*|BF16|F16|F32|MXFP4|\d+-?bit)\b/i;

async function appFacts(folder: string) {
  const manifest = JSON.parse(await readFile(join(folder, 'app.json'), 'utf8')) as {
    id: string;
    version: string;
  };
  return { id: manifest.id, version: manifest.version, folder };
}

/** Runs `use` on a scratch daemon that reaches the person's Server, and
 *  stops the daemon again. */
export async function withScratchDaemon<T>(use: (daemon: Daemon) => Promise<T>): Promise<T> {
  const base = await mkdtemp(join(tmpdir(), 'hs-bench-'));
  let daemon: Daemon | undefined;
  try {
    daemon = await startDaemon(base, true);
    return await use(daemon);
  } finally {
    await daemon?.stop();
    await removeTree(base);
  }
}

export async function readHeader(options: {
  apps: string[];
  model: string;
  set: string;
  tasks: string[];
  trials: number;
  variants: boolean;
  label?: string;
  reasoning: Reasoning | undefined;
}): Promise<Header> {
  const host = await serverHost();
  const [app, ...extra] = await Promise.all(options.apps.map(appFacts));
  const model = await withScratchDaemon(async (daemon) => {
    const cards = await serverChatCards(daemon);
    const card = cards.find((c) => c.id === options.model);
    if (!card) {
      throw new Error(
        `the Server lists no chat card ${options.model}; models.ts lists them:\n${cards.map((c) => `  ${c.id}`).join('\n')}`,
      );
    }
    if (card.state !== 'ready')
      throw new Error(`the card ${card.id} is ${card.state}: ${card.reason ?? ''}`);
    const here = (await daemon.client.models.servers()).find((s) => s.here);
    const settings =
      here && card.id.startsWith(`${here.id}/`)
        ? await daemon.client.models.deviceSettings(card.id.slice(here.id.length + 1))
        : null;
    const files = settings?.files.map((f) => f.filename) ?? [];
    return {
      card: card.id,
      label: card.label,
      contextTokens: card.contextTokens,
      vision: card.vision,
      tools: card.tools,
      reasoning: card.reasoning,
      reasoningLevels: card.reasoningLevels,
      reasoningLevel: card.reasoningLevel,
      params: card.params,
      sizeBytes: card.sizeBytes,
      quantisation:
        [card.label, card.id, ...files].map((s) => QUANT.exec(s)?.[1]).find(Boolean) ?? null,
      files,
      settings: settings?.effective ?? null,
    };
  });
  return {
    kind: 'header',
    ...(options.label !== undefined && { label: options.label }),
    date: new Date().toISOString(),
    set: options.set,
    tasks: options.tasks,
    trials: options.trials,
    variants: options.variants,
    ...(options.reasoning !== undefined && { reasoning: options.reasoning }),
    platformCommit: commitOf(repo),
    platformChanges: changesOf(repo),
    platformBuilt: statSync(platformProgram()).mtime.toISOString(),
    app: app!,
    with: extra,
    model,
    server: { version: host.version },
    machine: {
      os: `${type()} ${release()} ${arch()}`,
      cpu: `${cpus()[0]!.model.trim()} (${cpus().length} threads)`,
      gpus: host.devices.map((d) => `${d.name} (${Math.round(d.totalMib / 1024)} GB)`),
      ramMib: host.memoryMib,
    },
  };
}
