/**
 * The HTTP layer: one Hono router per area on a loopback listener, the
 * scope middleware, the event stream and the routes that belong to no
 * area. Every request passes the `Host` allowlist first, so a page in a
 * browser on this machine cannot reach the daemon through a name it
 * controls; CORS is answered before authentication because every surface
 * is a browser context on another origin, and the token is the boundary
 * that matters on a loopback listener.
 */
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { getRequestListener } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { streamSSE } from 'hono/streaming';
import {
  PLATFORM_API,
  type AttachedHello,
  type Hello,
  type PlatformEvent,
} from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import type { HostSupervisor } from '../apps/hosts.ts';
import type { AppLogins } from '../apps/logins.ts';
import type { AuthorityLog } from '../authority/log.ts';
import {
  Refusal,
  authenticate,
  bearerOf,
  refusalResponse,
  refuse,
  refusing,
  scoped,
  type Variables,
} from '../authority/principals.ts';
import type { Attachments } from '../authority/tokens.ts';
import type { LocalLog } from '../boot/log.ts';
import type { AccountClient } from '../identity/account.ts';
import type { Jobs } from '../models/jobs.ts';
import type { ModelRegistry } from '../models/registry.ts';
import type { EventBus } from '../session/bus.ts';
import type { SessionStore } from '../session/store/store.ts';
import type { TurnRunner } from '../session/turn.ts';
import type { Asks } from '../consent/asks.ts';
import type { GrantStore } from '../authority/grants.ts';
import type { LevelStore } from '../authority/levels.ts';
import type { Fence } from '../env/fence.ts';
import type { Roots } from '../session/roots.ts';
import type { AssetStore } from '../session/assets.ts';
import type { Terminals } from '../env/terminals.ts';
import type { EnvironmentProvider } from '../env/provider.ts';
import { accountRoutes } from './account.ts';
import { appRoutes, tokenRoutes } from './apps.ts';
import { realmRoutes } from './realm.ts';
import { viewRoutes, type ViewContexts } from './views.ts';
import { VIEW_PREFIX, viewCaller } from './view-caller.ts';
import { assetRoutes } from './assets.ts';
import { authorityRoutes } from './authority.ts';
import { fileRoutes } from './files.ts';
import { modelRoutes } from './models.ts';
import { sessionRoutes } from './sessions.ts';
import { terminalRoutes } from './terminals.ts';
import { vcsRoutes } from './vcs.ts';
import { projectRoutes } from './projects.ts';
import { memoryRoutes } from './memory.ts';
import { skillRoutes } from './skills.ts';
import { readerRoutes } from './readers.ts';
import { workspaceRoutes, type Workspaces } from './workspace.ts';
import { AppCalls, appCallRoutes } from './app-calls.ts';
import { mentionRoutes } from './mentions.ts';
import { openRoutes, type Opens } from './opens.ts';
import { settingsRoutes } from './settings.ts';
import type { AppSettings } from '../apps/settings.ts';
import type { ProjectStore } from '../projects/projects.ts';
import type { Memory } from '../session/memory.ts';
import type { Readers } from '../readers/readers.ts';
import type { SkillSwitches } from '../session/skills.ts';
import { connectorRoutes } from './connectors.ts';
import type { ConnectorSupervisor } from '../connectors/connectors.ts';
import type { McpSources } from '../connectors/sources.ts';
import { capabilityRoutes } from './capabilities.ts';
import { marketRoutes } from './market.ts';
import type { Market } from '../market/market.ts';
import type { Capabilities } from '../capabilities/index.ts';
import type { Surface } from '../surface/surface.ts';
import type { SurfaceResult } from '@hearthscale/contract';
import type { Dispatcher } from '../harness/dispatch.ts';
import type { Processes } from '../harness/processes.ts';
import type { Programs } from '../harness/programs.ts';

/** How many frames one stream may queue before it is told to resync. */
const STREAM_QUEUE_MAX = 256;

