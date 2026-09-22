/**
 * The app supervisor: finds app folders, holds the catalog, forks one host
 * per running app behind the Node permission fence, believes each manifest's
 * consented facts, and answers the runtime capabilities an app's `ctx`
 * reaches over the fork channel.
 *
 * A folder that appears is found, not installed: it needs an enable card.
 * A changed manifest is a changed consent: additions to the consented
 * facts park the app in `needs-review` until the user accepts the diff.
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { fork, type ChildProcess } from 'node:child_process';
import { existsSync, watch } from 'node:fs';
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import {
  consentedFacts,
  parseAppManifest,
  type AppCatalogEntry,
  type AppInference,
  type AppInferenceSlot,
  type AppInferenceState,
  type AppManifest,
  type ImageGenerationRequest,
  type InferenceTask,
  type InstallPlan,
  type PlatformEvent,
  type Principal,
  type SessionEntry,
  type UserOrigin,
} from '@hearthscale/contract';
import {
  bashTool,
  composePrompt,
  executeShell,
  fileTools,
  imageTool,
  isInside,
  loadSkills,
  resolveIndex,
  SessionLogStore,
  type AgentInstance,
  type PromptLayer,
  type ResolvedCard,
  type ReaderResolver,
  type SkillCollision,
  type SkillIndexEntry,
  type SkillListing,
  type Tool,
  type ToolRun,
} from '@hearthscale/agent';
import type { AuthorityLog } from './authority.ts';
import type { ConnectorSupervisor, LiveTool } from './connectors.ts';
import type { ConsentBroker } from './consent.ts';
import type { CoreSandbox } from './sandbox.ts';
import type { ScheduleDraft, SchedulePatch, Scheduler } from './scheduler.ts';
import type { GrantStore } from './grants.ts';
import type { LevelStore } from './levels.ts';
import type { ProjectStore } from './projects.ts';
import type { ProviderRegistry } from './inference.ts';
import { LocalLog } from './logs.ts';
import { isInsideAny } from './paths.ts';
import { HostRpc, type RpcHandler } from './host-rpc.ts';
import type { SecretStore } from './secrets.ts';

/** One skill as a surface reads it: the handle stays inside the agent,
 *  because it is the model's token for the body. */
function listing({ name, description, source, app }: SkillIndexEntry): SkillListing {
  return { name, description, source, ...(app && { app }) };
}

