/**
 * The installed-app catalogue: every folder under `<data>/apps`, the
 * developer's dev-links, their parsed manifests, the consent facts the
 * person accepted, and their state. A folder that appears is `found` and
 * needs the enable card; a changed manifest whose facts are a strict
 * subset applies at once, and an addition parks the app in `needs-review`
 * with its host stopped. The folder name is the manifest id. A change to
 * an app's code or manifest is an update: the host stops, the app's
 * running turns end, and the revision moves; a change to its prompt or
 * skill files only moves the revision. Three crashes in five minutes
 * quarantine an app; a dev-link is exempt.
 */
import { existsSync, watch } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, relative, resolve } from 'node:path';
import {
  MANIFEST_API,
  consentFacts,
  manifestKind,
  packageProblems,
  parseManifest,
  type AgentDefinition,
  type AppLeftover,
  type AppRecord,
  type AppState,
  type Enforcement,
  type Grant,
  type Manifest,
  type PackageFiles,
  type PlatformEvent,
  type PrincipalRef,
} from '@hearthscale/contract';
import type { GrantStore } from '../authority/grants.ts';
import type { LevelStore } from '../authority/levels.ts';
import type { AuthorityLog } from '../authority/log.ts';
import type { LocalLog } from '../boot/log.ts';
import type { KeychainStore } from '../boot/secrets.ts';
import { isInside } from '../tools/paths.ts';
import { atomicWrite } from '../tools/write.ts';

/** `<data>/apps.json`: the consent state per app, and the dev-links. */
type PersistedState = Record<
  string,
  {
    enabled: boolean;
    facts: string[];
    dev?: { path: string; changes: number };
    /** For a headless app, the apps the person detached it from. */
    detachedFrom?: string[];
  }
>;

/** Three crashes inside this window quarantine an app. */
const CRASH_WINDOW_MS = 5 * 60_000;
const CRASH_LIMIT = 3;

/** The files whose change is an update, against the ones whose change
 *  only moves the revision. The code a manifest names beside them, its
 *  packaged view surfaces and bundled MCP servers, counts as code too. */
const CODE_FILES = ['app.json', 'backend.js', 'ui.js', 'ui.css'];
const CODE_FOLDERS = ['views', 'assets'];
const TEXT_FOLDERS = ['prompt', 'skills'];

/** The top-level files and folders of the code a manifest names: the
 *  documents of its packaged view surfaces and the entries of its bundled
 *  MCP servers. */
function namedCode(manifest: Manifest | undefined): string[] {
  const entries = [
    ...(manifest?.surfaces ?? []).flatMap((s) =>
      s.kind === 'view' && !s.entry.startsWith('ui://') ? [s.entry] : [],
    ),
    ...(manifest?.mcp ?? []).flatMap((server) => ('entry' in server ? [server.entry] : [])),
  ];
  return [...new Set(entries.map((entry) => entry.split('/')[0]!))].sort();
}

interface Held {
  dir: string;
  manifest: Manifest;
  facts: string[] | null;
  enabled: boolean;
  /** The facts an update added that the person has not accepted. */
  review: string[] | null;
  error: string | null;
  quarantined: string | null;
  dev: { path: string; changes: number } | null;
  crashes: number[];
  /** What the folder held at the last scan, to tell an update from a
   *  prompt edit. */
  signature: { code: string; text: string } | null;
}

/** What changed under an app's folder. */
type AppChange = 'update' | 'prompt' | 'review' | 'disabled' | 'removed';

interface CatalogueOptions {
  appsDir: string;
  appDataDir: string;
  stateFile: string;
  /** Whether dev-links are admitted: the daemon's `--dev` switch. */
  dev: boolean;
  log: LocalLog;
  authority: AuthorityLog;
  grants: GrantStore;
  levels: LevelStore;
  /** The apps' keychain, whose accounts are `app:<id>/secret/<name>`
   *  and `app:<id>/login/<issuer>`. */
  secrets: KeychainStore;
  emit(event: PlatformEvent): void;
  /** What the process environment enforces, for availability. */
  enforces(): Enforcement;
  /** Runs after an app is enabled: the workspace root it names is made. */
  onEnabled(id: string): Promise<unknown>;
  /** Runs after a change that stops the app's host or ends its turns. */
  onChanged(id: string, change: AppChange): Promise<unknown>;
  /** Drops every asset reference an app held, when its leftovers go. */
  releaseAssets(id: string): Promise<unknown>;
}

