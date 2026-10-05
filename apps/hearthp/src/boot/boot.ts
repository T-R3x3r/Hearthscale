/**
 * The daemon's start sequence and its two-phase close. Start: the data
 * root and its format, the lock, the local log, the keychain and the
 * bootstrap token, the stores, the fence probe, the recovery of open
 * turns, the model registry, the app catalogue, the listener, the
 * discovery file, and last the turns the log held open. Close, inside the
 * bound `SHUTDOWN_MS` sets: nothing new starts, running turns drain, then
 * everything is torn down in a fixed order and the discovery file and the
 * lock go; each step is bounded and logged, and runs whatever the step
 * before it did. A boot that fails tears down what already started.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { IROH_ALPN, PLATFORM_API, SHUTDOWN_MS, type ReviewRecord } from '@hearthscale/contract';
import { AppCatalogue } from '../apps/catalogue.ts';
import { channelHandlers } from '../apps/channel.ts';
import { AppSettings } from '../apps/settings.ts';
import { HostSupervisor } from '../apps/hosts.ts';
import { AppLogins } from '../apps/logins.ts';
import { GrantStore } from '../authority/grants.ts';
import { LevelStore } from '../authority/levels.ts';
import { SkillSwitches } from '../session/skills.ts';
import { AuthorityLog } from '../authority/log.ts';
import { Attachments } from '../authority/tokens.ts';
import { Asks } from '../consent/asks.ts';
import { checkJudgeTable } from '../consent/judge.ts';
import { Ladder } from '../consent/ladder.ts';
import { appOwner, Fence } from '../env/fence.ts';
import { ProcessProvider } from '../env/process.ts';
import { Relay } from '../env/relay.ts';
import { Terminals } from '../env/terminals.ts';
import { AccountClient } from '../identity/account.ts';
import { IrohDialer } from '../identity/iroh.ts';
import { Jobs } from '../models/jobs.ts';
import { ModelRegistry } from '../models/registry.ts';
import { AssetStore } from '../session/assets.ts';
import { Budgets } from '../session/budget.ts';
import { EventBus } from '../session/bus.ts';
import { recoverOpenTurns } from '../session/recovery.ts';
import { Roots } from '../session/roots.ts';
import { Memory } from '../session/memory.ts';
import { ProjectStore } from '../projects/projects.ts';
import { Readers } from '../readers/readers.ts';
import { AppServers } from '../connectors/apps.ts';
import { ConnectorSupervisor } from '../connectors/connectors.ts';
import { OpenedFiles } from '../connectors/files.ts';
import { McpSources } from '../connectors/sources.ts';
import { Capabilities } from '../capabilities/index.ts';
import { Surface } from '../surface/surface.ts';
import { Opens } from '../surfaces/opens.ts';
import { ViewContexts } from '../surfaces/views.ts';
import { Workspaces } from '../surfaces/workspace.ts';
import { Market } from '../market/market.ts';
import { Dispatcher } from '../harness/dispatch.ts';
import { Processes } from '../harness/processes.ts';
import { Programs } from '../harness/programs.ts';
import { SessionStore } from '../session/store/store.ts';
import { Titles } from '../session/titles.ts';
import { TurnRunner } from '../session/turn.ts';
import { startServer } from '../surfaces/server.ts';
import { denyReadRoots } from '../tools/deny-read.ts';
import { describeHolder, removeDiscovery, writeDiscovery } from './discovery.ts';
import { ensureFormat } from './format.ts';
import { acquireDataRootLock } from './lock.ts';
import { LocalLog } from './log.ts';
import {
  hostScriptPath,
  connectorHostPath,
  mcpAppsSdkPath,
  programWorkerPath,
  inferenceDataRoot,
  irohWorkerPath,
  protectedDataRootEntries,
  uiDistDir,
} from './paths.ts';
import { appsSecrets, checkKeychain, platformSecrets, platformService } from './secrets.ts';

/** The share of the close bound the steps after the drain keep. */
const TEARDOWN_MS = 5_000;