/** POSIX single-quoting, for an argv joined into a bash command. */
function shellQuote(arg: string): string {
  return `'${arg.replace(/'/g, `'\\''`)}'`;
}

/** Three crashes inside this window quarantine an app. */
const CRASH_WINDOW_MS = 5 * 60_000;
const CRASH_LIMIT = 3;

const ACTIVATE_TIMEOUT_MS = 5_000;
const TOOL_TIMEOUT_MS = 120_000;

/** How far and how wide an agent may spawn. The children share one engine
 *  slot, so they serialise and the person waits through all of them: a
 *  subagent starts none of its own, and four is what one wait holds. */
const SPAWN_FANOUT = 4;
const SPAWN_DEPTH_ERROR = 'sessions.depth';
const SPAWN_FANOUT_ERROR = 'sessions.fanout';

interface AgentSpec {
  layers: {
    name: string;
    volatility: 'static' | 'session' | 'turn';
    dynamic?: boolean;
    text?: string;
  }[];
  skillDirs: string[];
  use: string[];
  add: string[];
}

interface HostHandle {
  child: ChildProcess;
  rpc: HostRpc;
  activated: Promise<void>;
  spec: AgentSpec | null;
  /** Registered app tools: declaration plus parameter schema, bound by
   *  name to a body in the app process. */
  registered: Map<
    string,
    {
      title: string;
      description: string;
      mutating: boolean;
      outbound: boolean;
      parameters: Record<string, unknown>;
      timeoutMs?: number;
    }
  >;
  /** Core-kit tools handed out over root grants, by tool name. */
  coreTools: Map<string, Tool>;
  /** Resolved once when the host starts: `carried` is the app's own
   *  skills merged with the user's, one per name, which every turn of
   *  this app holds; `found` is what the two folders hold between them. */
  index: {
    carried: SkillIndexEntry[];
    found: SkillIndexEntry[];
    collisions: SkillCollision[];
  };
  /** Format ids the app's backend registered a live reader for. */
  readers: Set<string>;
}

interface AppRecord {
  dir: string;
  manifest: AppManifest;
  ui: { entry: string; styles: boolean; hash: string } | null;
  enabled: boolean;
  /** The consented facts the user accepted, verbatim. */
  facts: string[] | null;
  review: string[] | null;
  quarantined: boolean;
  error?: string;
  devLinked: boolean;
  host: HostHandle | null;
  crashes: number[];
  /** The app's own sandbox provider id, registered as diagnostics. */
  sandboxProvider?: string;
  /** What the Server answered when the app's slots were prepared, held
   *  until enabling commits them: a plan per slot, or the refusal of
   *  every model the slot lists. */
  prepared?: Record<string, InstallPlan | string>;
}

interface PersistedState {
  [id: string]: {
    enabled: boolean;
    facts: string[];
    /** The recommended connector ids already attached for this app, so a
     *  detachment the user made is not undone by the next enable. */
    recommended?: string[];
    /** The Server the app's inference slots are installed on — a
     *  provider record id — and the plan it holds for each slot, with the
     *  plan an update is installing for it while the held one serves. */
    inference?: { target: string; slots: Record<string, HeldPlan> };
  };
}

/** The plan a slot holds on its Server, and the one an update is
 *  installing for it while the held one serves. */
interface HeldPlan {
  digest: string;
  next?: string;
}

function planState(plan: InstallPlan): Omit<AppInferenceState, 'task' | 'required'> {
  return {
    state: plan.state,
    ...(plan.reason !== undefined && { reason: plan.reason }),
    model: { id: plan.model.id, name: plan.model.name, quantization: plan.model.quantization },
    runtime: {
      name: plan.runtime.name,
      build: plan.runtime.build,
      engine: plan.runtime.engine,
      repo: plan.runtime.repo,
      install: plan.install,
      select: plan.select,
    },
    cost: plan.cost,
  };
}

function slotState(
  decl: AppInferenceSlot,
  plan: InstallPlan | string | undefined,
  next?: InstallPlan,
): AppInferenceState {
  if (plan === undefined || typeof plan === 'string') {
    return {
      task: decl.task,
      required: decl.required,
      state: 'unplanned',
      ...(plan !== undefined && { reason: plan }),
    };
  }
  return {
    task: decl.task,
    required: decl.required,
    ...planState(plan),
    ...(next && { next: planState(next) }),
  };
}

export interface AppSupervisorOptions {
  appsDir: string;
  appDataDir: string;
  userSkillsDir: string;
  userPromptDir: string;
  stateFile: string;
  hostPath: string;
  api: number;
  dev: boolean;
  grants: GrantStore;
  authority: AuthorityLog;
  broker: ConsentBroker;
  secrets: SecretStore;
  store: SessionLogStore;
  inference: ProviderRegistry;
  log: LocalLog;
  emit: (event: PlatformEvent) => void;
  connectors: ConnectorSupervisor;
  levels: LevelStore;
  sandbox: CoreSandbox;
  scheduler: Scheduler;
  projects: ProjectStore;
  /** Driving one session's turn, which belongs to the server: `post`
   *  writes the message and starts the turn, `wait` answers the reply the
   *  turn ended on. */
  turns: {
    post: (sessionId: string, text: string, origin: UserOrigin) => Promise<void>;
    wait: (sessionId: string) => Promise<{ text: string; stop: string }>;
  };
  /** The shipped folder whose app folders every boot rewrites: their ids
   *  are the ones no uninstaller may take. */
  bundledDir: string;
  /** The deny-read set, which the file kit's `find` never walks into. */
  denyRead: string[];
  /** False once the platform's close has stopped accepting: an app may
   *  not start work of its own while the running turns drain. */
  accepting: () => boolean;
  /** The digest of the archive an app was installed from, when the
   *  catalogue listed it; null for a folder the user placed themselves. */
  artifactDigest: (id: string) => string | null;
}

/** The one id the platform names, and it is a plugin's: `schedules` is
 *  the authoring surface for a timer the core itself owns. It ships in
 *  the bundle, and the first app enabled that recommends it enables it,
 *  with no card of its own, so a data root holding no consent record for
 *  it gets one then and not before. No app id is named anywhere, and no
 *  second plugin id joins this one. */
const ENABLED_ON_RECOMMEND = 'schedules';

export class AppSupervisor {
  private readonly records = new Map<string, AppRecord>();
  private userLayers: PromptLayer[] = [];
  private readonly userSkills = new Map<string, SkillIndexEntry>();
  /** Names claimed twice inside the user's own skills folder. */
  private userSkillCollisions: SkillCollision[] = [];
  /** Skill handles across every app, for the read tool's `file:` tokens. */
  private readonly skillHandles = new Map<string, string>();
  /** Transient handles minted for a reader invocation: the reader's
   *  backend pulls the bytes back through `files.bytes` without ever
   *  touching a path. */
  private readonly readerHandles = new Map<string, string>();
  /** The session of the turn currently driving each app, so an ask raised
   *  as the app activates carries it and renders inline. */
  private readonly activationSession = new Map<string, string>();
  /** The ids the shipped folder holds, read once at start. */
  private readonly bundled = new Set<string>();
  private state: PersistedState = {};

  constructor(private readonly options: AppSupervisorOptions) {}

  async init(): Promise<void> {
    await mkdir(this.options.appsDir, { recursive: true });
    await mkdir(this.options.appDataDir, { recursive: true });
    for (const folder of await readdir(this.options.bundledDir, { withFileTypes: true })) {
      if (folder.isDirectory()) this.bundled.add(folder.name);
    }
    try {
      this.state = JSON.parse(await readFile(this.options.stateFile, 'utf8')) as PersistedState;
    } catch {
      this.state = {};
    }
    await this.loadUserLayers();
    this.userSkillCollisions = await loadSkills(this.options.userSkillsDir, this.userSkills, {
      source: 'user',
    });
    for (const clash of this.userSkillCollisions) await this.logCollision('skills', clash);
    for (const skill of this.userSkills.values()) this.skillHandles.set(skill.handle, skill.path);
    await this.scanAll();
    for (const record of this.records.values()) {
      if (record.enabled) await this.ensureWorkspace(record);
    }
    this.watchAppsDir();
  }

  /** The folder an app with projects works in: `~/Hearthscale/<App name>/`. */
  workspaceRoot(id: string): string | null {
    const record = this.records.get(id);
    if (!record?.manifest.projects) return null;
    return join(homedir(), 'Hearthscale', record.manifest.name);
  }

  private async ensureWorkspace(record: AppRecord): Promise<void> {
    const root = this.workspaceRoot(record.manifest.id);
    if (root) await mkdir(root, { recursive: true });
  }

  private projectOf(sessionId: string) {
    const summary = this.options.store.summary(sessionId);
    return summary?.project ? this.options.projects.get(summary.project) : null;
  }

  /** The folder a session works in: its project's folder inside the app's
   *  workspace, or the workspace itself when the session is loose. Null
   *  when the app has no workspace at all. */
  sessionWorkspace(appId: string, sessionId: string): string | null {
    const workspace = this.workspaceRoot(appId);
    if (!workspace) return null;
    const project = this.projectOf(sessionId);
    return project ? join(workspace, project.name) : workspace;
  }

  /** Where a session's shell runs. A root other than the workspace is
   *  used as given. */
  private sessionCwd(appId: string, root: string, sessionId: string): string {
    const workspace = this.workspaceRoot(appId);
    if (!workspace || resolve(root) !== resolve(workspace)) return root;
    const project = this.projectOf(sessionId);
    return project ? join(workspace, project.name) : workspace;
  }

  /** What a prompt layer learns about the session it renders for. */
  private sessionContext(appId: string, sessionId: string) {
    const project = this.projectOf(sessionId);
    return {
      workspace: this.sessionWorkspace(appId, sessionId),
      project: project ? { name: project.name, instructions: project.instructions } : null,
    };
  }

  private async loadUserLayers(): Promise<void> {
    this.userLayers = [];
    let names: string[] = [];
    try {
      names = (await readdir(this.options.userPromptDir)).filter((n) => n.endsWith('.md'));
    } catch {
      return;
    }
    for (const name of names.sort()) {
      try {
        const text = await readFile(join(this.options.userPromptDir, name), 'utf8');
        this.userLayers.push({ name: `user:${name}`, volatility: 'session', text: text.trim() });
      } catch {
        // An unreadable layer is skipped, not fatal.
      }
    }
  }

  // ---- Catalog ----------------------------------------------------------

  private async scanAll(): Promise<void> {
    let folders: string[] = [];
    try {
      folders = (await readdir(this.options.appsDir, { withFileTypes: true }))
        .filter((f) => f.isDirectory())
        .map((f) => f.name);
    } catch {
      return;
    }
    for (const folder of folders) await this.scanOne(folder);
    for (const id of [...this.records.keys()]) {
      if (!folders.includes(id)) {
        await this.stopHost(id, 'the folder is gone');
        this.records.delete(id);
        this.options.emit({ type: 'app/changed', app: id });
      }
    }
  }

  private async scanOne(folder: string): Promise<void> {
    const dir = join(this.options.appsDir, folder);
    const previous = this.records.get(folder);
    try {
      const manifest = parseAppManifest(
        JSON.parse(stripBom(await readFile(join(dir, 'app.json'), 'utf8'))),
      );
      if (manifest.id !== folder) {
        throw new Error(`folder "${folder}" does not match manifest id "${manifest.id}"`);
      }
      // One integer decides whether this runtime can run the app at all,
      // and the two directions are two different things to do about it.
      if (manifest.api !== this.options.api) {
        throw new Error(
          manifest.api > this.options.api
            ? `api.mismatch: ${manifest.name} needs a newer Hearthscale — update Hearthscale`
            : `api.mismatch: ${manifest.name} was built for an older Hearthscale — update the app`,
        );
      }
      const record: AppRecord = {
        dir,
        manifest,
        ui: await this.detectUi(dir),
        enabled: this.state[folder]?.enabled ?? false,
        facts: this.state[folder]?.facts ?? null,
        review: null,
        quarantined: previous?.quarantined ?? false,
        devLinked: previous?.devLinked ?? false,
        host: previous?.host ?? null,
        crashes: previous?.crashes ?? [],
      };
      // A changed manifest is a changed consent: a strict subset applies
      // at once; any addition parks the app until the user accepts.
      if (record.enabled && record.facts) {
        const now = consentedFacts(manifest);
        const accepted = new Set(record.facts);
        const additions = now.filter((f) => !accepted.has(f));
        if (additions.length > 0) {
          record.review = additions;
          await this.stopHost(folder, 'manifest.changed');
          record.host = null;
        } else if (now.length !== record.facts.length) {
          record.facts = now;
          this.state[folder] = { ...this.state[folder], enabled: true, facts: now };
          await this.persist();
        }
      }
      this.records.set(folder, record);
      // An update that widened nothing keeps running; where its slots
      // changed, the new plans install beside the held ones.
      if (
        previous &&
        record.enabled &&
        !record.review &&
        manifest.inference &&
        JSON.stringify(previous.manifest.inference) !== JSON.stringify(manifest.inference)
      ) {
        record.prepared = undefined;
        await this.approveInference(record).catch(async (e: unknown) => {
          await this.options.log.write(
            `app:${folder}`,
            'warn',
            `the update's models are not installing: ${e instanceof Error ? e.message : String(e)}`,
          );
        });
        await this.persist();
      }
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      if (previous) {
        previous.error = error;
      } else {
        this.records.set(folder, {
          dir,
          manifest: {
            id: folder,
            name: folder,
            version: '0.0.0',
            api: this.options.api,
            disclosures: { network: [], pathsOutsideDataRoot: [] },
          },
          ui: null,
          enabled: false,
          facts: null,
          review: null,
          quarantined: false,
          error,
          devLinked: false,
          host: null,
          crashes: [],
        });
      }
      await this.options.log.write(`app:${folder}`, 'error', error);
    }
  }

  private async detectUi(dir: string): Promise<AppRecord['ui']> {
    const entry = join(dir, 'ui.js');
    if (!existsSync(entry)) return null;
    const bytes = await readFile(entry);
    return {
      entry: 'ui.js',
      styles: existsSync(join(dir, 'ui.css')),
      hash: createHash('sha256').update(bytes).digest('hex'),
    };
  }

  /** One `fs.watch`; a folder is parsed only when its size and newest
   *  mtime hold still across two 300 ms windows, and a failed parse
   *  retries on the next event. */
  private watchAppsDir(): void {
    const pendingFolders = new Map<string, NodeJS.Timeout>();
    let watcher;
    try {
      // Recursive, because the change that matters most — an edited
      // app.json — happens inside a subfolder.
      watcher = watch(this.options.appsDir, { recursive: true }, (_event, name) => {
        if (!name) return;
        const folder = String(name).split(/[\\/]/)[0];
        if (!folder || folder.endsWith('.deleting')) return;
        clearTimeout(pendingFolders.get(folder));
        pendingFolders.set(
          folder,
          setTimeout(() => void this.settleAndScan(folder, pendingFolders), 300),
        );
      });
    } catch {
      return;
    }
    watcher.unref?.();
  }

  private async settleAndScan(
    folder: string,
    pendingFolders: Map<string, NodeJS.Timeout>,
  ): Promise<void> {
    const dir = join(this.options.appsDir, folder);
    const snapshot = await folderSignature(dir);
    setTimeout(() => {
      void (async () => {
        const now = await folderSignature(dir);
        if (snapshot !== now) {
          clearTimeout(pendingFolders.get(folder));
          pendingFolders.set(
            folder,
            setTimeout(() => void this.settleAndScan(folder, pendingFolders), 300),
          );
          return;
        }
        pendingFolders.delete(folder);
        if (now === null) {
          await this.stopHost(folder, 'the folder is gone');
          this.records.delete(folder);
        } else {
          await this.scanOne(folder);
        }
        this.options.emit({ type: 'app/changed', app: folder });
      })();
    }, 300);
  }

  catalog(): AppCatalogEntry[] {
    return [...this.records.values()].map((record) => ({
      manifest: record.manifest,
      state: record.quarantined
        ? 'quarantined'
        : record.review
          ? 'needs-review'
          : record.enabled
            ? 'enabled'
            : 'found',
      ...(record.review && { review: record.review }),
      ui: record.ui,
      ...(record.error && { error: record.error }),
      removable: this.removable(record.manifest.id),
    }));
  }

  /** Whether the uninstaller may take an app's folder: a bundled one comes
   *  straight back at the next boot, and a dev-linked one is not
   *  Hearthscale's to delete. */
  removable(id: string): boolean {
    return !this.bundled.has(id) && this.records.get(id)?.devLinked !== true;
  }

  /** Ids the machine still holds state for with no folder to run. */
  async leftoverIds(): Promise<string[]> {
    const held = new Set<string>(Object.keys(this.state));
    for (const id of await readdir(this.options.appDataDir).catch(() => [])) held.add(id);
    for (const b of this.options.connectors.list().flatMap((c) => c.bindings)) held.add(b.app);
    for (const g of this.options.grants.list()) {
      if (g.principal.kind === 'app') held.add(g.principal.id);
    }
    for (const id of Object.keys(this.options.levels.get().apps)) held.add(id);
    for (const id of this.records.keys()) held.delete(id);
    return [...held].sort();
  }

  /** Drops everything one absent app left: its consent record, its grants,
   *  its attachments, its permission level, its data folder and its
   *  sessions.
   *  Only ever from an explicit request — never on a timer or at boot,
   *  because an app whose folder merely moved must keep its work. */
  async removeLeftover(id: string): Promise<boolean> {
    if (this.records.has(id)) return false;
    const principal: Principal = { kind: 'app', id };
    for (const grant of this.options.grants.list()) {
      if (grant.principal.kind === 'app' && grant.principal.id === id) {
        await this.options.grants.revoke(principal, grant.capability, grant.subject);
      }
    }
    await this.options.connectors.detachApp(id);
    if (this.options.levels.get().apps[id]) await this.options.levels.set(id, null);
    await this.releaseInference(id);
    delete this.state[id];
    await this.persist();
    await rm(join(this.options.appDataDir, id), { recursive: true, force: true });
    await this.options.authority.append('app.removed', id, { app: id });
    this.options.emit({ type: 'app/changed', app: id });
    this.options.emit({ type: 'grant/changed' });
    return true;
  }

  /** Whether the consent record survives for an id. */
  consented(id: string): boolean {
    return this.state[id] !== undefined;
  }

  /** Whether the app-data folder survives for an id. */
  async hasAppData(id: string): Promise<boolean> {
    return stat(join(this.options.appDataDir, id))
      .then(() => true)
      .catch(() => false);
  }

  record(id: string): AppRecord | null {
    return this.records.get(id) ?? null;
  }

  /** Reads a folder an install just put in place, without waiting for the
   *  watch to settle, and enables the app where nothing needs a review: a
   *  first install is `found` and becomes enabled; an update keeps the
   *  consent it had, or parks for the additions. */
  async adopt(id: string): Promise<void> {
    await this.scanOne(id);
    const record = this.records.get(id);
    if (!record) return;
    // An app with inference slots is enabled from its own page, where the
    // plans the Server prepared for them are shown before the approval.
    if (!record.enabled && !record.error && !record.review && !record.manifest.inference) {
      await this.enable(id);
    }
    this.options.emit({ type: 'app/changed', app: id });
  }

  // ---- Inference slots ----------------------------------------------------

  /** The Server an app's slots are installed on: the record the user
   *  chose for the app, else this computer's engine. */
  private inferenceTarget(id: string): string {
    return this.state[id]?.inference?.target ?? this.options.inference.localEngineId();
  }

  private isLocal(target: string): boolean {
    return target === this.options.inference.localEngineId();
  }

  /** The chosen Server's contract plane. On this computer's engine the
   *  call carries the install's own token; on a paired machine it goes
   *  over the granted iroh connection, where the grant is the principal. */
  private async plane(target: string, path: string, init?: RequestInit): Promise<Response> {
    return this.options.inference.provider(target).send(path, init);
  }

  /** The reason a Server answer refused, from its error body. */
  private async planeError(res: Response): Promise<Error> {
    const body = (await res.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    return new Error(body?.error?.message ?? `the Server answered HTTP ${res.status}`);
  }

  /** Every plan the Server holds for this requester, by digest. */
  private async plans(target: string): Promise<Map<string, InstallPlan>> {
    const res = await this.plane(target, '/control/plans');
    if (!res.ok) throw await this.planeError(res);
    const { plans } = (await res.json()) as { plans: InstallPlan[] };
    return new Map(plans.map((plan) => [plan.digest, plan]));
  }

  /** One plan the Server holds for this requester, or none. */
  private async plan(target: string, digest: string): Promise<InstallPlan | undefined> {
    const res = await this.plane(target, `/control/plans/${digest}`);
    if (res.status === 404) return undefined;
    if (!res.ok) throw await this.planeError(res);
    return (await res.json()) as InstallPlan;
  }

  /** Commits a prepared plan on its Server: this computer's own engine
   *  takes the local administrator's approval at once; a paired machine
   *  takes a submission its own window decides. */
  private async commit(target: string, slot: string, digest: string): Promise<void> {
    const res = await this.plane(
      target,
      this.isLocal(target) ? `/local/plans/${digest}/approve` : `/control/plans/${digest}/submit`,
      { method: 'POST' },
    );
    if (!res.ok) {
      throw new Error(`slot "${slot}": ${(await this.planeError(res)).message}`);
    }
  }

  /** Deletes one plan record on a Server; a Server that does not answer
   *  keeps it, logged, as its own user's to remove. */
  private async deletePlan(id: string, target: string, slot: string, digest: string) {
    try {
      const res = await this.plane(target, `/control/plans/${digest}`, { method: 'DELETE' });
      if (!res.ok && res.status !== 404) throw await this.planeError(res);
    } catch (e) {
      await this.options.log.write(
        `app:${id}`,
        'warn',
        `the plan for slot "${slot}" stays on ${target}: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }

  /** Records which plans the app's slots hold on which Server. */
  private async holdInference(
    id: string,
    target: string,
    slots: Record<string, HeldPlan>,
  ): Promise<void> {
    this.state[id] = {
      ...this.state[id],
      enabled: this.state[id]?.enabled ?? false,
      facts: this.state[id]?.facts ?? [],
      inference: { target, slots },
    };
    await this.persist();
  }

  /** The plans the app holds on a Server for the slots its manifest
   *  declares. A held plan for a slot the manifest does not declare is
   *  deleted on the Server and let go. */
  private async declaredHeld(id: string, target: string): Promise<Record<string, HeldPlan>> {
    const record = this.records.get(id)!;
    const held =
      this.state[id]?.inference?.target === target ? { ...this.state[id]!.inference!.slots } : {};
    for (const [slot, plan] of Object.entries(held)) {
      if (record.manifest.inference?.[slot]) continue;
      await this.deletePlan(id, target, slot, plan.digest);
      if (plan.next) await this.deletePlan(id, target, slot, plan.next);
      delete held[slot];
    }
    return held;
  }

  /** Moves the app's slots to another Server. The plans on the Server it
   *  leaves are its records to delete; the new Server prepares afresh,
   *  and an enabled app has its slots set up there at once. */
  async setInferenceTarget(id: string, target: string): Promise<AppInference> {
    const record = this.records.get(id);
    if (!record) throw new Error(`no app "${id}"`);
    this.options.inference.provider(target);
    const previous = this.state[id]?.inference;
    if (previous?.target !== target) {
      if (previous) await this.releaseInference(id);
      record.prepared = undefined;
      await this.holdInference(id, target, {});
      if (record.enabled) await this.repairInference(id);
      this.options.emit({ type: 'app/changed', app: id });
    }
    return this.inferenceStates(id);
  }

  /** Asks the app's Server for one slot's plan: the slot's models are
   *  tried in the app's order, the first the Server can prepare on its
   *  host is the slot's, and the refusals before it are logged for the
   *  app. When every model is refused the answer is the refusals. */
  private async prepareSlot(
    id: string,
    slot: string,
    decl: AppInferenceSlot,
  ): Promise<InstallPlan | string> {
    const target = this.inferenceTarget(id);
    const artifact = this.options.artifactDigest(id);
    const refused: string[] = [];
    for (const model of decl.models) {
      const res = await this.plane(target, '/control/plans/prepare', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          owner: { kind: 'app', app: id, slot, ...(artifact && { artifact }) },
          repo: model.repo,
          file: model.file,
          ...(model.projector && { projector: model.projector }),
          companions: model.companions ?? [],
          ...(model.runtime && { runtime: model.runtime }),
        }),
      });
      if (res.ok) {
        for (const reason of refused) {
          await this.options.log.write(`app:${id}`, 'info', `slot "${slot}" passed over ${reason}`);
        }
        return (await res.json()) as InstallPlan;
      }
      refused.push(`${model.repo}/${model.file}: ${(await this.planeError(res)).message}`);
    }
    return `no model can be installed: ${refused.join('; ')}`;
  }

  /** Asks the app's Server to prepare a plan for each of the app's slots,
   *  owned by the app, and holds them for the enable that commits them. */
  async prepareInference(id: string): Promise<AppInference> {
    const record = this.records.get(id);
    if (!record) throw new Error(`no app "${id}"`);
    const prepared: Record<string, InstallPlan | string> = {};
    for (const [slot, decl] of Object.entries(record.manifest.inference ?? {})) {
      prepared[slot] = await this.prepareSlot(id, slot, decl);
    }
    record.prepared = prepared;
    return this.inferenceStates(id);
  }

  /** Where each slot stands, read from the app's Server: the committed
   *  plan the app holds, else the one prepared for its enable, else none. */
  async inferenceStates(id: string): Promise<AppInference> {
    const record = this.records.get(id);
    if (!record) throw new Error(`no app "${id}"`);
    const target = this.inferenceTarget(id);
    const slots = Object.entries(record.manifest.inference ?? {});
    const local = this.isLocal(target);
    if (slots.length === 0) return { target, local, slots: {} };
    const plans = await this.plans(target);
    return {
      target,
      local,
      slots: Object.fromEntries(
        slots.map(([slot, decl]) => {
          const held = this.state[id]?.inference?.slots[slot];
          const prepared = record.prepared?.[slot];
          const plan = held ? plans.get(held.digest) : prepared;
          return [slot, slotState(decl, plan, held?.next ? plans.get(held.next) : undefined)];
        }),
      ),
    };
  }

  /** Commits the plan each slot holds. A slot with no prepared plan is
   *  prepared first; a plan already under way or ready is left as it is.
   *  A slot that already serves from another plan keeps serving from it
   *  and takes the new one once it is ready. A required slot with no
   *  plan refuses the whole; an optional one stays unplanned. What was
   *  held and every commit that went through stay held, whatever came
   *  after them. */
  private async approveInference(record: AppRecord): Promise<void> {
    const id = record.manifest.id;
    const decls = Object.entries(record.manifest.inference ?? {});
    if (decls.length === 0) return;
    const target = this.inferenceTarget(id);
    if (!record.prepared || decls.some(([slot]) => record.prepared?.[slot] === undefined)) {
      await this.prepareInference(id);
    }
    const held = await this.declaredHeld(id, target);
    try {
      for (const [slot, decl] of decls) {
        const plan = record.prepared![slot]!;
        if (typeof plan === 'string') {
          if (decl.required) throw new Error(`slot "${slot}": ${plan}`);
          continue;
        }
        await this.commit(target, slot, plan.digest);
        const serving = held[slot]?.digest;
        held[slot] =
          serving && serving !== plan.digest
            ? { digest: serving, next: plan.digest }
            : { digest: plan.digest };
      }
    } finally {
      await this.holdInference(id, target, held);
    }
    record.prepared = undefined;
    await this.settleInference(id);
  }

  /** Moves every slot whose update is ready onto its new plan and lets
   *  the plan it served from go; a plan that is not ready leaves the slot
   *  serving as it was. The notice names each runtime the app stopped
   *  using. */
  private async settleInference(id: string): Promise<void> {
    const record = this.records.get(id);
    const held = this.state[id]?.inference;
    if (!record || !held) return;
    const waiting = Object.entries(held.slots).filter(([, plan]) => plan.next);
    if (waiting.length === 0) return;
    const plans = await this.plans(held.target);
    const retired: InstallPlan[] = [];
    let moved = false;
    for (const [slot, plan] of waiting) {
      const next = plans.get(plan.next!);
      if (next?.state !== 'ready') continue;
      const served = plans.get(plan.digest);
      if (served) retired.push(served);
      // The slot moves before the old record goes: the deletion's own frame
      // finds nothing left to settle.
      held.slots[slot] = { digest: plan.next! };
      moved = true;
      await this.deletePlan(id, held.target, slot, plan.digest);
    }
    if (!moved) return;
    await this.persist();
    this.options.emit({ type: 'app/changed', app: id });
    const kept = new Set(
      Object.values(held.slots).map((plan) => plans.get(plan.digest)?.runtime.engine),
    );
    const released = [...new Set(retired.map((plan) => plan.runtime.engine))].filter(
      (engine) => !kept.has(engine),
    );
    if (released.length > 0) {
      this.options.emit({
        type: 'notify',
        title: `${record.manifest.name} updated`,
        body: `It no longer uses ${released.join(', ')}. The Server's Runtime page shows whether anything else does.`,
      });
    }
  }

  /** Reads again every app whose update waits on a plan that moved. */
  async settlePlan(provider: string, digest: string): Promise<void> {
    for (const [id, state] of Object.entries(this.state)) {
      const slots = state.inference?.target === provider ? state.inference.slots : {};
      if (Object.values(slots).some((plan) => plan.next === digest)) {
        await this.settleInference(id).catch(async (e: unknown) => {
          await this.options.log.write(
            `app:${id}`,
            'warn',
            `the update is not settled: ${e instanceof Error ? e.message : String(e)}`,
          );
        });
      }
    }
  }

  /** Puts every slot the manifest declares back on its way: a slot with
   *  no plan on the Server is prepared and committed, a slot whose plan
   *  failed is committed again, and one whose plan was denied or expired
   *  is discarded and prepared afresh. */
  async repairInference(id: string): Promise<AppInference> {
    const record = this.records.get(id);
    if (!record) throw new Error(`no app "${id}"`);
    const target = this.inferenceTarget(id);
    const plans = await this.plans(target);
    const held = await this.declaredHeld(id, target);
    try {
      for (const [slot, decl] of Object.entries(record.manifest.inference ?? {})) {
        const pending = held[slot]?.next ?? held[slot]?.digest;
        const plan = pending ? plans.get(pending) : undefined;
        if (
          plan &&
          plan.state !== 'failed' &&
          plan.state !== 'denied' &&
          plan.state !== 'expired'
        ) {
          continue;
        }
        let digest = pending;
        if (!plan || plan.state === 'denied' || plan.state === 'expired') {
          if (plan) await this.deletePlan(id, target, slot, plan.digest);
          const prepared = await this.prepareSlot(id, slot, decl);
          if (typeof prepared === 'string') {
            if (decl.required) throw new Error(`slot "${slot}": ${prepared}`);
            delete held[slot];
            continue;
          }
          digest = prepared.digest;
          held[slot] = held[slot]?.next ? { digest: held[slot]!.digest, next: digest } : { digest };
        }
        await this.commit(target, slot, digest!);
      }
    } finally {
      await this.holdInference(id, target, held);
    }
    await this.settleInference(id);
    this.options.emit({ type: 'app/changed', app: id });
    return this.inferenceStates(id);
  }

  /** Deletes the app's plan records on its Server and forgets them here.
   *  What they installed stays in that Server's library. A Server that
   *  does not answer keeps its records, which are its own user's to
   *  remove; the app's own state is cleared either way. */
  private async releaseInference(id: string): Promise<void> {
    const held = this.state[id]?.inference;
    if (!held) return;
    for (const [slot, plan] of Object.entries(held.slots)) {
      await this.deletePlan(id, held.target, slot, plan.digest);
      if (plan.next) await this.deletePlan(id, held.target, slot, plan.next);
    }
    delete this.state[id]!.inference;
    await this.persist();
  }

  /** Runs one of the app's own model operations on a slot, through the
   *  Server route the slot's task names, with the model the slot's plan
   *  installed. The plan is read live: a slot that is not ready refuses
   *  with where it stands. */
  private async runInference(
    id: string,
    slot: string,
    request: Record<string, unknown>,
  ): Promise<unknown> {
    const record = this.records.get(id);
    const decl = record?.manifest.inference?.[slot];
    if (!record || !decl) throw new Error(`inference.slot: ${id} declares no slot "${slot}"`);
    const target = this.inferenceTarget(id);
    const digest = this.state[id]?.inference?.slots[slot]?.digest;
    const plan = digest ? await this.plan(target, digest) : undefined;
    const model = plan?.model.id ?? null;
    const log = async (ok: boolean, detail: string) => {
      await this.options.authority.append('app.inference', `${record.manifest.name}: ${slot}`, {
        app: id,
        slot,
        task: decl.task,
        model,
        ok,
        detail,
      });
    };
    if (!plan || plan.state !== 'ready') {
      const refusal = `inference.slot: "${slot}" is ${plan?.state ?? 'not installed'}${plan?.reason ? `: ${plan.reason}` : ''}`;
      await log(false, refusal);
      throw new Error(refusal);
    }
    try {
      const value = await this.inferenceOperation(target, decl.task, plan.model.id, request);
      await log(true, '');
      return value;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      await log(false, message);
      throw e;
    }
  }

  /** One task's request to the app's Server, and its answer as JSON. */
  private async inferenceOperation(
    target: string,
    task: InferenceTask,
    model: string,
    request: Record<string, unknown>,
  ): Promise<unknown> {
    const engine = this.options.inference.provider(target);
    const json = async (path: string, body: unknown) => {
      const res = await engine.send(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw await this.planeError(res);
      return res;
    };
    switch (task) {
      case 'chat':
        return (await json('/v1/chat/completions', { ...request, model, stream: false })).json();
      case 'image':
        return engine.generateImage(
          { ...request, model } as ImageGenerationRequest,
          new AbortController().signal,
        );
      case 'music':
      case 'speech': {
        const res = await json('/v1/audio/speech', { ...request, model });
        return { wavBase64: Buffer.from(await res.arrayBuffer()).toString('base64') };
      }
      case 'transcription': {
        const { wavBase64, ...fields } = request as { wavBase64?: unknown };
        if (typeof wavBase64 !== 'string') {
          throw new Error('inference.request: a transcription takes "wavBase64"');
        }
        const form = new FormData();
        form.set('model', model);
        for (const [key, value] of Object.entries(fields)) {
          if (
            typeof value !== 'string' &&
            typeof value !== 'number' &&
            typeof value !== 'boolean'
          ) {
            throw new Error(`inference.request: "${key}" must be a string, number or boolean`);
          }
          form.set(key, String(value));
        }
        form.set(
          'file',
          new Blob([Buffer.from(wavBase64, 'base64')], { type: 'audio/wav' }),
          'input.wav',
        );
        const res = await engine.send('/v1/audio/transcriptions', { method: 'POST', body: form });
        if (!res.ok) throw await this.planeError(res);
        return res.json();
      }
      case 'embedding':
        return (await json('/v1/embeddings', { ...request, model })).json();
      case 'rerank':
        return (await json('/v1/rerank', { ...request, model })).json();
    }
  }

  appDir(id: string): string | null {
    return this.records.get(id)?.dir ?? null;
  }

  /** The app-host children alive right now, labelled by app. */
  childPids(): { pid: number; label: string }[] {
    return [...this.records.values()].flatMap((r) =>
      r.host?.child.pid ? [{ pid: r.host.child.pid, label: `app:${r.manifest.id}` }] : [],
    );
  }

  enabledIds(): string[] {
    return [...this.records.values()]
      .filter((r) => r.enabled && !r.review && !r.quarantined)
      .map((r) => r.manifest.id);
  }

  // ---- Enable / disable -------------------------------------------------

  /** Enabling accepts the consented facts as shown on the card, and mints
   *  the read grants the disclosures named. Accepting a review is the same
   *  act over the additions. */
  async enable(id: string): Promise<void> {
    const record = this.records.get(id);
    if (!record) throw new Error(`no app "${id}"`);
    if (record.error && !record.enabled) throw new Error(record.error);
    const facts = consentedFacts(record.manifest);
    await this.approveInference(record);
    record.enabled = true;
    record.facts = facts;
    record.review = null;
    record.quarantined = false;
    record.crashes = [];
    this.state[id] = { ...this.state[id], enabled: true, facts };
    await this.persist();
    await this.mintDisclosureGrants(record);
    await this.publish(id);
    await this.attachRecommended(record);
    await this.ensureWorkspace(record);
    await this.options.authority.append('app.enabled', record.manifest.name, { app: id });
    this.options.emit({ type: 'app/enabled', app: id });
  }

  /** An app's `publishes` becomes an app-backed connector whose lifecycle
   *  is the app's enablement: an enabled app's publication is put in place
   *  once and left alone while it stands, a disabled app's is disconnected,
   *  and a removed app takes its connector, bindings and pins with it. */
  async publish(id: string): Promise<void> {
    const connectors = this.options.connectors;
    const record = this.records.get(id);
    if (!record) {
      for (const info of connectors.list()) {
        if (info.config.transport.kind === 'app' && info.config.transport.app === id) {
          await connectors.remove(info.config.id);
        }
      }
      return;
    }
    const publishes = record.manifest.publishes;
    if (!publishes) return;
    const existing = connectors.configOf(publishes.connector);
    if (existing && !(existing.transport.kind === 'app' && existing.transport.app === id)) {
      await this.options.log.write(
        `app:${id}`,
        'error',
        `connector id "${publishes.connector}" is already taken; the publication is refused`,
      );
      return;
    }
    if (this.enabledIds().includes(id)) {
      if (existing?.enabled) return;
      await connectors.upsert({
        id: publishes.connector,
        transport: { kind: 'app', app: id },
        enabled: true,
      });
    } else if (existing) {
      await connectors.disconnect(publishes.connector);
    }
  }

  /** `recommends` is the attachment: enabling attaches every recommended
   *  connector that is installed and switched on, because the card the
   *  click answered listed each one as a `recommends:` fact. Each id is
   *  recorded once, so a later detachment stands; an id naming nothing
   *  installed is a line on the app page instead. */
  private async attachRecommended(record: AppRecord): Promise<void> {
    const id = record.manifest.id;
    const entry = this.state[id];
    const attached = new Set(entry.recommended ?? []);
    const held = attached.size;
    for (const connector of record.manifest.recommends ?? []) {
      if (attached.has(connector)) continue;
      if (
        connector === ENABLED_ON_RECOMMEND &&
        this.bundled.has(connector) &&
        this.records.has(connector) &&
        !this.consented(connector)
      ) {
        await this.enable(connector);
      }
      if (!this.options.connectors.configOf(connector)?.enabled) continue;
      if (await this.options.connectors.setAttached(id, connector, true)) attached.add(connector);
    }
    if (attached.size === held) return;
    entry.recommended = [...attached];
    await this.persist();
  }

  private async mintDisclosureGrants(record: AppRecord): Promise<void> {
    const principal: Principal = { kind: 'app', id: record.manifest.id };
    for (const disclosed of record.manifest.disclosures.pathsOutsideDataRoot) {
      const subject = resolveDisclosed(disclosed);
      if (!subject) continue;
      const label = `read ${disclosed} (disclosed on the enable card)`;
      const added = await this.options.grants.add({
        principal,
        capability: 'fs.read',
        subject,
        label,
        createdAt: new Date().toISOString(),
      });
      if (added) {
        await this.options.authority.append('grant.added', label, { principal });
        this.options.emit({ type: 'grant/changed' });
      }
    }
  }

  async disable(id: string): Promise<void> {
    const record = this.records.get(id);
    if (!record) throw new Error(`no app "${id}"`);
    record.enabled = false;
    this.state[id] = { ...this.state[id], enabled: false, facts: record.facts ?? [] };
    await this.persist();
    await this.stopHost(id, 'disabled');
    await this.options.authority.append('app.disabled', record.manifest.name, { app: id });
    this.options.emit({ type: 'app/disabled', app: id });
  }

  /** Drops every file and site grant of the app while keeping it enabled.
   *  A connector the user attached is a setting and survives. */
  async revoke(id: string): Promise<void> {
    const principal: Principal = { kind: 'app', id };
    for (const grant of this.options.grants.list()) {
      if (grant.principal.kind === 'app' && grant.principal.id === id) {
        await this.options.grants.revoke(principal, grant.capability, grant.subject);
      }
    }
    await this.options.authority.append('grant.revoked', `every grant of ${id}`, {
      principal,
    });
    this.options.emit({ type: 'grant/changed' });
  }

  async devLink(rawPath: string): Promise<string> {
    if (!this.options.dev) throw new Error('the daemon was not started with --dev');
    const dir = resolve(rawPath);
    const manifest = parseAppManifest(
      JSON.parse(stripBom(await readFile(join(dir, 'app.json'), 'utf8'))),
    );
    if (this.records.has(manifest.id)) await this.stopHost(manifest.id, 'relinked');
    const record: AppRecord = {
      dir,
      manifest,
      ui: await this.detectUi(dir),
      enabled: true,
      facts: consentedFacts(manifest),
      review: null,
      quarantined: false,
      devLinked: true,
      host: null,
      crashes: [],
    };
    this.records.set(manifest.id, record);
    await this.mintDisclosureGrants(record);
    await this.options.authority.append('app.dev-linked', `${manifest.name} (${dir})`, {
      app: manifest.id,
    });
    this.options.emit({ type: 'app/enabled', app: manifest.id });
    return manifest.id;
  }

  private async persist(): Promise<void> {
    await writeFile(this.options.stateFile, JSON.stringify(this.state, null, 2));
  }

  async closeAll(): Promise<void> {
    for (const id of [...this.records.keys()]) await this.stopHost(id, 'shutdown');
  }

  // ---- Hosts ------------------------------------------------------------

  /** Ends the app's process. An update calls it before the folder moves:
   *  Windows holds `backend.js` open while the host runs. */
  async stopHost(id: string, reason: string): Promise<void> {
    const record = this.records.get(id);
    const host = record?.host;
    if (!record || !host) return;
    record.host = null;
    host.rpc.fail(`the app stopped: ${reason}`);
    await host.rpc.call('dispose', {}, 2_000).catch(() => {});
    host.child.kill();
  }

  /** The running host, forked lazily behind the permission fence. */
  private async ensureHost(record: AppRecord): Promise<HostHandle> {
    if (record.host) {
      await record.host.activated;
      return record.host;
    }
    const id = record.manifest.id;
    const dataDir = join(this.options.appDataDir, id);
    await mkdir(dataDir, { recursive: true });

    const roots = this.options.grants
      .list()
      .filter((g) => g.principal.kind === 'app' && g.principal.id === id)
      .map((g) => g.subject);
    // One flag per path: the flag's value is one path, never a list.
    const execArgv = [
      '--permission',
      ...[this.options.hostPath, record.dir, dataDir, ...roots].map(
        (path) => `--allow-fs-read=${path}`,
      ),
      `--allow-fs-write=${dataDir}`,
    ];
    const uses = record.manifest.uses ?? [];
    if (uses.includes('exec')) execArgv.push('--allow-child-process');
    if (uses.includes('addons')) execArgv.push('--allow-addons');
    if (uses.includes('worker')) execArgv.push('--allow-worker');

    const env: Record<string, string> = { HEARTHSCALE_APP_ID: id };
    for (const key of ['PATH', 'HOME', 'USERPROFILE', 'SYSTEMROOT', 'SystemRoot', 'TEMP', 'TMP']) {
      if (process.env[key] !== undefined) env[key] = process.env[key];
    }

    const child = fork(this.options.hostPath, [], { execArgv, env, stdio: 'pipe' });
    child.stdout?.on('data', (chunk: Buffer) => {
      void this.options.log.write(`app:${id}`, 'info', chunk.toString().trimEnd());
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      void this.options.log.write(`app:${id}`, 'error', chunk.toString().trimEnd());
    });
    // A host that could not be spawned raises on the child; unheard, that
    // takes the platform down.
    child.on('error', (error: Error) => {
      void this.options.log.write(`app:${id}`, 'error', `host could not start: ${error.message}`);
    });

    const host: HostHandle = {
      child,
      rpc: null as unknown as HostRpc,
      activated: Promise.resolve(),
      spec: null,
      registered: new Map(),
      coreTools: new Map(),
      index: { carried: [], found: [], collisions: [] },
      readers: new Set(),
    };
    host.rpc = new HostRpc(child, this.serviceHandlers(record, host));
    record.host = host;

    child.on('exit', (code) => {
      if (record.host !== host) return;
      record.host = null;
      host.rpc.fail(`backend.crashed (exit ${code})`);
      const now = Date.now();
      record.crashes = [...record.crashes.filter((t) => now - t < CRASH_WINDOW_MS), now];
      // A dev-linked app is exempt from quarantine.
      if (record.crashes.length >= CRASH_LIMIT && !record.devLinked) {
        record.quarantined = true;
        record.error = `quarantined after ${CRASH_LIMIT} crashes in five minutes`;
        this.options.emit({ type: 'app/changed', app: id });
      }
      void this.options.log.write(`app:${id}`, 'error', `host exited with code ${code}`);
    });

    host.activated = host.rpc.call(
      'activate',
      {
        appId: id,
        version: record.manifest.version,
        appDir: record.dir,
        dataDir,
        api: this.options.api,
        capabilities: uses,
      },
      ACTIVATE_TIMEOUT_MS,
    ) as Promise<void>;
    try {
      await host.activated;
      record.error = undefined;
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      record.error = `failed to start: ${error}`;
      await this.options.log.write(`app:${id}`, 'error', record.error);
      await this.stopHost(id, 'activate failed');
      throw new Error(record.error);
    }

    // Skills load once per host: the app's declared folders plus the
    // user's own, indexed together for this app's prompt.
    const own = new Map<string, SkillIndexEntry>();
    const collisions: SkillCollision[] = [];
    for (const dir of host.spec?.skillDirs ?? []) {
      if (!isInside(dir, record.dir)) continue;
      collisions.push(...(await loadSkills(dir, own, { source: 'app', app: id })));
    }
    const skillsFolder = join(record.dir, 'skills');
    if (existsSync(skillsFolder) && !(host.spec?.skillDirs ?? []).includes(skillsFolder)) {
      collisions.push(...(await loadSkills(skillsFolder, own, { source: 'app', app: id })));
    }
    for (const skill of own.values()) this.skillHandles.set(skill.handle, skill.path);
    const resolved = resolveIndex(own, this.userSkills.values());
    collisions.push(...resolved.collisions);
    for (const clash of collisions) await this.logCollision(`app:${id}`, clash);
    host.index = {
      carried: resolved.skills,
      found: [...own.values(), ...this.userSkills.values()],
      collisions: [...collisions, ...this.userSkillCollisions],
    };
    return host;
  }

  /** One name claimed twice, recorded where the collision is found so the
   *  log holds it once and the listing can report it beside the skills. */
  private logCollision(source: string, clash: SkillCollision): Promise<void> {
    return this.options.log.write(
      source,
      'warn',
      `skill "${clash.name}" is declared by ${[clash.kept, ...clash.dropped].join(' and ')}; keeping ${clash.kept}'s`,
    );
  }

  resolveSkillHandle(handle: string): string | null {
    return this.skillHandles.get(handle) ?? null;
  }

  // ---- The agent --------------------------------------------------------

  /** The app's agent, with the host running; null when the app is not
   *  enabled, has no agent, or cannot start. */
  async agent(id: string, sessionId?: string): Promise<AgentInstance | null> {
    const record = this.records.get(id);
    if (!record || !record.enabled || record.review || record.quarantined) return null;
    // The session this turn runs in, so an ask the app raises while it
    // activates — a connector bind on first use — names where its card
    // renders: inline in this transcript, not a global overlay.
    if (sessionId) this.activationSession.set(id, sessionId);
    const host = await this.ensureHost(record);
    if (!host.spec && !record.manifest.agent) return null;
    const spec: AgentSpec = host.spec ?? {
      layers: [],
      skillDirs: [],
      use: [],
      add: [],
    };

    return {
      id,
      prompt: async (sessionId: string, card: ResolvedCard) => {
        const layers: PromptLayer[] = [];
        for (const layer of spec.layers) {
          let text = layer.text ?? '';
          if (layer.dynamic) {
            const evaluated = await host.rpc
              .call<{ text: string }>('prompt.evaluate', {
                name: layer.name,
                sessionId,
                ...this.sessionContext(id, sessionId),
              })
              .catch(() => ({ text: '' }));
            text = evaluated.text;
          }
          layers.push({ name: layer.name, volatility: layer.volatility, text });
        }
        layers.push(...this.userLayers);
        // A turn that is not on this computer says so to the model, in the
        // core's own words, so an agent reasons about what its tools send.
        if (card.location !== 'local') {
          layers.push({
            name: 'core:provider',
            volatility: 'turn',
            text: `This turn runs on ${this.options.inference.label(card.provider)}, which is not this computer. Anything the tools read is sent to it.`,
          });
        }
        return composePrompt(layers, host.index.carried, card.contextTokens);
      },
      skills: async () => ({
        carried: host.index.carried.map(listing),
        found: host.index.found.map(listing),
        collisions: host.index.collisions,
      }),
      tools: async () => {
        const list: Tool[] = [];
        const wanted = [...spec.use, ...spec.add];
        for (const name of wanted) {
          const core = host.coreTools.get(name);
          if (core) {
            list.push(core);
            continue;
          }
          const declared = host.registered.get(name);
          if (declared) list.push(this.wrapAppTool(record, host, name, declared));
        }
        // Registered tools an agent spec never named still run: the
        // manifest declared them and registration bound them.
        for (const [name, declared] of host.registered) {
          if (!wanted.includes(name)) list.push(this.wrapAppTool(record, host, name, declared));
        }
        list.push(...this.options.connectors.toolsFor(id));
        return list;
      },
    };
  }

  /** An app tool as the loop sees it: the manifest's consented flags, the
   *  registered schema, and a body called by name over the channel. */
  private wrapAppTool(
    record: AppRecord,
    host: HostHandle,
    name: string,
    declared: {
      title: string;
      description: string;
      mutating: boolean;
      outbound: boolean;
      parameters: Record<string, unknown>;
      timeoutMs?: number;
    },
  ): Tool {
    const manifestDecl = record.manifest.tools?.find((t) => t.name === name);
    const runs = this.runningAppCalls;
    return {
      definition: {
        name,
        description: declared.description,
        parameters: declared.parameters,
      },
      // The manifest's flags are the consented facts; registration cannot
      // lower them.
      mutating: manifestDecl?.mutating ?? declared.mutating,
      outbound: manifestDecl?.outbound ?? declared.outbound,
      ...(manifestDecl?.minParams !== undefined && { minParams: manifestDecl.minParams }),
      origin: 'app',
      execute: async (args: unknown, run: ToolRun) => {
        const callId = `${record.manifest.id}:${Math.random().toString(16).slice(2, 10)}`;
        runs.set(callId, { run, caller: record.manifest.id });
        const onAbort = () => void host.rpc.call('tool.cancel', { callId }, 5_000).catch(() => {});
        run.signal.addEventListener('abort', onAbort, { once: true });
        try {
          const outcome = await host.rpc.call<{ result: string }>(
            'tool.execute',
            { name, callId, args, sessionId: run.sessionId },
            declared.timeoutMs ?? manifestDecl?.timeoutMs ?? TOOL_TIMEOUT_MS,
          );
          return outcome.result;
        } finally {
          run.signal.removeEventListener('abort', onAbort);
          runs.delete(callId);
        }
      },
    };
  }

  /** Every tool call running in a host, by the id its params carry: the
   *  run it writes into and the app whose agent called it, which is the
   *  subject of any core capability the body reaches. */
  private readonly runningAppCalls = new Map<string, { run: ToolRun; caller: string }>();

  /** Every artifact document a published call raised, by the opaque id
   *  `GET /artifact/:id` is addressed with. The route answers before the
   *  bearer token, so the id is the whole authority and neither the path
   *  nor the caller is ever a parameter of it. One per providing app: its
   *  panel shows the artifact it last raised. */
  private readonly artifacts = new Map<
    string,
    { path: string; caller: string; provider: string }
  >();

  /** Whether an app could open this path through `GET /fs/read`: inside
   *  one of its own granted roots and outside the deny-read set. */
  private readable(caller: string, path: string): boolean {
    if (isInsideAny(path, this.options.denyRead)) return false;
    return this.options.grants.covers({ kind: 'app', id: caller }, 'fs.read', path);
  }

  /** The artifact behind a document id, re-checked on every load: a root
   *  revoked since the tool ran stops serving a document already open. */
  artifact(id: string): { path: string; provider: string } | null {
    const doc = this.artifacts.get(id);
    if (!doc) return null;
    if (!this.readable(doc.caller, doc.path)) return null;
    return { path: doc.path, provider: doc.provider };
  }

  /** Every tool of an app under its own sandbox is ask-tier. */
  ownSandbox(id: string): boolean {
    return this.records.get(id)?.manifest.sandbox === 'own';
  }

  /** The shell an app's agent gets: the two-tier sandboxed bash when the
   *  machine enforces, the plain asking one when it does not. */
  private buildBashTool(subject: string, appId: string): Tool {
    if (!this.options.sandbox.enforced()) return bashTool(subject);
    return this.options.sandbox.bashTool(subject, appId, async (facts, sessionId, signal, run) => {
      if (this.levelAnswersViolation(appId)) {
        run.consent({ ask: 'sandbox.violation', decision: 'allowed', by: 'level' });
        return true;
      }
      const resolution = await this.options.broker.ask(
        'sandbox.violation',
        { kind: 'app', id: appId },
        facts,
        sessionId,
        signal,
      );
      return resolution?.answer.allow === true;
    });
  }

  /** The level's answer to a sandbox violation: Auto and Full access
   *  answer every card, whatever its shape, because neither level asks. */
  private levelAnswersViolation(appId: string): boolean {
    return this.options.levels.levelFor(appId) !== 'manual';
  }

  private readonly sandboxRuns = new Map<string, Promise<{ exitCode: number; output: string }>>();

  /** One command under the app's quiet policy; the id keys `wait`. */
  private startSandboxRun(record: AppRecord, argv: string[], cwd?: string): string {
    const id = record.manifest.id;
    const runId = `${id}:${Math.random().toString(16).slice(2, 10)}`;
    const dir = cwd ?? join(this.options.appDataDir, id);
    const controller = new AbortController();
    this.sandboxRuns.set(
      runId,
      (async () => {
        const command = argv.map(shellQuote).join(' ');
        const wrapped = this.options.sandbox.enforced()
          ? await this.options.sandbox.wrap(command, { cwd: dir, appId: id, tier: 'quiet' })
          : null;
        if (!wrapped) {
          throw new Error('sandbox.unavailable: this machine has no enforcement');
        }
        const outcome = await executeShell({
          argv: wrapped.argv,
          env: wrapped.env,
          cwd: dir,
          wallMs: 120_000,
          signal: controller.signal,
          file: async () => {
            throw new Error('a sandbox run spills nothing');
          },
        });
        return { exitCode: outcome.code ?? -1, output: outcome.output };
      })(),
    );
    return runId;
  }

  /** Fires the app's `ctx.connectors.onChange` hooks; a stopped host has
   *  nothing to hear and needs nothing. */
  noticeConnectorChanged(app: string, slot: string): void {
    const host = this.records.get(app)?.host;
    if (!host) return;
    void host.rpc
      .call('notice', { kind: 'connector.changed', args: [slot] }, 5_000)
      .catch(() => {});
  }

  /** Fires the app's `ctx.sessions.onDeleted` hooks. */
  noticeSessionDeleted(app: string, sessionId: string): void {
    const host = this.records.get(app)?.host;
    if (!host) return;
    void host.rpc
      .call('notice', { kind: 'session.deleted', args: [sessionId] }, 5_000)
      .catch(() => {});
  }

  /** Fires the `ctx.schedules.onChange` hooks of every running app that
   *  holds `scheduler.all`. */
  noticeSchedulesChanged(): void {
    for (const record of this.records.values()) {
      if (!record.host || !record.manifest.uses?.includes('scheduler.all')) continue;
      void record.host.rpc
        .call('notice', { kind: 'schedules.changed', args: [] }, 5_000)
        .catch(() => {});
    }
  }

  // ---- The ctx services -------------------------------------------------

  private serviceHandlers(record: AppRecord, host: HostHandle): Map<string, RpcHandler> {
    const id = record.manifest.id;
    const principal: Principal = { kind: 'app', id };
    const uses = new Set(record.manifest.uses ?? []);
    const dataDir = join(this.options.appDataDir, id);
    const handlers = new Map<string, RpcHandler>();
    const on = (method: string, handler: RpcHandler) => handlers.set(method, handler);

    on('log', async (params: { level: string; message: string }) => {
      await this.options.log.write(`app:${id}`, params.level, params.message);
    });

    on('agent', (spec: AgentSpec) => {
      host.spec = spec;
    });

    on('prompt.layer', (layer: AgentSpec['layers'][number]) => {
      host.spec ??= {
        layers: [],
        skillDirs: [],
        use: [],
        add: [],
      };
      host.spec.layers.push(layer);
    });

    on('prompt.skills', (params: { dir: string }) => {
      host.spec ??= {
        layers: [],
        skillDirs: [],
        use: [],
        add: [],
      };
      host.spec.skillDirs.push(params.dir);
    });

    on('tools.register', (params: { decl: Record<string, unknown> }) => {
      const decl = params.decl as {
        name: string;
        title?: string;
        description?: string;
        mutating?: boolean;
        outbound?: boolean;
        parameters?: Record<string, unknown>;
        timeoutMs?: number;
      };
      const declared = record.manifest.tools?.find((t) => t.name === decl.name);
      if (!declared) {
        throw new Error(`tool "${decl.name}" is not declared in app.json`);
      }
      host.registered.set(decl.name, {
        title: decl.title ?? declared.title,
        description: decl.description ?? declared.description,
        mutating: declared.mutating,
        outbound: declared.outbound,
        parameters: decl.parameters ?? { type: 'object', properties: {} },
        timeoutMs: decl.timeoutMs,
      });
    });

    on('tools.file', (params: { root: string }) => {
      if (!uses.has('tools.file')) throw new Error('capability.denied: tools.file');
      const subject = this.rootSubject(principal, params.root);
      // Beyond the granted trees the kit opens any path at Auto, where the
      // gate reviews it, and at Full access, where nothing asks.
      const kit = fileTools(
        subject,
        this.readerResolver(id),
        () => this.grantedRoots(id),
        () => this.options.denyRead,
        () => this.options.levels.levelFor(id) !== 'manual',
      );
      for (const tool of kit) {
        host.coreTools.set(tool.definition.name, tool);
      }
      return kit.map((tool) => ({ name: tool.definition.name }));
    });

    on('tools.shell', (params: { root: string }) => {
      if (!uses.has('exec')) throw new Error('capability.denied: exec');
      const subject = this.rootSubject(principal, params.root);
      const base = this.buildBashTool(subject, id);
      // The tool is built per call: a session inside a project runs in the
      // project's folder, which is minted again if the user removed it.
      host.coreTools.set('bash', {
        ...base,
        execute: async (args, run) => {
          const cwd = this.sessionCwd(id, subject, run.sessionId);
          await mkdir(cwd, { recursive: true });
          return this.buildBashTool(cwd, id).execute(args, run);
        },
      });
      return { name: 'bash' };
    });

    // The sandbox surface: exec runs one command under this app's
    // quiet policy; a provider registration is diagnostics the settings
    // page shows, never authority.
    on('sandbox.exec', (params: { argv?: string[]; cwd?: string }) => {
      if (!uses.has('exec')) throw new Error('capability.denied: exec');
      if (!this.options.accepting()) throw new Error('shutting-down');
      if (!Array.isArray(params.argv) || params.argv.length === 0) {
        throw new Error('argv is required');
      }
      return { runId: this.startSandboxRun(record, params.argv, params.cwd) };
    });

    on('sandbox.wait', async (params: { runId?: string }) => {
      const run = this.sandboxRuns.get(String(params.runId));
      if (!run) throw new Error('no such run');
      const result = await run;
      this.sandboxRuns.delete(String(params.runId));
      return result;
    });

    on('sandbox.provide', (params: { id?: string }) => {
      if (record.manifest.sandbox !== 'own') {
        throw new Error('capability.denied: the manifest does not declare sandbox: "own"');
      }
      record.sandboxProvider = String(params.id ?? 'own');
      return {};
    });

    on('tools.image', () => {
      if (!uses.has('tools.image')) throw new Error('capability.denied: tools.image');
      host.coreTools.set(
        'create_image',
        imageTool(() => this.options.inference.imageProvider()),
      );
      return { name: 'create_image' };
    });

    on('roots.list', () => {
      if (!uses.has('roots') && !uses.has('tools.file') && !uses.has('exec')) {
        throw new Error('capability.denied: roots');
      }
      return this.options.grants
        .list()
        .filter(
          (g) =>
            g.principal.kind === 'app' &&
            g.principal.id === id &&
            (g.capability === 'fs.read' || g.capability === 'fs.write'),
        )
        .map((g) => ({ id: rootIdOf(g.subject), label: g.label, capability: g.capability }));
    });

    on(
      'roots.request',
      async (params: {
        label: string;
        purpose: string;
        want: 'read' | 'write';
        shape: 'folder' | 'file';
      }) => {
        if (!uses.has('roots')) throw new Error('capability.denied: roots');
        const want = params.want === 'write' ? 'fs.write' : 'fs.read';
        const resolution = await this.options.broker.ask('root', principal, {
          shape: params.shape,
          want,
        });
        if (!resolution || !resolution.answer.allow || !resolution.answer.grant) return null;
        const picked = resolution.answer.grant.path;
        const disclosed = record.manifest.disclosures.pathsOutsideDataRoot.map(resolveDisclosed);
        const allowed =
          isInside(picked, dataDir) || disclosed.some((d) => d !== null && isInside(picked, d));
        if (!allowed) {
          await this.options.grants.revoke(principal, want, picked);
          await this.options.log.write(
            `app:${id}`,
            'warn',
            `root ${picked} is outside the disclosed paths and was refused`,
          );
          return null;
        }
        return rootIdOf(picked);
      },
    );

    on('store.get', async (params: { key: string }) => {
      const data = await readJson(join(dataDir, 'store.json'));
      return data[params.key] ?? null;
    });
    on('store.set', async (params: { key: string; value: unknown }) => {
      const file = join(dataDir, 'store.json');
      const data = await readJson(file);
      data[params.key] = params.value;
      await writeFile(file, JSON.stringify(data, null, 2));
    });
    on('store.delete', async (params: { key: string }) => {
      const file = join(dataDir, 'store.json');
      const data = await readJson(file);
      delete data[params.key];
      await writeFile(file, JSON.stringify(data, null, 2));
    });

    const sessionOwned = (sessionId: string) => {
      const summary = this.options.store.summary(sessionId);
      if (!summary || summary.app !== id)
        throw new Error('capability.denied: not this app’s session');
      return summary;
    };

    on('store.sessionGet', async (params: { sessionId: string; key: string }) => {
      if (!uses.has('memory.session')) throw new Error('capability.denied: memory.session');
      sessionOwned(params.sessionId);
      const data = await readJson(join(dataDir, 'sessions', params.sessionId, 'store.json'));
      return data[params.key] ?? null;
    });
    on('store.sessionSet', async (params: { sessionId: string; key: string; value: unknown }) => {
      if (!uses.has('memory.session')) throw new Error('capability.denied: memory.session');
      sessionOwned(params.sessionId);
      const dir = join(dataDir, 'sessions', params.sessionId);
      await mkdir(dir, { recursive: true });
      const file = join(dir, 'store.json');
      const data = await readJson(file);
      data[params.key] = params.value;
      await writeFile(file, JSON.stringify(data, null, 2));
    });

    on('sessions.list', () => {
      if (!uses.has('sessions')) throw new Error('capability.denied: sessions');
      return this.options.store.list({ app: id }).map((s) => ({
        id: s.id,
        title: s.title,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      }));
    });
    on('sessions.open', async (params: { id: string }) => {
      if (!uses.has('sessions')) throw new Error('capability.denied: sessions');
      const summary = sessionOwned(params.id);
      const entries = await this.options.store.entries(params.id);
      return { ...summary, entries };
    });
    on(
      'sessions.append',
      async (params: { id: string; kind: string; data: unknown; context?: string }) => {
        if (!uses.has('sessions')) throw new Error('capability.denied: sessions');
        sessionOwned(params.id);
        const leaf = await this.options.store.leaf(params.id);
        const entry = await this.options.store.append(params.id, {
          type: 'app',
          parentId: leaf,
          app: id,
          kind: `app:${id}/${params.kind}`,
          data: params.data,
          ...(params.context !== undefined && { context: params.context }),
        } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
        this.options.emit({ type: 'entry', sessionId: params.id, seq: entry.seq, entry });
      },
    );

    /** A child of one of this app's sessions, whatever app it runs under:
     *  the spawner drives it, the target app owns what it does. */
    const subagentOf = (childId: string) => {
      const child = this.options.store.summary(childId);
      const parent = child?.spawnedBy ? this.options.store.summary(child.spawnedBy) : null;
      if (!child || !parent || parent.app !== id) {
        throw new Error('capability.denied: not this app’s subagent');
      }
      return child;
    };

    on('sessions.spawn', async (params: { parent: string; app?: string; title?: string }) => {
      if (!uses.has('sessions.spawn')) throw new Error('capability.denied: sessions.spawn');
      const parent = sessionOwned(params.parent);
      if (parent.spawnedBy) {
        throw new Error(`${SPAWN_DEPTH_ERROR}: a subagent cannot start another one`);
      }
      const siblings = this.options.store.list({ spawnedBy: params.parent }).length;
      if (siblings >= SPAWN_FANOUT) {
        throw new Error(
          `${SPAWN_FANOUT_ERROR}: a session runs at most ${SPAWN_FANOUT} subagents, and this one has ${siblings}`,
        );
      }
      const target = params.app ?? id;
      if (target !== id) {
        const record = this.records.get(target);
        if (!record?.enabled) throw new Error(`no enabled app "${target}"`);
        const subject = `app:${target}`;
        const held = this.options.grants
          .list()
          .some(
            (g) =>
              g.principal.kind === 'app' &&
              g.principal.id === id &&
              g.capability === 'sessions.spawn' &&
              g.subject === subject,
          );
        // Auto and Full access answer the card and mint no grant, as the
        // origin gate does.
        if (!held && this.options.levels.levelFor(id) === 'manual') {
          const resolution = await this.options.broker.ask(
            'sessions.spawn',
            principal,
            { app: target },
            params.parent,
          );
          if (!resolution?.answer.allow) {
            throw new Error(`the user did not allow a session in "${target}"`);
          }
        }
      }
      const child = await this.options.store.create(target, {
        spawnedBy: { session: params.parent, app: id },
      });
      if (params.title) {
        await this.options.store.append(child, {
          type: 'title',
          title: params.title.slice(0, 200),
        } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
      }
      this.options.emit({ type: 'session/created', sessionId: child });
      return child;
    });

    on('sessions.continue', async (params: { id: string; text: string }) => {
      if (!uses.has('sessions.spawn')) throw new Error('capability.denied: sessions.spawn');
      subagentOf(params.id);
      await this.options.turns.post(params.id, params.text, { agent: id });
    });

    on('sessions.wait', async (params: { id: string }) => {
      if (!uses.has('sessions.spawn')) throw new Error('capability.denied: sessions.spawn');
      subagentOf(params.id);
      return this.options.turns.wait(params.id);
    });

    on(
      'ask',
      async (params: { kind: string; facts: Record<string, unknown>; session?: string }) => {
        const declared = record.manifest.contributes?.askKinds?.some((k) => k.kind === params.kind);
        if (!declared) throw new Error(`ask kind "${params.kind}" is not declared in app.json`);
        // A session names where the card renders — below that transcript,
        // beside the tab the app is driving. A publishing app may name a
        // session it does not own (the browser drives another app's tab),
        // so the ask carries the session without an ownership check.
        const resolution = await this.options.broker.ask(
          `app:${id}/${params.kind}`,
          principal,
          params.facts as never,
          typeof params.session === 'string' ? params.session : undefined,
        );
        return { allow: resolution?.answer.allow === true };
      },
    );

    on(
      'events.emit',
      async (params: { session?: string; type: string; data: unknown; durable: boolean }) => {
        if (params.session) sessionOwned(params.session);
        if (params.durable && params.session) {
          const leaf = await this.options.store.leaf(params.session);
          const entry = await this.options.store.append(params.session, {
            type: 'app',
            parentId: leaf,
            app: id,
            kind: `app:${id}/${params.type}`,
            data: params.data,
          } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
          this.options.emit({ type: 'entry', sessionId: params.session, seq: entry.seq, entry });
        } else {
          this.options.emit({
            type: 'app/event',
            app: id,
            name: `app:${id}/${params.type}`,
            ...(params.session && { sessionId: params.session }),
            data: params.data,
          });
        }
      },
    );

    on('files.read', async (params: { handle: string }) => {
      const path =
        this.resolveSkillHandle(params.handle) ?? (await this.resolveAppHandle(id, params.handle));
      if (!path) throw new Error(`no file for handle ${params.handle}`);
      const raw = await readFile(path);
      if (raw.includes(0)) return { text: '', unreadable: 'binary content' };
      const text = raw.toString('utf8');
      return { text: text.length > 50_000 ? text.slice(0, 50_000) : text };
    });

    // A reader's backend pulls the bytes of the file it is reading, by the
    // transient handle the core minted for the invocation. Skill
    // and attachment handles resolve here too, so a reader may read any
    // file the core already hands it.
    on('files.bytes', async (params: { handle: string; offset?: number; length?: number }) => {
      const path =
        this.readerHandles.get(params.handle) ??
        this.resolveSkillHandle(params.handle) ??
        (await this.resolveAppHandle(id, params.handle));
      if (!path) throw new Error(`no file for handle ${params.handle}`);
      const raw = await readFile(path);
      const slice =
        params.offset !== undefined
          ? raw.subarray(params.offset, params.offset + (params.length ?? raw.length))
          : raw;
      return slice.toString('base64');
    });

    // A reader registration: the backend implemented a declared
    // format id. It serves the app's own reads at once; serving every
    // app's reads needs a promotion the user grants in settings.
    on('readers.register', (params: { id: string }) => {
      if (!uses.has('readers')) throw new Error('capability.denied: readers');
      const declared = (record.manifest.formats ?? []).some((f) => f.id === params.id);
      if (!declared) throw new Error(`format "${params.id}" is not declared in app.json`);
      host.readers.add(params.id);
      return {};
    });

    on('readers.unregister', (params: { id: string }) => {
      host.readers.delete(params.id);
      return {};
    });

    on('secrets.get', async (params: { name: string }) => {
      if (!uses.has('secrets')) throw new Error('capability.denied: secrets');
      return this.options.secrets.get(`app:${id}/${params.name}`);
    });
    on('secrets.set', async (params: { name: string; value: string }) => {
      if (!uses.has('secrets')) throw new Error('capability.denied: secrets');
      await this.options.secrets.set(`app:${id}/${params.name}`, params.value);
    });

    on('notify', (params: { title: string; body: string; session?: string }) => {
      if (!uses.has('notifications')) throw new Error('capability.denied: notifications');
      this.options.emit({
        type: 'notify',
        title: params.title,
        body: params.body,
        ...(params.session && { sessionId: params.session }),
      });
    });

    // The words a trigger's fields must take, checked before any subject is
    // resolved so a bad call fails by name.
    const checkPatch = (patch: SchedulePatch): void => {
      if (patch.session !== undefined && !['new', 'named', 'here'].includes(patch.session)) {
        throw new Error('"session" must be "new", "named" or "here"');
      }
      if (patch.catchUp !== undefined && !['skip', 'once'].includes(patch.catchUp)) {
        throw new Error('"catchUp" must be "skip" or "once"');
      }
      if (patch.notify !== undefined && !['all', 'failures', 'none'].includes(patch.notify)) {
        throw new Error('"notify" must be "all", "failures" or "none"');
      }
      if (patch.title !== undefined && !patch.title.trim()) {
        throw new Error('"title" must not be empty');
      }
    };
    const checkDraft = (draft: ScheduleDraft): void => {
      if (typeof draft.id !== 'string' || !draft.id.trim()) throw new Error('"id" must be a name');
      if (typeof draft.title !== 'string' || !draft.title.trim()) {
        throw new Error('"title" must not be empty');
      }
      if (typeof draft.prompt !== 'string') throw new Error('"prompt" must be text');
      checkPatch(draft);
      if (draft.session === undefined)
        throw new Error('"session" must be "new", "named" or "here"');
      if (draft.catchUp === undefined) throw new Error('"catchUp" must be "skip" or "once"');
      if (draft.notify === undefined)
        throw new Error('"notify" must be "all", "failures" or "none"');
    };

    // The scheduler. The subject of a `schedule.*` call is the app
    // whose turn reached this host: a published tool schedules for its
    // caller, so the trigger runs in an agent that exists and the card and
    // the grant name that caller. It is read from the running call and
    // never from a parameter, so a `callId` this core does not hold fails
    // instead of becoming this app's own id. `uses.has('scheduler')` stays
    // against this app's manifest: it is the principal reaching the core.
    const subjectOf = (callId?: string): { subject: string; run?: ToolRun } => {
      if (callId === undefined) {
        if (!host.spec && !record.manifest.agent) throw new Error('schedule.noAgent');
        return { subject: id };
      }
      const call = this.runningAppCalls.get(callId);
      if (!call) throw new Error('schedule.noCall');
      return { subject: call.caller, run: call.run };
    };

    // The first create, retime or removal for a subject raises one card,
    // recorded as that subject's `schedule` grant; after it the subject's
    // triggers are authored freely. Declared schedules in the manifest are
    // consented at enable and need no grant.
    const consentSchedule = async (subject: string, run?: ToolRun): Promise<void> => {
      const holder: Principal = { kind: 'app', id: subject };
      if (this.options.grants.covers(holder, 'schedule', subject)) return;
      // Auto and Full access answer the card and mint no grant.
      if (this.options.levels.levelFor(subject) !== 'manual') return;
      const label = `${subject} may schedule its own reminders`;
      const resolution = await this.options.broker.ask(
        'schedule',
        holder,
        { tool: 'schedule', argumentsText: label },
        run?.sessionId,
        run?.signal,
      );
      if (!resolution?.answer.allow) throw new Error('consent.refused: schedule');
      await this.options.grants.add({
        principal: holder,
        capability: 'schedule',
        subject,
        label,
        createdAt: new Date().toISOString(),
      });
      this.options.emit({ type: 'grant/changed' });
    };

    on('schedule.create', async (params: { callId?: string } & ScheduleDraft) => {
      if (!uses.has('scheduler')) throw new Error('capability.denied: scheduler');
      const { callId, ...draft } = params;
      checkDraft(draft);
      const { subject, run } = subjectOf(callId);
      // `here` is the session the creating call runs in, so a call that
      // runs in none cannot ask for it.
      const here = draft.session === 'here' ? run?.sessionId : undefined;
      if (draft.session === 'here' && !here) throw new Error('schedule.noSession');
      await consentSchedule(subject, run);
      await this.options.scheduler.create(subject, {
        ...draft,
        ...(here && { namedSession: here }),
      });
      return {};
    });

    on('schedule.set', async (params: { callId?: string; id: string } & SchedulePatch) => {
      if (!uses.has('scheduler')) throw new Error('capability.denied: scheduler');
      const { callId, id, ...patch } = params;
      checkPatch(patch);
      const { subject, run } = subjectOf(callId);
      await consentSchedule(subject, run);
      await this.options.scheduler.set(subject, id, patch);
      return {};
    });

    on('schedule.remove', async (params: { callId?: string; id: string }) => {
      if (!uses.has('scheduler')) throw new Error('capability.denied: scheduler');
      const { subject, run } = subjectOf(params.callId);
      await consentSchedule(subject, run);
      await this.options.scheduler.remove(subject, params.id);
      return {};
    });

    // Reading your own triggers asks for nothing, and no app learns
    // another app's schedule: the list is the subject's alone.
    on('schedule.list', (params: { callId?: string }) => {
      if (!uses.has('scheduler')) throw new Error('capability.denied: scheduler');
      const { subject } = subjectOf(params.callId);
      return this.options.scheduler.list().filter((s) => s.app === subject);
    });

    // Every app's schedules, for the app that lists and authors them under
    // `scheduler.all`, which the user consented to at enable: nothing here
    // raises a card, and a schedule made for another app runs in that
    // app's agent like one it made itself. A page has no running call, so
    // `here` names no session and is refused.
    const seesAll = (): void => {
      if (!uses.has('scheduler.all')) throw new Error('capability.denied: scheduler.all');
    };
    const runsSessions = (app: string): void => {
      const target = this.records.get(app);
      if (!target?.enabled) throw new Error(`no enabled app "${app}"`);
      if (!target.manifest.agent)
        throw new Error(`${app} runs no sessions, so nothing fires in it`);
    };
    on('schedules.all', () => {
      seesAll();
      return this.options.scheduler.list();
    });
    on('schedules.createFor', async (params: { app: string } & ScheduleDraft) => {
      seesAll();
      const { app, ...draft } = params;
      runsSessions(app);
      checkDraft(draft);
      if (draft.session === 'here') throw new Error('"session" must be "new" or "named"');
      await this.options.scheduler.create(app, draft);
      return {};
    });
    on('schedules.setFor', async (params: { app: string; id: string } & SchedulePatch) => {
      seesAll();
      const { app, id: scheduleId, ...patch } = params;
      checkPatch(patch);
      if (patch.session === 'here') throw new Error('"session" must be "new" or "named"');
      await this.options.scheduler.set(app, scheduleId, patch);
      return {};
    });
    on('schedules.removeFor', async (params: { app: string; id: string }) => {
      seesAll();
      await this.options.scheduler.remove(params.app, params.id);
      return {};
    });
    on('schedules.runs', (params: { id: string }) => {
      seesAll();
      return this.options.scheduler.history(params.id);
    });
    on('schedules.runNow', (params: { id: string }) => {
      seesAll();
      this.options.scheduler.run(params.id);
      return {};
    });
    on('schedules.stop', (params: { id: string }) => {
      seesAll();
      this.options.scheduler.stop(params.id);
      return {};
    });

    // The blocks other enabled apps address to this one under `extends`;
    // what they mean is this app's to read.
    on('extensions', () =>
      [...this.records.values()]
        .filter((r) => r.enabled && r.manifest.extends?.[id] !== undefined)
        .map((r) => ({ app: r.manifest.id, data: r.manifest.extends?.[id] })),
    );

    // The catalogue as a page reads it: the enabled apps and their public
    // facts, the cards one app may run on and the one it runs on by
    // default, and one app's projects.
    on('apps.list', () =>
      [...this.records.values()]
        .filter((r) => r.enabled)
        .map((r) => ({
          id: r.manifest.id,
          name: r.manifest.name,
          ...(r.manifest.icon && { icon: r.manifest.icon }),
          sessions: r.manifest.sessions ?? null,
          projects: r.manifest.projects === true,
          agent: r.manifest.agent !== undefined,
        })),
    );
    on('inference.run', (params: { slot: string; request: Record<string, unknown> }) =>
      this.runInference(id, params.slot, params.request),
    );

    on('models.for', (params: { app: string }) => {
      const agent = this.records.get(params.app)?.manifest.agent;
      if (!agent) throw new Error(`${params.app} runs no sessions`);
      const catalogue = this.options.inference.catalogue([{ id: params.app, agent }]);
      return {
        models: catalogue.models
          .filter((m) => m.kind === 'chat')
          .map((m) => ({ id: m.id, name: m.name, provider: m.provider })),
        choice: catalogue.apps[params.app],
      };
    });
    on('projects.list', (params: { app: string }) =>
      this.options.projects.list(params.app).map((p) => ({ id: p.id, name: p.name })),
    );

    on('tool.output', (params: { callId: string; output: string }) => {
      this.runningAppCalls.get(params.callId)?.run.onUpdate?.(params.output);
    });

    on('run.file', async (params: { callId: string; dataBase64: string; ext: string }) => {
      const call = this.runningAppCalls.get(params.callId);
      if (!call) throw new Error('no running call for this artifact');
      return call.run.file(Buffer.from(params.dataBase64, 'base64'), params.ext);
    });

    // An artifact document, named by a published tool and served by the
    // core. The app names a path and never reads one: the path is
    // measured against the roots of the app whose session called the
    // tool, read from the running call and never from a parameter, so
    // attaching this app's connector widens nothing the caller could not
    // already open.
    on('run.artifact', (params: { callId: string; path: string }) => {
      const call = this.runningAppCalls.get(params.callId);
      if (!call) throw new Error('artifact.noCall');
      const path = resolve(params.path);
      if (extname(path).toLowerCase() !== '.html') {
        throw new Error(`artifact.notHtml: an artifact is one .html file, and this is ${path}`);
      }
      if (!this.readable(call.caller, path)) {
        throw new Error(`artifact.outsideRoots: ${call.caller} cannot read ${path}`);
      }
      for (const [key, doc] of this.artifacts) {
        if (doc.provider === id) this.artifacts.delete(key);
      }
      const documentId = randomBytes(16).toString('hex');
      this.artifacts.set(documentId, { path, caller: call.caller, provider: id });
      return documentId;
    });

    return handlers;
  }

  private rootSubject(principal: Principal, rootId: string): string {
    const grant = this.options.grants
      .list()
      .find(
        (g) =>
          g.principal.kind === principal.kind &&
          (g.principal.kind === 'core' ||
            (principal.kind !== 'core' && g.principal.id === principal.id)) &&
          rootIdOf(g.subject) === rootId,
      );
    if (!grant) throw new Error(`no root ${rootId} is granted to this app`);
    return grant.subject;
  }

  private async resolveAppHandle(appId: string, handle: string): Promise<string | null> {
    for (const summary of this.options.store.list({ app: appId })) {
      const path = await this.options.store.resolveHandle(summary.id, handle);
      if (path) return path;
    }
    return null;
  }

  /** The one core-owned per-app store, shared with `ctx.store` and the
   *  client's `storage.remote`. */
  async storeGet(id: string, key: string): Promise<unknown> {
    const file = join(this.options.appDataDir, id, 'store.json');
    try {
      const data = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>;
      return data[key] ?? null;
    } catch {
      return null;
    }
  }

  async storeSet(id: string, key: string, value: unknown): Promise<void> {
    const dir = join(this.options.appDataDir, id);
    await mkdir(dir, { recursive: true });
    const file = join(dir, 'store.json');
    let data: Record<string, unknown> = {};
    try {
      data = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>;
    } catch {
      data = {};
    }
    data[key] = value;
    await writeFile(file, JSON.stringify(data, null, 2));
  }

  /** The one client-half call pipe. */
  async call(id: string, name: string, body: unknown, caller: Principal): Promise<unknown> {
    const record = this.records.get(id);
    if (!record || !record.enabled) throw new Error('app-disabled');
    const host = await this.ensureHost(record);
    const outcome = await host.rpc.call<{ value: unknown }>('call', { name, body, caller });
    return outcome.value;
  }

  // ---- Readers ----------------------------------------------------------

  /** An app's reader claims, each extension to the format id that serves
   *  it. A core reader's extension (`.pdf`) is never an app's to claim. */
  private declaredReaders(app: string): Map<string, string> {
    const claims = new Map<string, string>();
    for (const format of this.records.get(app)?.manifest.formats ?? []) {
      for (const ext of format.extensions ?? []) {
        const lower = ext.toLowerCase();
        if (lower === '.pdf') continue;
        claims.set(lower, format.id);
      }
    }
    return claims;
  }

  /** The app that serves a reading app's opens of one extension: the
   *  reading app's own reader first, else the promoted app that holds the
   *  install-wide `reader` grant for the extension. The app must declare
   *  the format and be enabled; the backend's live registration is
   *  confirmed at invoke. */
  private readerOwner(readingApp: string, ext: string): { app: string; formatId: string } | null {
    const own = this.declaredReaders(readingApp).get(ext);
    if (own && this.records.get(readingApp)?.enabled) {
      return { app: readingApp, formatId: own };
    }
    const promoted = this.options.grants
      .list()
      .find((g) => g.capability === 'reader' && g.subject === ext && g.principal.kind === 'app');
    if (promoted && promoted.principal.kind === 'app') {
      const serving = promoted.principal.id;
      const formatId = this.declaredReaders(serving).get(ext);
      if (formatId && this.records.get(serving)?.enabled) {
        return { app: serving, formatId };
      }
    }
    return null;
  }

  /** The read-tool resolver for one app: an extension a reader owns is
   *  answered by that reader's backend, over a transient handle; every
   *  other extension falls through to the core text and PDF paths. A
   *  reader failure is the reader's, never the calling app's — the core
   *  answers with the reason and raises one notification. */
  /** The trees an app's file tools reach beyond their root: every folder
   *  or file the user granted it. */
  private grantedRoots(id: string): string[] {
    return this.options.grants
      .list()
      .filter(
        (g) =>
          g.principal.kind === 'app' &&
          g.principal.id === id &&
          (g.capability === 'fs.read' || g.capability === 'fs.write'),
      )
      .map((g) => g.subject);
  }

  private readerResolver(readingApp: string): ReaderResolver {
    return async (ext, filePath) => {
      const owner = this.readerOwner(readingApp, ext);
      if (!owner) return null;
      const record = this.records.get(owner.app);
      if (!record) return null;
      const handle = `rdr:${randomUUID().slice(0, 8)}`;
      this.readerHandles.set(handle, filePath);
      try {
        const host = await this.ensureHost(record);
        if (!host.readers.has(owner.formatId)) {
          throw new Error(`no live reader for ${owner.formatId}`);
        }
        return await host.rpc.call<{ text: string; unreadable?: string }>('reader.invoke', {
          id: owner.formatId,
          handle,
        });
      } catch {
        this.options.emit({
          type: 'notify',
          title: `${record.manifest.name} reader`,
          body: `The reader for ${ext} is not available.`,
        });
        return { text: '', unreadable: `the reader for ${ext} is not available` };
      } finally {
        this.readerHandles.delete(handle);
      }
    };
  }

  /** Every extension an installed app claims a reader for, and the app
   *  promoted to serve it install-wide, for the settings list. */
  readerClaims(): { ext: string; apps: string[]; promoted: string | null }[] {
    const byExt = new Map<string, Set<string>>();
    for (const record of this.records.values()) {
      for (const ext of this.declaredReaders(record.manifest.id).keys()) {
        let apps = byExt.get(ext);
        if (!apps) byExt.set(ext, (apps = new Set()));
        apps.add(record.manifest.id);
      }
    }
    const promoted = new Map<string, string>();
    for (const grant of this.options.grants.list()) {
      if (grant.capability === 'reader' && grant.principal.kind === 'app') {
        promoted.set(grant.subject, grant.principal.id);
      }
    }
    return [...byExt].map(([ext, apps]) => ({
      ext,
      apps: [...apps],
      promoted: promoted.get(ext) ?? null,
    }));
  }

  /** Promotes one app to serve every app's reads of an extension, or
   *  clears the promotion. A core extension is never promotable. */
  async promoteReader(ext: string, app: string | null): Promise<void> {
    const lower = ext.toLowerCase();
    if (lower === '.pdf') throw new Error('a core reader already serves .pdf');
    for (const grant of this.options.grants.list()) {
      if (grant.capability === 'reader' && grant.subject === lower) {
        await this.options.grants.revoke(grant.principal, 'reader', lower);
      }
    }
    if (app) {
      if (!this.declaredReaders(app).has(lower)) {
        throw new Error(`${app} declares no reader for ${lower}`);
      }
      await this.options.grants.add({
        principal: { kind: 'app', id: app },
        capability: 'reader',
        subject: lower,
        label: `${app} reads every ${lower} file`,
        createdAt: new Date().toISOString(),
      });
      await this.options.authority.append('reader.promoted', `${app} reads every ${lower} file`, {
        ext: lower,
        app,
      });
    } else {
      await this.options.authority.append(
        'reader.unpromoted',
        `no app serves ${lower} install-wide`,
        {
          ext: lower,
        },
      );
    }
    this.options.emit({ type: 'reader/changed' });
    this.options.emit({ type: 'grant/changed' });
  }

  // ---- Published connectors ----------------------------------------------

  /** The tool list of an app-backed connector: the manifest's declared
   *  tools (the consented names, descriptions and flags) with the
   *  parameter schemas the backend registered. Starting the app is part of
   *  connecting — it must run to serve calls anyway. */
  async publishedTools(app: string): Promise<LiveTool[] | null> {
    const record = this.records.get(app);
    if (!record || !record.enabled || record.review || record.quarantined) return null;
    const host = await this.ensureHost(record);
    return (record.manifest.tools ?? []).map((declared) => ({
      name: declared.name,
      description: declared.description,
      inputSchema: host.registered.get(declared.name)?.parameters ?? {
        type: 'object',
        properties: {},
      },
      readOnly: !declared.mutating,
    }));
  }

  /** Runs one published tool in the providing app's backend for another
   *  app's agent. The result may carry an origin gate the client measured:
   *  a read of a signed-in origin waits on the caller's per-origin
   *  `origin.read` grant, asked once and durable. */
  async executePublished(
    app: string,
    name: string,
    args: unknown,
    run: ToolRun,
    caller: string,
  ): Promise<string> {
    const record = this.records.get(app);
    if (!record || !record.enabled) throw new Error(`connector.unavailable: ${app} is disabled`);
    const host = await this.ensureHost(record);
    const declared = record.manifest.tools?.find((t) => t.name === name);
    if (!declared) throw new Error(`no published tool "${name}"`);
    const callId = `${app}:${Math.random().toString(16).slice(2, 10)}`;
    this.runningAppCalls.set(callId, { run, caller });
    const onAbort = () => void host.rpc.call('tool.cancel', { callId }, 5_000).catch(() => {});
    run.signal.addEventListener('abort', onAbort, { once: true });
    try {
      const outcome = await host.rpc.call<{
        result: string;
        gate?: { origin: string; authenticated: boolean };
      }>(
        'tool.execute',
        { name, callId, args, sessionId: run.sessionId },
        declared.timeoutMs ?? TOOL_TIMEOUT_MS,
      );
      if (outcome.gate?.authenticated) {
        await this.gateOrigin(caller, outcome.gate.origin, run);
      }
      return outcome.result;
    } finally {
      run.signal.removeEventListener('abort', onAbort);
      this.runningAppCalls.delete(callId);
    }
  }

  /** The one brake on "the app that holds the browser slot reads your
   *  mail": the first read through the browser profile asks once per
   *  app, and the yes is a durable grant covering every site the app
   *  reads. The origin that raised the card is the card's example, not
   *  its scope. */
  private async gateOrigin(caller: string, origin: string, run: ToolRun): Promise<void> {
    const principal: Principal = { kind: 'app', id: caller };
    const covered = this.options.grants
      .list()
      .some(
        (g) =>
          g.capability === 'origin.read' && g.principal.kind === 'app' && g.principal.id === caller,
      );
    if (covered) return;
    // Auto and Full access mint nothing: a grant's label is what the user
    // was shown, verbatim, and at these levels nothing is shown.
    if (this.options.levels.levelFor(caller) !== 'manual') {
      run.consent({ ask: 'origin.read', decision: 'allowed', by: 'level' });
      return;
    }
    const resolution = await this.options.broker.ask(
      'origin.read',
      principal,
      { origin },
      run.sessionId,
      run.signal,
    );
    if (!resolution?.answer.allow) {
      throw new Error(
        `consent.refused: reading ${origin} through your browser profile was not approved`,
      );
    }
    const label = `${caller} may read websites through your browser profile`;
    await this.options.grants.add({
      principal,
      capability: 'origin.read',
      subject: 'profile',
      label,
      createdAt: new Date().toISOString(),
    });
    await this.options.authority.append('grant.added', label, { principal });
    this.options.emit({ type: 'grant/changed' });
  }
}

/** A stable root id from its subject path: opaque to the app, never a
 *  path. */
function rootIdOf(subject: string): string {
  return createHash('sha256').update(subject.toLowerCase()).digest('hex').slice(0, 12);
}

function resolveDisclosed(disclosed: string): string | null {
  if (disclosed === '~') return homedir();
  if (disclosed.startsWith('~/') || disclosed.startsWith('~\\')) {
    return join(homedir(), disclosed.slice(2));
  }
  return resolve(disclosed);
}

async function readJson(file: string): Promise<Record<string, unknown>> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function folderSignature(dir: string): Promise<string | null> {
  try {
    const names = await readdir(dir);
    let size = 0;
    let newest = 0;
    for (const name of names) {
      try {
        const s = await stat(join(dir, name));
        size += s.size;
        newest = Math.max(newest, s.mtimeMs);
      } catch {
        // A file vanishing mid-scan re-signs on the next window.
      }
    }
    return `${names.length}:${size}:${newest}`;
  } catch {
    return null;
  }
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}
