/**
 * The platform's start sequence (`docs/PLATFORM.md` §3.2): read the paths,
 * take the data-root lock, load the stores, pair the local surface at
 * first start, bind the loopback listener and — past the §4.6 threat
 * model — the iroh listener, optionally dial a remote engine, then write
 * the discovery file.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { IROH_ALPN, PLATFORM_API } from '@hearthscale/contract';
import { SessionLogStore } from '@hearthscale/agent';
import { AccountClient } from './account.ts';
import { AppSupervisor } from './apps.ts';
import { AuthorityLog } from './authority.ts';
import { ConsentBroker } from './consent.ts';
import { denyReadRoots } from './deny-read.ts';
import { GrantStore } from './grants.ts';
import { ProviderRegistry } from './inference.ts';
import { acquireDataRootLock } from './lock.ts';
import { LocalLog } from './logs.ts';
import { ConnectorSupervisor } from './connectors.ts';
import { Market } from './market.ts';
import { CoreSandbox } from './sandbox.ts';
import { IrohDialer, IrohListener, type IrohAddr } from './iroh.ts';
import { PairingBroker } from './pairing.ts';
import { checkJudgeTable } from './review/judge.ts';
import { reviewAction } from './review/reviewer.ts';
import { platformDataRoot } from './paths.ts';
import type { SecretStore } from './secrets.ts';
import { freeBytes } from './storage.ts';
import { AttachedStreams, EventBus, startServer } from './server.ts';
import type { PlatformServer } from './server.ts';
import { Scheduler } from './scheduler.ts';
import { SurfaceStore } from './surfaces.ts';
import { LevelStore } from './levels.ts';
import { ProjectStore } from './projects.ts';

/** The discovery file, `<data>/hearthp.json`. The token is not in it: the
 *  local surface reads that from the keychain. */
export interface DiscoveryFile {
  pid: number;
  port: number;
  instanceId: string;
  /** The iroh endpoint id, when the remote listener is bound. */
  endpointId?: string;
}

export interface PlatformOptions {
  secrets: SecretStore;
  /** The forked app-host entry (`packages/platform/host/app-host.cjs`),
   *  resolved by the embedder because bundlers move files. */
  appHostPath: string;
  /** The per-turn MCP server a subscription's child is told to start
   *  (`packages/platform/host/codex-bridge.cjs`), resolved by the
   *  embedder for the same reason. */
  codexBridgePath: string;
  /** Where the shipped first-party app folders live; each is installed
   *  into `<data>/apps/<id>` from here. `registry.json` beside them is the
   *  seed catalogue. */
  bundledDir: string;
  /** The design-system build (`packages/ui/dist`), served publicly at
   *  `GET /ui/*` so every app realm draws from the one stylesheet. */
  uiDir: string;
  /** Allows `POST /app/dev`; never set in a build a user runs. */
  dev?: boolean;
  /** Defaults to the per-OS platform data root. */
  dataRoot?: string;
  /** Defaults to an ephemeral port. */
  port?: number;
  /** Binds the iroh listener for remote surfaces (§6.5); default on. */
  iroh?: boolean;
  /** The iroh worker entry (`packages/platform/host/iroh-endpoint.cjs`),
   *  resolved by the embedder because bundlers move it. */
  irohWorkerPath?: string;
}

export interface CloseOptions {
  /** How long the drain waits for the running turns. The bound lives in
   *  the process that knows what is running, so there is one timer and
   *  not two racing across a process boundary. Defaults to 30 seconds. */
  drainMs?: number;
  /** The turns still running: once as the drain opens, then after every
   *  turn that ends, so a surface can draw the count. */
  onDraining?: (running: number) => void;
}

export interface CloseResult {
  /** True when every turn finished inside the bound. */
  drained: boolean;
  /** The turns the bound cut, which the teardown then aborts. */
  stillRunning: number;
}

