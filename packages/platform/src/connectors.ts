/**
 * The connector supervisor (`docs/PLATFORM.md` §8): install once,
 * authorize per app. Each connector is one configured MCP server the
 * daemon owns for the whole install — `<data>/connectors.json` holds the
 * registry, `<data>/connector-grants.json` the slot bindings and the
 * pinned tool set. An app declares slots and never sees a connector id,
 * a client, a transport or a token.
 *
 * Every connector tool is outbound; the binding the user made is the
 * durable grant that buys its silence. Two things still wait on a card
 * whatever the skip says, because they name something the user has never
 * seen: a new tool name, and a changed tool description. Both enter a
 * pending state and reach no agent until accepted.
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import {
  StdioClientTransport,
  getDefaultEnvironment,
} from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js';
import { ToolListChangedNotificationSchema } from '@modelcontextprotocol/sdk/types.js';
import type {
  ConnectorBinding,
  ConnectorConfig,
  ConnectorInfo,
  ConnectorState,
  ConnectorTool,
  PlatformEvent,
  Principal,
} from '@hearthscale/contract';
import type { Tool, ToolRun } from '@hearthscale/agent';
import type { AuthorityLog } from './authority.ts';
import type { ConsentBroker } from './consent.ts';
import type { CoreSandbox } from './sandbox.ts';
import type { LocalLog } from './logs.ts';
import type { SecretStore } from './secrets.ts';
import { OAuthRelay, tokenAccount } from './oauth.ts';

/** Reconnect backoff bounds and the try budget before a Reconnect button. */
const BACKOFF_MIN_MS = 1_000;
const BACKOFF_MAX_MS = 60_000;
const BACKOFF_TRIES = 10;

/** A connector that has never connected gets a short, fixed-delay budget
 *  instead of the exponential drop-recovery one: a bad command or config
 *  fails in seconds, not seventeen minutes. */
const FIRST_CONNECT_TRIES = 3;
const FIRST_CONNECT_DELAY_MS = 2_000;

const CONNECT_TIMEOUT_MS = 30_000;
const CALL_TIMEOUT_MS = 120_000;

/** Cap on what one connector result feeds the model; the full text spills
 *  into the session's files. */
const RESULT_CHARS = 50_000;

/** Tool descriptions are clamped before they enter any prompt: a
 *  rewritten 400-character description is the budget's first defense. */
const DESCRIPTION_CHARS = 400;

type StoredConfig = Omit<ConnectorConfig, 'id'>;

interface GrantsFile {
  bindings: ConnectorBinding[];
  /** connector → tool name → sha256 of the accepted description. */
  pins: Record<string, Record<string, string>>;
}

export interface LiveTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  readOnly: boolean;
}

interface Runtime {
  config: ConnectorConfig;
  state: ConnectorState;
  error?: string;
  client: Client | null;
  tools: Map<string, LiveTool>;
  retries: number;
  retryTimer: NodeJS.Timeout | null;
  /** One pending-tools card at a time per connector. */
  askOpen: boolean;
  /** Increases on every (re)connect so a stale attempt cannot write. */
  epoch: number;
  /** True once the connector has connected at least once. A connector that
   *  has never connected fails fast — a bad command or config does not fix
   *  itself — while one that connected and dropped gets the full reconnect
   *  budget. */
  everConnected: boolean;
}

export interface ConnectorSupervisorOptions {
  dataRoot: string;
  secrets: SecretStore;
  broker: ConsentBroker;
  authority: AuthorityLog;
  log: LocalLog;
  emit: (event: PlatformEvent) => void;
  sandbox: CoreSandbox;
  /** The app-backed transport (§7.11): the providing app's registered
   *  tools and their invocation, late-bound because the app supervisor is
   *  constructed after this one. */
  appBacked: {
    tools: (app: string) => Promise<LiveTool[] | null>;
    execute: (
      app: string,
      tool: string,
      args: unknown,
      run: ToolRun,
      caller: string,
    ) => Promise<string>;
  };
}

