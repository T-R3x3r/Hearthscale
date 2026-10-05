/**
 * An app's own MCP servers: the entries of its manifest's `mcp`, held
 * connected while the app is enabled and runnable, and started again when
 * its revision moves. A bundled entry runs in the connector host inside
 * the app's environment: its package folder to read, its data folder to
 * write, which is also its home folder, the hosts its manifest names as
 * its network, and the secrets its `env` names, each read from the app's
 * keychain. A remote entry is reached at its address. The servers' tools,
 * `ui://` views and resources are the app's.
 */
import { join } from 'node:path';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import type { ReadResourceResult } from '@modelcontextprotocol/sdk/types.js';
import type { McpServerDeclaration } from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import type { LocalLog } from '../boot/log.ts';
import type { KeychainStore } from '../boot/secrets.ts';
import type { EnvironmentProvider } from '../env/provider.ts';
import {
  ChannelTransport,
  CONNECT_TIMEOUT_MS,
  McpServer,
  type LiveTool,
  type McpCallOptions,
  type McpCallResult,
  type McpView,
} from './server.ts';

interface Held {
  revision: string;
  servers: McpServer[];
  /** The servers that run from an entry of the package. */
  bundled: Set<McpServer>;
}

interface AppServersOptions {
  catalogue: AppCatalogue;
  provider: EnvironmentProvider;
  /** The apps' keychain, which holds the secrets a bundled entry names. */
  secrets: KeychainStore;
  /** The connector host script, which runs a bundled entry. */
  hostPath: string;
  appDataDir: string;
  log: LocalLog;
}

export class AppServers {
  private readonly held = new Map<string, Held>();
  /** Runs one sync at a time, so two changes never start a server twice. */
  private syncing: Promise<void> = Promise.resolve();
  /** Set once the fence is known, so no server starts before it. */
  private ready = false;

  constructor(private readonly options: AppServersOptions) {}

  /** Starts the servers the apps want, once the fence is known. */
  init(): Promise<void> {
    this.ready = true;
    return this.ensure();
  }

  /** Holds the servers of every enabled, runnable app that names `mcp`,
   *  at its revision, and stops the rest. */
  ensure(): Promise<void> {
    if (!this.ready) return this.syncing;
    this.syncing = this.syncing.then(() => this.sync());
    return this.syncing;
  }

  private async sync(): Promise<void> {
    const { catalogue } = this.options;
    const wanted = new Map<string, string>();
    for (const record of catalogue.records()) {
      if (record.manifest.mcp && catalogue.runnable(record.id) === null) {
        wanted.set(record.id, record.revision);
      }
    }
    for (const [app, held] of [...this.held]) {
      if (wanted.get(app) !== held.revision) await this.stop(app);
    }
    for (const [app, revision] of wanted) {
      if (this.held.has(app)) continue;
      const declarations = catalogue.manifest(app)!.mcp!;
      const servers = declarations.map((declaration) => this.serverFor(app, declaration));
      const bundled = new Set(servers.filter((_, i) => 'entry' in declarations[i]!));
      this.held.set(app, { revision, servers, bundled });
      for (const server of servers) void server.connect();
    }
  }

  private serverFor(app: string, declaration: McpServerDeclaration): McpServer {
    return new McpServer(
      { label: `app:${app}`, log: this.options.log, open: () => this.open(app, declaration) },
      'connecting',
    );
  }

  private async open(app: string, declaration: McpServerDeclaration): Promise<Transport> {
    if ('url' in declaration) {
      return new StreamableHTTPClientTransport(new URL(declaration.url)) as Transport;
    }
    const { catalogue, provider, secrets } = this.options;
    const enforces = provider.enforces();
    if (!enforces.network) {
      throw new Error(`unavailable: ${enforces.reason ?? 'the environment is not enforced'}`);
    }
    const dataDir = join(this.options.appDataDir, app);
    const env: Record<string, string> = { HOME: dataDir, USERPROFILE: dataDir };
    for (const name of declaration.env ?? []) {
      const value = secrets.get(`app:${app}/secret/${name}`);
      if (value === null) throw new Error(`unavailable: the secret ${name} is not set`);
      env[name] = value;
    }
    const environment = await provider.start({
      app,
      appDir: catalogue.dir(app)!,
      appDataDir: dataDir,
      mounts: [],
      network: catalogue.manifest(app)!.environment?.network ?? [],
      host: this.options.hostPath,
      label: `app:${app}`,
    });
    const transport = new ChannelTransport(environment);
    try {
      await environment.channel.request(
        'start',
        { entry: declaration.entry, env },
        CONNECT_TIMEOUT_MS,
      );
    } catch (e) {
      await environment.stop().catch(() => {});
      throw e;
    }
    return transport;
  }

  /** Stops an app's servers until the next sync wants them. */
  async stop(app: string): Promise<void> {
    const held = this.held.get(app);
    if (!held) return;
    this.held.delete(app);
    for (const server of held.servers) await server.close();
  }

  async closeAll(): Promise<void> {
    for (const app of [...this.held.keys()]) await this.stop(app);
  }

  /** Every tool an app's connected servers list, each with the server
   *  that serves it; a name two servers list is the first one's. A server
   *  that is down lists none. */
  tools(app: string): { tool: LiveTool; server: McpServer }[] {
    const seen = new Set<string>();
    const out: { tool: LiveTool; server: McpServer }[] = [];
    for (const server of this.held.get(app)?.servers ?? []) {
      for (const tool of server.tools.values()) {
        if (seen.has(tool.name)) continue;
        seen.add(tool.name);
        out.push({ tool, server });
      }
    }
    return out;
  }

  /** Whether a server of the app's package, which runs inside the app's
   *  environment, serves the tool of this name. */
  bundles(app: string, name: string): boolean {
    const served = this.tools(app).find((t) => t.tool.name === name);
    return served !== undefined && (this.held.get(app)?.bundled.has(served.server) ?? false);
  }

  call(
    app: string,
    name: string,
    args: Record<string, unknown>,
    options: McpCallOptions,
  ): Promise<McpCallResult> {
    const served = this.tools(app).find((t) => t.tool.name === name);
    if (!served) throw new Error(`no MCP server of ${app} serves ${name}`);
    return served.server.call(name, args, options);
  }

  /** A `ui://` view of an app: from the server whose tools name it, else
   *  from the first connected server that serves it; null when none does. */
  async view(app: string, uri: string): Promise<McpView | null> {
    const servers = this.held.get(app)?.servers ?? [];
    const naming = servers.filter((s) => [...s.tools.values()].some((t) => t.view === uri));
    for (const server of naming.length > 0 ? naming : servers) {
      if (server.state !== 'connected') continue;
      const view = await server.view(uri);
      if (view) return view;
    }
    return null;
  }

  /** One `resources/read` on the app's servers, answered by the first
   *  connected server that serves the address. */
  async read(
    app: string,
    uri: string,
    meta?: Record<string, unknown>,
  ): Promise<ReadResourceResult> {
    const connected = (this.held.get(app)?.servers ?? []).filter((s) => s.state === 'connected');
    let refusal: unknown = new Error(`${app} serves no resource ${uri}`);
    for (const server of connected) {
      try {
        return await server.read(uri, meta);
      } catch (e) {
        refusal = e;
      }
    }
    throw refusal;
  }
}