export interface PlatformHandle {
  dataRoot: string;
  port: number;
  token: string;
  instanceId: string;
  /** The bound iroh address, or null when the listener is off. */
  endpointAddr: IrohAddr | null;
  /** Records a paired surface's key; the pairing handshake calls it after
   *  the fingerprint is confirmed. */
  pairSurface(label: string, peerKey: string, addresses?: string[]): Promise<void>;
  /** The Node children the supervisors hold — app hosts and stdio
   *  connector servers — which Electron's own process metrics cannot see. */
  childPids(): { pid: number; label: string }[];
  /** The one shutdown path: stop accepting work, drain the running turns
   *  under `drainMs`, then tear down. Calling it again answers the first
   *  call's result. */
  close(options?: CloseOptions): Promise<CloseResult>;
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

  // The broker's own-sandbox check needs the app supervisor, which needs
  // the broker; the reference lands right after construction.
  let appsRef: AppSupervisor | null = null;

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
    const levels = new LevelStore(join(dataRoot, 'levels.json'));
    const projects = new ProjectStore(
      join(dataRoot, 'projects.json'),
      (app) => appsRef?.workspaceRoot(app) ?? null,
    );
    await Promise.all([surfaces.load(), grants.load(), levels.load(), projects.load()]);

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

    // The machine's own iroh identity, minted once, used both to accept
    // remote surfaces and to dial a remote engine.
    let irohSecret: string | null = null;
    const ensureIrohSecret = async (): Promise<string> => {
      if (irohSecret) return irohSecret;
      irohSecret = (await options.secrets.get('iroh-secret')) ?? randomBytes(32).toString('hex');
      await options.secrets.set('iroh-secret', irohSecret);
      return irohSecret;
    };

    const bus = new EventBus();

    // Every provider the machine can reach, merged into one catalogue.
    // A paired engine (§10) is dialled over iroh by its endpoint id
    // alone — no relay URL, no address, and none stored — and reached
    // through a loopback proxy, so its adapter is a plain HTTP client
    // like this machine's own.
    const inference = new ProviderRegistry({
      dataRoot,
      secrets: options.secrets,
      emit: (event) => bus.emit(event),
      codexBridgePath: options.codexBridgePath,
      dial: async (endpointId) => {
        const dialer = new IrohDialer({
          secretKey: await ensureIrohSecret(),
          remote: { id: endpointId, relayUrl: null, directAddresses: [] },
          alpn: IROH_ALPN,
          ...(options.irohWorkerPath && { workerPath: options.irohWorkerPath }),
        });
        try {
          const baseUrl = await dialer.listen();
          return { baseUrl, closeReason: () => dialer.closeReason(), close: () => dialer.close() };
        } catch (e) {
          await dialer.close();
          throw e;
        }
      },
    });
    await inference.init();

    const denyRead = denyReadRoots(dataRoot);
    const localLog = new LocalLog(join(dataRoot, 'logs'));

    const sandbox = new CoreSandbox({
      dataRoot,
      denyRead,
      appsDir: join(dataRoot, 'apps'),
      appDataDir: join(dataRoot, 'app-data'),
    });
    await sandbox.probe();
    // The event stream's own count of attached surfaces, read by the
    // broker before it parks an ask and written by the route.
    const streams = new AttachedStreams();
    // The judge's table must honour its own examples before any command is
    // judged by it.
    await checkJudgeTable();
    const broker = new ConsentBroker({
      grants,
      levels,
      authority,
      denyRead,
      denyWrite: [dataRoot],
      emit: (event) => bus.emit(event),
      sandboxEnforced: () => sandbox.enforced(),
      ownSandbox: (appId) => appsRef?.ownSandbox(appId) ?? false,
      review: async (appId, sessionId, action, signal) => {
        const agent = appsRef?.record(appId)?.manifest.agent;
        if (!agent) throw new Error(`${appId} states no agent, so it names no model`);
        const card = inference.resolveChat(appId, agent, store.summary(sessionId)?.model);
        return reviewAction({
          app: appId,
          action,
          entries: await store.leafPath(sessionId),
          card,
          provider: inference.client(card.provider),
          signal,
        });
      },
      attachedStreams: () => streams.size,
    });