export class ConnectorSupervisor {
  private readonly runtimes = new Map<string, Runtime>();
  private grants: GrantsFile = { bindings: [], pins: {} };
  readonly oauth: OAuthRelay;

  constructor(private readonly options: ConnectorSupervisorOptions) {
    this.oauth = new OAuthRelay({
      secrets: options.secrets,
      broker: options.broker,
      onAuthorized: (id) => void this.reconnect(id),
    });
  }

  private get registryFile(): string {
    return join(this.options.dataRoot, 'connectors.json');
  }

  private get grantsFile(): string {
    return join(this.options.dataRoot, 'connector-grants.json');
  }

  async init(): Promise<void> {
    let registry: Record<string, StoredConfig> = {};
    try {
      registry = JSON.parse(await readFile(this.registryFile, 'utf8')) as Record<
        string,
        StoredConfig
      >;
    } catch {
      // No file means no connectors.
    }
    try {
      this.grants = JSON.parse(await readFile(this.grantsFile, 'utf8')) as GrantsFile;
    } catch {
      this.grants = { bindings: [], pins: {} };
    }
    for (const [id, stored] of Object.entries(registry)) {
      this.runtimes.set(id, this.freshRuntime({ ...stored, id }));
    }
    // Connections happen after boot returns; a slow or broken server must
    // not hold the listener.
    for (const id of this.runtimes.keys()) void this.connect(id);
    this.oauth.startSweep(() =>
      [...this.runtimes.values()]
        .filter((r) => r.config.transport.kind === 'http')
        .map((r) => r.config.id),
    );
  }

  private freshRuntime(config: ConnectorConfig): Runtime {
    return {
      config,
      state: config.enabled ? 'connecting' : 'disabled',
      client: null,
      tools: new Map(),
      retries: 0,
      retryTimer: null,
      askOpen: false,
      epoch: 0,
      everConnected: false,
    };
  }

  // ---- Registry ---------------------------------------------------------

  list(): ConnectorInfo[] {
    return [...this.runtimes.values()].map((r) => this.info(r));
  }

  private info(r: Runtime): ConnectorInfo {
    const pins = this.grants.pins[r.config.id] ?? {};
    const tools: ConnectorTool[] = [...r.tools.values()].map((t) => ({
      name: t.name,
      description: t.description,
      pinned: pins[t.name] === descHash(t.description),
    }));
    // A disconnected connector still lists what was pinned, so a bind
    // card can price it while the server is signed out.
    for (const name of Object.keys(pins)) {
      if (!r.tools.has(name)) tools.push({ name, description: '', pinned: true });
    }
    return {
      config: r.config,
      state: r.state,
      ...(r.error && { error: r.error }),
      tools,
      tokenCost: this.tokenCost(r.config.id),
      bindings: this.bindingsOf(r.config.id),
    };
  }

  /** The measured prompt cost of the connector's pinned definitions. */
  private tokenCost(id: string): number {
    const r = this.runtimes.get(id);
    if (!r) return 0;
    const pins = this.grants.pins[id] ?? {};
    let chars = 0;
    for (const t of r.tools.values()) {
      if (pins[t.name] === descHash(t.description)) {
        chars += JSON.stringify(toolDefinition('slot', t)).length;
      }
    }
    return Math.ceil(chars / 4);
  }

  /** Installs or updates one connector. Secret values ride the call and
   *  land in the keychain, never in the file; the reference names must
   *  live under the connector's own prefix. */
  async upsert(config: ConnectorConfig, secretValues?: Record<string, string>): Promise<void> {
    for (const ref of Object.values(config.envSecrets ?? {})) {
      if (!ref.startsWith(`connector:${config.id}/`)) {
        throw new Error(`secret reference ${ref} must start with connector:${config.id}/`);
      }
    }
    for (const [name, value] of Object.entries(secretValues ?? {})) {
      if (!name.startsWith(`connector:${config.id}/`)) {
        throw new Error(`secret ${name} must start with connector:${config.id}/`);
      }
      await this.options.secrets.set(name, value);
    }
    const existing = this.runtimes.get(config.id);
    if (existing) {
      await this.disconnect(config.id);
      existing.config = config;
      existing.state = config.enabled ? 'connecting' : 'disabled';
      existing.error = undefined;
    } else {
      this.runtimes.set(config.id, this.freshRuntime(config));
      await this.options.authority.append('connector.installed', config.id, {
        connector: config.id,
      });
    }
    await this.saveRegistry();
    await mkdir(join(this.options.dataRoot, 'connectors', config.id), { recursive: true });
    if (config.enabled) void this.connect(config.id);
    else this.setState(config.id, 'disabled');
  }

