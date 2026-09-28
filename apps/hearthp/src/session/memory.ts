/**
 * Memory: the roots an agent keeps durable facts in, one store per app
 * and project under `<data>/roots/<app>/project-<id>/`, and one
 * user-wide store per app under `<data>/roots/<app>/user/` that the
 * person gives an app read-only. A store holds `index.md`, one line per
 * fact, and one Markdown file per fact; only the index enters a prompt,
 * fenced as notes to weigh and check. Every change keeps the previous
 * version of the file under `.previous/`, so a bad one can be undone.
 * The Memory switch, on by default, takes every memory root away.
 */
import { copyFile, mkdir, readFile, readdir, rm, stat } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import {
  APP_ID_PATTERN,
  type AgentDefinition,
  type MemoryFile,
  type MemoryStore,
  type PlatformEvent,
  type SessionRoot,
} from '@hearthscale/contract';
import { isInside } from '../tools/paths.ts';
import { atomicWrite } from '../tools/write.ts';

/** The folder previous versions live in, beside the files they were. */
const PREVIOUS = '.previous';

/** A store's scope: the app's user-wide notes, or one project's. */
const SCOPE_PATTERN = /^(user|project-[0-9a-f-]+)$/;

interface Settings {
  enabled: boolean;
  userWide: string[];
}

export interface MemoryOptions {
  dataRoot: string;
  emit(event: PlatformEvent): void;
}

/** A name inside a store: a relative path with no climb and no reach
 *  into the previous versions. */
function checkName(name: string): string {
  const clean = name.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!clean || clean.split('/').some((part) => part === '..' || part === '')) {
    throw new Error('the name is a path inside the store');
  }
  if (clean === PREVIOUS || clean.startsWith(`${PREVIOUS}/`)) {
    throw new Error('previous versions are restored with undo');
  }
  return clean;
}

export class Memory {
  private settings: Settings = { enabled: true, userWide: [] };

  constructor(private readonly options: MemoryOptions) {}

  private get file(): string {
    return join(this.options.dataRoot, 'memory.json');
  }

  private get rootsDir(): string {
    return join(this.options.dataRoot, 'roots');
  }

  /** Reads the settings; a file that does not parse stops the boot with
   *  its path rather than loading as defaults and being overwritten. */
  async load(): Promise<void> {
    let raw: string;
    try {
      raw = await readFile(this.file, 'utf8');
    } catch {
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      throw new Error(
        `${this.file} does not parse (${e instanceof Error ? e.message : String(e)})`,
      );
    }
    const p = parsed as { enabled?: unknown; userWide?: unknown };
    this.settings = {
      enabled: p.enabled !== false,
      userWide: Array.isArray(p.userWide) ? p.userWide.filter((a) => typeof a === 'string') : [],
    };
  }

  private save(): Promise<void> {
    return atomicWrite(this.file, JSON.stringify(this.settings, null, 2));
  }

  enabled(): boolean {
    return this.settings.enabled;
  }

  userWide(): string[] {
    return [...this.settings.userWide];
  }

  async setEnabled(enabled: boolean): Promise<void> {
    this.settings.enabled = enabled;
    await this.save();
  }

  async setUserWide(app: string, on: boolean): Promise<void> {
    const store = this.storePath(app, 'user');
    const rest = this.settings.userWide.filter((a) => a !== app);
    this.settings.userWide = on ? [...rest, app] : rest;
    if (on) await mkdir(store, { recursive: true });
    await this.save();
  }

  /** The folder of one store. An app id or a scope that is not one names
   *  no store, so no path leaves the roots folder. */
  private storePath(app: string, scope: string): string {
    if (!APP_ID_PATTERN.test(app) || !SCOPE_PATTERN.test(scope)) {
      throw new Error(`no memory store ${app}/${scope}`);
    }
    return join(this.rootsDir, app, scope);
  }

  /** The memory root of one session: the project's store, read-write,
   *  or the user-wide store the person gave the app, read-only; none
   *  when memory is off, the agent does not name `memory`, or neither
   *  applies. */
  async rootFor(
    app: string,
    agent: AgentDefinition,
    project: string | null,
  ): Promise<SessionRoot | null> {
    if (!this.settings.enabled || !(agent.roots ?? []).includes('memory')) return null;
    if (project) {
      const path = this.storePath(app, `project-${project}`);
      await mkdir(path, { recursive: true });
      return { handle: 'memory', path, mode: 'read-write', kind: 'memory' };
    }
    if (this.settings.userWide.includes(app)) {
      const path = this.storePath(app, 'user');
      await mkdir(path, { recursive: true });
      return { handle: 'memory', path, mode: 'read', kind: 'memory' };
    }
    return null;
  }