    const connectors = new ConnectorSupervisor({
      dataRoot,
      secrets: options.secrets,
      broker,
      authority,
      log: localLog,
      emit: (event) => bus.emit(event),
      sandbox,
      appBacked: {
        tools: (app) => (appsRef ? appsRef.publishedTools(app) : Promise.resolve(null)),
        execute: (app, tool, args, run, caller) => {
          if (!appsRef) throw new Error('the app supervisor is not up yet');
          return appsRef.executePublished(app, tool, args, run, caller);
        },
      },
    });
    await connectors.init();

    // One gate for the whole platform: the first phase of `close` clears
    // it, and every path that starts work — a message, a scheduled fire,
    // an app's own run — reads it before it begins.
    let accepting = true;

    // The scheduler owns the timer; its fire drives a turn through the
    // server, bound once the server exists.
    let serverRef: PlatformServer | null = null;
    const scheduler = new Scheduler({
      file: join(dataRoot, 'schedules.json'),
      fire: (spec, signal) =>
        serverRef
          ? serverRef.runScheduled(spec, signal)
          : Promise.resolve({ outcome: 'skipped', error: 'the server was not up' }),
      changed: () => apps.noticeSchedulesChanged(),
      log: (m) => void localLog.write('scheduler', 'info', m),
    });

    const apps = new AppSupervisor({
      appsDir: join(dataRoot, 'apps'),
      appDataDir: join(dataRoot, 'app-data'),
      userSkillsDir: join(dataRoot, 'skills'),
      userPromptDir: join(dataRoot, 'prompt'),
      stateFile: join(dataRoot, 'apps.json'),
      bundledDir: options.bundledDir,
      hostPath: options.appHostPath,
      api: PLATFORM_API,
      dev: options.dev === true,
      grants,
      authority,
      broker,
      secrets: options.secrets,
      store,
      inference,
      log: localLog,
      emit: (event) => bus.emit(event),
      connectors,
      levels,
      sandbox,
      scheduler,
      projects,
      // An app drives its subagent's turns through the server, bound with
      // the scheduler's fire once the server exists.
      turns: {
        post: (sessionId, text, origin) => {
          if (!serverRef) throw new Error('the session server is not up yet');
          return serverRef.postTurn(sessionId, text, origin);
        },
        wait: (sessionId) => {
          if (!serverRef) throw new Error('the session server is not up yet');
          return serverRef.awaitTurn(sessionId);
        },
      },
      denyRead,
      accepting: () => accepting,
    });
    appsRef = apps;
    // A connector's state change reaches every app bound to it, so a
    // `ctx.connectors.onChange` hook fires without polling.
    bus.subscribe((event) => {
      if (event.type !== 'connector/status') return;
      for (const binding of connectors.bindingsOf(event.connector)) {
        apps.noticeConnectorChanged(binding.app, binding.connector);
      }
    });
    await installBundledApps(options.bundledDir, join(dataRoot, 'apps'));
    await apps.init();
    // The one id the platform names, and it is a plugin's: `schedules` is
    // the authoring surface for a timer the core itself owns, so a data
    // root holding no consent record for it starts with it enabled. No
    // app id is named anywhere, and no second plugin id joins this one.
    if (!apps.consented('schedules')) await apps.enable('schedules');

    // The catalogue: the seed the build ships until a fetch replaces it.
    const market = new Market({
      dataRoot,
      bundledDir: options.bundledDir,
      api: PLATFORM_API,
      devLinked: (id) => apps.record(id)?.devLinked ?? false,
      log: (m) => void localLog.write('market', 'info', m),
      emit: (event) => bus.emit(event),
      upsertConnector: (config) => connectors.upsert(config),
    });
    await market.init();