export class AppCatalogue {
  private readonly held = new Map<string, Held>();
  private state: PersistedState = {};
  private readonly watchers = new Map<string, () => void>();

  constructor(private readonly options: CatalogueOptions) {}

  async init(): Promise<void> {
    await mkdir(this.options.appsDir, { recursive: true });
    await mkdir(this.options.appDataDir, { recursive: true });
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
    // A dev-link outlives a restart while the daemon still admits them;
    // without the switch its record waits, unlisted, for the next `--dev`.
    if (this.options.dev) {
      for (const [id, entry] of Object.entries(this.state)) {
        if (!entry.dev || this.held.has(id)) continue;
        await this.scanOne(id, entry.dev.path, entry.dev);
      }
    }
    this.watch(this.options.appsDir, null);
    for (const [id, held] of this.held) if (held.dev) this.watch(held.dir, id);
  }

  records(): AppRecord[] {
    return [...this.held.keys()].sort().map((id) => this.record(id)!);
  }

  record(id: string): AppRecord | null {
    const held = this.held.get(id);
    if (!held) return null;
    const unavailable = this.unavailableReason(held.manifest);
    return {
      id,
      manifest: held.manifest,
      facts: held.facts,
      ...(held.review && { review: held.review }),
      state: stateOf(held),
      available: held.error === null && unavailable === null,
      ...(held.error && { reason: held.error }),
      ...(held.quarantined && { reason: held.quarantined }),
      ...(!held.error && !held.quarantined && unavailable && { reason: unavailable }),
      revision: revisionOf(held),
      dev: held.dev !== null,
      ...(held.dev && { devPath: held.dev.path }),
      attachedTo: headless(held.manifest)
        ? [...this.held]
            .filter(
              ([app, h]) => app !== id && h.enabled && h.manifest.agent && this.attached(id, app),
            )
            .map(([app]) => app)
        : [],
    };
  }

  /** Whether a headless app is attached to an app: every headless app
   *  is, to every app with an agent, until the person detaches it. */
  attached(offerer: string, app: string): boolean {
    return !(this.state[offerer]?.detachedFrom ?? []).includes(app);
  }

  /** Attaches a headless app to an app with an agent, or detaches it. */
  async setAttached(
    plugin: string,
    app: string,
    attached: boolean,
    by: PrincipalRef,
  ): Promise<AppRecord> {
    const held = this.held.get(plugin);
    if (!held || !headless(held.manifest)) throw new Error(`no headless app "${plugin}"`);
    if (!this.held.get(app)?.manifest.agent) throw new Error(`no app with an agent "${app}"`);
    const entry = this.state[plugin];
    if (!entry) throw new Error(`${held.manifest.name} is not enabled`);
    const rest = (entry.detachedFrom ?? []).filter((a) => a !== app);
    entry.detachedFrom = attached ? rest : [...rest, app];
    await this.persist();
    await this.options.authority.append(by, {
      type: attached ? 'plugin.attached' : 'plugin.detached',
      plugin,
      app,
    });
    this.emitChanged(plugin);
    this.emitChanged(app);
    return this.record(plugin)!;
  }

  /** Why this machine cannot run an app as its manifest needs, or null. */
  private unavailableReason(manifest: Manifest): string | null {
    const environment = manifest.environment;
    if (!environment) return null;
    if (environment.kind !== 'process') return `the ${environment.kind} environment is not built`;
    const enforces = this.options.enforces();
    if (!enforces.files || !enforces.children) {
      return `its backend cannot be held on this machine: ${enforces.reason ?? 'the environment is not enforced'}`;
    }
    if ((environment.network?.length ?? 0) > 0 && !enforces.network) {
      return `it needs the network, which is not enforced on this machine: ${enforces.reason ?? 'no fence'}`;
    }
    return null;
  }