  /** The index of one store, or null when none is written yet. */
  async index(path: string): Promise<string | null> {
    try {
      return await readFile(join(path, 'index.md'), 'utf8');
    } catch {
      return null;
    }
  }

  /** Whether a path lies inside any memory store. */
  private isMemoryPath(path: string): boolean {
    return isInside(path, this.rootsDir);
  }

  /** The store a path lies in: `{ app, scope, path }`, or null. */
  private storeOf(path: string): { app: string; scope: string; path: string } | null {
    if (!this.isMemoryPath(path)) return null;
    const parts = relative(this.rootsDir, path).split(sep);
    if (parts.length < 2) return null;
    const [app, scope] = parts as [string, string];
    return { app, scope, path: join(this.rootsDir, app, scope) };
  }

  /** Keeps the current version of a file about to change, and says which
   *  store it is in. Nothing happens for a path outside every store. */
  async keepPrevious(target: string): Promise<void> {
    const store = this.storeOf(target);
    if (!store) return;
    const exists = await stat(target)
      .then((s) => s.isFile())
      .catch(() => false);
    if (!exists) return;
    const kept = join(store.path, PREVIOUS, relative(store.path, target));
    await mkdir(dirname(kept), { recursive: true });
    await copyFile(target, kept);
  }

  /** Announces a change under a store, by whoever made it. */
  changed(target: string): void {
    const store = this.storeOf(target);
    if (!store) return;
    this.options.emit({ type: 'root.changed', app: store.app, path: target });
  }

  /** Every store on disk, with its files. */
  async stores(): Promise<MemoryStore[]> {
    const out: MemoryStore[] = [];
    let apps: string[];
    try {
      apps = (await readdir(this.rootsDir, { withFileTypes: true }))
        .filter((d) => d.isDirectory())
        .map((d) => d.name);
    } catch {
      return out;
    }
    for (const app of apps.sort()) {
      const scopes = (await readdir(join(this.rootsDir, app), { withFileTypes: true }))
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort();
      for (const scope of scopes) {
        const path = join(this.rootsDir, app, scope);
        out.push({
          app,
          scope,
          project: scope.startsWith('project-') ? scope.slice('project-'.length) : null,
          path,
          files: await this.files(path),
        });
      }
    }
    return out;
  }

  private async files(root: string, dir = root): Promise<MemoryFile[]> {
    const out: MemoryFile[] = [];
    const entries = (await readdir(dir, { withFileTypes: true })).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const entry of entries) {
      if (dir === root && entry.name === PREVIOUS) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        out.push(...(await this.files(root, full)));
        continue;
      }
      if (!entry.isFile()) continue;
      const info = await stat(full);
      const name = relative(root, full).split(sep).join('/');
      const previous = await stat(join(root, PREVIOUS, name))
        .then((s) => s.isFile())
        .catch(() => false);
      out.push({ name, bytes: info.size, updatedAt: info.mtime.toISOString(), previous });
    }
    return out;
  }

  private async checkedStore(app: string, scope: string): Promise<string> {
    const path = this.storePath(app, scope);
    const exists = await stat(path)
      .then((s) => s.isDirectory())
      .catch(() => false);
    if (!exists) throw new Error(`no memory store ${app}/${scope}`);
    return path;
  }

  async read(app: string, scope: string, name: string): Promise<string> {
    const root = await this.checkedStore(app, scope);
    return readFile(join(root, checkName(name)), 'utf8');
  }

  /** The person's own write: the previous version is kept like any other. */
  async write(app: string, scope: string, name: string, text: string): Promise<void> {
    const root = await this.checkedStore(app, scope);
    const target = join(root, checkName(name));
    await this.keepPrevious(target);
    await mkdir(dirname(target), { recursive: true });
    await atomicWrite(target, text);
    this.changed(target);
  }

  async delete(app: string, scope: string, name: string): Promise<void> {
    const root = await this.checkedStore(app, scope);
    const target = join(root, checkName(name));
    await this.keepPrevious(target);
    await rm(target, { force: true });
    this.changed(target);
  }

  /** Puts the previous version back; the version it replaces is kept. */
  async undo(app: string, scope: string, name: string): Promise<void> {
    const root = await this.checkedStore(app, scope);
    const clean = checkName(name);
    const kept = join(root, PREVIOUS, clean);
    const previous = await readFile(kept).catch(() => null);
    if (previous === null) throw new Error(`no previous version of ${clean}`);
    const target = join(root, clean);
    await this.keepPrevious(target);
    await mkdir(dirname(target), { recursive: true });
    await atomicWrite(target, previous);
    this.changed(target);
  }
}
