/**
 * The installed-app catalogue: every folder under `<data>/apps`, its parsed
 * manifest, the consent facts the person accepted, and its state. A
 * folder that appears is `found` and needs the enable card; a changed
 * manifest whose facts are a strict subset applies at once, and an
 * addition parks the app in `needs-review`. The folder name is the
 * manifest id.
 */
import { existsSync, watch } from 'node:fs';
import { mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import {
  MANIFEST_API,
  consentFacts,
  parseManifest,
  type AgentDefinition,
  type AppRecord,
  type AppState,
  type Manifest,
  type PackageFiles,
  type PlatformEvent,
  type PrincipalRef,
} from '@hearthscale/contract';
import type { AuthorityLog } from '../authority/log.ts';
import type { LocalLog } from '../boot/log.ts';

/** `<data>/apps.json`: the consent state per app. */
type PersistedState = Record<string, { enabled: boolean; facts: string[] }>;

interface Held {
  dir: string;
  manifest: Manifest;
  facts: string[] | null;
  enabled: boolean;
  /** The facts an update added that the person has not accepted. */
  review: string[] | null;
  error: string | null;
}

export interface CatalogueOptions {
  appsDir: string;
  stateFile: string;
  log: LocalLog;
  authority: AuthorityLog;
  emit(event: PlatformEvent): void;
  /** Runs after an app is enabled: the workspace root it names is made. */
  onEnabled(id: string): Promise<unknown>;
}

export class AppCatalogue {
  private readonly held = new Map<string, Held>();
  private state: PersistedState = {};

  constructor(private readonly options: CatalogueOptions) {}

  async init(): Promise<void> {
    await mkdir(this.options.appsDir, { recursive: true });
    try {
      this.state = JSON.parse(await readFile(this.options.stateFile, 'utf8')) as PersistedState;
    } catch (e) {
      if (existsSync(this.options.stateFile)) {
        throw new Error(
          `${this.options.stateFile} does not parse: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
      this.state = {};
    }
    await this.scanAll();
    this.watch();
  }

  records(): AppRecord[] {
    return [...this.held.keys()].sort().map((id) => this.record(id)!);
  }

  record(id: string): AppRecord | null {
    const held = this.held.get(id);
    if (!held) return null;
    return {
      id,
      manifest: held.manifest,
      facts: held.facts,
      state: stateOf(held),
      // Every environment kind waits on its provider; an app with none
      // runs on the core alone and is available everywhere.
      available: held.manifest.environment === undefined,
      ...(held.error && { reason: held.error }),
      ...(held.manifest.environment !== undefined &&
        !held.error && { reason: 'its environment is not enforced on this machine' }),
      dev: false,
    };
  }

  /** The folder an app's files are read from. */
  dir(id: string): string | null {
    return this.held.get(id)?.dir ?? null;
  }

  /** The default agent of an enabled app, or the reason it runs none. */
  agentOf(id: string): { agent: AgentDefinition; version: string } | string {
    const held = this.held.get(id);
    if (!held) return `no app "${id}"`;
    const state = stateOf(held);
    if (state !== 'enabled') return `${held.manifest.name} is ${STATE_WORDS[state]}`;
    if (!held.manifest.agent) return `${held.manifest.name} declares no agent`;
    return { agent: held.manifest.agent, version: held.manifest.version };
  }

  /** Enabling accepts the consent facts as the card showed them; accepting
   *  a review is the same act over the additions. */
  async enable(id: string, by: PrincipalRef): Promise<AppRecord> {
    const held = this.held.get(id);
    if (!held) throw new Error(`no app "${id}"`);
    if (held.error) throw new Error(held.error);
    const facts = await consentFacts(held.manifest, await folderFiles(held.dir));
    held.enabled = true;
    held.facts = facts;
    held.review = null;
    this.state[id] = { enabled: true, facts };
    await this.persist();
    await this.options.authority.append(by, { type: 'app.enabled', app: id });
    await this.options.onEnabled(id);
    await this.options.log.write(`app:${id}`, 'info', 'enabled');
    this.emitChanged(id);
    return this.record(id)!;
  }

  private emitChanged(id: string): void {
    const record = this.record(id);
    if (record) {
      this.options.emit({
        type: 'app.changed',
        id,
        state: record.state,
        available: record.available,
        ...(record.reason && { reason: record.reason }),
      });
    }
  }

  private async persist(): Promise<void> {
    const temp = `${this.options.stateFile}.tmp`;
    await writeFile(temp, `${JSON.stringify(this.state, null, 2)}\n`);
    await rename(temp, this.options.stateFile);
  }

  private async scanAll(): Promise<void> {
    const folders = (await readdir(this.options.appsDir, { withFileTypes: true }))
      .filter((f) => f.isDirectory() && !f.name.endsWith('.deleting'))
      .map((f) => f.name);
    for (const folder of folders) await this.scanOne(folder);
    for (const id of [...this.held.keys()]) {
      if (!folders.includes(id)) {
        this.held.delete(id);
        this.options.emit({
          type: 'app.changed',
          id,
          state: 'error',
          available: false,
          reason: 'the folder is gone',
        });
      }
    }
  }

  private async scanOne(folder: string): Promise<void> {
    const dir = join(this.options.appsDir, folder);
    try {
      const raw = JSON.parse(stripBom(await readFile(join(dir, 'app.json'), 'utf8'))) as {
        api?: unknown;
      };
      if (raw.api !== MANIFEST_API && typeof raw.api === 'number') {
        throw new Error(
          raw.api > MANIFEST_API
            ? `this app needs a newer Hearthscale (api ${raw.api}); update Hearthscale`
            : `this app was built for an older Hearthscale (api ${raw.api}); update the app`,
        );
      }
      const manifest = parseManifest(raw);
      if (manifest.id !== folder) {
        throw new Error(`folder "${folder}" does not match the manifest id "${manifest.id}"`);
      }
      const persisted = this.state[folder];
      const held: Held = {
        dir,
        manifest,
        facts: persisted?.facts ?? null,
        enabled: persisted?.enabled ?? false,
        review: null,
        error: null,
      };
      if (held.enabled && held.facts) {
        const now = await consentFacts(manifest, await folderFiles(dir));
        const accepted = new Set(held.facts);
        const additions = now.filter((f) => !accepted.has(f));
        if (additions.length > 0) {
          held.review = additions;
        } else if (now.length !== held.facts.length) {
          held.facts = now;
          this.state[folder] = { enabled: true, facts: now };
          await this.persist();
        }
      }
      this.held.set(folder, held);
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      const previous = this.held.get(folder);
      this.held.set(folder, {
        dir,
        manifest: previous?.manifest ?? placeholder(folder),
        facts: previous?.facts ?? null,
        enabled: false,
        review: null,
        error,
      });
      await this.options.log.write(`app:${folder}`, 'error', error);
    }
  }

  /** One recursive watch; a folder is parsed only when its size and
   *  newest mtime hold still across two 300 ms windows. */
  private watch(): void {
    const pending = new Map<string, NodeJS.Timeout>();
    let watcher;
    try {
      watcher = watch(this.options.appsDir, { recursive: true }, (_event, name) => {
        if (!name) return;
        const folder = String(name).split(/[\\/]/)[0];
        if (!folder || folder.endsWith('.deleting')) return;
        clearTimeout(pending.get(folder));
        pending.set(
          folder,
          setTimeout(() => void this.settle(folder, pending), 300),
        );
      });
    } catch {
      return;
    }
    watcher.unref?.();
  }

  private async settle(folder: string, pending: Map<string, NodeJS.Timeout>): Promise<void> {
    const dir = join(this.options.appsDir, folder);
    const before = await folderSignature(dir);
    setTimeout(() => {
      void (async () => {
        const now = await folderSignature(dir);
        if (before !== now) {
          clearTimeout(pending.get(folder));
          pending.set(
            folder,
            setTimeout(() => void this.settle(folder, pending), 300),
          );
          return;
        }
        pending.delete(folder);
        if (now === null) {
          if (this.held.delete(folder)) {
            this.options.emit({
              type: 'app.changed',
              id: folder,
              state: 'error',
              available: false,
              reason: 'the folder is gone',
            });
          }
          return;
        }
        await this.scanOne(folder);
        this.emitChanged(folder);
      })();
    }, 300);
  }
}

const STATE_WORDS: Record<AppState, string> = {
  found: 'not enabled yet',
  'needs-review': 'waiting for a review of its new permissions',
  enabled: 'enabled',
  disabled: 'switched off',
  quarantined: 'quarantined after crashing',
  error: 'not usable',
};

function stateOf(held: Held): AppState {
  if (held.error) return 'error';
  if (held.review) return 'needs-review';
  return held.enabled ? 'enabled' : 'found';
}

/** The record a folder with no readable manifest is listed under. */
function placeholder(folder: string): Manifest {
  return {
    id: folder,
    name: folder,
    version: '0.0.0',
    api: MANIFEST_API,
    description: 'This folder holds no readable app.json.',
  };
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** An app folder as package files: names first, bytes on demand. */
export async function folderFiles(dir: string): Promise<PackageFiles> {
  const names: string[] = [];
  const walk = async (at: string): Promise<void> => {
    for (const entry of await readdir(at, { withFileTypes: true })) {
      const path = join(at, entry.name);
      if (entry.isDirectory()) await walk(path);
      else names.push(relative(dir, path).split('\\').join('/'));
    }
  };
  await walk(dir);
  return {
    names,
    read: async (name) => {
      const path = resolve(dir, name);
      if (!path.startsWith(resolve(dir))) throw new Error(`${name} is outside the package`);
      return new Uint8Array(await readFile(path));
    },
  };
}

/** The size and newest mtime under a folder, or null when it is gone. */
async function folderSignature(dir: string): Promise<string | null> {
  let size = 0;
  let newest = 0;
  const walk = async (at: string): Promise<void> => {
    for (const entry of await readdir(at, { withFileTypes: true })) {
      const path = join(at, entry.name);
      if (entry.isDirectory()) {
        await walk(path);
        continue;
      }
      const info = await stat(path);
      size += info.size;
      newest = Math.max(newest, info.mtimeMs);
    }
  };
  try {
    await walk(dir);
  } catch {
    return null;
  }
  return `${size}:${newest}`;
}