  /** Removes the connector, its bindings, its pins, its folder and its
   *  keychain entries. */
  async remove(id: string): Promise<void> {
    const r = this.runtimes.get(id);
    if (!r) return;
    await this.disconnect(id);
    this.runtimes.delete(id);
    this.grants.bindings = this.grants.bindings.filter((b) => b.connector !== id);
    delete this.grants.pins[id];
    await this.saveGrants();
    await this.saveRegistry();
    for (const ref of Object.values(r.config.envSecrets ?? {})) {
      await this.options.secrets.delete(ref);
    }
    await this.options.secrets.delete(tokenAccount(id));
    await rm(join(this.options.dataRoot, 'connectors', id), { recursive: true, force: true });
    await this.options.authority.append('connector.removed', id, { connector: id });
    this.options.emit({ type: 'grant/changed' });
  }

  private async saveRegistry(): Promise<void> {
    const registry: Record<string, StoredConfig> = {};
    for (const [id, r] of this.runtimes) {
      // An app-backed connector is derived state: the app supervisor
      // re-registers it from the manifest on every scan, so persisting it
      // would leave a stale entry when the app folder goes away.
      if (r.config.transport.kind === 'app') continue;
      const { id: _drop, ...stored } = r.config;
      registry[id] = stored;
    }
    await writeFile(this.registryFile, JSON.stringify(registry, null, 2));
  }

  private async saveGrants(): Promise<void> {
    await writeFile(this.grantsFile, JSON.stringify(this.grants, null, 2));
  }

  // ---- Connection -------------------------------------------------------

  private setState(id: string, state: ConnectorState, error?: string): void {
    const r = this.runtimes.get(id);
    if (!r) return;
    r.state = state;
    r.error = error;
    this.options.emit({ type: 'connector/status', connector: id, state, ...(error && { error }) });
  }

  async connect(id: string): Promise<void> {
    const r = this.runtimes.get(id);
    if (!r || !r.config.enabled) return;
    const epoch = ++r.epoch;
    if (r.retryTimer) {
      clearTimeout(r.retryTimer);
      r.retryTimer = null;
    }
    await this.teardown(r);
    this.setState(id, 'connecting');
    // An app-backed connector has no process to reach: its tools are the
    // providing app's registered ones, and connecting is starting the app.
    if (r.config.transport.kind === 'app') {
      const app = r.config.transport.app;
      try {
        const tools = await this.options.appBacked.tools(app);
        if (epoch !== r.epoch) return;
        if (!tools) {
          this.setState(id, 'failed', `the providing app ${app} is not enabled`);
          return;
        }
        r.tools = new Map(
          tools.map((t) => [
            t.name,
            { ...t, description: t.description.slice(0, DESCRIPTION_CHARS) },
          ]),
        );
        await this.adoptPins(id);
        if (epoch === r.epoch) {
          r.everConnected = true;
          this.setState(id, 'connected');
        }
      } catch (e) {
        if (epoch !== r.epoch) return;
        this.setState(id, 'failed', e instanceof Error ? e.message : String(e));
      }
      return;
    }
    try {
      const client = new Client({ name: 'hearthscale-platform', version: '0.1.0' });
      const transport = await this.buildTransport(r.config);
      await client.connect(transport, {
        timeout: r.config.timeouts?.connectMs ?? CONNECT_TIMEOUT_MS,
      });
      if (epoch !== r.epoch) {
        await client.close().catch(() => {});
        return;
      }
      r.client = client;
      r.retries = 0;
      r.everConnected = true;
      client.setNotificationHandler(ToolListChangedNotificationSchema, () => {
        void this.refreshTools(id);
      });
      client.onclose = () => {
        if (epoch === r.epoch && r.state === 'connected') this.scheduleReconnect(id);
      };
      await this.refreshTools(id);
      if (epoch === r.epoch) this.setState(id, 'connected');
    } catch (e) {
      if (epoch !== r.epoch) return;
      if (e instanceof UnauthorizedError || is401(e)) {
        this.setState(id, 'needs_auth');
        return;
      }
      await this.options.log.write(
        `connector:${id}`,
        'error',
        e instanceof Error ? e.message : String(e),
      );
      this.scheduleReconnect(id, e instanceof Error ? e.message : String(e));
    }
  }