  /** The folder an app's files are read from. */
  dir(id: string): string | null {
    return this.held.get(id)?.dir ?? null;
  }

  manifest(id: string): Manifest | null {
    return this.held.get(id)?.manifest ?? null;
  }

  /** Whether an app may run: enabled, reviewed, not quarantined and
   *  available on this machine. The reason in words otherwise. */
  runnable(id: string): string | null {
    const held = this.held.get(id);
    if (!held) return `no app "${id}"`;
    const record = this.record(id)!;
    if (record.state !== 'enabled') return `${held.manifest.name} is ${STATE_WORDS[record.state]}`;
    if (!record.available) return `${held.manifest.name} is unavailable: ${record.reason}`;
    return null;
  }

  /** The agent block a session runs under, the default or the one
   *  `agents` names, or the reason the app runs none. */
  agentOf(
    id: string,
    name = 'agent',
  ): { agent: AgentDefinition; version: string; revision: string } | string {
    const held = this.held.get(id);
    if (!held) return `no app "${id}"`;
    const refused = this.runnable(id);
    if (refused) return refused;
    const agent = name === 'agent' ? held.manifest.agent : held.manifest.agents?.[name];
    if (!agent) {
      return name === 'agent'
        ? `${held.manifest.name} declares no agent`
        : `${held.manifest.name} declares no agent named "${name}"`;
    }
    return { agent, version: held.manifest.version, revision: revisionOf(held) };
  }

  /** The name an agent shows: its own, else the app's; the id of an app
   *  that is gone. */
  agentName(id: string, key: string): string {
    const manifest = this.held.get(id)?.manifest;
    if (!manifest) return id;
    const agent = key === 'agent' ? manifest.agent : manifest.agents?.[key];
    return agent?.name ?? manifest.name;
  }

  /** Whether an id is a dev-link. */
  isDev(id: string): boolean {
    return (this.held.get(id)?.dev ?? null) !== null;
  }

  /** An install put a folder in place: it is read at once, and enabled
   *  when the store showed every fact before the press and nothing on it
   *  needs a review. An install accepted from a suggestion showed no
   *  facts, so it stays found until its enable card is answered. */
  async adopt(id: string, by: PrincipalRef, enable: boolean): Promise<void> {
    await this.scanOne(id, join(this.options.appsDir, id), null);
    const held = this.held.get(id);
    if (enable && held && !held.error && !held.review && !held.enabled) {
      await this.enable(id, by);
      return;
    }
    this.emitChanged(id);
  }

  /** Enabling accepts the consent facts as the card showed them; accepting
   *  a review is the same act over the additions. A quarantined app's
   *  enable clears the quarantine. `uses: sessions.create` mints the one
   *  grant on every app. */
  async enable(id: string, by: PrincipalRef): Promise<AppRecord> {
    const held = this.held.get(id);
    if (!held) throw new Error(`no app "${id}"`);
    if (held.error) throw new Error(held.error);
    const facts = await consentFacts(held.manifest, await folderFiles(held.dir));
    held.enabled = true;
    held.facts = facts;
    held.review = null;
    held.quarantined = null;
    held.crashes = [];
    // An enabled headless app is attached to every app with an agent, and
    // an enabled app with an agent to every headless app.
    const { detachedFrom: _dropped, ...kept } = this.state[id] ?? {};
    this.state[id] = { ...kept, enabled: true, facts };
    if (held.manifest.agent) {
      for (const entry of Object.values(this.state)) {
        if (entry.detachedFrom) entry.detachedFrom = entry.detachedFrom.filter((a) => a !== id);
      }
    }
    await this.persist();
    await this.options.authority.append(by, { type: 'app.enabled', app: id });
    await this.grantUses(id, held.manifest, by);
    await this.options.onEnabled(id);
    await this.options.log.write(`app:${id}`, 'info', 'enabled');
    this.emitChanged(id);
    return this.record(id)!;
  }