    // The pairing broker owns the ticket window and the fingerprint
    // confirm; its ticket is the endpoint address, filled in once the
    // listener binds. It is created before the server so the pairing
    // routes can reach it, and before the listener so `onPair` can.
    let irohAddr: IrohAddr | null = null;
    const pairing = new PairingBroker({
      surfaces,
      authority,
      emit: (event) => bus.emit(event),
      addr: () => irohAddr,
    });

    // The account's link client. It signs with the same iroh secret the
    // listener binds, so a platform that has never bound one still has a
    // stable identity, and the keychain stays behind one reader.
    const account = new AccountClient({
      secrets: options.secrets,
      irohSecret: ensureIrohSecret,
      authority,
      log: (m) => void localLog.write('account', 'info', m),
    });

    const server = await startServer({
      apps,
      inference,
      broker,
      grants,
      levels,
      surfaces,
      authority,
      bus,
      streams,
      store,
      projects,
      dataRoot,
      denyRead,
      instanceId,
      port: options.port ?? 0,
      token,
      uiDir: options.uiDir,
      connectors,
      sandbox,
      pairing,
      account,
      scheduler,
      market,
      accepting: () => accepting,
    });

    // The scheduler fires through the server, so it binds now that the
    // server exists, then folds every installed app's manifest triggers.
    serverRef = server;
    await scheduler.init();
    // An app's `publishes` becomes an app-backed connector whose
    // lifecycle is the app's enablement (§7.11); a removed app takes its
    // connector, bindings and pins with it.
    const syncPublished = async (appId: string) => {
      const record = apps.record(appId);
      if (!record) {
        for (const info of connectors.list()) {
          if (info.config.transport.kind === 'app' && info.config.transport.app === appId) {
            await connectors.remove(info.config.id);
          }
        }
        return;
      }
      const publishes = record.manifest.publishes;
      if (!publishes) return;
      const existing = connectors.configOf(publishes.connector);
      if (existing && !(existing.transport.kind === 'app' && existing.transport.app === appId)) {
        await localLog.write(
          `app:${appId}`,
          'error',
          `connector id "${publishes.connector}" is already taken; the publication is refused`,
        );
        return;
      }
      if (apps.enabledIds().includes(appId)) {
        await connectors.upsert({
          id: publishes.connector,
          transport: { kind: 'app', app: appId },
          enabled: true,
        });
      } else if (existing) {
        await connectors.disconnect(publishes.connector);
      }
    };
    // The timers run only while an enabled app holds `scheduler.all`, the
    // surface that lists and authors every schedule; without one, nothing
    // fires and nothing is lost.
    const holdTimers = () => {
      const held = apps
        .catalog()
        .some((e) => e.state === 'enabled' && e.manifest.uses?.includes('scheduler.all'));
      if (held) scheduler.resume();
      else scheduler.suspend();
    };
    for (const entry of apps.catalog()) {
      scheduler.applyManifest(entry.manifest, entry.state === 'enabled');
      await syncPublished(entry.manifest.id);
    }
    holdTimers();
    // An app's state change re-folds its triggers and its published
    // connector; a removed app drops the created triggers it owns.
    bus.subscribe((event) => {
      if (
        event.type !== 'app/enabled' &&
        event.type !== 'app/disabled' &&
        event.type !== 'app/changed'
      ) {
        return;
      }
      const record = apps.record(event.app);
      if (record) scheduler.applyManifest(record.manifest, apps.enabledIds().includes(event.app));
      else void scheduler.forget(event.app);
      holdTimers();
      void syncPublished(event.app);
    });

    // The iroh listener: the machine's remote surface (§6.5), gated by
    // the paired peer keys. It binds after a written threat model (§4.6,
    // rule 14). The endpoint key is the machine's stable identity, minted
    // once and kept in the keychain beside the token.
    let iroh: IrohListener | null = null;
    if (options.iroh !== false) {
      const secretKey = await ensureIrohSecret();
      iroh = new IrohListener({
        server: server.http,
        secretKey,
        ...(options.irohWorkerPath && { workerPath: options.irohWorkerPath }),
        surfaceFor: (peerKey) => {
          const surface = surfaces.byPeerKey(peerKey);
          return surface ? { kind: 'surface', id: surface.id } : null;
        },
        onPair: (r) => pairing.present(r),
      });
      irohAddr = await iroh.address().catch((e) => {
        console.warn(`iroh listener did not bind: ${e instanceof Error ? e.message : e}`);
        return null;
      });
    }