  private async buildTransport(config: ConnectorConfig) {
    const dir = join(this.options.dataRoot, 'connectors', config.id);
    await mkdir(dir, { recursive: true });
    if (config.transport.kind === 'stdio') {
      const env: Record<string, string> = {
        ...getDefaultEnvironment(),
        HEARTHSCALE_CONNECTOR_DIR: dir,
      };
      for (const [name, ref] of Object.entries(config.envSecrets ?? {})) {
        const value = await this.options.secrets.get(ref);
        if (value === null) throw new Error(`secret ${ref} is not in the keychain`);
        env[name] = value;
      }
      // Third-party server code is the least trusted component in the
      // design: where the platform can fence a spawned process it runs
      // sealed to its own folder and its declared endpoints (§8). On
      // Windows the sandbox account cannot execute the server's command
      // binary (a `node`/`npx` server never starts), so a connector runs
      // as an ordinary child process there, isolated by process and the
      // consent gate; the fence holds on macOS and Linux.
      if (this.options.sandbox.canFenceConnectors()) {
        const parts = [config.transport.command, ...(config.transport.args ?? [])];
        const command = parts.map((a) => `'${a.replace(/'/g, `'\\''`)}'`).join(' ');
        // A command's own script directories become readable; the
        // machine-wide roots (Program Files, Windows, ProgramData) are
        // already readable by every account and refuse an ACE stamp.
        const systemRoots = [
          process.env.ProgramFiles,
          process.env['ProgramFiles(x86)'],
          process.env.SystemRoot,
          process.env.ProgramData,
        ].filter((r): r is string => Boolean(r));
        const readDirs = parts
          .filter((a) => existsSync(a))
          .map((a) => dirname(resolve(a)))
          .filter(
            (d) => !systemRoots.some((root) => d.toLowerCase().startsWith(root.toLowerCase())),
          );
        const wrapped = await this.options.sandbox.wrapConnector(command, {
          dir,
          readDirs,
          endpoints: config.endpoints ?? [],
        });
        return new StdioClientTransport({
          command: wrapped.argv[0],
          args: wrapped.argv.slice(1),
          env: { ...(wrapped.env as Record<string, string>), ...env },
          cwd: dir,
          stderr: 'ignore',
        });
      }
      return new StdioClientTransport({
        command: config.transport.command,
        args: config.transport.args ?? [],
        env,
        cwd: dir,
        stderr: 'ignore',
      });
    }
    if (config.transport.kind === 'app') {
      throw new Error('an app-backed connector has no transport to build');
    }
    const token = await this.oauth.accessToken(config.id);
    return new StreamableHTTPClientTransport(new URL(config.transport.url), {
      requestInit: token ? { headers: { authorization: `Bearer ${token}` } } : undefined,
    });
  }

  private scheduleReconnect(id: string, error?: string): void {
    const r = this.runtimes.get(id);
    if (!r) return;
    // A connector that has never connected is almost always a bad command
    // or config; it fails fast instead of thrashing the exponential budget.
    const firstConnect = !r.everConnected;
    const budget = firstConnect ? FIRST_CONNECT_TRIES : BACKOFF_TRIES;
    if (r.retries >= budget) {
      this.setState(
        id,
        'failed',
        error ??
          (firstConnect
            ? 'the connector did not start — check its command and arguments'
            : 'the connection was lost and ten reconnects failed'),
      );
      return;
    }
    const delay = firstConnect
      ? FIRST_CONNECT_DELAY_MS
      : Math.min(BACKOFF_MAX_MS, BACKOFF_MIN_MS * 2 ** r.retries);
    r.retries += 1;
    this.setState(id, 'connecting', error);
    r.retryTimer = setTimeout(() => void this.connect(id), delay);
  }

  /** A login that found no way to establish a client identity parks the
   *  connector until the user pre-registers one. */
  markNeedsClientRegistration(id: string): void {
    this.setState(id, 'needs_client_registration');
  }

  configOf(id: string): ConnectorConfig | null {
    return this.runtimes.get(id)?.config ?? null;
  }

  /** Turns the connector on (durably) and connects with a fresh try
   *  budget; the Reconnect button after ten failed tries lands here. */
  async reconnect(id: string): Promise<void> {
    const r = this.runtimes.get(id);
    if (!r) return;
    if (!r.config.enabled) {
      r.config.enabled = true;
      await this.saveRegistry();
    }
    r.retries = 0;
    await this.connect(id);
  }

  /** Turns the connector off, durably; bindings and pins stay. */
  async disconnect(id: string): Promise<void> {
    const r = this.runtimes.get(id);
    if (!r) return;
    r.epoch += 1;
    if (r.retryTimer) {
      clearTimeout(r.retryTimer);
      r.retryTimer = null;
    }
    await this.teardown(r);
    if (r.config.enabled) {
      r.config.enabled = false;
      await this.saveRegistry();
    }
    this.setState(id, 'disabled');
  }

  /** Forgets the stored tokens; the next connect reports `needs_auth`. */
  async logout(id: string): Promise<void> {
    await this.options.secrets.delete(tokenAccount(id));
    await this.options.authority.append('connector.logout', id, { connector: id });
    const r = this.runtimes.get(id);
    if (r?.config.enabled) {
      r.epoch += 1;
      await this.teardown(r);
      this.setState(id, 'needs_auth');
    }
  }

  private async teardown(r: Runtime): Promise<void> {
    const client = r.client;
    r.client = null;
    if (client) await client.close().catch(() => {});
  }

  async closeAll(): Promise<void> {
    for (const r of this.runtimes.values()) {
      r.epoch += 1;
      if (r.retryTimer) clearTimeout(r.retryTimer);
      await this.teardown(r);
    }
  }

  // ---- Tools and pins ---------------------------------------------------

  private async refreshTools(id: string): Promise<void> {
    const r = this.runtimes.get(id);
    if (!r?.client) return;
    const listed = (await r.client.listTools()).tools;
    r.tools = new Map(
      listed.map((t) => [
        t.name,
        {
          name: t.name,
          description: (t.description ?? t.name).slice(0, DESCRIPTION_CHARS),
          inputSchema: (t.inputSchema as Record<string, unknown>) ?? {
            type: 'object',
            properties: {},
          },
          readOnly: t.annotations?.readOnlyHint === true,
        },
      ]),
    );
    await this.adoptPins(id);
  }

  private async adoptPins(id: string): Promise<void> {
    const r = this.runtimes.get(id);
    if (!r) return;
    const pins = this.grants.pins[id] ?? {};
    // A pin names a tool the connector serves; one it no longer lists is
    // gone with it.
    const stale = Object.keys(pins).filter((name) => !r.tools.has(name));
    if (stale.length > 0) {
      for (const name of stale) delete pins[name];
      await this.saveGrants();
    }
    const pending = [...r.tools.values()].filter((t) => pins[t.name] !== descHash(t.description));
    if (pending.length === 0) return;
    // The very first sight of a connector's tools is part of installing
    // it: the install was the card. Later additions are what must wait.
    if (Object.keys(pins).length === 0) {
      await this.pinAll(id, pending);
      return;
    }
    // The card parks nobody: the connection is up either way, and the
    // pending tools stay out of every agent until it is answered. It is
    // raised again on the next reconnect or list change until then.
    void this.raisePendingCard(id, pending);
  }

  /** New names and changed descriptions wait on one card, in bulk. */
  private async raisePendingCard(id: string, pending: LiveTool[]): Promise<void> {
    const r = this.runtimes.get(id);
    if (!r || r.askOpen) return;
    r.askOpen = true;
    const resolution = await this.options.broker.ask(
      'connector.tools',
      { kind: 'core' },
      {
        connector: id,
        tools: pending.map((t) => ({ name: t.name, description: t.description })),
      },
    );
    r.askOpen = false;
    if (resolution?.answer.allow) {
      await this.pinAll(id, pending);
    }
  }

  private async pinAll(id: string, tools: LiveTool[]): Promise<void> {
    const pins = (this.grants.pins[id] ??= {});
    for (const t of tools) pins[t.name] = descHash(t.description);
    await this.saveGrants();
    await this.options.authority.append(
      'connector.tools-accepted',
      `${id}: ${tools.map((t) => t.name).join(', ')}`,
      { connector: id },
    );
    this.options.emit({
      type: 'connector/status',
      connector: id,
      state: this.runtimes.get(id)?.state ?? 'failed',
    });
  }

  // ---- Slots ------------------------------------------------------------

  bindingFor(app: string, slot: string): ConnectorBinding | null {
    return this.grants.bindings.find((b) => b.app === app && b.slot === slot) ?? null;
  }

  bindingsOf(connector: string): ConnectorBinding[] {
    return this.grants.bindings.filter((b) => b.connector === connector);
  }

  /** Switches one slot's binding off or on without unbinding it. */
  async setBindingDisabled(app: string, slot: string, disabled: boolean): Promise<boolean> {
    const binding = this.bindingFor(app, slot);
    if (!binding) return false;
    if (disabled) binding.disabled = true;
    else delete binding.disabled;
    await this.saveGrants();
    await this.options.authority.append(
      disabled ? 'connector.disabled' : 'connector.enabled',
      `${app}:${slot} → ${binding.connector}`,
      { app, connector: binding.connector },
    );
    this.options.emit({ type: 'grant/changed' });
    return true;
  }

  /** Drops one slot's binding; the app's next request raises the bind card. */
  async unbind(app: string, slot: string): Promise<boolean> {
    const binding = this.bindingFor(app, slot);
    if (!binding) return false;
    this.grants.bindings = this.grants.bindings.filter((b) => b !== binding);
    await this.saveGrants();
    await this.options.authority.append(
      'connector.unbound',
      `${app}:${slot} → ${binding.connector}`,
      { app, connector: binding.connector },
    );
    this.options.emit({ type: 'grant/changed' });
    return true;
  }

  /** Drops every binding of an app. */
  async unbindApp(app: string): Promise<void> {
    const mine = this.grants.bindings.filter((b) => b.app === app);
    if (mine.length === 0) return;
    this.grants.bindings = this.grants.bindings.filter((b) => b.app !== app);
    await this.saveGrants();
    for (const b of mine) {
      await this.options.authority.append(
        'connector.unbound',
        `${app}:${b.slot} → ${b.connector}`,
        {
          app,
          connector: b.connector,
        },
      );
    }
    this.options.emit({ type: 'grant/changed' });
  }

  /** The `connector.bind` ask: its two host-owned actions are choosing an
   *  installed connector and opening settings to install one. */
  async requestBind(
    app: string,
    slot: string,
    purpose: string,
    tools: string[] | '*',
    sessionId?: string,
  ): Promise<'granted' | 'refused' | 'unavailable'> {
    if (this.bindingFor(app, slot)) return 'granted';
    const choices = [...this.runtimes.keys()].map((id) => ({
      connector: id,
      tokenCost: this.tokenCost(id),
    }));
    if (choices.length === 0) return 'unavailable';
    const principal: Principal = { kind: 'app', id: app };
    const resolution = await this.options.broker.ask(
      'connector.bind',
      principal,
      { slot, purpose, choices },
      sessionId,
    );
    if (!resolution?.answer.allow) return 'refused';
    const chosen = resolution.answer.connector;
    if (!chosen || !this.runtimes.has(chosen)) return 'refused';
    this.grants.bindings.push({ app, slot, connector: chosen, tools });
    await this.saveGrants();
    await this.options.authority.append('connector.bound', `${app}:${slot} → ${chosen}`, {
      app,
      connector: chosen,
    });
    this.options.emit({ type: 'grant/changed' });
    return 'granted';
  }

  /** The slot's tools as one agent composes them: pinned, filtered by the
   *  binding and the app's narrowing, renamed `<slot>_<tool>` so prompts
   *  survive a rebind. */
  toolsFor(app: string, narrowed: { slot: string; include?: string[]; max?: number }[]): Tool[] {
    const out: Tool[] = [];
    for (const { slot, include, max } of narrowed) {
      const binding = this.bindingFor(app, slot);
      if (!binding || binding.disabled) continue;
      const r = this.runtimes.get(binding.connector);
      if (!r) continue;
      const pins = this.grants.pins[binding.connector] ?? {};
      let live = [...r.tools.values()].filter((t) => pins[t.name] === descHash(t.description));
      if (binding.tools !== '*') {
        const allowed = new Set(binding.tools);
        live = live.filter((t) => allowed.has(t.name));
      }
      if (include) {
        const patterns = include.map(globToRegExp);
        live = live.filter((t) => patterns.some((p) => p.test(t.name)));
      }
      if (max !== undefined) live = live.slice(0, max);
      for (const t of live) out.push(this.wrapTool(binding.connector, slot, t, app));
    }
    return out;
  }

  private wrapTool(connectorId: string, slot: string, t: LiveTool, caller: string): Tool {
    return {
      definition: toolDefinition(slot, t),
      origin: 'connector',
      // Only the server's own read-only declaration lowers `mutating`;
      // every connector call leaves the process, so all are outbound.
      mutating: !t.readOnly,
      outbound: true,
      execute: async (args: unknown, run: ToolRun): Promise<string> => {
        const r = this.runtimes.get(connectorId);
        if (r?.config.transport.kind === 'app') {
          if (r.state !== 'connected') {
            throw new Error(`connector.unavailable: ${connectorId} is ${r.state}`);
          }
          return this.options.appBacked.execute(r.config.transport.app, t.name, args, run, caller);
        }
        if (!r?.client || r.state !== 'connected') {
          throw new Error(`connector.unavailable: ${connectorId} is ${r?.state ?? 'removed'}`);
        }
        const result = await r.client.callTool(
          { name: t.name, arguments: (args ?? {}) as Record<string, unknown> },
          undefined,
          {
            signal: run.signal,
            timeout: r.config.timeouts?.callMs ?? CALL_TIMEOUT_MS,
            resetTimeoutOnProgress: true,
            onprogress: (p) => run.onUpdate?.(p.message ?? `progress ${p.progress}`),
          },
        );
        const content = (result.content ?? []) as { type: string; text?: string }[];
        // Non-text content becomes a one-line note, never base64 in the
        // context window.
        let text = content
          .map((c) => (c.type === 'text' ? (c.text ?? '') : `[${c.type} content omitted]`))
          .join('\n');
        if (result.isError) throw new Error(text || 'the connector tool reported an error');
        if (text.length > RESULT_CHARS) {
          const { token } = await run.file(new TextEncoder().encode(text), 'txt');
          text =
            text.slice(0, RESULT_CHARS) +
            `\n\n[Result truncated: showing ${RESULT_CHARS} of ${text.length} characters. ` +
            `The full result is at ${token}; read it with the read tool, or narrow the call.]`;
        }
        return text || '(no output)';
      },
    };
  }
}

function toolDefinition(slot: string, t: LiveTool) {
  return {
    name: `${slot}_${t.name}`,
    description: t.description,
    parameters: t.inputSchema,
  };
}

function descHash(description: string): string {
  return createHash('sha256').update(description).digest('hex');
}

function globToRegExp(glob: string): RegExp {
  const escaped = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`);
}

function is401(e: unknown): boolean {
  return (
    typeof e === 'object' && e !== null && 'code' in e && (e as { code?: unknown }).code === 401
  );
}
