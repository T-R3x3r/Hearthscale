/**
 * The platform's start sequence (`docs/PLATFORM.md` §3.2): read the paths,
 * take the data-root lock, load the stores, pair the local surface at
 * first start, bind the loopback listener, then write the discovery file.
 * The iroh listener waits for Slice 6 and a written threat model.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PLATFORM_API } from '@hearthscale/contract';
import { SessionLogStore } from '@hearthscale/agent';
import { AuthorityLog } from './authority.ts';
import { chatHarness } from './chat.ts';
import { ConsentBroker } from './consent.ts';
import { denyReadRoots } from './deny-read.ts';
import { GrantStore } from './grants.ts';
import { InferencePlane } from './inference.ts';
import { acquireDataRootLock } from './lock.ts';
import { connectMcpServers, type McpConnections } from './mcp.ts';
import { platformDataRoot } from './paths.ts';
import { PluginHost } from './plugins.ts';
import type { SecretStore } from './secrets.ts';
import { freeBytes } from './storage.ts';
import { EventBus, startServer } from './server.ts';
import { SurfaceStore } from './surfaces.ts';
import { TrustStore } from './trust.ts';

/** The discovery file, `<data>/hearthp.json`. The token is not in it: the
 *  local surface reads that from the keychain. */
export interface DiscoveryFile {
  pid: number;
  port: number;
  instanceId: string;
}

export interface PlatformOptions {
  secrets: SecretStore;
  /** Defaults to the per-OS platform data root. */
  dataRoot?: string;
  /** Defaults to an ephemeral port. */
  port?: number;
}

export interface PlatformHandle {
  dataRoot: string;
  port: number;
  token: string;
  instanceId: string;
  close(): Promise<void>;
}

/** Reads the discovery file; a file whose pid is dead is treated as
 *  absent. The caller still compares `instanceId` against `GET /hello`
 *  before using the port. */
export async function readDiscovery(dataRoot: string): Promise<DiscoveryFile | null> {
  try {
    const parsed = JSON.parse(
      await readFile(join(dataRoot, 'hearthp.json'), 'utf8'),
    ) as DiscoveryFile;
    if (typeof parsed.pid !== 'number' || typeof parsed.port !== 'number') return null;
    process.kill(parsed.pid, 0);
    return parsed;
  } catch {
    return null;
  }
}

export async function startPlatform(options: PlatformOptions): Promise<PlatformHandle> {
  const dataRoot = options.dataRoot ?? platformDataRoot();
  await mkdir(dataRoot, { recursive: true });

  const lock = acquireDataRootLock(join(dataRoot, 'hearthp.lock'), await describeHolder(dataRoot));

  try {
    let token = await options.secrets.get('token');
    if (!token) {
      token = randomUUID();
      await options.secrets.set('token', token);
    }
    const instanceId = randomUUID();

    const authority = new AuthorityLog(join(dataRoot, 'authority.jsonl'));
    const surfaces = new SurfaceStore(join(dataRoot, 'surfaces.json'));
    const grants = new GrantStore(join(dataRoot, 'grants.json'));
    const trust = new TrustStore(join(dataRoot, 'trust.json'));
    await Promise.all([surfaces.load(), grants.load(), trust.load()]);

    // The desktop that supervises the daemon pairs itself at first start;
    // every later surface pairs with a ticket (Slice 6).
    if (!surfaces.has('local')) {
      await surfaces.add({
        id: 'local',
        label: 'This computer',
        createdAt: new Date().toISOString(),
      });
      await authority.append('surface.paired', 'This computer', { surface: 'local' });
    }

    const store = new SessionLogStore(
      join(dataRoot, 'sessions'),
      join(dataRoot, 'index.db'),
      join(dataRoot, 'seq'),
      PLATFORM_API,
    );
    await store.init();

    if ((await freeBytes(dataRoot)) < 500 * 1024 * 1024) {
      console.warn(`data root ${dataRoot} is below the 500 MB free-space floor; new turns refuse`);
    }

    const inference = new InferencePlane();
    await inference.probe();

    // Themes and plugins install once for every Hearthscale program on the
    // machine; `shared` sits beside the per-program data roots.
    const sharedDir = join(dataRoot, '..', 'shared');
    await mkdir(join(sharedDir, 'plugins'), { recursive: true });
    const plugins = new PluginHost(sharedDir, {
      provider: inference.provider,
      controlUrl: inference.provider.baseUrl,
    });
    await plugins.init();

    // A broken MCP config or a server that will not start must not keep
    // the daemon from serving; it is reported and turns run without it.
    let mcp: McpConnections = { tools: [], close: async () => {} };
    try {
      mcp = await connectMcpServers(join(dataRoot, 'mcp.json'));
    } catch (e) {
      console.warn(`mcp: ${e instanceof Error ? e.message : e}`);
    }

    const chat = chatHarness(inference.provider);
    chat.tools.push(...mcp.tools);

    const bus = new EventBus();
    const denyRead = denyReadRoots(dataRoot);
    const broker = new ConsentBroker({
      grants,
      trust,
      authority,
      denyRead,
      denyWrite: [dataRoot, join(sharedDir, 'plugins')],
      emit: (event) => bus.emit(event),
    });

    const server = await startServer({
      chat,
      plugins,
      inference,
      broker,
      grants,
      trust,
      surfaces,
      authority,
      bus,
      store,
      dataRoot,
      denyRead,
      instanceId,
      port: options.port ?? 0,
      token,
    });

    const discoveryPath = join(dataRoot, 'hearthp.json');
    const discovery: DiscoveryFile = { pid: process.pid, port: server.port, instanceId };
    await writeFile(discoveryPath, JSON.stringify(discovery, null, 2));

    let closed = false;
    return {
      dataRoot,
      port: server.port,
      token,
      instanceId,
      close: async () => {
        if (closed) return;
        closed = true;
        await server.close();
        await mcp.close();
        store.close();
        await rm(discoveryPath, { force: true });
        lock.release();
      },
    };
  } catch (e) {
    lock.release();
    throw e;
  }
}

/** Names the process a busy data root belongs to, for the error a second
 *  start fails with. */
async function describeHolder(dataRoot: string): Promise<string> {
  const discovery = await readDiscovery(dataRoot);
  return discovery
    ? `another hearthp (pid ${discovery.pid}, port ${discovery.port}) holds ${dataRoot}`
    : `another process holds ${dataRoot}`;
}
