/**
 * The connector supervisor (`docs/PLATFORM.md` §8): install once,
 * authorize per app. Each connector is one configured MCP server the
 * daemon owns for the whole install — `<data>/connectors.json` holds the
 * registry, `<data>/connector-grants.json` the attachments and the
 * pinned tool set. A connector is attached to an app by the user,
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
} from '@hearthscale/contract';
import type { Tool, ToolRun } from '@hearthscale/agent';
import type { AuthorityLog } from './authority.ts';
import type { ConsentBroker } from './consent.ts';
import type { CoreSandbox } from './sandbox.ts';
import type { LocalLog } from './logs.ts';
import type { SecretStore } from './secrets.ts';
import { definitionCost } from './harness.ts';
import { insufficientScope, OAuthRelay, tokenAccount } from './oauth.ts';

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
  /** connector → the tool names the user switched off. A name here is
   *  never pinned and never offered as new, which is what makes the
   *  switch outlive a reconnect. */
  off: Record<string, string[]>;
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
  private grants: GrantsFile = { bindings: [], pins: {}, off: {} };
  readonly oauth: OAuthRelay;

  constructor(private readonly options: ConnectorSupervisorOptions) {
    this.oauth = new OAuthRelay({
      secrets: options.secrets,
      broker: options.broker,
      log: options.log,
      onAuthorized: (id) => void this.reconnect(id),
      onRefused: (id, reason) => this.setState(id, 'failed', reason),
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
      this.grants = { bindings: [], pins: {}, off: {} };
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
    const off = new Set(this.grants.off[r.config.id] ?? []);
    const tools: ConnectorTool[] = [...r.tools.values()].map((t) => ({
      name: t.name,
      description: t.description,
      pinned: pins[t.name] === descHash(t.description),
      off: off.has(t.name),
      tokens: definitionCost(toolDefinition(r.config.id, t)),
    }));
    // A disconnected connector still lists what was pinned, so a bind
    // card can price it while the server is signed out.
    for (const name of Object.keys(pins)) {
      if (!r.tools.has(name)) {
        tools.push({ name, description: '', pinned: true, off: false, tokens: 0 });
      }
    }
    return {
      config: r.config,
      state: r.state,
      ...(r.error && { error: r.error }),
      tools,
      tokenCost: tools.reduce((sum, t) => sum + (t.pinned ? t.tokens : 0), 0),
      bindings: this.bindingsOf(r.config.id),
    };
  }

  /** Installs or updates one connector. Secret values ride the call and
   *  land in the keychain, never in the file; the reference names must
   *  live under the connector's own prefix. */
  async upsert(config: ConnectorConfig, secretValues?: Record<string, string>): Promise<void> {
    if (config.transport.kind === 'http') {
      const authorization = Object.keys(config.transport.headers ?? {}).find(
        (name) => name.toLowerCase() === 'authorization',
      );
      if (authorization) {
        throw new Error(
          `the header ${authorization} is refused: an http connector's only credential is its OAuth token`,
        );
      }
    }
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
    await this.oauth.dropTokenForOtherScope(config.id, config.scope);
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
    delete this.grants.off[id];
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

  /** The stdio server processes alive right now, labelled by connector. */
  childPids(): { pid: number; label: string }[] {
    const out: { pid: number; label: string }[] = [];
    for (const [id, r] of this.runtimes) {
      const transport = r.client?.transport;
      if (transport instanceof StdioClientTransport && transport.pid) {
        out.push({ pid: transport.pid, label: `connector:${id}` });
      }
    }
    return out;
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
    const headers: Record<string, string> = {
      ...config.transport.headers,
      ...(token && { authorization: `Bearer ${token}` }),
    };
    // What the server is asked with is a fact a person checks when it
    // narrows or refuses; the bearer is the one header never written down.
    const listed = Object.entries(headers)
      .filter(([name]) => name.toLowerCase() !== 'authorization')
      .map(([name, value]) => `${name}: ${value}`);
    await this.options.log.write(
      `connector:${config.id}`,
      'info',
      `connecting to ${config.transport.url} with ${listed.join(', ') || 'no extra headers'}` +
        `${token ? ' and a bearer token' : ' and no bearer token'}`,
    );
    return new StreamableHTTPClientTransport(new URL(config.transport.url), {
      requestInit: { headers },
      // The transport keeps no response the caller can read, so the
      // scope a refusal names is taken where it arrives.
      fetch: async (url, init) => {
        const res = await fetch(url, init);
        const refusal = insufficientScope(res);
        if (refusal) this.setState(config.id, 'needs_auth', refusal);
        return res;
      },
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

  /** A connector that is not connected offers nothing: the tool list is
   *  what an agent composes, so it goes with the client. The pins survive
   *  in the grant store and the next connect adopts them again. */
  private async teardown(r: Runtime): Promise<void> {
    const client = r.client;
    r.client = null;
    r.tools.clear();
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
    const off = this.grants.off[id] ?? [];
    // A pin and an off name each name a tool the connector serves; one it
    // no longer lists is gone with both.
    const stalePins = Object.keys(pins).filter((name) => !r.tools.has(name));
    const liveOff = off.filter((name) => r.tools.has(name));
    if (stalePins.length > 0 || liveOff.length < off.length) {
      for (const name of stalePins) delete pins[name];
      if (liveOff.length > 0) this.grants.off[id] = liveOff;
      else delete this.grants.off[id];
      await this.saveGrants();
    }
    const switched = new Set(liveOff);
    const pending = [...r.tools.values()].filter(
      (t) => !switched.has(t.name) && pins[t.name] !== descHash(t.description),
    );
    if (pending.length === 0) return;
    // The very first sight of a connector's tools is part of installing
    // it: the install was the card. Later additions are what must wait,
    // and a switched-off tool is proof the connector has been seen.
    if (Object.keys(pins).length === 0 && switched.size === 0) {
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

  /** Switches one of a connector's tools off or on. Off deletes the pin,
   *  which is what takes the definition out of every agent and drops its
   *  token cost, and remembers the name so the next listing does not
   *  offer it as new. On forgets the name and pins the description the
   *  server serves now, so the user accepts the description that is live.
   *  Only switching on needs the connector to be listing the tool. */
  async setToolOn(id: string, name: string, on: boolean): Promise<boolean> {
    const r = this.runtimes.get(id);
    if (!r) return false;
    const pins = (this.grants.pins[id] ??= {});
    const off = this.grants.off[id] ?? [];
    if (on) {
      const tool = r.tools.get(name);
      if (!tool) return false;
      const kept = off.filter((n) => n !== name);
      if (kept.length > 0) this.grants.off[id] = kept;
      else delete this.grants.off[id];
      pins[name] = descHash(tool.description);
    } else {
      delete pins[name];
      if (!off.includes(name)) this.grants.off[id] = [...off, name];
    }
    await this.saveGrants();
    await this.options.authority.append(
      on ? 'connector.tools-accepted' : 'connector.tool-off',
      `${id}: ${name}`,
      { connector: id },
    );
    this.options.emit({ type: 'grant/changed' });
    return true;
  }

  // ---- Attachments ------------------------------------------------------

  bindingFor(app: string, connector: string): ConnectorBinding | null {
    return this.grants.bindings.find((b) => b.app === app && b.connector === connector) ?? null;
  }

  bindingsFor(app: string): ConnectorBinding[] {
    return this.grants.bindings.filter((b) => b.app === app);
  }

  /** Attaches an installed connector to an app, or detaches it. */
  async setAttached(app: string, connector: string, attached: boolean): Promise<boolean> {
    const held = this.bindingFor(app, connector);
    if (attached) {
      if (held) return true;
      if (!this.runtimes.has(connector)) return false;
      this.grants.bindings.push({ app, connector });
    } else {
      if (!held) return true;
      this.grants.bindings = this.grants.bindings.filter((b) => b !== held);
    }
    await this.saveGrants();
    await this.options.authority.append(
      attached ? 'connector.attached' : 'connector.detached',
      `${connector} → ${app}`,
      { app, connector },
    );
    this.options.emit({ type: 'grant/changed' });
    return true;
  }

  bindingsOf(connector: string): ConnectorBinding[] {
    return this.grants.bindings.filter((b) => b.connector === connector);
  }

  /** Switches an attachment off or on without detaching it. */
  async setBindingDisabled(app: string, connector: string, disabled: boolean): Promise<boolean> {
    const binding = this.bindingFor(app, connector);
    if (!binding) return false;
    if (disabled) binding.disabled = true;
    else delete binding.disabled;
    await this.saveGrants();
    await this.options.authority.append(
      disabled ? 'connector.disabled' : 'connector.enabled',
      `${connector} → ${app}`,
      { app, connector },
    );
    this.options.emit({ type: 'grant/changed' });
    return true;
  }

  /** Detaches every connector of an app. */
  async detachApp(app: string): Promise<void> {
    const mine = this.grants.bindings.filter((b) => b.app === app);
    if (mine.length === 0) return;
    this.grants.bindings = this.grants.bindings.filter((b) => b.app !== app);
    await this.saveGrants();
    for (const b of mine) {
      await this.options.authority.append('connector.detached', `${b.connector} → ${app}`, {
        app,
        connector: b.connector,
      });
    }
    this.options.emit({ type: 'grant/changed' });
  }

  /** Every attached, enabled connector's pinned tools, as one agent
   *  composes them, each renamed `<connector>_<tool>`. */
  toolsFor(app: string): Tool[] {
    const out: Tool[] = [];
    for (const binding of this.bindingsFor(app)) {
      if (binding.disabled) continue;
      const r = this.runtimes.get(binding.connector);
      if (!r) continue;
      const pins = this.grants.pins[binding.connector] ?? {};
      for (const t of r.tools.values()) {
        if (pins[t.name] !== descHash(t.description)) continue;
        out.push(this.wrapTool(binding.connector, t, app));
      }
    }
    return out;
  }

  private wrapTool(connectorId: string, t: LiveTool, caller: string): Tool {
    return {
      definition: toolDefinition(connectorId, t),
      origin: 'connector',
      connector: connectorId,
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

function toolDefinition(connector: string, t: LiveTool) {
  return {
    name: `${connector}_${t.name}`,
    description: t.description,
    parameters: t.inputSchema,
  };
}

function descHash(description: string): string {
  return createHash('sha256').update(description).digest('hex');
}

function is401(e: unknown): boolean {
  return (
    typeof e === 'object' && e !== null && 'code' in e && (e as { code?: unknown }).code === 401
  );
}
