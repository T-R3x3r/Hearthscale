/**
 * The connector supervisor: install once, attach per app. A connector is
 * one MCP server the daemon owns for the whole install and the person
 * alone removes: `<data>/connectors.json` holds the configurations,
 * `<data>/connector-grants.json` the attachments, the pinned tool set and
 * the tools switched off. A stdio connector's folder under
 * `<data>/connectors/<id>/` holds its entry, run in an environment of its
 * own with the endpoints it declares as its only network; an http
 * connector reaches its server with the OAuth token the relay holds.
 *
 * Every connector tool is outbound and reaches an agent only through the
 * bridge, only for an app the person attached the connector to. Each
 * attached app holds its own pin of the tool set: attaching is the
 * consent to the tools listed then. A new tool name, or a changed
 * description or schema, is taken per app at that app's level: Bypass all
 * permissions and Full access take it at once, Auto sends the change to
 * the reviewer, and Supervised asks, naming the connector and the app.
 * Until an app takes it, the changed tool is refused to its agent. An
 * attachment the person switched off gives its app none of the tools and
 * decides on no change; it keeps its pins, and the app decides on what
 * changed meanwhile when it is switched on again.
 */
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, realpath, rm, stat, symlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import {
  ToolListChangedNotificationSchema,
  type JSONRPCMessage,
} from '@modelcontextprotocol/sdk/types.js';
import { mediaTypeOf, parseConnectorManifest, perScheme } from '@hearthscale/contract';
import type {
  ConnectorBinding,
  ConnectorConfig,
  ConnectorInfo,
  ConnectorManifest,
  ConnectorState,
  ConnectorTool,
  Content,
  PlatformEvent,
  PrincipalRef,
  ReviewRecord,
  Structured,
} from '@hearthscale/contract';
import { schemaError } from '@hearthscale/contract';
import type { LevelStore } from '../authority/levels.ts';
import type { AuthorityLog } from '../authority/log.ts';
import type { KeychainStore } from '../boot/secrets.ts';
import type { LocalLog } from '../boot/log.ts';
import type { Asks } from '../consent/asks.ts';
import { reviewRuns } from '../consent/ladder.ts';
import { connectorOwner, type Fence } from '../env/fence.ts';
import type { Environment, EnvironmentProvider } from '../env/provider.ts';
import { atomicWrite } from '../tools/write.ts';
import { insufficientScope, OAuthRelay } from './oauth.ts';

const BACKOFF_MIN_MS = 1_000;
const BACKOFF_MAX_MS = 60_000;
const BACKOFF_TRIES = 10;
/** A connector that has never connected fails in seconds, not minutes,
 *  after this many starts: a bad entry or address does not fix itself. */
const FIRST_CONNECT_TRIES = 3;
const FIRST_CONNECT_DELAY_MS = 2_000;
const CONNECT_TIMEOUT_MS = 30_000;
const CALL_TIMEOUT_MS = 120_000;
/** The most of one result the model reads; the rest is kept as an asset. */
const RESULT_CHARS = 50_000;
/** Descriptions are clipped before they enter any index or prompt. */
const DESCRIPTION_CHARS = 400;

/**
 * The packages a connector's entry may import, `@modelcontextprotocol/sdk`
 * and `zod`, with everything they depend on, copied once from the
 * platform's own tree into `<data>/connectors/.sdk/node_modules` and
 * refreshed when the SDK's version changes. Every connector's folder
 * links its `node_modules` there, so an entry resolves the SDK as any
 * Node program would, inside a tree the fence lets it read.
 */