  /** The grants an app's `uses` stands for, minted when it is switched
   *  on: the person accepted them with its consent facts. */
  private async grantUses(id: string, manifest: Manifest, by: PrincipalRef): Promise<void> {
    if (!manifest.uses?.includes('sessions.create')) return;
    const grant: Grant = {
      principal: { kind: 'app', id },
      right: 'sessions.create',
      subject: '*',
      label: `${manifest.name} may start conversations in your other apps`,
      createdAt: new Date().toISOString(),
    };
    if (await this.options.grants.add(grant)) {
      await this.options.authority.append(by, { type: 'grant.added', grant });
      this.options.emit({ type: 'grant.changed' });
    }
  }

  /** Switches an app off; its facts and grants stay. */
  async disable(id: string, by: PrincipalRef): Promise<AppRecord> {
    const held = this.held.get(id);
    if (!held) throw new Error(`no app "${id}"`);
    held.enabled = false;
    this.state[id] = { ...this.state[id], enabled: false, facts: held.facts ?? [] };
    await this.persist();
    await this.options.authority.append(by, { type: 'app.disabled', app: id });
    await this.options.onChanged(id, 'disabled');
    this.emitChanged(id);
    return this.record(id)!;
  }

  /** Drops every grant of an app while it stays enabled. */
  async revoke(id: string, by: PrincipalRef): Promise<void> {
    if (!this.held.has(id)) throw new Error(`no app "${id}"`);
    await this.dropGrants(id, by);
    await this.options.authority.append(by, { type: 'app.revoked', app: id });
  }

  private async dropGrants(id: string, by: PrincipalRef): Promise<void> {
    let dropped = 0;
    for (const grant of this.options.grants.list()) {
      if (grant.principal.kind !== 'app' || grant.principal.id !== id) continue;
      const removed = await this.options.grants.revoke(grant);
      if (removed) {
        dropped += 1;
        await this.options.authority.append(by, { type: 'grant.revoked', grant: removed });
      }
    }
    if (dropped > 0) this.options.emit({ type: 'grant.changed' });
  }

  /** Removes an installed app's folder: the host stops first, the folder
   *  moves aside and goes, the grants go, and what the app left behind is
   *  a leftover the person removes. A dev-link is unlinked instead. */
  async remove(id: string, by: PrincipalRef): Promise<void> {
    const held = this.held.get(id);
    if (!held) throw new Error(`no app "${id}"`);
    await this.options.onChanged(id, 'removed');
    this.watchers.get(id)?.();
    this.watchers.delete(id);
    // Only a folder the catalogue installed is deleted; a dev-link's
    // folder is the developer's own.
    if (!held.dev && isInside(held.dir, this.options.appsDir)) {
      const doomed = `${held.dir}.deleting`;
      await rename(held.dir, doomed);
      await rm(doomed, { recursive: true, force: true });
    }
    this.held.delete(id);
    await this.dropGrants(id, by);
    delete this.state[id]?.dev;
    await this.persist();
    await this.options.authority.append(by, { type: 'app.removed', app: id });
    this.emitGone(id, 'removed');
  }

  /** Ids the machine still holds state for with no folder to run. */
  async leftovers(): Promise<AppLeftover[]> {
    const ids = new Set<string>(Object.keys(this.state));
    const folders = await readdir(this.options.appDataDir, { withFileTypes: true }).catch(() => []);
    for (const folder of folders) if (folder.isDirectory()) ids.add(folder.name);
    for (const g of this.options.grants.list())
      if (g.principal.kind === 'app') ids.add(g.principal.id);
    for (const id of Object.keys(this.options.levels.get().apps)) ids.add(id);
    const secrets = this.options.secrets.accounts('app:');
    for (const account of secrets) ids.add(account.slice('app:'.length, account.indexOf('/')));
    for (const id of this.held.keys()) ids.delete(id);
    const out: AppLeftover[] = [];
    for (const id of [...ids].sort()) {
      out.push({
        id,
        consent: this.state[id] !== undefined,
        appData: folders.some((f) => f.isDirectory() && f.name === id),
        grants: this.options.grants
          .list()
          .filter((g) => g.principal.kind === 'app' && g.principal.id === id).length,
        level: this.options.levels.get().apps[id] !== undefined,
        secrets: secrets.filter((account) => account.startsWith(`app:${id}/`)).length,
      });
    }
    return out;
  }