export interface ServerOptions {
  instanceId: string;
  /** 0 binds an ephemeral port. */
  port: number;
  dataRoot: string;
  bootstrapToken: string;
  attachments: Attachments;
  authority: AuthorityLog;
  log: LocalLog;
  bus: EventBus;
  store: SessionStore;
  apps: AppCatalogue;
  hosts: HostSupervisor;
  logins: AppLogins;
  provider: EnvironmentProvider;
  /** The design system's build, served to realms. */
  uiDir: string;
  appDataDir: string;
  models: ModelRegistry;
  jobs: Jobs;
  account: AccountClient;
  turns: TurnRunner;
  asks: Asks;
  grants: GrantStore;
  levels: LevelStore;
  fence: Fence;
  roots: Roots;
  assets: AssetStore;
  terminals: Terminals;
  denyRead: string[];
  projects: ProjectStore;
  memory: Memory;
  readers: Readers;
  connectors: ConnectorSupervisor;
  /** The MCP servers whose `ui://` views a source serves. */
  mcp: McpSources;
  capabilities: Capabilities;
  dispatcher: Dispatcher;
  programs: Programs;
  processes: Processes;
  market: Market;
  surface: Surface;
  workspaces: Workspaces;
  settings: AppSettings;
  opens: Opens;
  contexts: ViewContexts;
  /** The MCP Apps SDK's browser build, for the view documents. */
  sdkPath: string;
  /** `<data>/skills`, the person's own skills. */
  personSkillsDir: string;
  skillSwitches: SkillSwitches;
  /** Drains and exits; called by `POST /shutdown`. */
  shutdown(): void;
}

export interface PlatformServer {
  port: number;
  /** Stops listening and drops every open connection, including attached
   *  streams, which would otherwise hold the listener open. */
  close(): Promise<void>;
}