/** The part of the close bound left for the process to end once every
 *  step has run. */
const EXIT_MS = 1_000;

/** How long one teardown step may take before the next one runs. */
const STEP_MS = 2_000;

/** One step of a teardown: what it closes, and how. */
interface Stop {
  name: string;
  stop(): Promise<void> | void;
}

export interface DaemonOptions {
  dataRoot: string;
  /** 0 binds an ephemeral port. */
  port: number;
  /** Whether dev-links are admitted. */
  dev: boolean;
}

export interface DaemonHandle {
  dataRoot: string;
  port: number;
  /** The one shutdown path. Calling it again answers the first call's
   *  promise. */
  close(): Promise<void>;
}

export async function startDaemon(options: DaemonOptions): Promise<DaemonHandle> {
  const { dataRoot } = options;
  await mkdir(dataRoot, { recursive: true });
  await ensureFormat(dataRoot);
  const lock = acquireDataRootLock(join(dataRoot, 'hearthp.lock'), await describeHolder(dataRoot));
  const log = new LocalLog(join(dataRoot, 'logs'));
  const instanceId = randomUUID();
  /** Runs one step under its bound and logs how it ended. A step that
   *  fails or overruns never stops the caller from running the next. */
  const step = async ({ name, stop }: Stop, bound: number): Promise<void> => {
    let timer: NodeJS.Timeout | undefined;
    const outcome = await Promise.race([
      Promise.resolve()
        .then(stop)
        .then(
          () => ({ closed: true as const }),
          (error: unknown) => ({ failed: error instanceof Error ? error.message : String(error) }),
        ),
      new Promise<{ overran: true }>((resolve) => {
        timer = setTimeout(() => resolve({ overran: true }), bound);
      }),
    ]);
    clearTimeout(timer);
    if ('closed' in outcome) await log.write('boot', 'info', `closed ${name}`);
    else if ('failed' in outcome) await log.write('boot', 'error', `${name}: ${outcome.failed}`);
    else await log.write('boot', 'warn', `${name} did not close within ${bound} ms`);
  };
  /** The time a step may take: its own bound, cut to what is left before
   *  the deadline. */
  const boundBy = (deadline: number): number =>
    Math.min(STEP_MS, Math.max(0, deadline - Date.now()));
  /** What boot started, each with the step that closes it again. */
  const started: Stop[] = [];
  /** Closes what boot started, the last first, each step bounded. */
  const teardown = async (deadline: number): Promise<void> => {
    for (const entry of [...started].reverse()) await step(entry, boundBy(deadline));
  };
  try {
    const secrets = platformSecrets(dataRoot);
    checkKeychain(secrets);
    const bus = new EventBus();
    const authority = new AuthorityLog(join(dataRoot, 'authority.jsonl'), (event) =>
      bus.emit(event),
    );
    await authority.init();
    let bootstrapToken = secrets.get('bootstrap');
    if (!bootstrapToken) {
      bootstrapToken = randomBytes(32).toString('hex');
      secrets.set('bootstrap', bootstrapToken);
      await authority.append({ kind: 'core' }, { type: 'token.minted', kind: 'bootstrap' });
    }
    const terminals = new Terminals();
    const attachments = new Attachments(
      (attachment, reason) => {
        terminals.closeFor(attachment.id);
        surface.ended(attachment.id);
        workspaces.ended(attachment.id);
        contexts.ended(attachment.id);
        void authority.append(
          { kind: 'core' },
          { type: 'surface.detached', id: attachment.id, reason },
        );
      },
      (realm) => hosts.unhold(realm.app, realm.token),
    );

    // The judge's table is checked at every boot; a wrong rule stops the
    // daemon loudly rather than running a command it should not.
    await checkJudgeTable();

    const denyRead = denyReadRoots(dataRoot);
    const grants = new GrantStore({ file: join(dataRoot, 'grants.json'), denyRead, dataRoot });
    await grants.load();
    const levels = new LevelStore(join(dataRoot, 'levels.json'));
    await levels.load();
    const skillSwitches = new SkillSwitches(join(dataRoot, 'skills.json'));
    await skillSwitches.load();

    for (const dir of ['sessions', 'prompt', 'workspace', 'app-data']) {
      await mkdir(join(dataRoot, dir), { recursive: true });
    }
    const store = new SessionStore(
      join(dataRoot, 'sessions'),
      join(dataRoot, 'index.db'),
      join(dataRoot, 'seq'),
      log,
    );
    started.push({ name: 'the session store', stop: () => store.close() });
    await store.init();
    const budgets = new Budgets(store);
    const assets = new AssetStore(dataRoot);
    started.push({ name: 'the asset store', stop: () => assets.close() });
    await assets.init();
    const recovered = await recoverOpenTurns(store);
    for (const id of recovered.interrupted) {
      await log.write('recovery', 'info', `session ${id}: the open turn ended interrupted`);
    }
    // A transcript nobody reads leaves memory; one with a running turn stays.
    const eviction = setInterval(() => store.evictIdle(new Set(turns.running())), 30_000);
    eviction.unref();
    started.push({ name: 'the transcript eviction', stop: () => clearInterval(eviction) });

    let port = 0;
    const fence = new Fence({
      dataRoot,
      denyRead,
      appDataDir: join(dataRoot, 'app-data'),
      keychainService: platformService(dataRoot),
      daemonPort: () => port,
      log,
    });
    started.push({ name: 'the fence', stop: () => fence.close() });
    const provider = new ProcessProvider({ fence, hostPath: hostScriptPath(), log });
    const relay = new Relay(log, () => port);

    // The machine's one iroh identity, minted on first use, shared by the
    // dialer that reaches a paired Server and by the account link.
    const irohSecret = (): string => {
      const held = secrets.get('iroh-secret');
      if (held) return held;
      const minted = randomBytes(32).toString('hex');
      secrets.set('iroh-secret', minted);
      return minted;
    };
    const models = new ModelRegistry({
      dataRoot,
      inferenceDataRoot: inferenceDataRoot(dataRoot),
      secrets,
      dial: (endpointId) =>
        new IrohDialer({
          secretKey: irohSecret(),
          remote: { id: endpointId, relayUrl: null, directAddresses: [] },
          alpn: IROH_ALPN,
          workerPath: irohWorkerPath(),
        }).listen(),
      assetBytes: async (id) => {
        const asset = assets.get(id);
        if (!asset) return null;
        return { bytes: await readFile(assets.path(id)), mediaType: asset.mediaType };
      },
      emit: (event) => bus.emit(event),
    });
    started.push({ name: 'the model registry', stop: () => models.close() });
    await models.init();
    const jobs = new Jobs({
      models,
      assets,
      appOf: (session) => store.summary(session)?.app,
      emit: (event) => bus.emit(event),
    });
    const account = new AccountClient({ secrets, irohSecret, authority, log });

    const roots = new Roots({ dataRoot, grants });
    const projects = new ProjectStore({
      file: join(dataRoot, 'projects.json'),
      workspaceOf: (app) => roots.workspaceDir(app),
    });
    await projects.load();
    const memory = new Memory({ dataRoot, emit: (event) => bus.emit(event) });
    await memory.load();
    /** Ends an app's turns with the reason, and its programs and commands
     *  with the same fact in words. */
    const stopRuns = async (id: string, reason: 'app_update' | 'app_disabled'): Promise<void> => {
      const words = reason === 'app_update' ? 'the app was updated' : 'the app was disabled';
      await turns.endFor(id, reason);
      await programs.stopApp(id, words);
      await processes.stopApp(id, words);
    };
    const appSecrets = appsSecrets(dataRoot);
    const apps = new AppCatalogue({
      appsDir: join(dataRoot, 'apps'),
      appDataDir: join(dataRoot, 'app-data'),
      stateFile: join(dataRoot, 'apps.json'),
      dev: options.dev,
      log,
      authority,
      grants,
      levels,
      secrets: appSecrets,
      emit: (event) => bus.emit(event),
      enforces: () => provider.enforces(),
      onEnabled: (id) => roots.ensureWorkspace(id),
      // A change that stops the app's host also ends its turns with the
      // reason and closes its realms, so nothing runs on a definition
      // that is gone.
      onChanged: async (id, change) => {
        if (change === 'update' || change === 'review') await stopRuns(id, 'app_update');
        if (change === 'disabled' || change === 'removed') await stopRuns(id, 'app_disabled');
        if (change === 'removed') {
          fence.forget(appOwner(id));
          terminals.closeApp(id);
          await market.dropInstalled(id);
          // The connectors it was given are access, which goes with it.
          for (const { config } of connectors.list()) {
            if (connectors.attached(id, config.id))
              await connectors.setAttached(id, config.id, false, { kind: 'core' });
          }
        }
        await hosts.stop(id, change);
        await appServers.stop(id);
        attachments.endRealmsOf(id);
        attachments.endViewsOf(id);
      },
      releaseAssets: (id) => assets.releaseAll({ kind: 'app', id }),
    });
    const hosts: HostSupervisor = new HostSupervisor({
      provider,
      catalogue: apps,
      grants,
      appDataDir: join(dataRoot, 'app-data'),
      log,
      handlers: (running) => channel(running),
    });
    started.push({ name: 'the app hosts', stop: () => hosts.stopAll('shutdown') });
    await apps.init();
    const settings = new AppSettings({
      file: join(dataRoot, 'app-settings.json'),
      catalogue: apps,
      emit: (event) => bus.emit(event),
    });
    await settings.load();
    const opens = new Opens({ apps, levels, denyRead });
    const openedFiles = new OpenedFiles({
      fileOf: (uri) => opens.fileOf(uri),
      attachments,
      emit: (event) => bus.emit(event),
    });
    started.push({ name: 'the watches of opened files', stop: () => openedFiles.closeAll() });
    const readers = new Readers({
      catalogue: apps,
      grants,
      hosts,
      authority,
      emit: (event) => bus.emit(event),
    });

    const asks = new Asks({
      store,
      grants,
      authority,
      bus,
      log,
      windows: () => attachments.list().filter((a) => a.commands).length,
    });
    const logins = new AppLogins({ secrets: appSecrets, relay, asks, authority, log });
    const connectors = new ConnectorSupervisor({
      dataRoot,
      secrets,
      asks,
      levels,
      review: (app, session, action, signal) => turns.review(app, session, action, signal),
      authority,
      log,
      provider,
      fence,
      hostPath: connectorHostPath(),
      emit: (event) => bus.emit(event),
      registryChanged: (id, version) => market.connectorChanged(id, version),
      removed: (id) => market.dropInstalled(id),
    });
    started.push({ name: 'the connectors', stop: () => connectors.closeAll() });
    const appServers = new AppServers({
      catalogue: apps,
      provider,
      secrets: appSecrets,
      hostPath: connectorHostPath(),
      appDataDir: join(dataRoot, 'app-data'),
      log,
    });
    started.push({ name: "the apps' MCP servers", stop: () => appServers.closeAll() });
    const market: Market = new Market({
      dataRoot,
      devLinked: (id) => apps.isDev(id),
      installedVersion: (id) => apps.record(id)?.manifest.version ?? null,
      adopt: (id, by, enable) => apps.adopt(id, by, enable),
      stopForUpdate: async (id) => {
        await stopRuns(id, 'app_update');
        await hosts.stop(id, 'update');
      },
      connectors,
      log: (message) => void log.write('market', 'info', message),
      emit: (event) => bus.emit(event),
    });
    started.push({ name: 'the market', stop: () => market.close() });
    await market.init();
    const capabilities = new Capabilities({
      catalogue: apps,
      connectors,
      appServers,
      listed: () => market.list().entries,
    });
    const ladder: Ladder = new Ladder({
      levels,
      grants,
      fence,
      asks,
      denyRead,
      denyWrite: protectedDataRootEntries(dataRoot),
      review: (app, session, action, signal): Promise<ReviewRecord> =>
        turns.review(app, session, action, signal),
    });
    const dispatcher = new Dispatcher({
      store,
      bus,
      ladder,
      asks,
      grants,
      catalogue: apps,
      capabilities,
      hosts,
      connectors,
      appServers,
      assets,
      roots,
      memory,
      readers,
      denyRead,
      instanceId,
      review: (app, session, action, signal) => turns.review(app, session, action, signal),
    });
    const programs = new Programs({
      dispatcher,
      store,
      bus,
      assets,
      workerPath: programWorkerPath(),
      storeDir: join(dataRoot, 'programs'),
      log,
    });
    await programs.recover();
    const processes = new Processes({ store, bus, dir: join(dataRoot, 'processes'), log });
    await processes.recover();
    const workspaces = new Workspaces({
      apps,
      store,
      attachments,
      emit: (event) => bus.emit(event),
    });
    const contexts = new ViewContexts({ attachments, assets, emit: (event) => bus.emit(event) });
    const turns: TurnRunner = new TurnRunner({
      store,
      models,
      jobs,
      budgets,
      apps,
      hosts,
      bus,
      log,
      roots,
      assets,
      fence,
      personPromptDir: join(dataRoot, 'prompt'),
      personSkillsDir: join(dataRoot, 'skills'),
      skillSwitches,
      projects,
      memory,
      capabilities,
      dispatcher,
      programs,
      processes,
      workspaces,
    });
    const surface = new Surface({ attachments, bus, store, log });
    const titles = new Titles({ store, models, apps, bus, log });
    const channel = channelHandlers({
      surface,
      catalogue: apps,
      hosts,
      grants,
      levels,
      asks,
      assets,
      relay,
      fence,
      secrets: appSecrets,
      logins,
      store,
      turns,
      models,
      jobs,
      bus,
      log,
      projects,
      readers,
      capabilities,
      dispatcher,
      settings,
      denyRead,
    });
    // A grant that becomes a new mount restarts the host that lacks it;
    // a session an app started reports its end to that app; every move of
    // a job reaches the backend of the app that owns it; an app that
    // becomes a service, or comes back, is started; a change of the set of
    // enabled apps reaches every running backend.
    const enabledSet = () =>
      apps
        .records()
        .filter((r) => r.state === 'enabled')
        .map((r) => r.id)
        .join(',');
    let enabled = enabledSet();
    started.push({
      name: 'the event handlers',
      stop: bus.subscribe((event) => {
        if (event.type === 'grant.changed') void hosts.mountsChanged();
        if (event.type === 'job.progress')
          hosts.event(event.job.app, 'job.progress', { job: event.job });
        if (event.type === 'app.changed') {
          void hosts.ensureServices();
          void appServers.ensure();
          const now = enabledSet();
          if (now !== enabled) {
            enabled = now;
            for (const running of hosts.list()) hosts.event(running.app, 'apps.changed', {});
          }
        }
        if (event.type === 'entry' && event.entry.type === 'turn.finished') {
          void titles.after(event.entry.session);
          const summary = store.summary(event.entry.session);
          if (summary?.startedBy?.kind === 'app') {
            hosts.event(summary.startedBy.id, 'session.finished', {
              session: event.entry.session,
              turn: event.entry.turn,
              stopReason: event.entry.stopReason,
            });
          }
        }
      }),
    });

    let closing: Promise<void> | null = null;
    const runClose = async (): Promise<void> => {
      const deadline = Date.now() + SHUTDOWN_MS - EXIT_MS;
      await log.write('boot', 'info', 'closing');
      // Phase 1: nothing new starts. Phase 2: the running turns finish
      // under the drain's share of the bound. Phase 3: what the drain cut
      // is aborted and awaited, with the rest of the bound, until it has
      // stopped writing; the person's shells end before the process does;
      // then the teardown runs in reverse order of start. Every step runs,
      // whatever the one before it did.
      turns.stopAccepting();
      const stillRunning = await turns.drain(SHUTDOWN_MS - TEARDOWN_MS);
      if (stillRunning > 0)
        await log.write('boot', 'warn', `${stillRunning} turns were cut by the drain`);
      await step(
        { name: 'the running turns', stop: () => turns.closeAll() },
        Math.max(0, deadline - Date.now()),
      );
      await step({ name: 'the programs', stop: () => programs.stopAll() }, boundBy(deadline));
      await step({ name: 'the commands', stop: () => processes.stopAll() }, boundBy(deadline));
      await step({ name: 'the terminals', stop: () => terminals.closeAll() }, boundBy(deadline));
      await step(
        { name: 'the attachments', stop: () => attachments.endAll('restart') },
        boundBy(deadline),
      );
      await step(
        { name: 'the discovery file', stop: () => removeDiscovery(dataRoot) },
        boundBy(deadline),
      );
      await teardown(deadline);
      await step({ name: 'the data root lock', stop: () => lock.release() }, boundBy(deadline));
    };
    const close = () => (closing ??= runClose());

    const server = await startServer({
      instanceId,
      port: options.port,
      dataRoot,
      bootstrapToken,
      attachments,
      authority,
      log,
      bus,
      store,
      apps,
      hosts,
      logins,
      provider,
      uiDir: uiDistDir(),
      sdkPath: mcpAppsSdkPath(),
      appDataDir: join(dataRoot, 'app-data'),
      models,
      jobs,
      account,
      turns,
      asks,
      grants,
      levels,
      fence,
      roots,
      assets,
      terminals,
      projects,
      memory,
      readers,
      personSkillsDir: join(dataRoot, 'skills'),
      skillSwitches,
      connectors,
      mcp: new McpSources({ catalogue: apps, appServers, connectors, files: openedFiles }),
      capabilities,
      dispatcher,
      programs,
      processes,
      market,
      surface,
      workspaces,
      settings,
      opens,
      contexts,
      denyRead,
      shutdown: () => void close().then(() => process.exit(0)),
    });
    started.push({ name: 'the listener', stop: () => server.close() });
    port = server.port;
    // The probe needs the listener, because a fenced run must fail to
    // reach the daemon's port.
    const report = await fence.probe();
    await log.write('fence', report.enforced ? 'info' : 'warn', report.status);
    await writeDiscovery(dataRoot, {
      pid: process.pid,
      port: server.port,
      instanceId,
      api: PLATFORM_API,
    });
    await log.write('boot', 'info', `listening on 127.0.0.1:${server.port} as ${instanceId}`);
    for (const { session, app, turn, origin } of recovered.resumed) {
      await log.write('recovery', 'info', `session ${session}: turn ${turn} resumes at its calls`);
      turns.resume(session, app, turn, origin);
    }
    // The services run from boot, with no window and no call to wake them;
    // the connectors and the apps' MCP servers connect once the fence is
    // known, so a stdio server runs inside it or is unavailable for the
    // reason.
    void hosts.ensureServices();
    await connectors.init();
    void appServers.init();
    return { dataRoot, port: server.port, close };
  } catch (error) {
    await teardown(Date.now() + SHUTDOWN_MS - EXIT_MS);
    lock.release();
    throw error;
  }
}