  /** Drops everything one absent app left, on request only. */
  async removeLeftover(id: string, by: PrincipalRef): Promise<void> {
    if (this.held.has(id)) throw new Error(`${id} is installed; remove the app first`);
    await this.dropGrants(id, by);
    if (this.options.levels.get().apps[id] !== undefined) await this.options.levels.set(id, null);
    delete this.state[id];
    await this.persist();
    await rm(join(this.options.appDataDir, id), { recursive: true, force: true });
    for (const account of this.options.secrets.accounts(`app:${id}/`)) {
      this.options.secrets.delete(account);
    }
    await this.options.releaseAssets(id);
    await this.options.authority.append(by, { type: 'app.removed', app: id });
    this.emitGone(id, 'removed');
  }

  /** Why a folder cannot be dev-linked, or null when it can; checked
   *  before the person is asked, so no card asks about a folder that
   *  cannot link. */
  async devRefusal(rawPath: string): Promise<string | null> {
    if (!this.options.dev) return 'the daemon was not started with --dev';
    try {
      const dir = resolve(rawPath);
      const manifest = await readManifest(dir);
      const existing = this.held.get(manifest.id);
      if (existing && !existing.dev) {
        return `"${manifest.id}" is an installed app; a dev-link cannot take its id`;
      }
      const problems = packageProblems(manifest, await folderFiles(dir));
      return problems.length > 0 ? problems.join('; ') : null;
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }

  /** Links a folder outside the apps folder as an app, enabled at once
   *  with its facts accepted; the card that let it in was answered before
   *  this is called. An installed app's id is never taken. */
  async devLink(rawPath: string, by: PrincipalRef): Promise<AppRecord> {
    const refusal = await this.devRefusal(rawPath);
    if (refusal) throw new Error(refusal);
    const dir = resolve(rawPath);
    const manifest = await readManifest(dir);
    const existing = this.held.get(manifest.id);
    const previous = this.state[manifest.id]?.dev;
    const dev = {
      path: dir,
      changes: previous && previous.path === dir ? previous.changes : 0,
    };
    if (existing) await this.options.onChanged(manifest.id, 'update');
    await this.scanOne(manifest.id, dir, dev);
    const held = this.held.get(manifest.id)!;
    if (held.error) throw new Error(held.error);
    held.enabled = true;
    held.facts = await consentFacts(manifest, await folderFiles(dir));
    held.review = null;
    this.state[manifest.id] = { enabled: true, facts: held.facts, dev };
    await this.persist();
    await this.options.authority.append(by, {
      type: 'app.dev-linked',
      app: manifest.id,
      path: dir,
    });
    await this.grantUses(manifest.id, manifest, by);
    await this.options.onEnabled(manifest.id);
    if (!this.watchers.has(manifest.id)) this.watch(dir, manifest.id);
    this.emitChanged(manifest.id);
    return this.record(manifest.id)!;
  }

  /** Whether a dev-link at this path was approved before. */
  devLinked(path: string): boolean {
    const dir = resolve(path);
    return Object.values(this.state).some((entry) => entry.dev?.path === dir);
  }

  /** A host crash. Three inside the window quarantine the app, unless it
   *  is a dev-link. */
  async crashed(id: string): Promise<void> {
    const held = this.held.get(id);
    if (!held) return;
    const now = Date.now();
    held.crashes = [...held.crashes.filter((t) => now - t < CRASH_WINDOW_MS), now];
    if (held.crashes.length >= CRASH_LIMIT && !held.dev) {
      held.quarantined = `quarantined after ${CRASH_LIMIT} crashes in five minutes`;
      await this.options.log.write(`app:${id}`, 'error', held.quarantined);
      this.emitChanged(id);
    }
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

  /** An app the catalogue holds no more, with why. */
  private emitGone(id: string, reason: string): void {
    this.options.emit({ type: 'app.changed', id, state: 'error', available: false, reason });
  }

  private async persist(): Promise<void> {
    await atomicWrite(this.options.stateFile, `${JSON.stringify(this.state, null, 2)}\n`);
  }

  private async scanAll(): Promise<void> {
    const folders = (await readdir(this.options.appsDir, { withFileTypes: true }))
      .filter((f) => f.isDirectory() && !f.name.endsWith('.deleting'))
      .map((f) => f.name);
    for (const folder of folders)
      await this.scanOne(folder, join(this.options.appsDir, folder), null);
  }

  /** Reads one folder into the catalogue. A held app whose code changed
   *  is an update; one whose facts grew parks for review. */
  private async scanOne(
    id: string,
    dir: string,
    dev: { path: string; changes: number } | null,
  ): Promise<void> {
    const previous = this.held.get(id);
    try {
      const manifest = await readManifest(dir);
      if (manifest.id !== id) {
        throw new Error(`folder "${id}" does not match the manifest id "${manifest.id}"`);
      }
      const problems = packageProblems(manifest, await folderFiles(dir));
      if (problems.length > 0) throw new Error(problems.join('; '));
      const persisted = this.state[id];
      const signature = await folderSignatures(dir, namedCode(manifest));
      const held: Held = {
        dir,
        manifest,
        facts: persisted?.facts ?? null,
        enabled: persisted?.enabled ?? false,
        review: null,
        error: null,
        quarantined: previous?.quarantined ?? null,
        dev,
        crashes: previous?.crashes ?? [],
        signature,
      };
      let change: AppChange | null = null;
      if (previous?.signature && signature) {
        if (previous.signature.code !== signature.code) change = 'update';
        else if (previous.signature.text !== signature.text) change = 'prompt';
      }
      if (held.enabled && held.facts) {
        const now = await consentFacts(manifest, await folderFiles(dir));
        const accepted = new Set(held.facts);
        const additions = now.filter((f) => !accepted.has(f));
        if (additions.length > 0) {
          held.review = additions;
          change = 'review';
        } else if (now.length !== held.facts.length) {
          held.facts = now;
          this.state[id] = { ...this.state[id], enabled: true, facts: now };
          await this.persist();
        }
      }
      if (change && dev) {
        dev.changes += 1;
        this.state[id] = { ...this.state[id]!, dev };
        await this.persist();
      }
      this.held.set(id, held);
      if (change && change !== 'prompt') await this.options.onChanged(id, change);
      if (change)
        await this.options.log.write(
          `app:${id}`,
          'info',
          `${change} to revision ${revisionOf(held)}`,
        );
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      this.held.set(id, {
        dir,
        manifest: previous?.manifest ?? placeholder(id),
        facts: previous?.facts ?? null,
        enabled: false,
        review: null,
        error,
        quarantined: null,
        dev,
        crashes: [],
        signature: null,
      });
      if (previous && !previous.error) await this.options.onChanged(id, 'update');
      await this.options.log.write(`app:${id}`, 'error', error);
    }
  }

  /** One recursive watch on a folder; an app is parsed only when its
   *  size and newest mtime hold still across two 300 ms windows. The apps
   *  folder is watched as a whole, a dev-link's folder on its own. */
  private watch(dir: string, devId: string | null): void {
    const pending = new Map<string, NodeJS.Timeout>();
    let closed = false;
    const live = () => !closed;
    let watcher;
    try {
      watcher = watch(dir, { recursive: true }, (_event, name) => {
        const folder = devId ?? (name ? String(name).split(/[\\/]/)[0] : '');
        if (!folder || folder.endsWith('.deleting')) return;
        clearTimeout(pending.get(folder));
        pending.set(
          folder,
          setTimeout(
            () => void this.settle(folder, devId ? dir : join(dir, folder), pending, live),
            300,
          ),
        );
      });
    } catch {
      return;
    }
    watcher.unref?.();
    // A closed watcher's settles still in flight change nothing: the app
    // they would scan again was removed.
    if (devId) {
      this.watchers.set(devId, () => {
        closed = true;
        watcher.close();
        for (const timer of pending.values()) clearTimeout(timer);
        pending.clear();
      });
    }
  }

  private async settle(
    id: string,
    dir: string,
    pending: Map<string, NodeJS.Timeout>,
    live: () => boolean,
  ): Promise<void> {
    const named = namedCode(this.held.get(id)?.manifest);
    const before = await folderSignatures(dir, named);
    setTimeout(() => {
      void (async () => {
        if (!live()) return;
        const now = await folderSignatures(dir, named);
        if (!live()) return;
        if (before?.code !== now?.code || before?.text !== now?.text) {
          clearTimeout(pending.get(id));
          pending.set(
            id,
            setTimeout(() => void this.settle(id, dir, pending, live), 300),
          );
          return;
        }
        pending.delete(id);
        const held = this.held.get(id);
        if (now === null) {
          if (held) {
            await this.options.onChanged(id, 'removed');
            this.held.delete(id);
            this.emitGone(id, 'the folder is gone');
          }
          return;
        }
        if (
          held?.signature &&
          held.signature.code === now.code &&
          held.signature.text === now.text
        ) {
          return;
        }
        await this.scanOne(id, dir, held?.dev ?? null);
        this.emitChanged(id);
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
  if (held.quarantined) return 'quarantined';
  if (held.review) return 'needs-review';
  if (held.enabled) return 'enabled';
  return held.facts ? 'disabled' : 'found';
}

/** The revision a session pins: the version, plus the count of changes
 *  a dev-link went through. */
function revisionOf(held: Held): string {
  return held.dev ? `${held.manifest.version}+${held.dev.changes}` : held.manifest.version;
}

/** Whether a package is a headless app, whose offers reach only the apps
 *  it is attached to. */
function headless(manifest: Manifest): boolean {
  return manifestKind(manifest) === 'headless';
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

/** The parsed manifest of a folder; an api other than this daemon's is
 *  refused with the direction of the mismatch. */
async function readManifest(dir: string): Promise<Manifest> {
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
  return parseManifest(raw);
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

/** Two signatures of a folder, over its code files with the files and
 *  folders `named` beside them, and over its text files, each the sizes
 *  and mtimes of what it holds; null when the folder is gone. */
async function folderSignatures(
  dir: string,
  named: string[],
): Promise<{ code: string; text: string } | null> {
  const code = createHash('sha256');
  const text = createHash('sha256');
  const add = async (hash: ReturnType<typeof createHash>, at: string): Promise<void> => {
    let entries;
    try {
      entries = await readdir(at, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const path = join(at, entry.name);
      if (entry.isDirectory()) {
        await add(hash, path);
        continue;
      }
      const info = await stat(path).catch(() => null);
      if (info) hash.update(`${relative(dir, path)}:${info.size}:${info.mtimeMs}\n`);
    }
  };
  try {
    await stat(dir);
  } catch {
    return null;
  }
  for (const name of CODE_FILES) {
    const info = await stat(join(dir, name)).catch(() => null);
    if (info) code.update(`${name}:${info.size}:${info.mtimeMs}\n`);
  }
  for (const folder of CODE_FOLDERS) await add(code, join(dir, folder));
  for (const name of named) {
    const info = await stat(join(dir, name)).catch(() => null);
    if (info?.isDirectory()) await add(code, join(dir, name));
    else if (info) code.update(`${name}:${info.size}:${info.mtimeMs}\n`);
  }
  for (const folder of TEXT_FOLDERS) await add(text, join(dir, folder));
  return { code: code.digest('hex'), text: text.digest('hex') };
}