    const discoveryPath = join(dataRoot, 'hearthp.json');
    const discovery: DiscoveryFile = {
      pid: process.pid,
      port: server.port,
      instanceId,
      ...(irohAddr && { endpointId: irohAddr.id }),
    };
    await writeFile(discoveryPath, JSON.stringify(discovery, null, 2));

    const runClose = async ({
      drainMs = 30_000,
      onDraining,
    }: CloseOptions): Promise<CloseResult> => {
      // Phase 1: nothing new starts. The scheduler stops here rather than
      // in the teardown, because a schedule firing mid-drain would add a
      // turn to the set the drain waits on.
      accepting = false;
      scheduler.close();
      market.close();
      // Phase 2: the running turns finish. The listener and its event
      // stream stay up through it, so a surface can watch the count fall.
      const stillRunning = await server.drain(drainMs, onDraining);
      // Phase 3: teardown. A link in flight ends with the process: the
      // link id is spent and the token is never collected.
      account.cancel();
      if (iroh) await iroh.close();
      await inference.close();
      await server.close();
      await apps.closeAll();
      await connectors.closeAll();
      await sandbox.close();
      store.close();
      await rm(discoveryPath, { force: true });
      lock.release();
      return { drained: stillRunning === 0, stillRunning };
    };

    let closing: Promise<CloseResult> | null = null;
    return {
      dataRoot,
      port: server.port,
      token,
      instanceId,
      endpointAddr: irohAddr,
      pairSurface: (label, peerKey, addresses) =>
        surfaces.add({
          id: randomUUID(),
          label,
          createdAt: new Date().toISOString(),
          peerKey,
          ...(addresses && { lastAddresses: addresses }),
        }),
      childPids: () => [...apps.childPids(), ...connectors.childPids()],
      close: (opts = {}) => (closing ??= runClose(opts)),
    };
  } catch (e) {
    lock.release();
    throw e;
  }
}

/** Installs (or refreshes, on a version change) the shipped first-party
 *  app folders. Installation is the only writer of the apps tree.
 *
 *  `bundledDir` carries the browser and the `schedules` plugin, and
 *  nothing else may join them: what ships inside the client is what is
 *  platform-level, and every other first-party app or plugin is a
 *  marketplace entry a person installs. */
async function installBundledApps(bundledDir: string, appsDir: string): Promise<void> {
  let folders: string[] = [];
  try {
    folders = (await readdir(bundledDir, { withFileTypes: true }))
      .filter((f) => f.isDirectory())
      .map((f) => f.name);
  } catch {
    return;
  }
  for (const folder of folders) {
    const source = join(bundledDir, folder);
    const target = join(appsDir, folder);
    try {
      const shipped = JSON.parse(await readFile(join(source, 'app.json'), 'utf8')) as {
        version?: string;
      };
      let installedVersion: string | undefined;
      try {
        installedVersion = (
          JSON.parse(await readFile(join(target, 'app.json'), 'utf8')) as { version?: string }
        ).version;
      } catch {
        installedVersion = undefined;
      }
      if (installedVersion === shipped.version) continue;
      await rm(target, { recursive: true, force: true });
      // A `ui` folder is the page's source, built into the `ui.js` and
      // `ui.css` beside the manifest; the installed copy runs without it.
      await cp(source, target, {
        recursive: true,
        filter: (path) => path !== join(source, 'ui'),
      });
    } catch (e) {
      console.warn(`bundled app ${folder}: ${e instanceof Error ? e.message : e}`);
    }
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