export async function startServer(options: ServerOptions): Promise<PlatformServer> {
  const { attachments, bus, store, log } = options;
  const app = new Hono<{ Variables: Variables }>();

  app.onError((error, c) => {
    if (error instanceof Refusal) return refusalResponse(c, error);
    void log.write('http', 'error', `${c.req.method} ${c.req.path}: ${error.message}`);
    return c.json({ error: 'refused', message: error.message }, 500);
  });

  app.use('*', async (c, next) => {
    const host = c.req.header('host') ?? '';
    const name = host.replace(/:\d+$/, '');
    if (name !== '127.0.0.1' && name !== 'localhost' && name !== '[::1]') {
      return refuse(c, 'refused', `the daemon does not answer to the host ${host}`, 403);
    }
    return next();
  });
  app.use('*', cors({ origin: '*', allowHeaders: ['authorization', 'content-type'] }));

  // The documents a realm loads answer before any token: an app's page
  // and its fixed files by the app's id, and the design system's build.
  app.route(
    '/',
    realmRoutes({ apps: options.apps, uiDir: options.uiDir, sdkPath: options.sdkPath }),
  );

  // `/hello` answers before any token, with the proof of the daemon's
  // identity when the client sent a nonce; with an attachment token it
  // adds what an attached client reads at boot.
  app.get('/hello', (c) => {
    const nonce = c.req.query('nonce');
    const hello: Hello = {
      api: PLATFORM_API,
      instanceId: options.instanceId,
      ...(nonce && {
        proof: createHmac('sha256', options.bootstrapToken).update(nonce).digest('hex'),
      }),
    };
    const token = bearerOf(c);
    const resolved = token ? attachments.resolve(token) : null;
    if (resolved?.kind !== 'surface') return c.json(hello);
    const attached: AttachedHello = {
      ...hello,
      seq: store.currentSeq(),
      attachments: attachments.list(),
      running: options.turns.running(),
      sandbox: options.fence.status(),
      environments: [{ kind: options.provider.kind, enforces: options.provider.enforces() }],
    };
    return c.json(attached);
  });

  // The one exchange that mints authority on this machine: the bootstrap
  // token from the keychain for one attachment and its token.
  app.post('/surfaces', async (c) => {
    const token = bearerOf(c);
    if (token !== options.bootstrapToken) {
      return refuse(c, 'unauthorized', 'registering an attachment needs the bootstrap token', 401);
    }
    const body = (await c.req.json().catch(() => ({}))) as { commands?: unknown };
    if (typeof body.commands !== 'boolean')
      return refuse(c, 'invalid', 'commands is true or false', 400);
    const registered = attachments.register(body.commands);
    await options.authority.append(
      { kind: 'surface', id: registered.surface.id },
      { type: 'surface.registered', id: registered.surface.id, commands: body.commands },
    );
    return c.json(registered, 201);
  });

  // One line per refused token: a surface whose attachment ended retries
  // with the same token from every call it has in flight.
  const refusedTokens = new Set<string>();
  app.use(
    '*',
    authenticate(attachments, (token) => {
      if (refusedTokens.has(token)) return;
      refusedTokens.add(token);
      void log.write(
        'auth',
        'warn',
        `unauthorized: token ${token.slice(0, 8)}… names no live attachment`,
      );
    }),
  );

  app.delete('/surfaces/:id', scoped('surface'), (c) => {
    const id = c.req.param('id');
    if (c.get('caller').attachment.id !== id)
      throw new Refusal('scope', 'an attachment detaches only itself');
    attachments.end(id, 'detached');
    return c.json({ detached: true });
  });

  /** The executor's answer to a command; only the attachment the command
   *  went to is heard, and a command nobody holds open is named. */
  app.post('/surfaces/commands/:id', scoped('surface'), async (c) => {
    const id = c.req.param('id');
    const body = (await c.req.json().catch(() => ({}))) as Omit<SurfaceResult, 'id'>;
    const result: SurfaceResult = {
      id,
      ...(typeof body.url === 'string' && { url: body.url }),
      ...(typeof body.title === 'string' && { title: body.title }),
      ...(body.result !== undefined && { result: body.result }),
      ...(typeof body.asset === 'string' && { asset: body.asset }),
      ...(typeof body.shown === 'boolean' && { shown: body.shown }),
      ...(typeof body.error === 'string' && { error: body.error }),
    };
    const taken = await refusing('scope', () =>
      options.surface.answer(id, c.get('caller').attachment.id, result),
    );
    if (!taken) throw new Refusal('not-found', 'no such command is open');
    return c.json({ answered: true });
  });

  app.get('/authority', scoped('surface'), async (c) => {
    const after = Number(c.req.query('after') ?? 0);
    return c.json(await options.authority.after(Number.isFinite(after) ? after : 0, 500));
  });

  app.post('/shutdown', scoped('surface'), (c) => {
    setTimeout(() => options.shutdown(), 0);
    return c.json({ closing: true });
  });

  // A notice posted while no window is attached waits here for the next
  // window's stream, so a card raised with every window closed is not
  // lost.
  const keptNotices: PlatformEvent[] = [];
  bus.subscribe((event) => {
    if (event.type !== 'notify') return;
    if (attachments.list().some((a) => a.commands)) return;
    keptNotices.push(event);
  });

  // The stream: replay from the index after `after`, then follow the bus.
  // A text delta joins the queued delta of the same part, so a burst of
  // tokens takes one frame; no frame is ever dropped silently, so an
  // overflow tells the client to resync. A realm's stream carries its own
  // app's events, every change of the grants, projects, readers and
  // connectors, every Marketplace install, and the resync.
  app.get('/events', scoped('surface', 'realm'), (c) => {
    const afterRaw = c.req.query('after');
    const after = afterRaw === undefined ? null : Number(afterRaw);
    const caller = c.get('caller');
    const { attachment } = caller;
    const realmApp = caller.scope === 'realm' ? caller.realm.app : null;
    // A stream lives as long as its token: an attachment that ended, or a
    // realm whose app was switched off, hears nothing more.
    const token = bearerOf(c)!;
    const live = () => attachments.resolve(token) !== null;
    const visible = (event: PlatformEvent): boolean => {
      if (
        event.type === 'surface.command' ||
        event.type === 'workspace.open' ||
        event.type === 'view.context' ||
        event.type === 'view.resource.updated'
      ) {
        return realmApp === null && event.to === attachment.id;
      }
      if (realmApp === null) return true;
      switch (event.type) {
        case 'entry':
          return store.summary(event.entry.session)?.app === realmApp;
        case 'text.delta':
        case 'prompt.progress':
        case 'run.output':
        case 'session.changed':
        case 'suggestion':
          return store.summary(event.session)?.app === realmApp;
        case 'app.changed':
          return event.id === realmApp;
        case 'app.event':
        case 'notify':
        case 'root.changed':
          return event.app === realmApp;
        case 'job.progress':
          return event.job.app === realmApp;
        case 'grant.changed':
        case 'project.changed':
        case 'reader.changed':
        case 'connector.changed':
        case 'market.install':
        case 'resync':
          return true;
        default:
          return false;
      }
    };
    return streamSSE(c, async (stream) => {
      const queue: PlatformEvent[] = [];
      let wake: (() => void) | null = null;
      let closed = false;
      let overflowed = false;
      const enqueue = (event: PlatformEvent) => {
        if (closed) return;
        if (!live()) {
          stop();
          return;
        }
        if (overflowed || !visible(event)) return;
        const last = queue.at(-1);
        if (
          event.type === 'text.delta' &&
          last?.type === 'text.delta' &&
          last.partId === event.partId &&
          last.reasoning === event.reasoning
        ) {
          queue[queue.length - 1] = { ...last, delta: last.delta + event.delta };
          return;
        }
        if (
          event.type === 'prompt.progress' &&
          last?.type === 'prompt.progress' &&
          last.turn === event.turn
        ) {
          queue[queue.length - 1] = event;
          return;
        }
        if (queue.length >= STREAM_QUEUE_MAX) {
          overflowed = true;
          queue.length = 0;
          queue.push({ type: 'resync' });
          wake?.();
          return;
        }
        queue.push(event);
        wake?.();
      };
      const unsubscribe = bus.subscribe(enqueue);
      const streamClosed = realmApp === null ? attachments.streamOpened(attachment.id) : () => {};
      const ping = setInterval(() => {
        if (live()) void stream.write(': ping\n\n');
        else stop();
      }, 15_000);
      let stopped = false;
      function stop(): void {
        closed = true;
        wake?.();
        if (stopped) return;
        stopped = true;
        clearInterval(ping);
        unsubscribe();
        streamClosed();
      }
      stream.onAbort(stop);

      let replayedTo = 0;
      if (after !== null && Number.isFinite(after) && realmApp === null) {
        if (after > store.currentSeq()) {
          await stream.writeSSE({ data: JSON.stringify({ type: 'resync' }) });
          return;
        }
        let cursor = after;
        for (;;) {
          const rows = store.replayAfter(cursor, 500);
          if (rows.length === 0) break;
          for (const row of rows) {
            try {
              const entry = await store.readReplayEntry(row);
              await stream.writeSSE({
                data: JSON.stringify({ type: 'entry', entry } satisfies PlatformEvent),
              });
            } catch {
              // A deleted session's rows vanish between scan and read.
            }
            cursor = row.seq;
          }
        }
        replayedTo = cursor;
      }
      if (realmApp === null && attachment.commands) {
        for (const notice of keptNotices.splice(0)) enqueue(notice);
      }

      while (!closed) {
        const next = queue.shift();
        if (next === undefined) {
          await new Promise<void>((resolve) => {
            wake = resolve;
          });
          wake = null;
          continue;
        }
        if (next.type === 'entry' && next.entry.seq <= replayedTo) continue;
        await stream.writeSSE({ data: JSON.stringify(next) });
        if (next.type === 'resync') break;
      }
      stop();
    });
  });

  const sessions = sessionRoutes({
    store,
    surface: options.surface,
    apps: options.apps,
    hosts: options.hosts,
    models: options.models,
    turns: options.turns,
    bus,
    dataRoot: options.dataRoot,
    grants: options.grants,
    authority: options.authority,
    assets: options.assets,
    projects: options.projects,
    programs: options.programs,
    processes: options.processes,
    fence: options.fence,
    contexts: options.contexts,
  });
  app.route('/sessions', sessions);
  const projects = projectRoutes({ projects: options.projects, apps: options.apps, bus, store });
  app.route('/projects', projects);
  app.route('/memory', memoryRoutes({ memory: options.memory, authority: options.authority }));
  app.route(
    '/skills',
    skillRoutes({
      apps: options.apps,
      store,
      projects: options.projects,
      turns: options.turns,
      personDir: options.personSkillsDir,
      switches: options.skillSwitches,
    }),
  );
  app.route('/readers', readerRoutes(options.readers));
  app.route('/connectors', connectorRoutes({ connectors: options.connectors, apps: options.apps }));
  app.route(
    '/capabilities',
    capabilityRoutes({ capabilities: options.capabilities, dispatcher: options.dispatcher }),
  );
  app.route('/market', marketRoutes(options.market));
  app.route('/workspace', workspaceRoutes(options.workspaces));
  const models = modelRoutes({
    models: options.models,
    jobs: options.jobs,
    store,
    apps: options.apps,
    assets: options.assets,
  });
  app.route('/models', models);
  app.route('/account', accountRoutes(options.account));
  const appRouteOptions = {
    apps: options.apps,
    hosts: options.hosts,
    logins: options.logins,
    models: options.models,
    provider: options.provider,
    asks: options.asks,
    attachments,
    authority: options.authority,
    dispatcher: options.dispatcher,
    appDataDir: options.appDataDir,
    settings: options.settings,
  };
  const apps = appRoutes(appRouteOptions);
  app.route('/apps', apps);
  const calls = new AppCalls({
    apps: options.apps,
    hosts: options.hosts,
    dispatcher: options.dispatcher,
  });
  app.route('/apps', settingsRoutes({ apps: options.apps, settings: options.settings, calls }));
  app.route('/apps', appCallRoutes(calls, options.apps));
  app.route('/mentions', mentionRoutes({ apps: options.apps, calls, log }));
  app.route('/opens', openRoutes(options.opens));
  app.route('/tokens', tokenRoutes(appRouteOptions));
  app.route(
    '/',
    viewRoutes({
      apps: options.apps,
      attachments,
      authority: options.authority,
      store,
      assets: options.assets,
      capabilities: options.capabilities,
      dispatcher: options.dispatcher,
      contexts: options.contexts,
      settings: options.settings,
      turns: options.turns,
      bus,
      surface: options.surface,
      mcp: options.mcp,
    }),
  );
  app.route('/assets', assetRoutes({ assets: options.assets, store, turns: options.turns }));
  const reach = {
    levels: options.levels,
    denyRead: options.denyRead,
    mountsOf: (id: string) => options.hosts.mountsOf(id),
  };
  const files = fileRoutes({
    ...reach,
    store,
    apps: options.apps,
    projects: options.projects,
    roots: options.roots,
  });
  app.route('/fs', files);
  const vcs = vcsRoutes(reach);
  app.route('/vcs', vcs);
  const terminals = terminalRoutes({
    terminals: options.terminals,
    catalogue: options.apps,
    grants: options.grants,
    levels: options.levels,
    asks: options.asks,
    authority: options.authority,
    review: (app, session, action, signal) => options.turns.review(app, session, action, signal),
  });
  app.route('/terminals', terminals);

  // A view's calls, through the window that hosts it: the same routes and
  // their state, answered as its app's realm.
  app.use(`${VIEW_PREFIX}/*`, viewCaller(attachments, options.apps));
  for (const [path, routes] of [
    ['/sessions', sessions],
    ['/projects', projects],
    ['/apps', apps],
    ['/models', models],
    ['/terminals', terminals],
    ['/fs', files],
    ['/vcs', vcs],
  ] as const) {
    app.route(`${VIEW_PREFIX}${path}`, routes);
  }
  app.route(
    '/',
    authorityRoutes({
      asks: options.asks,
      grants: options.grants,
      levels: options.levels,
      authority: options.authority,
      bus,
      models: options.models,
      catalogue: options.apps,
    }),
  );

  app.notFound((c) =>
    c.json({ error: 'not-found', message: `${c.req.method} ${c.req.path}` }, 404),
  );

  const server = createServer(getRequestListener(app.fetch));
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });
  const address = server.address();
  if (address === null || typeof address === 'string')
    throw new Error('the listener bound no TCP port');
  return {
    port: address.port,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      }),
  };
}