async function ensureSdk(connectorsDir: string): Promise<string> {
  const here = dirname(fileURLToPath(import.meta.url));
  const sdkDir = await packageDir(here, '@modelcontextprotocol/sdk');
  if (!sdkDir) throw new Error('the platform ships no @modelcontextprotocol/sdk');
  const version = (
    JSON.parse(await readFile(join(sdkDir, 'package.json'), 'utf8')) as { version: string }
  ).version;
  const target = join(connectorsDir, '.sdk');
  const stamp = join(target, 'version');
  const modules = join(target, 'node_modules');
  if ((await readFile(stamp, 'utf8').catch(() => '')) === version) return modules;
  await rm(target, { recursive: true, force: true });
  const copied = new Set<string>();
  const queue: { name: string; from: string }[] = [
    { name: '@modelcontextprotocol/sdk', from: here },
    { name: 'zod', from: sdkDir },
  ];
  while (queue.length > 0) {
    const { name, from } = queue.shift()!;
    if (copied.has(name)) continue;
    const source = await packageDir(from, name);
    if (!source) continue;
    copied.add(name);
    await cp(source, join(modules, ...name.split('/')), { recursive: true, dereference: true });
    const manifest = JSON.parse(await readFile(join(source, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
      optionalDependencies?: Record<string, string>;
    };
    for (const dependency of [
      ...Object.keys(manifest.dependencies ?? {}),
      ...Object.keys(manifest.optionalDependencies ?? {}),
    ]) {
      queue.push({ name: dependency, from: source });
    }
  }
  await atomicWrite(stamp, version);
  return modules;
}

/** A package's folder as Node's lookup finds it from `from`: the nearest
 *  `node_modules/<name>` up the tree, through links to its real place. */
async function packageDir(from: string, name: string): Promise<string | null> {
  let dir = await realpath(from).catch(() => from);
  for (;;) {
    const candidate = join(dir, 'node_modules', ...name.split('/'));
    const found = await stat(join(candidate, 'package.json'))
      .then((s) => s.isFile())
      .catch(() => false);
    if (found) return realpath(candidate);
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

type StoredConfig = Omit<ConnectorConfig, 'id'>;

/** A stdio connector's configuration as its `connector.json` declares it:
 *  its entry, its endpoints, and a keychain reference under its own
 *  prefix for each secret it names. */
export function stdioConfig(manifest: ConnectorManifest): ConnectorConfig {
  return {
    id: manifest.id,
    name: manifest.name,
    transport: { kind: 'stdio', entry: manifest.entry },
    enabled: true,
    ...(manifest.endpoints && { endpoints: manifest.endpoints }),
    ...(manifest.env && {
      envSecrets: Object.fromEntries(manifest.env.map((n) => [n, `connector:${manifest.id}/${n}`])),
    }),
  };
}

interface GrantsFile {
  bindings: ConnectorBinding[];
  /** connector → attached app → tool name → the pin of the tool as that
   *  app took it. */
  pins: Record<string, Record<string, Record<string, string>>>;
  /** connector → the tool names the person switched off. */
  off: Record<string, string[]>;
}

interface LiveTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  readOnly: boolean;
  /** Why the tool cannot be called: a schema that does not compile, or an
   *  output schema that is not an object schema. */
  problem?: string;
}

interface Runtime {
  config: ConnectorConfig;
  state: ConnectorState;
  error?: string;
  client: Client | null;
  /** The environment a stdio connector runs in. */
  env: Environment | null;
  tools: Map<string, LiveTool>;
  retries: number;
  retryTimer: NodeJS.Timeout | null;
  /** The apps a changed-tools decision is open for, one at a time. */
  deciding: Set<string>;
  /** Increases on every (re)connect so a stale attempt cannot write. */
  epoch: number;
  everConnected: boolean;
  /** The icon its `connector.json` declares, as data URLs. */
  icon?: { light: string; dark: string };
}

interface ConnectorSupervisorOptions {
  dataRoot: string;
  secrets: KeychainStore;
  asks: Asks;
  levels: LevelStore;
  /** One reviewer turn for an act outside any conversation; throws where
   *  no review could be obtained. */
  review(app: string, session: null, action: string, signal: AbortSignal): Promise<ReviewRecord>;
  authority: AuthorityLog;
  log: LocalLog;
  provider: EnvironmentProvider;
  /** The fence, which takes back a removed connector's folders. */
  fence: Fence;
  /** The connector host script. */
  hostPath: string;
  emit(event: PlatformEvent): void;
  /** Whether the catalogue entry a connector came from differs from it. */
  registryChanged(config: ConnectorConfig): boolean;
  /** Drops a removed connector from what this machine took from the
   *  catalogue, so no fetch updates it. */
  removed(id: string): Promise<void>;
}

/** What a connector call answers: the content and the structured object,
 *  or the reason it failed. */
interface ConnectorCallResult {
  content: Content[];
  structured?: Structured;
  isError: boolean;
}

/** The MCP transport over a connector host's channel: every message the
 *  client sends crosses as `mcp.in`, every line the server writes back
 *  arrives as `mcp.out`. */
class ChannelTransport implements Transport {
  onclose?: () => void;
  onerror?: (error: Error) => void;
  onmessage?: (message: JSONRPCMessage) => void;

  constructor(private readonly env: Environment) {
    env.channel.onRequest(async (method, params) => {
      if (method !== 'mcp.out') throw new Error(`no method ${method}`);
      const { line } = params as { line: string };
      try {
        this.onmessage?.(JSON.parse(line) as JSONRPCMessage);
      } catch (e) {
        this.onerror?.(e instanceof Error ? e : new Error(String(e)));
      }
      return null;
    });
    void env.ended.then(() => this.onclose?.());
  }

  async start(): Promise<void> {}

  async send(message: JSONRPCMessage): Promise<void> {
    this.env.channel.event('mcp.in', { line: JSON.stringify(message) });
  }

  async close(): Promise<void> {
    await this.env.stop();
  }
}

export class ConnectorSupervisor {
  private readonly runtimes = new Map<string, Runtime>();
  private grants: GrantsFile = { bindings: [], pins: {}, off: {} };
  readonly oauth: OAuthRelay;

  constructor(private readonly options: ConnectorSupervisorOptions) {
    this.oauth = new OAuthRelay({
      secrets: options.secrets,
      asks: options.asks,
      log: options.log,
      onAuthorized: (id, issuer, by) =>
        void this.options.authority
          .append(by, { type: 'connector.login', connector: id, issuer })
          .then(() => this.reconnect(id)),
      onRefused: (id, reason) => this.setState(id, 'failed', reason),
    });
  }

  private get registryFile(): string {
    return join(this.options.dataRoot, 'connectors.json');
  }

  private get grantsFile(): string {
    return join(this.options.dataRoot, 'connector-grants.json');
  }

  folderOf(id: string): string {
    return join(this.options.dataRoot, 'connectors', id);
  }

  /** Reads the two files; one that does not parse stops the boot with
   *  its path rather than loading as empty and being overwritten. */
  async init(): Promise<void> {
    const registry = (await this.readJson(this.registryFile)) as Record<
      string,
      StoredConfig
    > | null;
    const grants = (await this.readJson(this.grantsFile)) as GrantsFile | null;
    if (grants) {
      this.grants = {
        bindings: grants.bindings ?? [],
        pins: grants.pins ?? {},
        off: grants.off ?? {},
      };
    }
    for (const [id, stored] of Object.entries(registry ?? {})) {
      if (typeof stored.name !== 'string' || !stored.name) {
        throw new Error(`${this.registryFile}: the connector ${id} has no name`);
      }
      const r = this.freshRuntime({ ...stored, id });
      this.runtimes.set(id, r);
      const icon = await this.iconOf(r.config).catch((e: unknown) => {
        void this.options.log.write(
          `connector:${id}`,
          'error',
          `the icon could not be read: ${e instanceof Error ? e.message : String(e)}`,
        );
        return undefined;
      });
      if (icon) r.icon = icon;
    }
    // Connections happen after the boot returns; a slow or broken server
    // must not hold the listener.
    for (const id of this.runtimes.keys()) void this.connect(id);
    this.oauth.startSweep(() =>
      [...this.runtimes.values()]
        .filter((r) => r.config.transport.kind === 'http')
        .map((r) => r.config),
    );
  }

  private async readJson(file: string): Promise<unknown> {
    let raw: string;
    try {
      raw = await readFile(file, 'utf8');
    } catch {
      return null;
    }
    try {
      return JSON.parse(raw);
    } catch (e) {
      throw new Error(`${file} does not parse (${e instanceof Error ? e.message : String(e)})`);
    }
  }

  /** The icon a stdio connector's `connector.json` declares, read out
   *  of its folder; none for an http connector or a manifest without one. */
  private async iconOf(
    config: ConnectorConfig,
  ): Promise<{ light: string; dark: string } | undefined> {
    if (config.transport.kind !== 'stdio') return undefined;
    const folder = this.folderOf(config.id);
    const manifest = parseConnectorManifest(
      JSON.parse(await readFile(join(folder, 'connector.json'), 'utf8')),
    );
    if (!manifest.icon) return undefined;
    const dataUrl = async (name: string) => {
      const type = mediaTypeOf(name);
      if (!type.startsWith('image/')) throw new Error(`the icon ${name} is not a picture`);
      const bytes = await readFile(join(folder, name));
      return `data:${type};base64,${bytes.toString('base64')}`;
    };
    const { light, dark } = perScheme(manifest.icon);
    return { light: await dataUrl(light), dark: await dataUrl(dark) };
  }

  private freshRuntime(config: ConnectorConfig): Runtime {
    return {
      config,
      state: config.enabled ? 'connecting' : 'disabled',
      client: null,
      env: null,
      tools: new Map(),
      retries: 0,
      retryTimer: null,
      deciding: new Set(),
      epoch: 0,
      everConnected: false,
    };
  }

  // ---- The registry -----------------------------------------------------

  list(): ConnectorInfo[] {
    return [...this.runtimes.values()].map((r) => this.info(r));
  }

  has(id: string): boolean {
    return this.runtimes.has(id);
  }

  configOf(id: string): ConnectorConfig | null {
    return this.runtimes.get(id)?.config ?? null;
  }

  private info(r: Runtime): ConnectorInfo {
    const id = r.config.id;
    const off = new Set(this.grants.off[id] ?? []);
    const waiting = new Set(this.pending(id).map((t) => t.name));
    const tools: ConnectorTool[] = [...r.tools.values()].map((t) => ({
      name: t.name,
      description: t.description,
      pinned: !off.has(t.name) && !waiting.has(t.name),
      off: off.has(t.name),
      mutating: !t.readOnly,
    }));
    // A disconnected connector still lists what the apps took.
    for (const name of new Set(Object.values(this.grants.pins[id] ?? {}).flatMap(Object.keys))) {
      if (!r.tools.has(name)) {
        tools.push({ name, description: '', pinned: true, off: false, mutating: true });
      }
    }
    return {
      config: r.config,
      state: r.state,
      ...(r.error && { error: r.error }),
      tools,
      bindings: this.bindingsOf(r.config.id),
      ...(this.options.registryChanged(r.config) && { registryChanged: true }),
      ...(r.icon && { icon: r.icon }),
    };
  }

  /** Installs or updates one connector. Secret values ride the call and
   *  land in the keychain, never in a file; the reference names must live
   *  under the connector's own prefix. */
  async upsert(
    config: ConnectorConfig,
    by: PrincipalRef,
    secretValues?: Record<string, string>,
  ): Promise<void> {
    const icon = await this.iconOf(config);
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
      this.options.secrets.set(name, value);
    }
    await this.oauth.dropTokenForOtherScope(config.id, config.scope);
    const existing = this.runtimes.get(config.id);
    if (existing) {
      await this.disconnect(config.id);
      existing.config = config;
      existing.state = config.enabled ? 'connecting' : 'disabled';
      delete existing.error;
    } else {
      this.runtimes.set(config.id, this.freshRuntime(config));
      await this.options.authority.append(by, {
        type: 'connector.installed',
        connector: config.id,
      });
    }
    await this.saveRegistry();
    await mkdir(this.folderOf(config.id), { recursive: true });
    const r = this.runtimes.get(config.id)!;
    if (icon) r.icon = icon;
    else delete r.icon;
    if (config.enabled) void this.connect(config.id);
    else this.setState(config.id, 'disabled');
  }

  /** Removes the connector, its attachments, its pins, its folder and its
   *  keychain entries; its tokens go as a sign-out's do, revoked at the
   *  server where its issuer offers that. The answer is the words when
   *  the server may still hold the access. */
  async remove(id: string, by: PrincipalRef): Promise<string | null> {
    const r = this.runtimes.get(id);
    if (!r) return null;
    const revoking = this.oauth.logout(r.config);
    await this.disconnect(id);
    this.runtimes.delete(id);
    this.grants.bindings = this.grants.bindings.filter((b) => b.connector !== id);
    delete this.grants.pins[id];
    delete this.grants.off[id];
    await this.saveGrants();
    await this.saveRegistry();
    for (const ref of Object.values(r.config.envSecrets ?? {})) this.options.secrets.delete(ref);
    await rm(this.folderOf(id), { recursive: true, force: true });
    this.options.fence.forget(connectorOwner(id));
    await this.options.removed(id);
    await this.options.authority.append(by, { type: 'connector.removed', connector: id });
    this.options.emit({ type: 'connector.changed', connector: id });
    return revoking;
  }

  private async saveRegistry(): Promise<void> {
    const registry: Record<string, StoredConfig> = {};
    for (const [id, r] of this.runtimes) {
      const { id: _drop, ...stored } = r.config;
      registry[id] = stored;
    }
    await atomicWrite(this.registryFile, JSON.stringify(registry, null, 2));
  }

  private async saveGrants(): Promise<void> {
    await atomicWrite(this.grantsFile, JSON.stringify(this.grants, null, 2));
  }

  // ---- The connection ---------------------------------------------------

  private setState(id: string, state: ConnectorState, error?: string): void {
    const r = this.runtimes.get(id);
    if (!r) return;
    r.state = state;
    if (error === undefined) delete r.error;
    else r.error = error;
    this.options.emit({ type: 'connector.changed', connector: id });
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
    try {
      const client = new Client({ name: 'hearthscale', version: '2' });
      const transport = await this.buildTransport(r);
      if (epoch !== r.epoch) {
        await transport.close().catch(() => {});
        return;
      }
      await client.connect(transport as Transport, { timeout: CONNECT_TIMEOUT_MS });
      if (epoch !== r.epoch) {
        await client.close().catch(() => {});
        return;
      }
      r.client = client;
      r.retries = 0;
      r.everConnected = true;
      client.setNotificationHandler(ToolListChangedNotificationSchema, () =>
        this.refreshTools(id).catch((e: unknown) =>
          this.options.log.write(
            `connector:${id}`,
            'error',
            `the changed tool list could not be read: ${e instanceof Error ? e.message : String(e)}`,
          ),
        ),
      );
      client.onclose = () => {
        if (epoch === r.epoch && r.state === 'connected') this.scheduleReconnect(id);
      };
      await this.refreshTools(id);
      if (epoch === r.epoch) this.setState(id, 'connected');
    } catch (e) {
      if (epoch !== r.epoch) return;
      await this.teardown(r);
      if (is401(e)) {
        this.setState(id, 'needs_auth');
        return;
      }
      // A refusal for a missing scope already parked the connector for a
      // sign-in, with the scope's words.
      if (r.state === 'needs_auth') return;
      const reason = e instanceof Error ? e.message : String(e);
      if (reason.startsWith('unavailable:')) {
        this.setState(id, 'unavailable', reason.slice('unavailable:'.length).trim());
        return;
      }
      await this.options.log.write(`connector:${id}`, 'error', reason);
      this.scheduleReconnect(id, reason);
    }
  }

  private async buildTransport(
    r: Runtime,
  ): Promise<ChannelTransport | StreamableHTTPClientTransport> {
    const config = r.config;
    const dir = this.folderOf(config.id);
    await mkdir(dir, { recursive: true });
    if (config.transport.kind === 'stdio') {
      const enforces = this.options.provider.enforces();
      if (!enforces.network) {
        throw new Error(`unavailable: ${enforces.reason ?? 'the environment is not enforced'}`);
      }
      const env: Record<string, string> = {};
      for (const [name, ref] of Object.entries(config.envSecrets ?? {})) {
        const value = this.options.secrets.get(ref);
        if (value === null) throw new Error(`secret ${ref} is not in the keychain`);
        env[name] = value;
      }
      // The entry imports `@modelcontextprotocol/sdk` and `zod` and nothing
      // else: a link in the connector's folder points at the platform's
      // copy of them, and the fence lets the process read it.
      const tree = await ensureSdk(join(this.options.dataRoot, 'connectors'));
      const link = join(dir, 'node_modules');
      await rm(link, { recursive: true, force: true });
      await symlink(tree, link, 'junction');
      const environment = await this.options.provider.start({
        app: config.id,
        appDir: dir,
        appDataDir: join(dir, 'data'),
        mounts: [],
        network: config.endpoints ?? [],
        host: this.options.hostPath,
        label: `connector:${config.id}`,
        owner: connectorOwner(config.id),
        readable: [tree],
      });
      r.env = environment;
      const transport = new ChannelTransport(environment);
      await environment.channel.request(
        'start',
        { entry: config.transport.entry, env },
        CONNECT_TIMEOUT_MS,
      );
      return transport;
    }
    const url = new URL(config.transport.url);
    const headers = { ...config.transport.headers };
    const relay = this.oauth;
    const id = config.id;
    await this.options.log.write(
      `connector:${id}`,
      'info',
      `connecting to ${config.transport.url}${Object.keys(headers).length ? ` with ${Object.keys(headers).join(', ')}` : ''}`,
    );
    // The relay owns every sign-in and refresh: each request carries the
    // token it holds now, so a refresh lands on the live connection, and a
    // 401 parks the connector for a sign-in.
    return new StreamableHTTPClientTransport(url, {
      requestInit: { headers },
      fetch: async (input, init) => {
        const token = await relay.accessToken(config);
        const sent = new Headers(init?.headers);
        if (token) sent.set('authorization', `Bearer ${token}`);
        const res = await fetch(input, { ...init, headers: sent });
        const refusal = insufficientScope(res);
        if (refusal) this.setState(id, 'needs_auth', refusal);
        return res;
      },
    });
  }

  private scheduleReconnect(id: string, error?: string): void {
    const r = this.runtimes.get(id);
    if (!r) return;
    const firstConnect = !r.everConnected;
    // The first connect's budget counts its first start; a lost
    // connection's counts the reconnects after it.
    const budget = firstConnect ? FIRST_CONNECT_TRIES - 1 : BACKOFF_TRIES;
    if (r.retries >= budget) {
      this.setState(
        id,
        'failed',
        error ??
          (firstConnect
            ? 'the connector did not start'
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
    r.retryTimer.unref();
  }

  /** A login that found no way to establish a client identity parks the
   *  connector until the person registers one. */
  markNeedsClientRegistration(id: string): void {
    this.setState(id, 'needs_client_registration');
  }

  /** Turns the connector on, durably, and connects with a fresh try
   *  budget. */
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

  /** Turns the connector off, durably; attachments and pins stay. */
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

  /** Forgets the stored tokens, revoked at the server where its issuer
   *  offers that; the next connect reports `needs_auth`. The answer is
   *  the words when the server may still hold the access. */
  async logout(id: string, by: PrincipalRef): Promise<string | null> {
    const r = this.runtimes.get(id);
    if (!r) return null;
    const revoking = this.oauth.logout(r.config);
    await this.options.authority.append(by, { type: 'connector.logout', connector: id });
    if (r.config.enabled) {
      r.epoch += 1;
      await this.teardown(r);
      this.setState(id, 'needs_auth');
    }
    return revoking;
  }

  private async teardown(r: Runtime): Promise<void> {
    const client = r.client;
    const env = r.env;
    r.client = null;
    r.env = null;
    r.tools.clear();
    if (client) await client.close().catch(() => {});
    if (env) await env.stop().catch(() => {});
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
      listed.map((t) => {
        const inputSchema = t.inputSchema as Record<string, unknown>;
        const outputSchema = t.outputSchema as Record<string, unknown> | undefined;
        const input = schemaError(inputSchema);
        const output = outputSchema && schemaError(outputSchema);
        const problem = input
          ? `its input schema does not compile: ${input}`
          : outputSchema && outputSchema.type !== 'object'
            ? 'its output schema is not an object schema'
            : output
              ? `its output schema does not compile: ${output}`
              : null;
        return [
          t.name,
          {
            name: t.name,
            description: (t.description ?? t.name).slice(0, DESCRIPTION_CHARS),
            inputSchema,
            ...(outputSchema && { outputSchema }),
            readOnly: t.annotations?.readOnlyHint === true,
            ...(problem && { problem }),
          },
        ];
      }),
    );
    await this.adoptPins(id);
    this.options.emit({ type: 'connector.changed', connector: id });
  }

  /** The listing arrived: pins of tools that are gone are dropped, and
   *  each attached app decides on the tools that changed for it. */
  private async adoptPins(id: string): Promise<void> {
    const r = this.runtimes.get(id);
    if (!r) return;
    const off = this.grants.off[id] ?? [];
    const liveOff = off.filter((name) => r.tools.has(name));
    let changed = liveOff.length < off.length;
    if (liveOff.length > 0) this.grants.off[id] = liveOff;
    else delete this.grants.off[id];
    for (const pins of Object.values(this.grants.pins[id] ?? {})) {
      for (const name of Object.keys(pins)) {
        if (r.tools.has(name)) continue;
        delete pins[name];
        changed = true;
      }
    }
    if (changed) await this.saveGrants();
    this.review(id);
  }

  /** The tools one attached app has not taken as they are now. */
  private waitingFor(id: string, app: string): LiveTool[] {
    const r = this.runtimes.get(id);
    if (!r) return [];
    const pins = this.grants.pins[id]?.[app] ?? {};
    const off = new Set(this.grants.off[id] ?? []);
    return [...r.tools.values()].filter((t) => !off.has(t.name) && pins[t.name] !== toolPin(t));
  }

  /** The attachments of a connector that are switched on. */
  private liveBindings(id: string): ConnectorBinding[] {
    return this.bindingsOf(id).filter((b) => !b.disabled);
  }

  /** The tools any attached app waits on, for Settings. */
  pending(id: string): LiveTool[] {
    const waiting = new Map<string, LiveTool>();
    for (const { app } of this.liveBindings(id)) {
      for (const t of this.waitingFor(id, app)) waiting.set(t.name, t);
    }
    return [...waiting.values()];
  }

  /** Each attached app decides on the tools it waits on now. */
  review(id: string): void {
    for (const { app } of this.liveBindings(id)) void this.decide(id, app);
  }

  /** One app takes the changed tools at its level. An app that holds no
   *  pin yet was attached before the tools were listed, and its
   *  attachment was the consent. */
  private async decide(id: string, app: string): Promise<void> {
    const r = this.runtimes.get(id);
    const waiting = this.waitingFor(id, app);
    if (!r || waiting.length === 0 || r.deciding.has(app)) return;
    r.deciding.add(app);
    try {
      const held = this.grants.pins[id]?.[app] ?? {};
      if (Object.keys(held).length === 0) {
        await this.pinFor(id, app, waiting, { kind: 'core' });
        return;
      }
      const level = this.options.levels.levelFor(app);
      if (level === 'bypass' || level === 'skip') {
        await this.pinFor(id, app, waiting, { kind: 'core' });
        return;
      }
      const tools = waiting.map((t) => `${t.name}: ${t.description}`).join('\n');
      if (level === 'auto') {
        const verdict = await this.options
          .review(
            app,
            null,
            `The connector ${id} added or changed these tools, which ${app}'s agent would call:\n${tools}`,
            new AbortController().signal,
          )
          .catch(() => null);
        const taken = verdict !== null && reviewRuns(verdict);
        await this.options.log.write(
          `connector:${id}`,
          taken ? 'info' : 'warn',
          taken
            ? `${app} takes the changed tools, as the review allowed (${verdict.reason})`
            : `${app} keeps the tools it took: ${verdict ? `the review refused (${verdict.reason})` : 'no review was obtained'}`,
        );
        if (taken) await this.pinFor(id, app, waiting, { kind: 'core' });
        return;
      }
      const principal: PrincipalRef = { kind: 'app', id: app };
      const resolution = await this.options.asks.askOutside({
        kind: 'connector.tools',
        principal,
        chain: [principal],
        facts: {
          connector: id,
          tools: waiting.map((t) => ({ name: t.name, description: t.description })),
        },
        options: [{ id: 'yes', label: 'Accept these tools' }],
      });
      if (resolution.allow) {
        await this.pinFor(id, app, waiting, resolution.answeredBy ?? principal);
      }
    } finally {
      r.deciding.delete(app);
    }
  }

  private async pinFor(
    id: string,
    app: string,
    tools: LiveTool[],
    by: PrincipalRef,
  ): Promise<void> {
    const pins = ((this.grants.pins[id] ??= {})[app] ??= {});
    for (const t of tools) pins[t.name] = toolPin(t);
    await this.saveGrants();
    await this.options.authority.append(by, {
      type: 'connector.tools',
      connector: id,
      app,
      accepted: tools.map((t) => t.name),
    });
    this.options.emit({ type: 'connector.changed', connector: id });
  }

  /** Switches one tool off or on. Off deletes the pin and remembers the
   *  name so the next listing does not offer it as new; on pins the tool
   *  as the server serves it now. */
  async setToolOn(id: string, name: string, on: boolean, by: PrincipalRef): Promise<boolean> {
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
      for (const { app } of this.bindingsOf(id)) {
        (pins[app] ??= {})[name] = toolPin(tool);
        await this.options.authority.append(by, {
          type: 'connector.tools',
          connector: id,
          app,
          accepted: [name],
        });
      }
    } else {
      for (const held of Object.values(pins)) delete held[name];
      if (!off.includes(name)) this.grants.off[id] = [...off, name];
      await this.options.authority.append(by, {
        type: 'connector.tool-off',
        connector: id,
        tool: name,
      });
    }
    await this.saveGrants();
    this.options.emit({ type: 'connector.changed', connector: id });
    return true;
  }

  // ---- Attachments ------------------------------------------------------

  attached(app: string, connector: string): boolean {
    return this.grants.bindings.some((b) => b.app === app && b.connector === connector);
  }

  private bindingsOf(connector: string): ConnectorBinding[] {
    return this.grants.bindings.filter((b) => b.connector === connector);
  }

  /** Attaches an installed connector to an app, or detaches it: the
   *  person's act, never a turn's. */
  async setAttached(
    app: string,
    connector: string,
    attached: boolean,
    by: PrincipalRef,
  ): Promise<boolean> {
    const held = this.attached(app, connector);
    if (attached) {
      if (held) return true;
      const r = this.runtimes.get(connector);
      if (!r) return false;
      this.grants.bindings.push({ app, connector });
      const off = new Set(this.grants.off[connector] ?? []);
      const pins: Record<string, string> = {};
      for (const t of r.tools.values()) if (!off.has(t.name)) pins[t.name] = toolPin(t);
      (this.grants.pins[connector] ??= {})[app] = pins;
    } else {
      if (!held) return true;
      this.grants.bindings = this.grants.bindings.filter(
        (b) => !(b.app === app && b.connector === connector),
      );
      delete this.grants.pins[connector]?.[app];
    }
    await this.saveGrants();
    await this.options.authority.append(by, {
      type: attached ? 'connector.attached' : 'connector.detached',
      connector,
      app,
    });
    this.options.emit({ type: 'connector.changed', connector });
    return true;
  }

  /** Switches an attachment off, or on again: off, the app gets none of
   *  the connector's tools and keeps the attachment and its pins; on, it
   *  decides on the tools that changed meanwhile. False when the
   *  connector is not attached to the app. */
  async setDisabled(app: string, connector: string, disabled: boolean): Promise<boolean> {
    const binding = this.grants.bindings.find((b) => b.app === app && b.connector === connector);
    if (!binding) return false;
    if (disabled) binding.disabled = true;
    else delete binding.disabled;
    await this.saveGrants();
    this.options.emit({ type: 'connector.changed', connector });
    if (!disabled) void this.decide(connector, app);
    return true;
  }

  // ---- What the catalogue and the bridge read --------------------------

  /** Every tool of every connector as one app sees it, under the
   *  `<connector>_<tool>` name the model sees, with whether the connector
   *  is up and whether the app waits to take it. A connector the person
   *  switched off for the app gives it none. */
  tools(app: string): {
    connector: string;
    /** The connector's name people see. */
    connectorName: string;
    tool: LiveTool;
    name: string;
    mutating: boolean;
    available: boolean;
    pending: boolean;
  }[] {
    const out = [];
    for (const [id, r] of this.runtimes) {
      const binding = this.grants.bindings.find((b) => b.app === app && b.connector === id);
      if (binding?.disabled) continue;
      const attached = binding !== undefined;
      const pins = this.grants.pins[id]?.[app] ?? {};
      const off = new Set(this.grants.off[id] ?? []);
      for (const t of r.tools.values()) {
        if (off.has(t.name)) continue;
        out.push({
          connector: id,
          connectorName: r.config.name,
          tool: t,
          name: `${id}_${t.name}`,
          mutating: !t.readOnly,
          available: r.state === 'connected' && t.problem === undefined,
          pending: attached && pins[t.name] !== toolPin(t),
        });
      }
      // A connector that is not up still lists what the app took, by
      // name, so an agent sees what a sign-in or a reconnect brings.
      if (r.tools.size === 0) {
        for (const name of Object.keys(pins)) {
          if (off.has(name)) continue;
          const tool: LiveTool = {
            name,
            description: '',
            inputSchema: { type: 'object', properties: {} },
            readOnly: false,
          };
          out.push({
            connector: id,
            connectorName: r.config.name,
            tool,
            name: `${id}_${name}`,
            mutating: true,
            available: false,
            pending: false,
          });
        }
      }
    }
    return out;
  }

  /** One call on a connected connector's pinned tool. Every content kind
   *  the server answers is kept: text as text, pictures, audio and
   *  embedded resources as files through `keep`, a resource link as a
   *  link, and the structured content beside them; a text longer than the
   *  model reads is cut, and the whole of it kept as a file. */
  async call(
    connector: string,
    name: string,
    args: Record<string, unknown>,
    signal: AbortSignal,
    keep: (bytes: Uint8Array, name: string, mediaType: string) => Promise<Content>,
    onProgress?: (text: string) => void,
  ): Promise<ConnectorCallResult> {
    const r = this.runtimes.get(connector);
    if (!r?.client || r.state !== 'connected') {
      throw new Error(`the connector ${connector} is ${r?.state ?? 'not installed'}`);
    }
    const result = await r.client.callTool({ name, arguments: args }, undefined, {
      signal,
      timeout: CALL_TIMEOUT_MS,
      resetTimeoutOnProgress: true,
      onprogress: (p) => onProgress?.(p.message ?? `progress ${p.progress}`),
    });
    const content: Content[] = [];
    const parts = (result.content ?? []) as McpPart[];
    for (const [i, part] of parts.entries()) {
      const file = `${name}-${i + 1}`;
      if (part.type === 'text') {
        if (part.text.length <= RESULT_CHARS) {
          content.push({ kind: 'text', text: part.text });
          continue;
        }
        const whole = await keep(Buffer.from(part.text), `${file}.txt`, 'text/plain');
        content.push(
          {
            kind: 'text',
            text: `${part.text.slice(0, RESULT_CHARS)}\n[cut here; the whole text is kept as ${file}.txt]`,
          },
          whole,
        );
      } else if (part.type === 'image' || part.type === 'audio') {
        content.push(
          await keep(
            Buffer.from(part.data, 'base64'),
            fileName(file, part.mimeType),
            part.mimeType,
          ),
        );
      } else if (part.type === 'resource') {
        const { resource } = part;
        const mediaType =
          resource.mimeType ?? ('text' in resource ? 'text/plain' : 'application/octet-stream');
        const bytes =
          'text' in resource ? Buffer.from(resource.text) : Buffer.from(resource.blob, 'base64');
        content.push(
          await keep(bytes, resourceName(resource.uri) ?? fileName(file, mediaType), mediaType),
        );
      } else if (part.type === 'resource_link') {
        content.push({ kind: 'resource_link', uri: part.uri, name: part.title ?? part.name });
      } else {
        const kind = (part as { type: string }).type;
        content.push({
          kind: 'text',
          text: `(a part of the kind "${kind}", which Hearthscale does not read)`,
        });
      }
    }
    const structured: unknown = result.structuredContent;
    const isObject =
      typeof structured === 'object' && structured !== null && !Array.isArray(structured);
    return {
      content,
      ...(isObject && { structured: structured as Structured }),
      isError: result.isError === true,
    };
  }
}

/** The content parts an MCP tool result carries. */
type McpPart =
  | { type: 'text'; text: string }
  | { type: 'image' | 'audio'; data: string; mimeType: string }
  | {
      type: 'resource';
      resource:
        | { uri: string; mimeType?: string; text: string }
        | { uri: string; mimeType?: string; blob: string };
    }
  | { type: 'resource_link'; uri: string; name: string; title?: string };

/** A file name for a part, with the extension its media type names. */
function fileName(base: string, mediaType: string): string {
  const subtype = mediaType.split('/')[1]?.split(/[+;]/)[0];
  return subtype ? `${base}.${subtype}` : base;
}

/** The last segment of a resource's URI, when it names a file. */
function resourceName(uri: string): string | null {
  const last = uri.split(/[/\\]/).pop();
  return last && /\.[a-z0-9]+$/i.test(last) ? last : null;
}

/** The pin of a connector tool as an app takes it: its description and
 *  its input and output schemas. */
export function toolPin(tool: LiveTool): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        description: tool.description,
        input: tool.inputSchema,
        output: tool.outputSchema ?? null,
      }),
    )
    .digest('hex');
}

function is401(e: unknown): boolean {
  return (
    typeof e === 'object' && e !== null && 'code' in e && (e as { code?: unknown }).code === 401
  );
}
