/**
 * The session API: one Hono app on a loopback listener. Every surface —
 * the desktop renderer, a paired remote surface later — is a client of
 * this one API, and every request carries a principal resolved from the
 * channel it arrived on: today the keychain token names the local surface.
 *
 * The durable log and the event stream are the same object: each appended
 * entry gets a global `seq` and rides the stream as an `entry` frame, and
 * `GET /event?after=<seq>` replays from the index. Everything else on the
 * stream is transient; a reconnecting client refetches state instead.
 *
 * Routes (all under the bearer token except the pre-auth GETs `/hello`,
 * `/realm/:id`, `/artifact/:id`, `/app/:id/ui/*` and `/ui/*` — the last
 * four load into an app's WebContentsView, which sends no header):
 *   GET  /hello                    { api, instanceId }; the full payload with auth
 *   GET  /app                      the app catalog; enable, disable, revoke, dev-link
 *   DELETE /app/:id                remove the folder; what the app learned survives
 *   POST /session                  { app? } — create a session
 *   GET  /session?app&updatedAfter summaries from the index, newest first
 *   GET  /session/:id              one summary
 *   GET  /session/:id/entries      NDJSON; ?after=<seq>, ?path=leaf
 *   POST /session/:id/message      { text, attach?, model?, expectedLeaf? } — start or steer a turn
 *   POST /session/:id/abort        cancel the running turn
 *   POST /session/:id/leaf         { leaf, expectedLeaf? } — rewind
 *   POST /session/:id/fork         a new session from the current path
 *   POST /session/:id/compact      fold history now
 *   GET  /session/:id/harness      the card, the tool budget and what fit
 *   PATCH /session/:id             { title }
 *   DELETE /session/:id            abort any turn and remove the session
 *   DELETE /session?app=           every session of one app
 *   GET  /session/:id/file/:name   one artifact from the session's files/
 *   GET  /ask · POST /ask/:id      open asks; first answer wins
 *   GET/POST /grant · POST /grant/revoke · GET/PUT /level · GET /surface
 *   GET  /account                  { linked, linking } — local state, no api call
 *   POST /account/link             starts the link; answers the approval URL
 *   POST /account/unlink           revokes the row, then forgets the token
 *   GET  /account/directory        the account name and this account's computers
 *   GET  /schedule                 declared and created triggers (§7.9)
 *   PATCH /schedule/:id { enabled } · DELETE /schedule/:id   a created trigger's switch and removal
 *   GET  /market                   the catalogue in force, and how old it is
 *   POST /market/refresh           one conditional GET against the registry
 *   POST /market/install/:id       install one entry, or re-install a changed one
 *   GET  /reader · POST /reader/:ext/promote · DELETE /reader/:ext   reader claims (§7.10)
 *   GET  /skill?session=           the skills a turn carries, or the whole index
 *   GET/POST /connector · DELETE /connector/:id · POST /connector/:id/{login,reconnect,disconnect,logout}
 *   POST /connector/login/:loginId/callback   the surface posts the browser's return
 *   PATCH /connector/:id/tool/:name   { on } — one tool's switch on the connector page
 *   GET  /event?after=             SSE: replay, then live
 *   GET  /app/:id/ui/*             an app's client half, hash-tagged
 *   GET  /artifact/:id             one `.html` artifact, under its own hashes
 *   POST /app/:id/call             the typed pipe to an app's backend
 *   GET  /fs/list · /fs/read       the panel's file browser; deny-read asks
 *   GET  /vcs/repo?path=           { root, branch }, or that the folder is not one
 *   GET  /vcs/refs?root=           the branches a diff can be taken against
 *   GET  /vcs/diff?root=&scope=&base=&paths=   one scope's patch, and whether it was cut
 *   POST /terminal                 { id, app, cwd, cols, rows } — open or re-attach a shell
 *   GET  /terminal/:id/stream      SSE: one snapshot frame, then output and exited
 *   POST /terminal/:id/write · /terminal/:id/resize   keystrokes; a new grid
 *   DELETE /terminal/:id           kill the tree and forget the history
 *   GET  /provider                 every provider record, without its models
 *   POST /provider                 { kind, label, baseUrl?, key?, … } — a record the user brings
 *   PATCH /provider/:id            { label?, baseUrl?, key?, contextTokens?, tools?, vision?, binPath? }
 *   DELETE /provider/:id           removes a record the user created; refused for a derived one
 *   POST /provider/:id/check       re-probes now
 *   GET  /inference/models         the merged catalogue: providers, cards, roles, apps
 *   GET  /inference/device         this computer's engine library: every row, downloaded or not
 *   POST /inference/models/pull    { model } — starts a download on this machine
 *   PUT  /inference/role/:role     { model } — a role default; null clears `chat`
 *   PUT  /inference/app/:appId/model  { model } — one app's own card; null is automatic
 *   GET  /v1/models · POST /v1/chat/completions   the OpenAI-compatible relay
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import type { Server } from 'node:http';
import { open as openFile, readFile, readdir, realpath, rm, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join, parse, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { serve, type ServerType } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { streamSSE, stream as streamBody } from 'hono/streaming';
import {
  PLATFORM_API,
  type AppLeftover,
  type AskAnswer,
  type ChatMessage,
  type ConnectorConfig,
  type EntryPart,
  type GrantCapability,
  type PermissionLevel,
  type PlatformEvent,
  type Principal,
  type SessionEntry,
  type SessionHarness,
  type TerminalFrame,
  type UserOrigin,
} from '@hearthscale/contract';
import {
  maybeCompact,
  rankMatches,
  runTurn,
  shortId,
  walkRoot,
  type AgentInstance,
  type ResolvedCard,
  type SkillCollision,
  type SkillListing,
} from '@hearthscale/agent';
import type { AuthorityLog } from './authority.ts';
import type { ConnectorSupervisor } from './connectors.ts';
import type { ConsentBroker } from './consent.ts';
import type { CoreSandbox } from './sandbox.ts';
import type { AccountClient } from './account.ts';
import type { PairingBroker } from './pairing.ts';
import type { Market } from './market.ts';
import type { ScheduleRun, ScheduleSpec, Scheduler } from './scheduler.ts';
import type { GrantStore } from './grants.ts';
import { admitTools } from './harness.ts';
import {
  bareModel,
  type NewProvider,
  type ProviderOverride,
  type ProviderRegistry,
} from './inference.ts';
import { describeImages, imageMediaType } from './vision.ts';
import { isInside, isInsideAny } from './paths.ts';
import type { AppSupervisor } from './apps.ts';
import { freeBytes } from './storage.ts';
import type { SessionLogStore } from '@hearthscale/agent';
import type { SurfaceStore } from './surfaces.ts';
import { isPermissionLevel, type LevelStore } from './levels.ts';
import type { ProjectStore } from './projects.ts';
import { shellPath, Terminals } from './terminal.ts';
import { diffOf, refsOf, repoAt } from './vcs.ts';

const execFileAsync = promisify(execFile);

/** Built once: `localeCompare` builds a collator per call, and sorting five
 *  thousand names calls it sixty thousand times. */
const byName = new Intl.Collator(undefined, { sensitivity: 'base' }).compare;

/** How much of a file the panel can show, and so how much of one is read. */
const HEAD_BYTES = 262144;

/** Below this free-space floor new turns are refused; reads keep working. */
const STORAGE_FLOOR_BYTES = 500 * 1024 * 1024;

/** Per-stream send queue; on overflow transient frames drop first, then
 *  the stream closes with a `resync` frame. */
const STREAM_QUEUE_MAX = 256;

/** The most one `POST /terminal/:id/write` carries: a person's keystrokes
 *  and the block they pasted, never a file. */
const TERMINAL_WRITE_BYTES = 64 * 1024;

/** The level as the authority line names it: the word the user read on
 *  the control they used. */
const LEVEL_WORDS: Record<PermissionLevel, string> = {
  manual: 'manual',
  auto: 'auto',
  skip: 'skip all',
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ARTIFACT_NAME = /^[0-9a-f]{8}\.[a-z0-9]{1,8}$/;

/** An attribute value as the HTML parser hands it to the script engine:
 *  character references resolved, which is what a CSP hash is taken over. */
function htmlText(raw: string): string {
  return raw
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** How often and how much streamed text accrues before a durable `part`
 *  snapshot is written. */
const PART_SNAPSHOT_MS = 2000;
const PART_SNAPSHOT_CHARS = 512;

/** The one funnel every event passes: SSE streams read from here and the
 *  broker and the turn runner write into it. */
export class EventBus {
  private readonly listeners = new Set<(event: PlatformEvent) => void>();

  emit(event: PlatformEvent): void {
    for (const listener of this.listeners) listener(event);
  }

  subscribe(listener: (event: PlatformEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

/** The surfaces attached to `GET /event`. A bus subscriber is not a
 *  surface: two internal fan-outs subscribe at boot and never leave, so
 *  only the stream route's own count says whether anyone can answer an
 *  ask. */
export class AttachedStreams {
  private count = 0;

  /** One attached stream, until the returned function is called. */
  attach(): () => void {
    this.count += 1;
    return () => {
      this.count -= 1;
    };
  }

  get size(): number {
    return this.count;
  }
}

export interface ServerOptions {
  apps: AppSupervisor;
  inference: ProviderRegistry;
  broker: ConsentBroker;
  grants: GrantStore;
  levels: LevelStore;
  surfaces: SurfaceStore;
  authority: AuthorityLog;
  bus: EventBus;
  /** The count the `/event` route keeps; the broker reads it. */
  streams: AttachedStreams;
  store: SessionLogStore;
  projects: ProjectStore;
  dataRoot: string;
  /** The deny-read set, applied to `/fs/*` like to every tool. */
  denyRead: string[];
  instanceId: string;
  /** 0 binds an ephemeral port; the return value carries the real one. */
  port: number;
  /** Bearer token the local surface presents; read from the keychain. */
  token: string;
  /** The design-system build, served publicly at `GET /ui/*` for realms. */
  uiDir: string;
  connectors: ConnectorSupervisor;
  sandbox: CoreSandbox;
  pairing: PairingBroker;
  /** The account half: the keychain stays behind one reader, so the routes
   *  are given the client and never the secret store. */
  account: AccountClient;
  scheduler: Scheduler;
  market: Market;
  /** False once the platform's close has stopped accepting: every path
   *  that starts work refuses with `shutting-down`, and the reads keep
   *  answering. */
  accepting: () => boolean;
}

export interface PlatformServer {
  port: number;
  /** The bound HTTP server, so the iroh listener can inject a connection
   *  per accepted bi-stream (§6.5). */
  http: ServerType;
  /** Drives one scheduled/heartbeat turn; the scheduler's fire callback. */
  runScheduled(spec: ScheduleSpec): Promise<{ sessionId?: string } & Omit<ScheduleRun, 'at'>>;
  /** Writes one message into a session and runs its turn; the path an app
   *  drives a subagent on. */
  postTurn(sessionId: string, text: string, origin: UserOrigin): Promise<void>;
  /** Waits for a session's running turn and answers the reply it ended
   *  on. */
  awaitTurn(sessionId: string): Promise<{ text: string; stop: string }>;
  /** Waits for the running turns to end, or for `drainMs`, whichever
   *  comes first, and answers how many are still running. `onDraining`
   *  sees the count as the drain opens and after every turn that ends. */
  drain(drainMs: number, onDraining?: (running: number) => void): Promise<number>;
  close(): Promise<void>;
}

interface ActiveTurn {
  controller: AbortController;
  queue: { text: string; attach?: string[] }[];
  abortedBy?: string;
  /** The stop reason an administrative abort writes instead of
   *  `cancelled` — disabling or updating an app mid-turn names itself. */
  stopAs?: 'app-disabled' | 'app-update';
  /** Resolves when the turn has fully stopped writing. Deleting a session
   *  aborts the turn and awaits this before removing the log, so a delete
   *  never races an in-flight append into the store. */
  done?: Promise<void>;
  /** True for a turn a timer started rather than a person: nobody is at
   *  the keyboard while it runs. */
  unattended?: boolean;
}

export async function startServer(options: ServerOptions): Promise<PlatformServer> {
  const { store, bus, broker } = options;

  const active = new Map<string, ActiveTurn>();
  // The shells this process is the parent of. They die with it: a terminal
  // that survives a platform restart is deferred until the platform is a
  // program of its own.
  const terminals = new Terminals();
  /** Trigger id → the connectors it last deferred on, so a deferral says
   *  so once and repeats only when that set changes. */
  const deferredSchedules = new Map<string, string>();
  // A transcript nobody reads leaves memory; one with a running turn stays.
  setInterval(() => store.evictIdle(new Set(active.keys())), 30_000).unref();
  let catalogSeq = 1;
  const bumpCatalog = () => catalogSeq++;

  /** Aborts a session's running turn and waits for it to stop writing, so
   *  a delete that follows never races an append into the store. */
  const stopTurn = async (id: string): Promise<void> => {
    const turn = active.get(id);
    if (!turn) return;
    turn.controller.abort();
    await turn.done?.catch(() => {});
  };

  /** A session's children, archived ones included. */
  const childrenOf = (id: string) => [
    ...store.list({ spawnedBy: id, archived: false }),
    ...store.list({ spawnedBy: id, archived: true }),
  ];

  /** Removes a session and the children it spawned, in one operation: a
   *  child is reachable through its parent alone, and one left behind
   *  counts against the session and artifact budgets from nowhere. */
  const removeSession = async (id: string): Promise<void> => {
    for (const child of childrenOf(id)) await removeSession(child.id);
    await stopTurn(id);
    await store.delete(id);
    bus.emit({ type: 'session/deleted', sessionId: id });
  };

  const sandboxCaps = await options.sandbox.probe();
  /** What fenced a turn's tool calls, recorded on every assistant entry. */
  const sandboxLabel = (appId: string): 'core' | 'none' | `app:${string}` =>
    options.apps.ownSandbox(appId) ? `app:${appId}` : options.sandbox.enforced() ? 'core' : 'none';

  const emitEntry = (sessionId: string, entry: SessionEntry) =>
    bus.emit({ type: 'entry', sessionId, seq: entry.seq, entry });

  /** What a session runs on, resolved before its first token: the card the
   *  session, the app or the automatic pick names, and the card that folds
   *  history and names the session. Throws the refusal in words, which the
   *  caller records. */
  const resolveModels = (sessionId: string, appId: string) => {
    const agent = options.apps.record(appId)?.manifest.agent;
    if (!agent) throw new Error(`${appId} states no agent, so it states no model requirement`);
    return {
      chat: options.inference.resolveChat(appId, agent, store.summary(sessionId)?.model),
      utility: options.inference.resolveUtility(),
    };
  };

  /** The compaction seam for one resolved `utility` card. */
  const foldWith = (card: ResolvedCard) => ({
    provider: options.inference.client(card.provider),
    summaryModel: bareModel(card),
    summaryProvider: card.provider,
  });

  const app = new Hono<{ Variables: { principal: Principal } }>();

  // Every surface is a browser-context client on a different origin (the
  // dev renderer on the Vite port, the packaged renderer on file:), and the
  // authorization header makes each request preflighted — so preflights
  // must be answered. Open CORS is safe here: this listener binds loopback
  // only, and the bearer token below is the boundary that matters. An iroh
  // listener answers no CORS headers.
  app.use('*', cors({ origin: '*', allowHeaders: ['authorization', 'content-type'] }));

  // A few GETs answer before authentication: `/hello` names `{ api,
  // instanceId }` so a stale discovery file is detectable, and the realm
  // document, an app's client-half files and the design-system build load
  // into a WebContentsView, which sends no authorization header. All are
  // already publicly readable content; every call a realm makes afterwards
  // carries the token the embedder stamped on. An artifact document is
  // framed by a realm and sends no header either; its unguessable id is
  // minted by the core against the roots of the app that raised it, so
  // the id is what stands in for the token on that one route.
  const preAuth = (method: string, path: string): boolean =>
    method === 'GET' &&
    (path === '/hello' ||
      path.startsWith('/ui/') ||
      /^\/realm\/[^/]+$/.test(path) ||
      /^\/artifact\/[0-9a-f]{32}$/.test(path) ||
      /^\/app\/[^/]+\/ui\//.test(path));
  app.use('*', async (c, next) => {
    // A request arriving over an iroh bi-stream carries its principal on
    // the socket: the peer key was checked against the paired surfaces
    // before the first byte, so the key is the principal and no token is
    // read. Loopback requests present the keychain token instead.
    const socket = (c.env as { incoming?: { socket?: { hsPrincipal?: Principal } } }).incoming
      ?.socket;
    const remote = socket?.hsPrincipal;
    const authorized = remote ? true : c.req.header('authorization') === `Bearer ${options.token}`;
    if (!authorized && !preAuth(c.req.method, c.req.path)) {
      return c.json({ error: 'unauthorized' }, 401);
    }
    if (remote) c.set('principal', remote);
    else if (authorized) c.set('principal', { kind: 'surface', id: 'local' });
    await next();
  });

  app.get('/hello', (c) => {
    const identity = c.get('principal');
    if (!identity) return c.json({ api: PLATFORM_API, instanceId: options.instanceId });
    return c.json({
      api: PLATFORM_API,
      instanceId: options.instanceId,
      identity,
      node: process.version,
      sandbox: sandboxCaps,
      seq: store.currentSeq(),
      catalogSeq,
      index: store.indexProgress(),
      running: [...active.keys()],
    });
  });

  const apps = options.apps;

  // Session ids are minted here as UUIDs; anything else in `:id` never
  // reaches the store, where it would join into a path.
  const validId = async (
    c: { req: { param(name: 'id'): string } },
    next: () => Promise<void>,
  ): Promise<Response | void> => {
    if (!UUID.test(c.req.param('id'))) {
      return Response.json({ error: 'no such session' }, { status: 404 });
    }
    await next();
  };
  app.use('/session/:id', validId);
  app.use('/session/:id/*', validId);

  // The relay to this device's engine (§6.3, §10): a paired surface
  // reaches the machine's models through the one authenticated boundary,
  // so a remote client never opens a second connection to `hearthd`.
  // `/v1/*` is the OpenAI-compatible endpoint any program can speak — it
  // runs no tools and creates no session, it only relays, and it carries
  // the engine's own bare model ids rather than the registry's scheme.
  const relay = async (path: string, init?: RequestInit): Promise<Response> => {
    try {
      const up = await options.inference.engine().send(path, init);
      const answer: Record<string, string> = {};
      const type = up.headers.get('content-type');
      if (type) answer['content-type'] = type;
      return new Response(up.body, { status: up.status, headers: answer });
    } catch {
      return new Response(JSON.stringify({ error: 'inference-unreachable' }), {
        status: 503,
        headers: { 'content-type': 'application/json' },
      });
    }
  };

  // The merged catalogue is the registry's own answer: every provider,
  // every card under the one id scheme, the role defaults, and what each
  // installed app's next turn would run on.
  app.get('/inference/models', (c) =>
    c.json(
      options.inference.catalogue(
        apps
          .catalog()
          .flatMap((entry) =>
            entry.manifest.agent ? [{ id: entry.manifest.id, agent: entry.manifest.agent }] : [],
          ),
      ),
    ),
  );

  // This computer's engine library as the engine itself holds it: every
  // curated row in every state, and the tier this machine's memory earns.
  // The merged catalogue above answers only what can be run now, so a row
  // a download would add is read here.
  app.get('/inference/device', () => relay('/control/models'));

  // The provider records themselves, without the cards they serve: the
  // rows the Providers page draws, and the four writes it makes. A key
  // goes in through POST or PATCH and never comes back out. Opening the
  // page is one of the moments a runtime on a well-known port is looked
  // for, so a runtime the user started after the daemon appears here.
  app.get('/provider', async (c) => {
    await options.inference.discover();
    return c.json(options.inference.statuses());
  });

  app.post('/provider', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as NewProvider;
    const made = await options.inference.create(body);
    if (typeof made === 'string') return c.json({ error: made }, 400);
    bumpCatalog();
    // A paired machine answers a knock on its own screen, which may take
    // an hour, so the record is accepted and its status settles on
    // `provider/changed`.
    return c.json(made, body.remote ? 202 : 200);
  });

  app.patch('/provider/:id', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as ProviderOverride & {
      key?: string;
      remote?: unknown;
    };
    if (body.remote !== undefined) {
      return c.json(
        { error: 'a paired machine is detached and added again, never re-pointed' },
        400,
      );
    }
    const edited = await options.inference.update(c.req.param('id'), body);
    if (typeof edited === 'string') return c.json({ error: edited }, 400);
    bumpCatalog();
    return c.json(edited);
  });

  app.delete('/provider/:id', async (c) => {
    const refusal = await options.inference.remove(c.req.param('id'));
    if (refusal) return c.json({ error: refusal }, 400);
    bumpCatalog();
    return c.json({ removed: c.req.param('id') });
  });

  app.post('/provider/:id/check', async (c) => {
    const found = await options.inference.check(c.req.param('id'));
    if (!found) return c.json({ error: `no provider "${c.req.param('id')}"` }, 404);
    bumpCatalog();
    return c.json(found);
  });

  // The two picks a person makes outside a session. Both are validated
  // against the merged catalogue, so a hand-written file meets the same
  // refusal as a bad request.
  app.put('/inference/role/:role', async (c) => {
    const role = c.req.param('role');
    if (role !== 'chat' && role !== 'utility') return c.json({ error: `no role "${role}"` }, 404);
    const body = (await c.req.json().catch(() => ({}))) as { model?: unknown };
    if (typeof body.model !== 'string' && body.model !== null) {
      return c.json({ error: 'model is required, or null to clear' }, 400);
    }
    const refusal = await options.inference.setRole(role, body.model);
    if (refusal) return c.json({ error: refusal }, 400);
    bumpCatalog();
    return c.json({ model: body.model });
  });

  app.put('/inference/app/:appId/model', async (c) => {
    const appId = c.req.param('appId');
    const agent = apps.record(appId)?.manifest.agent;
    if (!agent) return c.json({ error: `no app "${appId}" with an agent` }, 404);
    const body = (await c.req.json().catch(() => ({}))) as { model?: unknown };
    if (typeof body.model !== 'string' && body.model !== null) {
      return c.json({ error: 'model is required, or null for the automatic pick' }, 400);
    }
    const refusal = await options.inference.setAppModel(appId, agent, body.model);
    if (refusal) return c.json({ error: refusal }, 400);
    return c.json({ model: body.model });
  });

  // A download is the user's own act on a surface that holds full
  // authority, so the client asks the platform and the platform speaks
  // the engine's loopback-only local plane. Progress arrives on the
  // `model/residency` frame, never as a second shape.
  app.post('/inference/models/pull', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { model?: unknown };
    if (typeof body.model !== 'string' || !body.model) {
      return c.json({ error: { code: 'model_unknown', message: 'model is required' } }, 400);
    }
    const named = options.inference.deviceModel(body.model);
    if ('refusal' in named) {
      return c.json({ error: { code: 'model_unavailable', message: named.refusal } }, 409);
    }
    return relay('/local/models/pull', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ catalogue: named.model }),
    });
  });

  app.get('/v1/models', () => relay('/v1/models'));
  app.post('/v1/images/generations', async (c) =>
    relay('/v1/images/generations', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: await c.req.text(),
    }),
  );
  app.get('/control/renders/:jobId', (c) => relay(`/control/renders/${c.req.param('jobId')}`));
  app.post('/control/renders/:jobId/cancel', (c) =>
    relay(`/control/renders/${c.req.param('jobId')}/cancel`, { method: 'POST' }),
  );
  app.post('/v1/chat/completions', async (c) =>
    relay('/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: await c.req.text(),
    }),
  );

  app.post('/session', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { app?: unknown; project?: unknown };
    if (typeof body.app !== 'string' || !body.app) {
      return c.json({ error: 'app is required' }, 400);
    }
    const appId = body.app;
    if (!apps.record(appId)) {
      return c.json({ error: `no app "${appId}"` }, 400);
    }
    const project =
      body.project === undefined || body.project === null
        ? null
        : typeof body.project === 'string'
          ? options.projects.get(body.project)
          : null;
    if (body.project !== undefined && body.project !== null && project?.app !== appId) {
      return c.json({ error: 'no such project' }, 400);
    }
    const id = await store.create(appId);
    if (project) {
      const entry = await store.append(id, {
        type: 'filing',
        project: project.id,
        pinned: false,
        archived: false,
        rank: Date.now(),
      } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
      emitEntry(id, entry);
    }
    bus.emit({ type: 'session/created', sessionId: id });
    return c.json(store.summary(id), 201);
  });

  // A spawned session is a child of the session that started it and is
  // listed only when one is asked for; `?spawnedBy=` with no id asks for
  // every child there is.
  app.get('/session', (c) => {
    const appId = c.req.query('app');
    const updatedAfter = c.req.query('updatedAfter');
    const archived = c.req.query('archived') === 'true';
    const parent = c.req.query('spawnedBy');
    const spawnedBy = parent === undefined ? undefined : parent === '' ? null : parent;
    return c.json(store.list({ app: appId, updatedAfter, archived, spawnedBy }));
  });

  app.delete('/session', async (c) => {
    const appId = c.req.query('app');
    if (!appId) return c.json({ error: 'app is required' }, 400);
    const doomed = [
      ...store.list({ app: appId, archived: false }),
      ...store.list({ app: appId, archived: true }),
    ];
    for (const row of doomed) await removeSession(row.id);
    return c.json({ deleted: doomed.length });
  });

  app.get('/session/:id', (c) => {
    const summary = store.summary(c.req.param('id'));
    return summary ? c.json(summary) : c.json({ error: 'no such session' }, 404);
  });

  // The transcript, one JSON entry per line — a bounded response whatever
  // the session's size. `?path=leaf` narrows to the current branch;
  // `?after=<seq>` to the increment a client is missing.
  app.get('/session/:id/entries', async (c) => {
    const id = c.req.param('id');
    if (!store.summary(id)) return c.json({ error: 'no such session' }, 404);
    for (const entry of await store.repairInterrupted(id).catch(() => [])) {
      emitEntry(id, entry);
    }
    const entries =
      c.req.query('path') === 'leaf' ? await store.leafPath(id) : await store.entries(id);
    if (!entries) return c.json({ error: 'no such session' }, 404);
    const after = Number(c.req.query('after'));
    const chosen = Number.isFinite(after) ? entries.filter((e) => e.seq > after) : entries;
    c.header('content-type', 'application/x-ndjson');
    return streamBody(c, async (body) => {
      for (const entry of chosen) {
        await body.write(JSON.stringify(entry) + '\n');
      }
    });
  });

  app.post('/session/:id/message', async (c) => {
    // The one route that both starts a turn and steers a running one, so
    // the accept gate closes both.
    if (!options.accepting()) return c.json({ error: 'shutting-down' }, 503);
    const id = c.req.param('id');
    const body = (await c.req.json().catch(() => ({}))) as {
      text?: string;
      attach?: string[];
      model?: string;
      expectedLeaf?: string;
    };
    const attach = (body.attach ?? []).filter((p) => typeof p === 'string');
    if (!body.text && attach.length === 0) return c.json({ error: 'text is required' }, 400);
    const text = body.text ?? '';

    const summary = store.summary(id);
    if (!summary) return c.json({ error: 'no such session' }, 404);
    // Checked before the message is taken as well as where the entry is
    // written, so a refused attachment is answered here rather than
    // failing a turn that has already started.
    try {
      for (const raw of attach) attachmentPath(summary.app, id, raw);
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 403);
    }

    const running = active.get(id);
    if (running) {
      running.queue.push({ text, ...(attach.length && { attach }) });
      return c.json({ queued: true }, 202);
    }

    const agent = await apps.agent(summary.app, id).catch(() => null);
    if (!agent) return c.json({ error: 'app-disabled', app: summary.app }, 409);

    // An image goes wherever the turn goes, so an app that declares it
    // sends none may not carry one into its own transcript.
    const decl = apps.record(summary.app)?.manifest.agent;
    const image =
      decl?.model.vision === false
        ? attach.find((path) => imageMediaType(path) !== null)
        : undefined;
    if (image && decl) {
      return c.json(
        { error: `${decl.name} sends no images to a model, so "${parse(image).base}" cannot go` },
        400,
      );
    }

    if ((await freeBytes(options.dataRoot)) < STORAGE_FLOOR_BYTES) {
      return c.json({ error: 'storage.full' }, 409);
    }

    for (const entry of await store.repairInterrupted(id).catch(() => [])) {
      emitEntry(id, entry);
    }

    const leaf = await store.leaf(id);
    if (body.expectedLeaf !== undefined && body.expectedLeaf !== (leaf ?? '')) {
      return c.json({ error: 'stale-leaf', leaf }, 409);
    }

    if (body.model) {
      // A model is written down only when the merged catalogue holds it,
      // so a session never stores an id no provider can answer.
      if (!options.inference.card(body.model)) {
        return c.json({ error: `no model "${body.model}" in the catalogue` }, 400);
      }
      const entry = await store.append(id, {
        type: 'settings',
        settings: { model: body.model },
      } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
      emitEntry(id, entry);
    }

    await appendUserEntry(id, agent.id, text, attach, 'user', c.get('principal'));

    const turn: ActiveTurn = { controller: new AbortController(), queue: [] };
    active.set(id, turn);
    turn.done = runSessionTurn(id, agent, turn);
    return c.json({ started: true }, 202);
  });

  // The reprocess action behind a description's disclosure: the vision
  // model reads the picture again, ignoring what it said last time, and
  // the newest description is the one the next turn carries.
  app.post('/session/:id/describe', async (c) => {
    const id = c.req.param('id');
    if (!store.summary(id)) return c.json({ error: 'no such session' }, 404);
    const body = (await c.req.json().catch(() => ({}))) as { handle?: string };
    if (!body.handle) return c.json({ error: 'handle is required' }, 400);
    await describeBranch(id, c.req.raw.signal, { redescribe: body.handle });
    return c.json({ described: true });
  });

  app.post('/session/:id/abort', (c) => {
    const turn = active.get(c.req.param('id'));
    if (!turn) return c.json({ error: 'no running turn' }, 404);
    const principal = c.get('principal');
    turn.abortedBy = principal.kind === 'core' ? 'core' : principal.id;
    turn.queue.length = 0;
    turn.controller.abort();
    return c.json({ aborted: true });
  });

  app.post('/session/:id/leaf', async (c) => {
    const id = c.req.param('id');
    if (active.has(id)) return c.json({ error: 'turn-running' }, 409);
    const body = (await c.req.json().catch(() => ({}))) as {
      leaf?: string;
      expectedLeaf?: string;
    };
    if (typeof body.leaf !== 'string') return c.json({ error: 'leaf is required' }, 400);
    if (!store.summary(id)) return c.json({ error: 'no such session' }, 404);
    const current = await store.leaf(id);
    if (body.expectedLeaf !== undefined && body.expectedLeaf !== (current ?? '')) {
      return c.json({ error: 'stale-leaf', leaf: current }, 409);
    }
    // The empty leaf is the root: the branch starts over from nothing.
    if (body.leaf !== '' && !(await store.entryExists(id, body.leaf))) {
      return c.json({ error: 'no such entry' }, 404);
    }
    const entry = await store.append(id, {
      type: 'leaf',
      leaf: body.leaf,
    } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
    emitEntry(id, entry);
    bus.emit({ type: 'session/updated', sessionId: id });
    return c.json({ leaf: body.leaf });
  });

  app.post('/session/:id/fork', async (c) => {
    const id = c.req.param('id');
    if (active.has(id)) return c.json({ error: 'turn-running' }, 409);
    if (!store.summary(id)) return c.json({ error: 'no such session' }, 404);
    const body = (await c.req.json().catch(() => ({}))) as { leaf?: string };
    if (body.leaf !== undefined) {
      if (typeof body.leaf !== 'string' || !(await store.entryExists(id, body.leaf))) {
        return c.json({ error: 'no such entry' }, 404);
      }
    }
    const forkId = await store.fork(id, body.leaf);
    bus.emit({ type: 'session/created', sessionId: forkId });
    return c.json(store.summary(forkId), 201);
  });

  app.post('/session/:id/compact', async (c) => {
    const id = c.req.param('id');
    if (active.has(id)) return c.json({ error: 'turn-running' }, 409);
    const summary = store.summary(id);
    if (!summary) return c.json({ error: 'no such session' }, 404);
    const agent = await apps.agent(summary.app, id).catch(() => null);
    if (!agent) return c.json({ error: 'app-disabled', app: summary.app }, 409);
    let models: ReturnType<typeof resolveModels>;
    try {
      models = resolveModels(id, summary.app);
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 503);
    }
    if (!models.utility) {
      return c.json({ error: 'no model is set to fold this session' }, 503);
    }
    const entry = await maybeCompact(store, id, await agent.prompt(id, models.chat), {
      ...foldWith(models.utility),
      contextTokens: models.chat.contextTokens,
      signal: new AbortController().signal,
      force: true,
    });
    if (entry) {
      emitEntry(id, entry);
      bus.emit({ type: 'session/updated', sessionId: id });
    }
    return c.json({ compacted: entry !== null });
  });

  // What the next turn's tool set costs on the card it would run on. The
  // platform measures once and every surface reads the measurement: a
  // renderer receives no tool definition, so it can cost none.
  app.get('/session/:id/harness', async (c) => {
    const id = c.req.param('id');
    const summary = store.summary(id);
    if (!summary) return c.json({ error: 'no such session' }, 404);
    const agent = await apps.agent(summary.app, id).catch(() => null);
    if (!agent) return c.json({ error: 'app-disabled', app: summary.app }, 409);
    let card: ResolvedCard;
    try {
      card = resolveModels(id, summary.app).chat;
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 503);
    }
    const admitted = admitTools(await agent.tools(id), card);
    return c.json({
      model: card.id,
      contextTokens: card.contextTokens,
      params: card.params ?? null,
      budgetTokens: admitted.budgetTokens,
      mandatoryTokens: admitted.mandatoryTokens,
      withheld: admitted.withheld,
      connectors: admitted.connectors,
    } satisfies SessionHarness);
  });

  // A title appends a title entry; any filing field appends one complete
  // filing entry over the current values.
  app.patch('/session/:id', async (c) => {
    const id = c.req.param('id');
    const body = (await c.req.json().catch(() => ({}))) as {
      title?: unknown;
      project?: unknown;
      pinned?: unknown;
      archived?: unknown;
      rank?: unknown;
    };
    const summary = store.summary(id);
    if (!summary) return c.json({ error: 'no such session' }, 404);
    const filing = ['project', 'pinned', 'archived', 'rank'].some((k) => k in body);
    if (body.title === undefined && !filing) return c.json({ error: 'nothing to change' }, 400);
    if (body.title !== undefined) {
      if (typeof body.title !== 'string' || !body.title.trim()) {
        return c.json({ error: 'title must be a non-empty string' }, 400);
      }
      const entry = await store.append(id, {
        type: 'title',
        title: body.title.trim().slice(0, 200),
      } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
      emitEntry(id, entry);
    }
    if (filing) {
      const project = body.project === undefined ? summary.project : body.project;
      const pinned = body.pinned === undefined ? summary.pinned : body.pinned;
      const archived = body.archived === undefined ? summary.archived : body.archived;
      const rank = body.rank === undefined ? summary.rank : body.rank;
      if (
        (project !== null && typeof project !== 'string') ||
        typeof pinned !== 'boolean' ||
        typeof archived !== 'boolean' ||
        typeof rank !== 'number' ||
        !Number.isFinite(rank)
      ) {
        return c.json({ error: 'project, pinned, archived or rank has the wrong type' }, 400);
      }
      const entry = await store.append(id, {
        type: 'filing',
        project,
        pinned,
        archived,
        rank,
      } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
      emitEntry(id, entry);
      // A child follows its parent out of the list and back into it: it
      // is reachable through the parent alone.
      if (archived !== summary.archived) {
        for (const child of childrenOf(id)) {
          const filed = await store.append(child.id, {
            type: 'filing',
            project: child.project,
            pinned: child.pinned,
            archived,
            rank: child.rank,
          } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
          emitEntry(child.id, filed);
          bus.emit({ type: 'session/updated', sessionId: child.id });
        }
      }
    }
    bus.emit({ type: 'session/updated', sessionId: id });
    return c.json(store.summary(id));
  });

  app.delete('/session/:id', async (c) => {
    await removeSession(c.req.param('id'));
    return c.json({ deleted: true });
  });

  // One artifact, confined to the session's files/: the name is validated
  // against the minted shape and the resolved path re-checked against the
  // folder, so a crafted name never leaves it.
  app.get('/session/:id/file/:name', async (c) => {
    const id = c.req.param('id');
    const name = c.req.param('name');
    if (!ARTIFACT_NAME.test(name)) return c.json({ error: 'no such file' }, 404);
    const dir = store.filesDir(id);
    try {
      const target = await realpath(join(dir, name));
      const root = await realpath(dir);
      if (target !== root && !target.startsWith(root + sep)) {
        return c.json({ error: 'no such file' }, 404);
      }
      const file = await openFile(target, 'r');
      let bytes: Buffer;
      try {
        bytes = await file.readFile();
      } finally {
        await file.close();
      }
      const type = name.endsWith('.png')
        ? 'image/png'
        : name.endsWith('.txt')
          ? 'text/plain; charset=utf-8'
          : 'application/octet-stream';
      return c.body(new Uint8Array(bytes), 200, { 'content-type': type });
    } catch {
      return c.json({ error: 'no such file' }, 404);
    }
  });

  app.get('/ask', (c) => c.json(broker.list()));

  app.post('/ask/:id', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Partial<AskAnswer>;
    // A grant riding the answer names a path for the file capabilities and
    // for `terminal`, whose subject is the folder a shell starts in, and
    // an app for `sessions.spawn`, whose subject is no path to resolve.
    const asked = body.grant;
    const grant =
      asked && typeof asked.path === 'string'
        ? asked.capability === 'fs.read' ||
          asked.capability === 'fs.write' ||
          asked.capability === 'terminal'
          ? { path: resolve(asked.path), capability: asked.capability }
          : asked.capability === 'sessions.spawn'
            ? { path: asked.path, capability: asked.capability }
            : null
        : null;
    const answer: AskAnswer = {
      allow: body.allow === true,
      ...(grant && { grant }),
      ...(typeof body.connector === 'string' && { connector: body.connector }),
    };
    const principal = c.get('principal');
    const answered = await broker.answer(
      c.req.param('id'),
      answer,
      principal.kind === 'core' ? 'core' : principal.id,
    );
    return answered ? c.json({ answered: true }) : c.json({ error: 'no such ask' }, 404);
  });

  app.get('/grant', (c) => c.json(options.grants.list()));

  // The caller's own label is stored: canon defines it as what the user
  // was shown, verbatim, and only the surface that drew the words knows
  // them. A subject is resolved as a path for the file capabilities alone;
  // every other capability names something that is not one.
  app.post('/grant', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      principal?: Principal;
      capability?: GrantCapability;
      subject?: string;
      label?: string;
    };
    if (!body.principal || typeof body.principal.kind !== 'string') {
      return c.json({ error: 'principal is required' }, 400);
    }
    if (typeof body.capability !== 'string' || !body.capability) {
      return c.json({ error: 'capability is required' }, 400);
    }
    if (typeof body.subject !== 'string' || !body.subject) {
      return c.json({ error: 'subject is required' }, 400);
    }
    if (typeof body.label !== 'string' || !body.label) {
      return c.json({ error: 'label is required' }, 400);
    }
    const file = body.capability === 'fs.read' || body.capability === 'fs.write';
    const subject = file ? resolve(body.subject) : body.subject;
    if (file) {
      try {
        await stat(subject);
      } catch {
        return c.json({ error: 'no such path', subject }, 400);
      }
    }
    const grant = {
      principal: body.principal,
      capability: body.capability,
      subject,
      label: body.label,
      createdAt: new Date().toISOString(),
    };
    if (await options.grants.add(grant)) {
      await options.authority.append('grant.added', grant.label, { principal: grant.principal });
      bus.emit({ type: 'grant/changed' });
      bumpCatalog();
    }
    return c.json(grant, 201);
  });

  app.post('/grant/revoke', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      principal?: Principal;
      capability?: GrantCapability;
      subject?: string;
    };
    if (!body.principal || !body.capability || typeof body.subject !== 'string') {
      return c.json({ error: 'principal, capability and subject are required' }, 400);
    }
    const revoked = await options.grants.revoke(body.principal, body.capability, body.subject);
    if (!revoked) return c.json({ error: 'no such grant' }, 404);
    await options.authority.append('grant.revoked', `${body.capability} ${body.subject}`, {
      principal: body.principal,
    });
    bus.emit({ type: 'grant/changed' });
    bumpCatalog();
    return c.json({ revoked: true });
  });

  app.get('/level', (c) => c.json(options.levels.get()));

  // One assignment per request: the global level, or one app's own, which
  // `level: null` clears so the app follows the global level again.
  app.put('/level', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { app?: unknown; level?: unknown };
    if (body.app !== undefined && typeof body.app !== 'string') {
      return c.json({ error: 'app must be an app id' }, 400);
    }
    if (body.level !== null && !isPermissionLevel(body.level)) {
      return c.json({ error: 'level must be manual, auto, skip or null' }, 400);
    }
    if (body.app === undefined && body.level === null) {
      return c.json({ error: 'the global level cannot be cleared' }, 400);
    }
    const appId = body.app;
    const level = body.level;
    await options.levels.set(appId, level);
    await options.authority.append(
      'level.changed',
      level === null
        ? `${appId} follows the global level`
        : `${LEVEL_WORDS[level]} for ${appId ?? 'every app'}`,
    );
    bus.emit({ type: 'level/changed' });
    return c.json(options.levels.get());
  });

  app.get('/surface', (c) => c.json(options.surfaces.list()));

  // ---- Pairing (§4.2): a ticket, a dial, a fingerprint confirmed ------

  // The pending dials waiting on a fingerprint confirm from this machine.
  app.get('/surface/pair', (c) => c.json(options.pairing.list()));

  app.post('/surface/pair/start', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { label?: string };
    const started = options.pairing.start(body.label);
    if (!started) return c.json({ error: 'the remote listener is not bound' }, 409);
    // The ticket is the endpoint address; the surface presents its own
    // key when it dials, and the person here confirms the fingerprint.
    return c.json({ pairingId: started.pairingId, ticket: JSON.stringify(started.ticket) }, 201);
  });

  app.post('/surface/pair/confirm', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      pairingId?: string;
      accept?: boolean;
    };
    if (typeof body.pairingId !== 'string') {
      return c.json({ error: 'pairingId is required' }, 400);
    }
    const verdict = await options.pairing.confirm(body.pairingId, body.accept === true);
    bumpCatalog();
    return c.json(verdict);
  });

  app.delete('/surface/:id', async (c) => {
    const id = c.req.param('id');
    // Never orphan the machine: the local surface cannot be unpaired, and
    // the last remote surface stays if it is the only one that can answer
    // a headless install's asks. `hearthscale pair` is always on the box.
    if (id === 'local') return c.json({ error: 'the local surface cannot be unpaired' }, 400);
    const removed = await options.surfaces.remove(id);
    if (!removed) return c.json({ error: 'no such surface' }, 404);
    await options.authority.append('surface.unpaired', id, { surface: id });
    bumpCatalog();
    return c.json({ unpaired: true });
  });

  // ---- The account (docs/launch/03 §C) --------------------------------

  // Ordinary authenticated routes: no route is scoped to the local
  // surface, so a paired remote surface links the platform it drives
  // exactly like the local one.
  app.get('/account', async (c) => c.json(await options.account.state()));

  app.post('/account/link', async (c) => {
    const started = await options.account.link();
    if (started.ok) return c.json({ linking: started.linking }, 201);
    if (started.error === 'already-linked') return c.json({ error: 'already linked' }, 409);
    if (started.error === 'start-failed') return c.json({ error: started.detail }, 502);
    return c.json({ error: started.error }, 503);
  });

  app.post('/account/unlink', async (c) => {
    const unlinked = await options.account.unlink();
    if (unlinked.ok) return c.json({ unlinked: true });
    if (unlinked.error === 'not-linked') return c.json({ error: 'not linked' }, 409);
    return c.json({ error: unlinked.detail }, 502);
  });

  // One shape per status: 401 says the row was revoked elsewhere and the
  // record is already gone, so the surface re-reads `GET /account`.
  app.get('/account/directory', async (c) => {
    const listing = await options.account.directory();
    if (listing.ok) return c.json(listing.directory);
    if (listing.error === 'revoked') return c.body(null, 401);
    return c.json({ error: 'the account service did not answer' }, 503);
  });

  // ---- Connectors (§8): the registry, the states, the login relay ------

  app.get('/connector', (c) =>
    c.json(
      options.connectors
        .list()
        .map((info) =>
          options.market.connectorChanged(info.config) ? { ...info, registryChanged: true } : info,
        ),
    ),
  );

  app.post('/connector', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      config?: ConnectorConfig;
      /** Secret values by keychain reference; they land in the keychain
       *  and never in the registry file. */
      secrets?: Record<string, string>;
    };
    const config = body.config;
    if (!config || typeof config.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(config.id)) {
      return c.json({ error: 'a lowercase kebab-case "config.id" is required' }, 400);
    }
    const t = config.transport;
    const validTransport =
      (t?.kind === 'stdio' && typeof t.command === 'string' && t.command.length > 0) ||
      (t?.kind === 'http' && typeof t.url === 'string' && /^https?:\/\//.test(t.url));
    if (!validTransport) {
      return c.json({ error: 'transport must be a stdio command or an http(s) url' }, 400);
    }
    try {
      await options.connectors.upsert(config, body.secrets);
      bumpCatalog();
      return c.json(
        options.connectors.list().find((i) => i.config.id === config.id),
        201,
      );
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
    }
  });

  /** Drops one app's `connector` grant: the attachment is what the use
   *  grant hangs on, so an attachment that ends takes the grant with it
   *  and the next call asks once more. */
  const dropUseGrant = async (appId: string, connector: string): Promise<void> => {
    const principal: Principal = { kind: 'app', id: appId };
    if (!(await options.grants.revoke(principal, 'connector', connector))) return;
    await options.authority.append('grant.revoked', `${appId} may use ${connector}`, { principal });
    bus.emit({ type: 'grant/changed' });
  };

  app.delete('/connector/:id', async (c) => {
    const id = c.req.param('id');
    if (!options.connectors.configOf(id)) return c.json({ error: 'no such connector' }, 404);
    const attached = options.connectors.bindingsOf(id).map((b) => b.app);
    await options.connectors.remove(id);
    for (const appId of attached) await dropUseGrant(appId, id);
    await options.market.dropInstalled(id);
    bumpCatalog();
    return c.json({ removed: true });
  });

  app.post('/connector/:id/login', async (c) => {
    const id = c.req.param('id');
    const config = options.connectors.configOf(id);
    if (!config) return c.json({ error: 'no such connector' }, 404);
    const body = (await c.req.json().catch(() => ({}))) as { redirectUri?: string };
    if (typeof body.redirectUri !== 'string') {
      return c.json({ error: 'redirectUri is required' }, 400);
    }
    try {
      const started = await options.connectors.oauth.startLogin(
        config,
        body.redirectUri,
        c.get('principal'),
      );
      return c.json(started);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (message === 'needs_client_registration') {
        options.connectors.markNeedsClientRegistration(id);
        return c.json({ error: message }, 409);
      }
      return c.json({ error: message }, message === 'consent.refused' ? 403 : 400);
    }
  });

  app.post('/connector/login/:loginId/callback', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      code?: string;
      state?: string;
      iss?: string;
    };
    try {
      const connector = await options.connectors.oauth.finishLogin(c.req.param('loginId'), body);
      return c.json({ connector });
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
    }
  });

  app.post('/connector/:id/reconnect', async (c) => {
    const id = c.req.param('id');
    if (!options.connectors.configOf(id)) return c.json({ error: 'no such connector' }, 404);
    await options.connectors.reconnect(id);
    return c.json({ ok: true });
  });

  app.post('/connector/:id/disconnect', async (c) => {
    const id = c.req.param('id');
    if (!options.connectors.configOf(id)) return c.json({ error: 'no such connector' }, 404);
    await options.connectors.disconnect(id);
    return c.json({ ok: true });
  });

  app.post('/connector/:id/logout', async (c) => {
    const id = c.req.param('id');
    if (!options.connectors.configOf(id)) return c.json({ error: 'no such connector' }, 404);
    await options.connectors.logout(id);
    return c.json({ ok: true });
  });

  // One tool's switch. Every app the connector is attached to composes a
  // different set from here on, so each is told its tools changed.
  app.patch('/connector/:id/tool/:name', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { on?: unknown };
    if (typeof body.on !== 'boolean') return c.json({ error: 'on must be a boolean' }, 400);
    const id = c.req.param('id');
    const name = c.req.param('name');
    if (!options.connectors.configOf(id)) return c.json({ error: 'no such connector' }, 404);
    if (!(await options.connectors.setToolOn(id, name, body.on))) {
      return c.json({ error: `the connector is not listing a tool named "${name}"` }, 404);
    }
    for (const binding of options.connectors.bindingsOf(id)) {
      apps.noticeConnectorChanged(binding.app, id);
    }
    return c.json({ on: body.on });
  });

  // Attaching a connector to an app is the user's own act, so the click is
  // the consent; the switch only turns an attachment off and on.
  app.put('/connector/attach/:app/:connector', async (c) => {
    const appId = c.req.param('app');
    const connector = c.req.param('connector');
    if (!apps.record(appId)) return c.json({ error: `no app "${appId}"` }, 400);
    if (!(await options.connectors.setAttached(appId, connector, true))) {
      return c.json({ error: `no connector "${connector}"` }, 404);
    }
    apps.noticeConnectorChanged(appId, connector);
    bumpCatalog();
    return c.json({ attached: true });
  });

  // Detaching drops the app's use grant in the same act, so the next
  // attachment asks once more instead of inheriting a yes.
  app.delete('/connector/attach/:app/:connector', async (c) => {
    const appId = c.req.param('app');
    const connector = c.req.param('connector');
    await options.connectors.setAttached(appId, connector, false);
    await dropUseGrant(appId, connector);
    apps.noticeConnectorChanged(appId, connector);
    bumpCatalog();
    return c.json({ attached: false });
  });

  app.patch('/connector/attach/:app/:connector', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { disabled?: boolean };
    if (typeof body.disabled !== 'boolean') {
      return c.json({ error: 'disabled must be a boolean' }, 400);
    }
    const appId = c.req.param('app');
    const connector = c.req.param('connector');
    if (!(await options.connectors.setBindingDisabled(appId, connector, body.disabled))) {
      return c.json({ error: 'not attached' }, 404);
    }
    apps.noticeConnectorChanged(appId, connector);
    bumpCatalog();
    return c.json({ disabled: body.disabled });
  });

  // ---- Projects: a folder per project under the app's workspace ---------

  app.get('/project', (c) => c.json(options.projects.list(c.req.query('app'))));

  app.post('/project', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { app?: unknown; name?: unknown };
    if (typeof body.app !== 'string' || typeof body.name !== 'string') {
      return c.json({ error: 'app and name are required' }, 400);
    }
    if (!apps.workspaceRoot(body.app)) {
      return c.json({ error: `the app "${body.app}" does not support projects` }, 400);
    }
    try {
      const project = await options.projects.create(body.app, body.name.trim());
      bus.emit({ type: 'project/changed' });
      return c.json(project, 201);
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
    }
  });

  app.patch('/project/:id', async (c) => {
    const id = c.req.param('id');
    if (!options.projects.get(id)) return c.json({ error: 'no such project' }, 404);
    const body = (await c.req.json().catch(() => ({}))) as {
      name?: unknown;
      instructions?: unknown;
      rank?: unknown;
    };
    try {
      if (typeof body.name === 'string') await options.projects.rename(id, body.name.trim());
      const patch: { instructions?: string; rank?: number } = {};
      if (typeof body.instructions === 'string') patch.instructions = body.instructions;
      if (typeof body.rank === 'number' && Number.isFinite(body.rank)) patch.rank = body.rank;
      const project = Object.keys(patch).length
        ? await options.projects.update(id, patch)
        : options.projects.get(id);
      bus.emit({ type: 'project/changed' });
      return c.json(project);
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
    }
  });

  // Members go loose — one filing entry each — and the folder stays.
  app.delete('/project/:id', async (c) => {
    const id = c.req.param('id');
    const project = options.projects.get(id);
    if (!project) return c.json({ error: 'no such project' }, 404);
    for (const archived of [false, true]) {
      for (const summary of store.list({ app: project.app, archived })) {
        if (summary.project !== id) continue;
        const entry = await store.append(summary.id, {
          type: 'filing',
          project: null,
          pinned: summary.pinned,
          archived: summary.archived,
          rank: summary.rank,
        } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
        emitEntry(summary.id, entry);
        bus.emit({ type: 'session/updated', sessionId: summary.id });
      }
    }
    await options.projects.delete(id);
    bus.emit({ type: 'project/changed' });
    return c.json({ deleted: true });
  });

  // A folder handed to an app from the composer: a larger authority than
  // one named file, so the app's root card asks and the answer records the
  // grant (§4.3).
  app.post('/app/:id/root', async (c) => {
    const id = c.req.param('id');
    if (!apps.record(id)) return c.json({ error: `no app "${id}"` }, 400);
    const body = (await c.req.json().catch(() => ({}))) as { path?: unknown };
    if (typeof body.path !== 'string') return c.json({ error: 'path is required' }, 400);
    const path = await realpath(resolve(body.path)).catch(() => null);
    const isDir = path
      ? await stat(path)
          .then((s) => s.isDirectory())
          .catch(() => false)
      : false;
    if (!path || !isDir) return c.json({ error: 'no such folder' }, 404);
    void broker.ask('root', { kind: 'app', id }, { path, want: 'fs.read', shape: 'folder' });
    return c.json({ asked: true }, 202);
  });

  // What apps whose folders are gone still hold on this machine. Nothing
  // acts on this list by itself.
  app.get('/app/leftover', async (c) => {
    const out: AppLeftover[] = [];
    for (const id of apps.leftoverIds()) {
      const rows = [
        ...store.list({ app: id, archived: false }),
        ...store.list({ app: id, archived: true }),
      ];
      out.push({
        id,
        consented: apps.consented(id),
        grants: options.grants
          .list()
          .filter((g) => g.principal.kind === 'app' && g.principal.id === id).length,
        connectors: options.connectors.bindingsFor(id).length,
        sessions: rows.length,
        bytes: rows.reduce((n, r) => n + r.bytes, 0),
        data: await apps.hasAppData(id),
        level: options.levels.get().apps[id] ?? null,
      });
    }
    return c.json(out);
  });

  app.delete('/app/leftover/:id', async (c) => {
    const id = c.req.param('id');
    // A folder that came back between the render and the click makes this a
    // live app again, and a live app is not removed here.
    if (apps.record(id)) return c.json({ error: 'the app is installed again' }, 409);
    const rows = [
      ...store.list({ app: id, archived: false }),
      ...store.list({ app: id, archived: true }),
    ];
    for (const row of rows) await removeSession(row.id);
    await apps.removeLeftover(id);
    bumpCatalog();
    return c.json({ removed: true, sessions: rows.length });
  });

  app.get('/app', (c) => c.json(apps.catalog()));

  app.post('/app/:id/enable', async (c) => {
    try {
      await apps.enable(c.req.param('id'));
      bumpCatalog();
      return c.json(apps.catalog().find((a) => a.manifest.id === c.req.param('id')));
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
    }
  });

  app.post('/app/:id/disable', async (c) => {
    const id = c.req.param('id');
    // Running turns of the app abort first, and their stop names why.
    for (const summary of store.list({ app: id })) {
      const turn = active.get(summary.id);
      if (turn) {
        turn.stopAs = 'app-disabled';
        turn.controller.abort();
      }
    }
    try {
      await apps.disable(id);
      bumpCatalog();
      return c.json(apps.catalog().find((a) => a.manifest.id === id));
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
    }
  });

  // Remove (07 D8): the folder goes and nothing else does. The grants, the
  // attachments, the app-data, the level and the sessions survive as a
  // leftover, and `DELETE /app/leftover/:id` is the one call that clears
  // them, so an accidental removal throws away no work.
  app.delete('/app/:id', async (c) => {
    const id = c.req.param('id');
    const record = apps.record(id);
    if (!record) return c.json({ error: `no app "${id}"` }, 404);
    if (!apps.removable(id)) {
      return c.json(
        {
          error: record.devLinked
            ? `${id} is dev-linked; its folder is not Hearthscale's`
            : `${id} ships with Hearthscale, and every start puts it back`,
        },
        400,
      );
    }
    await apps.stopHost(id, 'removed');
    await rm(record.dir, { recursive: true, force: true });
    await options.market.dropInstalled(id);
    bumpCatalog();
    return c.json({ removed: true });
  });

  app.post('/app/:id/revoke', async (c) => {
    try {
      await apps.revoke(c.req.param('id'));
      bumpCatalog();
      return c.json({ revoked: true });
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
    }
  });

  // Every declared and created trigger for the settings list (§7.9).
  app.get('/schedule', (c) => c.json(options.scheduler.list()));

  // A declared trigger belongs to its app's manifest and is consented at
  // enable, so the switch and the removal reach the created ones; a
  // declared one goes when its app is disabled.
  const createdTrigger = (id: string) => {
    const spec = options.scheduler.find(id);
    if (!spec) throw new Error(`no schedule ${id}`);
    if (spec.declared) throw new Error(`${id} is declared by ${spec.app}'s manifest`);
    return spec;
  };

  app.patch('/schedule/:id', async (c) => {
    try {
      const spec = createdTrigger(c.req.param('id'));
      const body = (await c.req.json()) as { enabled?: unknown };
      if (typeof body.enabled !== 'boolean') throw new Error('"enabled" must be a boolean');
      await options.scheduler.set(spec.app, spec.id, { enabled: body.enabled });
      return c.json({ enabled: body.enabled });
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
    }
  });

  app.delete('/schedule/:id', async (c) => {
    try {
      const spec = createdTrigger(c.req.param('id'));
      await options.scheduler.remove(spec.app, spec.id);
      return c.json({ removed: true });
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
    }
  });

  // ---- The catalogue (07 D2): what is on offer, never what is configured -

  app.get('/market', (c) => c.json(options.market.list()));

  app.post('/market/refresh', async (c) => {
    try {
      return c.json(await options.market.refresh());
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 502);
    }
  });

  // The one install path, taken by the browse card and by the re-install a
  // changed connector entry offers. A `connector` entry is written into the
  // registry as it stands; an artifact is fetched.
  app.post('/market/install/:id', async (c) => {
    const id = c.req.param('id');
    const entry = options.market.entry(id);
    if (!entry) return c.json({ error: `the catalogue holds no entry ${id}` }, 404);
    switch (entry.kind) {
      case 'connector': {
        try {
          await options.market.installConnector(id);
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e);
          return c.json({ error: message }, message === 'market.busy' ? 409 : 400);
        }
        bumpCatalog();
        return c.json(options.connectors.list().find((i) => i.config.id === id));
      }
      case 'app':
      case 'plugin': {
        try {
          await options.market.installArtifact(id, async () => {
            // An update ends the app's running turns with a reason of
            // their own before its host goes, exactly as disabling does.
            for (const summary of store.list({ app: id })) {
              const turn = active.get(summary.id);
              if (!turn) continue;
              turn.stopAs = 'app-update';
              turn.controller.abort();
            }
            await apps.stopHost(id, 'app-update');
          });
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e);
          return c.json({ error: message }, message === 'market.busy' ? 409 : 400);
        }
        bumpCatalog();
        return c.json({ installed: true });
      }
    }
  });

  // The reader settings list and its promotion control (§7.10): which app
  // serves which extension install-wide, revocable here.
  app.get('/reader', (c) => c.json(apps.readerClaims()));

  app.post('/reader/:ext/promote', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { app?: string | null };
    try {
      await apps.promoteReader(c.req.param('ext'), body.app ?? null);
      return c.json({ ok: true });
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
    }
  });

  app.delete('/reader/:ext', async (c) => {
    try {
      await apps.promoteReader(c.req.param('ext'), null);
      return c.json({ ok: true });
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
    }
  });

  // The skills a turn carries, over the accessor the prompt composes
  // from, so the composer's `/` menu and a settings list can never
  // disagree with what the model is told exists. With a `session` the
  // answer is that session's agent's index; with none it is every enabled
  // app's, and the user's own once. Reaching an app's index starts its
  // host, exactly as a turn does. Handles are never served: a handle is
  // the model's token for a skill body.
  app.get('/skill', async (c) => {
    const sessionId = c.req.query('session');
    if (sessionId) {
      const summary = store.summary(sessionId);
      if (!summary) return c.json({ error: 'no such session' }, 404);
      const agent = await apps.agent(summary.app, sessionId).catch(() => null);
      if (!agent) return c.json({ error: 'app-disabled', app: summary.app }, 409);
      const index = await agent.skills();
      return c.json({ skills: index.carried, collisions: index.collisions });
    }
    const skills: SkillListing[] = [];
    const user = new Map<string, SkillListing>();
    const collisions: SkillCollision[] = [];
    for (const entry of apps.catalog()) {
      if (entry.state !== 'enabled') continue;
      const agent = await apps.agent(entry.manifest.id).catch(() => null);
      if (!agent) continue;
      const index = await agent.skills();
      for (const skill of index.found) {
        if (skill.source === 'user') user.set(skill.name, skill);
        else skills.push(skill);
      }
      for (const clash of index.collisions) {
        if (!collisions.some((k) => k.name === clash.name && k.kept === clash.kept)) {
          collisions.push(clash);
        }
      }
    }
    return c.json({ skills: [...skills, ...user.values()], collisions });
  });

  // Dev-linking runs code, so a card names the resolved path before any
  // of it loads; the route is refused unless the daemon runs with --dev.
  // A dev path answered once stays approved while this daemon runs, so
  // the watch loop's re-links raise no second card.
  const approvedDevPaths = new Set<string>();
  app.post('/app/dev', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { path?: string };
    if (typeof body.path !== 'string' || !body.path) {
      return c.json({ error: 'path is required' }, 400);
    }
    const path = resolve(body.path);
    const principal = c.get('principal');
    if (!approvedDevPaths.has(path)) {
      const resolution = await broker.ask('app.dev', principal, { path });
      if (!resolution?.answer.allow) return c.json({ error: 'consent.refused' }, 403);
      approvedDevPaths.add(path);
    }
    try {
      const id = await apps.devLink(path);
      bumpCatalog();
      return c.json({ app: id }, 201);
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
    }
  });

  // The client half, served by hash: a bundle crosses the wire once per
  // version. Only the fixed names leave the folder, resolved and confined.
  app.get('/app/:id/ui/*', async (c) => {
    const id = c.req.param('id');
    const record = apps.record(id);
    if (!record) return c.json({ error: 'no such app' }, 404);
    const rest = c.req.path.split('/ui/')[1] ?? '';
    const name = decodeURIComponent(rest);
    const allowed =
      name === 'ui.js' ||
      name === 'ui.css' ||
      name === 'icon.svg' ||
      name === 'icon.png' ||
      name.startsWith('assets/');
    if (!allowed || name.includes('..')) return c.json({ error: 'no such file' }, 404);
    const dir = apps.appDir(id);
    if (!dir) return c.json({ error: 'no such app' }, 404);
    try {
      const target = await realpath(join(dir, name));
      const root = await realpath(dir);
      if (target !== root && !target.startsWith(root + sep)) {
        return c.json({ error: 'no such file' }, 404);
      }
      const bytes = await readFile(target);
      const type = name.endsWith('.js')
        ? 'text/javascript'
        : name.endsWith('.css')
          ? 'text/css'
          : name.endsWith('.svg')
            ? 'image/svg+xml'
            : name.endsWith('.png')
              ? 'image/png'
              : 'application/octet-stream';
      const etag = record.ui?.hash ? '"' + record.ui.hash + '"' : undefined;
      if (etag && c.req.header('if-none-match') === etag) {
        return c.body(null, 304);
      }
      return c.body(new Uint8Array(bytes), 200, {
        'content-type': type,
        ...(etag && { etag }),
      });
    } catch {
      return c.json({ error: 'no such file' }, 404);
    }
  });

  // The one design-system build, into every app realm: the stylesheet
  // with the tokens and the hs-* classes, and the vendored fonts it names.
  app.get('/ui/*', async (c) => {
    const name = decodeURIComponent(c.req.path.slice('/ui/'.length));
    if (!(name.endsWith('.css') || name.endsWith('.woff2')) || name.includes('..')) {
      return c.json({ error: 'no such file' }, 404);
    }
    try {
      const root = await realpath(options.uiDir);
      const target = await realpath(join(root, name));
      if (!target.startsWith(root + sep)) return c.json({ error: 'no such file' }, 404);
      const bytes = await readFile(target);
      return c.body(new Uint8Array(bytes), 200, {
        'content-type': name.endsWith('.css') ? 'text/css' : 'font/woff2',
        'cache-control': 'max-age=300',
      });
    } catch {
      return c.json({ error: 'no such file' }, 404);
    }
  });

  // The realm document an app's client half runs in: its own page, its
  // own CSP built from the manifest's network disclosures, the design
  // system, the app's stylesheet, and nothing of the shell. The preload in
  // the hosting view supplies the AppClient; the token never enters this
  // document.
  app.get('/realm/:id', (c) => {
    const id = c.req.param('id');
    const record = apps.record(id);
    if (!record || !record.ui) return c.json({ error: 'no such app' }, 404);
    const boot = `
  const root = document.getElementById('root');
  let dispose = null;
  const renderers = { view: null, panels: new Map() };
  const bridge = window.hearthscale;
  const client = {
    app: bridge.app,
    view(c) { renderers.view = c; return () => { if (renderers.view === c) renderers.view = null; }; },
    panel(pid, c) { renderers.panels.set(pid, c); return () => renderers.panels.delete(pid); },
    settings(c) { renderers.settings = c; return () => {}; },
    statusItem() { return () => {}; },
    toolView() { return () => {}; },
    part() { return () => {}; },
    command() { return () => {}; },
    call: bridge.call,
    events: bridge.events,
    session: bridge.session,
    storage: bridge.storage,
    open: bridge.open,
  };
  bridge.onSlot((slot) => {
    if (dispose) { try { dispose(); } catch {} dispose = null; }
    root.replaceChildren();
    const renderer = slot.kind === 'main' ? renderers.view : renderers.panels.get(slot.id);
    if (renderer) dispose = renderer(root) ?? null;
  });
  const mod = await import('/app/${id}/ui/ui.js');
  if (typeof mod.default === 'function') mod.default(client);
  bridge.ready();
`;
    // The boot script is inline, so the CSP names its exact hash; every
    // other script must be a served file of this app.
    const bootHash = createHash('sha256').update(boot).digest('base64');
    const connect = ["'self'", ...record.manifest.disclosures.network].join(' ');
    const csp = [
      "default-src 'none'",
      `script-src 'self' 'sha256-${bootHash}'`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "font-src 'self' data:",
      `connect-src ${connect}`,
      // An artifact document is served by this platform and framed by the
      // panel that raised it; nothing off this origin may be framed.
      "frame-src 'self'",
    ].join('; ');
    const styles = record.ui.styles
      ? `<style>@import url("/app/${id}/ui/ui.css") layer(hs.base);</style>`
      : '';
    const html = `<!doctype html>
<html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<link rel="stylesheet" href="/ui/ui.css">
${styles}
<style>@layer hs.base { html,body{margin:0;height:100%;background:transparent}.hs-realm{height:100%;background:var(--win)} }</style>
</head><body><div id="root" class="hs-shell hs-realm"></div>
<script type="module">${boot}</script></body></html>`;
    return c.html(html);
  });

  // One artifact per document: the `.html` file a published tool raised,
  // served verbatim under a Content-Security-Policy computed over its own
  // inline scripts. It loads into the raising app's partition, framed by
  // that app's panel with `sandbox="allow-scripts"`, so the document has
  // an opaque origin, reaches no bridge and holds no token. The id is
  // minted by the core against the roots of the app whose session called
  // the tool, which is why this route answers before authentication: the
  // id is the whole authority, and it names no path.
  app.get('/artifact/:id', async (c) => {
    const doc = apps.artifact(c.req.param('id'));
    if (!doc) return c.json({ error: 'no such artifact' }, 404);
    let html: string;
    try {
      html = await readFile(doc.path, 'utf8');
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 404);
    }
    // A single-file page is inline script by construction, so its own
    // hashes are the only scripts the document may run; recomputing them
    // on every load is what lets the file be edited and reloaded. An
    // `onclick` attribute is inline script too, and a hash reaches one
    // only beside `'unsafe-hashes'` — which admits this document's own
    // handler texts and no others.
    const hashOf = (source: string): string =>
      `'sha256-${createHash('sha256').update(source, 'utf8').digest('base64')}'`;
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
      .filter((m) => !/\bsrc\s*=/i.test(m[1]))
      .map((m) => hashOf(m[2]));
    // The parser resolves character references before the handler is
    // compiled, so the hash is over the resolved text.
    const handlers = [
      ...html.matchAll(/\son[a-z]+\s*=\s*"([^"]*)"|\son[a-z]+\s*=\s*'([^']*)'/gi),
    ].map((m) => hashOf(htmlText(m[1] ?? m[2])));
    const scriptSrc = [
      ...new Set([...scripts, ...handlers, ...(handlers.length > 0 ? ["'unsafe-hashes'"] : [])]),
    ];
    // What an artifact may reach is disclosed by the app that raises
    // artifacts, on the card that enabled it, and not by the app whose
    // file this is.
    const record = apps.record(doc.provider);
    const connect = record?.manifest.disclosures.network ?? [];
    const csp = [
      "default-src 'none'",
      `script-src ${scriptSrc.length > 0 ? scriptSrc.join(' ') : "'none'"}`,
      "style-src 'unsafe-inline'",
      'img-src data:',
      'font-src data:',
      `connect-src ${connect.length > 0 ? connect.join(' ') : "'none'"}`,
    ].join('; ');
    return c.body(html, 200, {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': csp,
      'cache-control': 'no-store',
    });
  });

  app.post('/app/:id/call', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { name?: string; body?: unknown };
    if (typeof body.name !== 'string') return c.json({ error: 'name is required' }, 400);
    try {
      const value = await apps.call(
        c.req.param('id'),
        body.name,
        body.body ?? null,
        c.get('principal'),
      );
      return c.json({ value });
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
    }
  });

  // `storage.remote`, `ctx.store` and this route are one store and one
  // key namespace: app-data/<id>/store.json.
  app.get('/app/:id/store/:key', async (c) => {
    const value = await apps.storeGet(c.req.param('id'), c.req.param('key'));
    return c.json({ value });
  });

  app.put('/app/:id/store/:key', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { value?: unknown };
    await apps.storeSet(c.req.param('id'), c.req.param('key'), body.value ?? null);
    return c.json({ ok: true });
  });

  // The panel's file browser. Reads change nothing, but the deny-read set
  // applies here like in every path that opens a file.
  //
  // A leading dot marks a hidden entry everywhere except Windows, which
  // keeps the fact in a file attribute that Node does not surface at all —
  // its `mode` reads the same for a hidden entry as for a plain one. The
  // system's own tool is the only way to ask, so on Windows one call per
  // listing asks it, and asks for the hidden names alone: made to name
  // every entry instead, the same call costs eight times as much on a
  // directory the size of System32.
  //
  // The directory travels as the child's working directory rather than on
  // the command line, where cmd would expand a `%NAME%` inside it and a
  // folder called `100%done` would quietly stop being filtered. `dir` also
  // exits non-zero when nothing is hidden, which is an answer, not a fault.
  const hiddenIn = async (dir: string): Promise<Set<string>> => {
    if (process.platform !== 'win32') return new Set();
    const { stdout } = await execFileAsync('cmd', ['/d', '/c', 'dir', '/a:h', '/b'], {
      cwd: dir,
      windowsHide: true,
    }).catch(() => ({ stdout: '' }));
    return new Set(
      stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean),
    );
  };
  app.get('/fs/list', async (c) => {
    // Resolved, because a client that walks up from `C:\Users` arrives at
    // `C:` — which names the drive's working directory, not its root, and
    // sends the listing somewhere nobody asked for.
    const path = resolve(c.req.query('path') || parse(homedir()).root);
    if (isInsideAny(path, options.denyRead)) {
      return c.json({ error: 'deny-read', path }, 403);
    }
    try {
      const entries = await readdir(path, { withFileTypes: true });
      const concealed = await hiddenIn(path);
      const shown = entries.filter((e) => !e.name.startsWith('.') && !concealed.has(e.name));
      return c.json({
        path,
        root: parse(path).root,
        dirs: shown
          .filter((e) => e.isDirectory())
          .map((e) => e.name)
          .sort(byName),
        files: shown
          .filter((e) => e.isFile())
          .map((e) => e.name)
          .sort(byName),
      });
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
    }
  });

  // The search behind the composer's `@` menu. It is session-scoped and
  // the platform resolves the root, because the session's workspace folder
  // is the supervisor's to know and the client never holds an absolute
  // path it did not already have: every answer is workspace-relative.
  app.get('/fs/find', async (c) => {
    const sessionId = c.req.query('session');
    if (!sessionId) return c.json({ error: 'session is required' }, 400);
    const summary = store.summary(sessionId);
    if (!summary) return c.json({ error: 'no such session' }, 404);
    const workspace = apps.sessionWorkspace(summary.app, sessionId);
    if (!workspace) return c.json({ error: 'no-workspace', app: summary.app }, 400);
    const limit = Number(c.req.query('limit') ?? 50);
    if (!Number.isInteger(limit) || limit < 1) {
      return c.json({ error: 'limit must be a positive integer' }, 400);
    }
    const { entries, truncated } = await walkRoot(workspace, options.denyRead);
    return c.json({
      entries: rankMatches(entries, c.req.query('q') ?? '', workspace, limit),
      truncated,
    });
  });

  // The panel preview resolves against a root set, never an ambient path
  // (§6.3): a folder granted to any app, or a file the user already
  // approved this session. A path outside it is refused with a `root` ask,
  // and a deny-read path is refused even inside the set.
  const readInRootSet = (path: string): boolean =>
    broker.approvedReads.has(path) ||
    options.grants
      .list()
      .some(
        (g) =>
          (g.capability === 'fs.read' || g.capability === 'fs.write') && isInside(path, g.subject),
      );

  app.get('/fs/read', async (c) => {
    const raw = c.req.query('path');
    if (!raw) return c.json({ error: 'path is required' }, 400);
    const path = resolve(raw);
    const principal = c.get('principal');
    if (isInsideAny(path, options.denyRead) && !broker.approvedReads.has(path)) {
      // The surface's own click caused this, so the ask it answers is a
      // confirmation; approval keeps the path readable until restart.
      void broker.ask('root', principal, { path, denyRead: true, want: 'fs.read', shape: 'file' });
      return c.json({ error: 'deny-read', path }, 403);
    }
    if (!readInRootSet(path)) {
      // Outside every granted root: the click offers a read grant on the
      // file, which approval records so the retry succeeds.
      void broker.ask('root', principal, { path, want: 'fs.read', shape: 'file' });
      return c.json({ error: 'outside-roots', path }, 403);
    }
    // Only the head is ever shown, so only the head is read. The tree opens
    // model weights and disc images as readily as source, and reading one
    // whole would cost gigabytes of memory to render a card naming its kind.
    try {
      const file = await openFile(path, 'r');
      try {
        const buffer = Buffer.alloc(HEAD_BYTES);
        const { bytesRead } = await file.read(buffer, 0, HEAD_BYTES, 0);
        const { size } = await file.stat();
        const head = buffer.subarray(0, bytesRead);
        // A NUL in the head marks binary; the panel shows a stub instead.
        if (head.subarray(0, 8000).includes(0)) return c.json({ path, binary: true, size });
        return c.json({ path, binary: false, size, text: head.toString('utf8') });
      } finally {
        await file.close();
      }
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
    }
  });

  // ---- Version control: what the diff panel reads --------------------

  // The same guard as `GET /fs/read`, over a folder: inside a granted root
  // the read is silent, and outside every one of them the click offers the
  // root grant that makes the retry succeed.
  const rootRefusal = (
    principal: Principal,
    path: string,
  ): { error: string; path: string } | null => {
    if (isInsideAny(path, options.denyRead) && !broker.approvedReads.has(path)) {
      void broker.ask('root', principal, {
        path,
        denyRead: true,
        want: 'fs.read',
        shape: 'folder',
      });
      return { error: 'deny-read', path };
    }
    if (!readInRootSet(path)) {
      void broker.ask('root', principal, { path, want: 'fs.read', shape: 'folder' });
      return { error: 'outside-roots', path };
    }
    return null;
  };

  /** A folder `git` answers for, or the answer that it does not. */
  app.get('/vcs/repo', async (c) => {
    const raw = c.req.query('path');
    if (!raw) return c.json({ error: 'path is required' }, 400);
    const path = resolve(raw);
    const refused = rootRefusal(c.get('principal'), path);
    if (refused) return c.json(refused, 403);
    try {
      const head = await repoAt(path, c.req.raw.signal);
      return head ? c.json(head) : c.json({ error: 'not-a-repo' });
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
    }
  });

  app.get('/vcs/refs', async (c) => {
    const raw = c.req.query('root');
    if (!raw) return c.json({ error: 'root is required' }, 400);
    const root = resolve(raw);
    const refused = rootRefusal(c.get('principal'), root);
    if (refused) return c.json(refused, 403);
    try {
      return c.json(await refsOf(root, c.req.raw.signal));
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
    }
  });

  app.get('/vcs/diff', async (c) => {
    const raw = c.req.query('root');
    if (!raw) return c.json({ error: 'root is required' }, 400);
    const scope = c.req.query('scope');
    if (scope !== 'working' && scope !== 'staged' && scope !== 'branch') {
      return c.json({ error: 'scope must be working, staged or branch' }, 400);
    }
    const base = c.req.query('base');
    if (scope === 'branch' && !base) return c.json({ error: 'base is required' }, 400);
    const root = resolve(raw);
    const refused = rootRefusal(c.get('principal'), root);
    if (refused) return c.json(refused, 403);
    try {
      return c.json(
        await diffOf(
          { root, scope, ...(base && { base }), paths: c.req.queries('paths') ?? [] },
          c.req.raw.signal,
        ),
      );
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
    }
  });

  // ---- Terminals: the user's own shell, outside every sandbox ---------

  // The surface that opened a terminal, as it names itself. Ids are the
  // client's, so a second surface reaching for one is refused rather than
  // sharing a writer with the first.
  const holderOf = (principal: Principal): string =>
    principal.kind === 'core' ? 'core' : `${principal.kind}:${principal.id}`;

  // The window the tab lives in is the app the grant names; the caller is
  // the surface. The precondition is the install-wide root set — a folder
  // this install has been shown — and the allowance is a `terminal` grant
  // on the folder, which one card mints once per app and folder.
  app.post('/terminal', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      id?: string;
      app?: string;
      cwd?: string;
      cols?: number;
      rows?: number;
    };
    if (typeof body.id !== 'string' || !body.id) return c.json({ error: 'id is required' }, 400);
    if (typeof body.app !== 'string' || !body.app) return c.json({ error: 'app is required' }, 400);
    if (typeof body.cwd !== 'string' || !body.cwd) return c.json({ error: 'cwd is required' }, 400);
    if (!Number.isInteger(body.cols) || !Number.isInteger(body.rows)) {
      return c.json({ error: 'cols and rows are required' }, 400);
    }
    const cols = body.cols as number;
    const rows = body.rows as number;
    if (cols < 1 || rows < 1) return c.json({ error: 'cols and rows must be positive' }, 400);
    const cwd = resolve(body.cwd);
    const windowApp: Principal = { kind: 'app', id: body.app };
    let shell: string;
    try {
      shell = shellPath();
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
    }
    if (!readInRootSet(cwd)) {
      void broker.ask('root', windowApp, { path: cwd, want: 'fs.read', shape: 'folder' });
      return c.json({ error: 'outside-roots', path: cwd }, 403);
    }
    if (!options.grants.covers(windowApp, 'terminal', cwd)) {
      void broker.ask('terminal', windowApp, { path: cwd, shell });
      return c.json({ error: 'terminal-grant', path: cwd }, 403);
    }
    let opened;
    try {
      opened = terminals.open({
        id: body.id,
        app: body.app,
        cwd,
        cols,
        rows,
        surface: holderOf(c.get('principal')),
      });
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
    }
    if (!opened.ok) {
      return c.json(
        { error: 'terminal.bound', message: 'This terminal is open on another device.' },
        409,
      );
    }
    return c.json(opened.snapshot);
  });

  // A byte stream of its own, not the event bus: the bus answers overflow
  // with a resync, and one `dir /s` would trip it for every surface.
  app.get('/terminal/:id/stream', (c) => {
    const id = c.req.param('id');
    const opening = terminals.snapshot(id);
    if (!opening) return c.json({ error: 'no such terminal' }, 404);
    return streamSSE(c, async (stream) => {
      const queue: TerminalFrame[] = [{ type: 'snapshot', snapshot: opening }];
      let wake: (() => void) | null = null;
      let closed = false;
      const detach = terminals.attach(id, (frame) => {
        if (closed) return;
        queue.push(frame);
        wake?.();
      });
      stream.onAbort(() => {
        closed = true;
        detach?.();
        wake?.();
      });
      while (!closed) {
        const next = queue.shift();
        if (next === undefined) {
          await new Promise<void>((resolveWake) => {
            wake = resolveWake;
          });
          wake = null;
          continue;
        }
        await stream.writeSSE({ data: JSON.stringify(next) });
      }
    });
  });

  app.post('/terminal/:id/write', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { data?: string };
    if (typeof body.data !== 'string') return c.json({ error: 'data is required' }, 400);
    if (Buffer.byteLength(body.data, 'utf8') > TERMINAL_WRITE_BYTES) {
      return c.json({ error: 'too large' }, 413);
    }
    const reached = terminals.write(c.req.param('id'), body.data);
    if (reached === 'missing') return c.json({ error: 'no such terminal' }, 404);
    if (reached === 'exited') return c.json({ error: 'terminal.exited' }, 409);
    return c.json({ ok: true });
  });

  app.post('/terminal/:id/resize', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { cols?: number; rows?: number };
    if (!Number.isInteger(body.cols) || !Number.isInteger(body.rows)) {
      return c.json({ error: 'cols and rows are required' }, 400);
    }
    const cols = body.cols as number;
    const rows = body.rows as number;
    if (cols < 1 || rows < 1) return c.json({ error: 'cols and rows must be positive' }, 400);
    const reached = terminals.resize(c.req.param('id'), cols, rows);
    if (reached === 'missing') return c.json({ error: 'no such terminal' }, 404);
    if (reached === 'exited') return c.json({ error: 'terminal.exited' }, 409);
    return c.json({ ok: true });
  });

  app.delete('/terminal/:id', (c) => {
    if (!terminals.close(c.req.param('id'))) return c.json({ error: 'no such terminal' }, 404);
    return c.json({ closed: true });
  });

  // The stream: replay from the durable cursor, then live, with a bounded
  // send queue per stream. A cursor ahead of the writer names a different
  // data root; the client resyncs instead of waiting forever.
  app.get('/event', (c) => {
    const afterRaw = c.req.query('after');
    const after = afterRaw === undefined ? null : Number(afterRaw);
    return streamSSE(c, async (stream) => {
      const queue: PlatformEvent[] = [];
      let wake: (() => void) | null = null;
      let closed = false;
      let overflowed = false;

      const enqueue = (event: PlatformEvent) => {
        if (closed || overflowed) return;
        if (queue.length >= STREAM_QUEUE_MAX) {
          // Transient frames drop first; durable frames never silently do.
          for (let i = queue.length - 1; i >= 0; i--) {
            const t = queue[i].type;
            if (t === 'chunk' || t === 'run/output') queue.splice(i, 1);
          }
          if (queue.length >= STREAM_QUEUE_MAX) {
            overflowed = true;
            queue.length = 0;
            queue.push({ type: 'resync' });
            wake?.();
            return;
          }
        }
        queue.push(event);
        wake?.();
      };

      const unsubscribe = bus.subscribe(enqueue);
      const detach = options.streams.attach();
      const ping = setInterval(() => void stream.write(': ping\n\n'), 15_000);
      stream.onAbort(() => {
        closed = true;
        clearInterval(ping);
        unsubscribe();
        detach();
        wake?.();
      });

      let replayedTo = 0;
      if (after !== null && Number.isFinite(after)) {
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
                data: JSON.stringify({
                  type: 'entry',
                  sessionId: row.session,
                  seq: row.seq,
                  entry,
                } satisfies PlatformEvent),
              });
            } catch {
              // A deleted session's rows vanish between scan and read.
            }
            cursor = row.seq;
          }
        }
        replayedTo = cursor;
      }

      while (!closed) {
        const next = queue.shift();
        if (next === undefined) {
          await new Promise<void>((resolveWake) => {
            wake = resolveWake;
          });
          wake = null;
          continue;
        }
        if (next.type === 'entry' && next.seq <= replayedTo) continue;
        await stream.writeSSE({ data: JSON.stringify(next) });
        if (next.type === 'resync') break;
      }
    });
  });

  /** Appends one user entry with its attachments; attaching a file mints
   *  an `fs.read` grant for the app that owns the session, so attaching
   *  never asks. */
  /** An attachment made absolute. An absolute path is taken as given: the
   *  native dialog that produced it is its consent. A relative one is the
   *  session's workspace's — the only folder whose paths a client can
   *  name — and is refused when it escapes it. Either shape is refused
   *  inside a deny-read subtree, the floor `GET /fs/read` holds too. */
  function attachmentPath(appId: string, sessionId: string, raw: string): string {
    let path: string;
    if (isAbsolute(raw)) {
      path = resolve(raw);
    } else {
      const workspace = apps.sessionWorkspace(appId, sessionId);
      if (!workspace) throw new Error(`no-workspace: ${appId} has no folder to resolve "${raw}"`);
      path = resolve(workspace, raw);
      if (!isInside(path, workspace)) throw new Error(`outside-workspace: ${raw}`);
    }
    if (isInsideAny(path, options.denyRead)) throw new Error(`deny-read: ${raw}`);
    return path;
  }

  async function appendUserEntry(
    sessionId: string,
    appId: string,
    text: string,
    attach: string[],
    origin: UserOrigin,
    by: Principal,
  ): Promise<SessionEntry> {
    const parts: EntryPart[] = [];
    for (const raw of attach) {
      const path = attachmentPath(appId, sessionId, raw);
      const name = parse(path).base;
      const handle = shortId();
      // A picture is a picture: it reaches the model as pixels or as a
      // description, never through the read tool, so it mints no grant.
      const mediaType = imageMediaType(path);
      if (mediaType) {
        parts.push({ kind: 'image', handle, name, path, mediaType });
        continue;
      }
      const added = await options.grants.add({
        principal: { kind: 'app', id: appId },
        capability: 'fs.read',
        subject: path,
        label: `read ${path} (attached)`,
        createdAt: new Date().toISOString(),
      });
      if (added) {
        await options.authority.append('grant.added', `read ${path} (attached)`, {
          principal: { kind: 'app', id: appId },
        });
        bus.emit({ type: 'grant/changed' });
      }
      parts.push({ kind: 'file', handle, name, path });
    }
    if (text) parts.push({ kind: 'text', text });

    const leaf = await store.leaf(sessionId);
    const entry = await store.append(sessionId, {
      type: 'user',
      parentId: leaf,
      parts,
      origin,
      by,
    } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
    emitEntry(sessionId, entry);
    return entry;
  }

  /** Writes the description every image on this branch is missing, so a
   *  chat model that takes no image parts reads words where the picture
   *  is. A card that sees images needs none: the pixels go whole.
   *
   *  `redescribe` names the one image the reprocess action asks again
   *  for, whatever the card can see, and it is the one call that ignores
   *  the cache. */
  async function describeBranch(
    sessionId: string,
    signal: AbortSignal,
    ask: { vision: boolean } | { redescribe: string },
  ): Promise<void> {
    if ('vision' in ask && ask.vision) return;
    const redescribe = 'redescribe' in ask ? ask.redescribe : undefined;
    const entries = await store.entries(sessionId);
    if (!entries) return;
    const described = new Set(entries.filter((e) => e.type === 'description').map((e) => e.handle));
    const path = await store.leafPath(sessionId);
    const visionModel = options.inference.resolveVision();
    for (const entry of path) {
      if (entry.type !== 'user') continue;
      const images = entry.parts.filter((p) => p.kind === 'image');
      if (images.length === 0) continue;
      const wanted = new Set(
        images
          .filter((p) => (redescribe ? p.handle === redescribe : !described.has(p.handle)))
          .map((p) => p.handle),
      );
      if (wanted.size === 0) continue;
      const text = entry.parts
        .filter((p) => p.kind === 'text')
        .map((p) => p.text)
        .join('\n');
      const written = await describeImages(
        { images, wanted, contextText: text, useCache: redescribe === undefined },
        {
          dataRoot: options.dataRoot,
          model: visionModel,
          client: (providerId) => options.inference.client(providerId),
        },
        signal,
      );
      for (const description of written) {
        const appended = await store.append(sessionId, {
          type: 'description',
          ...description,
        } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
        emitEntry(sessionId, appended);
      }
    }
  }

  /** Drives one turn to completion, mapping loop steps onto log entries
   *  and stream events. Messages queued too late to steer into a run
   *  become the next turn. */
  // A generated title, once per session: after a turn, while no title
  // entry exists, one short completion on the summary model names the
  // session from its first exchange. It runs detached from the turn so a
  // slow or unreachable plane never holds up turn/finished, and it checks
  // for a title entry again before appending, so a rename that landed in
  // the meantime wins. A failed attempt writes nothing; the next turn
  // tries again.
  const TITLE_WORDS = 3;
  const TITLE_CHARS = 32;
  const TITLE_DEADLINE_MS = 20_000;
  const textOf = (parts: EntryPart[]): string =>
    parts
      .map((p) => (p.kind === 'text' ? p.text : ''))
      .join(' ')
      .trim();
  const cleanTitle = (raw: string): string => {
    const line =
      raw
        .replace(/<think>[\s\S]*?<\/think>/g, '')
        .split('\n')
        .map((l) => l.trim())
        .find((l) => l.length > 0) ?? '';
    const bare = line
      .replace(/^(title|name)\s*:\s*/i, '')
      .replace(/^["'“”‘’`]+|["'“”‘’`]+$/g, '')
      .replace(/[.。!?:;,]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const words = bare.split(' ').slice(0, TITLE_WORDS).join(' ');
    if (words.length <= TITLE_CHARS) return words;
    const clipped = words.slice(0, TITLE_CHARS);
    const space = clipped.lastIndexOf(' ');
    return (space > 0 ? clipped.slice(0, space) : clipped).trim();
  };
  async function maybeTitle(sessionId: string): Promise<void> {
    const all = await store.entries(sessionId);
    if (!all || all.some((e) => e.type === 'title')) return;
    const path = await store.leafPath(sessionId);
    const firstUser = path.find((e) => e.type === 'user');
    const firstReply = path.find(
      (e) => e.type === 'assistant' && e.parts.some((p) => p.kind === 'text' && p.text.trim()),
    );
    if (firstUser?.type !== 'user' || firstReply?.type !== 'assistant') return;
    const utility = options.inference.resolveUtility();
    if (!utility) return;
    const instructions = [
      'You name conversations for a sidebar.',
      `Answer with a title of two or three words — never more — at most ${TITLE_CHARS} characters, in the language of the message, that says what the conversation is about.`,
      'Output the title only: no quotes, no label, no sentence, no punctuation at the end.',
      'Examples: "Greeting", "Blue sky physics", "Python list sorting", "Trip to Lisbon".',
    ].join(' ');
    const exchange = [
      `Message: ${textOf(firstUser.parts).slice(0, 600)}`,
      '',
      `Reply: ${textOf(firstReply.parts).slice(0, 300)}`,
    ].join('\n');
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), TITLE_DEADLINE_MS);
    let raw = '';
    try {
      for await (const chunk of options.inference.client(utility.provider).complete(
        {
          model: bareModel(utility),
          messages: [
            { role: 'system', content: instructions },
            { role: 'user', content: exchange },
          ],
        },
        controller.signal,
      )) {
        if (chunk.delta.content) raw += chunk.delta.content;
      }
    } catch {
      return;
    } finally {
      clearTimeout(deadline);
    }
    const title = cleanTitle(raw);
    if (!title) return;
    const fresh = await store.entries(sessionId);
    if (!fresh || fresh.some((e) => e.type === 'title')) return;
    const entry = await store.append(sessionId, { type: 'title', title } as Omit<
      SessionEntry,
      'id' | 'at' | 'seq'
    >);
    emitEntry(sessionId, entry);
    bus.emit({ type: 'session/updated', sessionId });
  }

  async function runSessionTurn(
    sessionId: string,
    agent: AgentInstance,
    turn: ActiveTurn,
  ): Promise<void> {
    const signal = turn.controller.signal;
    try {
      // The card, its provider and its window are resolved once, before
      // the first token, so every entry this turn appends discloses where
      // inference actually ran, and the surfaces draw it before it starts.
      let models: ReturnType<typeof resolveModels>;
      try {
        models = resolveModels(sessionId, agent.id);
      } catch (e) {
        const leaf = await store.leaf(sessionId);
        const entry = await store.append(sessionId, {
          type: 'assistant',
          parentId: leaf,
          parts: [],
          model: '',
          inference: '',
          sandbox: sandboxLabel(agent.id),
          stop: 'refused',
          error: e instanceof Error ? e.message : String(e),
        } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
        emitEntry(sessionId, entry);
        return;
      }
      const card = models.chat;
      // A turn a timer started runs while nobody is there to answer for
      // it, and some providers answer only to a person.
      const unattended = turn.unattended
        ? options.inference.unattendedRefusal(card.provider)
        : null;
      if (unattended) {
        const leaf = await store.leaf(sessionId);
        const entry = await store.append(sessionId, {
          type: 'assistant',
          parentId: leaf,
          parts: [],
          model: card.id,
          inference: card.provider,
          sandbox: sandboxLabel(agent.id),
          stop: 'refused',
          error: unattended,
        } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
        emitEntry(sessionId, entry);
        return;
      }
      bus.emit({
        type: 'turn/started',
        sessionId,
        model: card.id,
        provider: card.provider,
        location: card.location,
      });

      // Every picture on the branch reaches this card as something it can
      // read, before the first token is asked for.
      await describeBranch(sessionId, signal, { vision: card.vision });

      // One recovery per turn: a request the model's window rejects is
      // folded and sent again; a second rejection is the turn's error.
      let recovered = false;

      for (;;) {
        // The tool set is measured against the card before the prompt is
        // composed, so the prompt and the model's request are built over
        // the same admitted set. A mandatory block that cannot fit the
        // window ends the turn visibly instead of thrashing it.
        const admitted = admitTools(await agent.tools(sessionId), card);
        if (admitted.refusal) {
          const leaf = await store.leaf(sessionId);
          const entry = await store.append(sessionId, {
            type: 'assistant',
            parentId: leaf,
            parts: [],
            model: '',
            inference: '',
            sandbox: sandboxLabel(agent.id),
            stop: 'refused',
            error: admitted.refusal,
          } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
          emitEntry(sessionId, entry);
          bus.emit({
            type: 'notify',
            title: 'Too many tools for this model',
            body: admitted.refusal,
            sessionId,
          });
          return;
        }
        const systemPrompt = await agent.prompt(sessionId, card);

        const compacted = models.utility
          ? await maybeCompact(store, sessionId, systemPrompt, {
              ...foldWith(models.utility),
              contextTokens: card.contextTokens,
              signal,
            }).catch(() => null)
          : null;
        if (compacted) emitEntry(sessionId, compacted);

        const view = await store.modelView(sessionId, { vision: card.vision });
        let tip = await store.leaf(sessionId);
        const appendTree = async (partial: Record<string, unknown>): Promise<SessionEntry> => {
          const entry = await store.append(sessionId, {
            ...partial,
            parentId: tip,
          } as unknown as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
          tip = entry.id;
          emitEntry(sessionId, entry);
          return entry;
        };

        // The durable snapshot of streamed text, throttled by time and
        // growth; each model call streams into its own part.
        let partId = shortId();
        let partText = '';
        let partWrittenAt = 0;
        let partWrittenLen = 0;
        const snapshotPart = async (force = false) => {
          if (!partText) return;
          const due =
            force ||
            Date.now() - partWrittenAt >= PART_SNAPSHOT_MS ||
            partText.length - partWrittenLen >= PART_SNAPSHOT_CHARS;
          if (!due) return;
          partWrittenAt = Date.now();
          partWrittenLen = partText.length;
          const entry = await store.append(sessionId, {
            type: 'part',
            partId,
            kind: 'text',
            status: 'streaming',
            text: partText,
          } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
          emitEntry(sessionId, entry);
        };

        const steps = runTurn({
          sessionId,
          systemPrompt,
          tools: admitted.tools,
          provider: options.inference.client(card.provider),
          gate: broker.gateFor(agent.id, sessionId, signal),
          artifacts: {
            save: async (data, ext) => {
              const saved = await store.saveArtifact(sessionId, data, ext);
              return { name: saved.name, token: `file:${saved.handle}` };
            },
            // Skill handles resolve for every session; a skill's body is
            // core-served content, not a session artifact.
            resolve: async (handle) =>
              (await store.resolveHandle(sessionId, handle)) ?? apps.resolveSkillHandle(handle),
          },
          steer: async () => {
            const drained = turn.queue.splice(0);
            const messages: ChatMessage[] = [];
            for (const item of drained) {
              const entry = await appendUserEntry(
                sessionId,
                agent.id,
                item.text,
                item.attach ?? [],
                'steer',
                { kind: 'surface', id: 'local' },
              );
              tip = entry.id;
              await describeBranch(sessionId, signal, { vision: card.vision });
              const message = await store.messageFor(sessionId, entry, { vision: card.vision });
              if (message) messages.push(message);
            }
            return messages;
          },
          model: bareModel(card),
          messages: view.messages,
          signal,
        });

        // The estimate that triggers compaction counts characters; a
        // request the model rejects for its size is the measurement that
        // counts, and the round runs again over the folded view.
        let overflow: string | null = null;

        for await (const step of steps) {
          switch (step.type) {
            case 'chunk':
              partText += step.text;
              bus.emit({ type: 'chunk', sessionId, partId, delta: step.text });
              await snapshotPart();
              break;
            case 'assistant':
              await appendTree({
                type: 'assistant',
                parts: step.text ? [{ kind: 'text', text: step.text }] : [],
                ...(step.toolCalls?.length && { toolCalls: step.toolCalls }),
                model: card.id,
                inference: card.provider,
                sandbox: sandboxLabel(agent.id),
                ...(step.usage && { usage: step.usage }),
                stop: step.finish,
              });
              partId = shortId();
              partText = '';
              partWrittenAt = 0;
              partWrittenLen = 0;
              break;
            case 'consent':
              await appendTree({
                type: 'consent',
                callId: step.callId,
                name: step.name,
                app: agent.id,
                decision: step.decision,
                by: step.by,
                ...(step.answeredBy && { answeredBy: step.answeredBy }),
                ...(step.grantAdded && { grantAdded: true }),
                ...(step.ask && { ask: step.ask }),
                ...(step.review && { review: step.review }),
              });
              break;
            case 'toolOutput':
              bus.emit({
                type: 'run/output',
                sessionId,
                runId: step.callId,
                output: step.output,
              });
              break;
            case 'toolResult':
              await appendTree({
                type: 'tool_result',
                callId: step.callId,
                name: step.name,
                result: step.result,
                isError: step.isError,
                ...(step.files?.length && { files: step.files }),
                ...(step.wrote?.length && { wrote: step.wrote }),
              });
              break;
            case 'finished':
              if (
                step.reason === 'error' &&
                !recovered &&
                !step.partialText &&
                step.code === 'context_overflow'
              ) {
                overflow = step.error ?? 'the request exceeded the context size';
                break;
              }
              if (step.reason === 'cancelled' || step.reason === 'error') {
                await appendTree({
                  type: 'assistant',
                  parts: step.partialText ? [{ kind: 'text', text: step.partialText }] : [],
                  model: card.id,
                  inference: card.provider,
                  sandbox: sandboxLabel(agent.id),
                  stop: step.reason === 'cancelled' && turn.stopAs ? turn.stopAs : step.reason,
                  ...(step.error && { error: step.error }),
                  ...(step.reason === 'cancelled' &&
                    turn.abortedBy && { abortedBy: turn.abortedBy }),
                });
              }
              break;
          }
        }

        if (overflow !== null) {
          recovered = true;
          const folded = models.utility
            ? await maybeCompact(store, sessionId, systemPrompt, {
                ...foldWith(models.utility),
                contextTokens: card.contextTokens,
                signal,
                force: true,
              }).catch(() => null)
            : null;
          if (folded && !signal.aborted) {
            emitEntry(sessionId, folded);
            continue;
          }
          await appendTree({
            type: 'assistant',
            parts: [],
            model: card.id,
            inference: card.provider,
            sandbox: sandboxLabel(agent.id),
            stop: 'error',
            error: overflow,
          });
        }

        const followUps = turn.queue.splice(0);
        if (signal.aborted || followUps.length === 0) break;
        for (const item of followUps) {
          await appendUserEntry(sessionId, agent.id, item.text, item.attach ?? [], 'user', {
            kind: 'surface',
            id: 'local',
          });
        }
      }
    } catch (e) {
      console.warn(`turn ${sessionId}: ${e instanceof Error ? e.message : e}`);
    } finally {
      active.delete(sessionId);
      bus.emit({ type: 'turn/finished', sessionId });
      void maybeTitle(sessionId).catch(() => {});
      bus.emit({ type: 'session/updated', sessionId });
    }
  }

  /** Drives one scheduled or heartbeat turn (§7.9): a fresh or named
   *  session under the app's principal, filed and set as the trigger
   *  says, the entry's origin naming what fired it, and — since nobody is
   *  watching — a notification when the assistant lands, as `notify`
   *  says. Answers what became of the fire and the session it used so a
   *  named trigger can reuse it. */
  async function runScheduled(
    spec: ScheduleSpec,
  ): Promise<{ sessionId?: string } & Omit<ScheduleRun, 'at'>> {
    // A fire dispatched before the scheduler's timer stopped still lands
    // here, and a schedule may not add a turn to a draining set.
    if (!options.accepting()) return { outcome: 'skipped', error: 'Hearthscale was shutting down' };
    const agent = await apps.agent(spec.app).catch(() => null);
    if (!agent) return { outcome: 'skipped', error: `${spec.app} is not enabled` };
    if ((await freeBytes(options.dataRoot)) < STORAGE_FLOOR_BYTES) {
      return { outcome: 'skipped', error: 'the disk is below the free-space floor' };
    }
    const reuse =
      spec.session !== 'new' && spec.namedSession && store.summary(spec.namedSession)
        ? spec.namedSession
        : null;
    const sessionId = reuse ?? (await store.create(spec.app));
    if (!reuse) {
      bus.emit({ type: 'session/created', sessionId });
      const summary = store.summary(sessionId);
      if (spec.project !== undefined && summary) {
        const entry = await store.append(sessionId, {
          type: 'filing',
          project: spec.project,
          pinned: summary.pinned,
          archived: summary.archived,
          rank: summary.rank,
        } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
        emitEntry(sessionId, entry);
      }
      if (spec.model !== undefined) {
        const entry = await store.append(sessionId, {
          type: 'settings',
          settings: { model: spec.model },
        } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
        emitEntry(sessionId, entry);
      }
    }
    const blocked = options.connectors
      .list()
      .filter(
        (c) =>
          c.state === 'needs_auth' &&
          c.bindings.some((b) => b.app === spec.app && b.disabled !== true),
      )
      .map((c) => c.config.id)
      .sort();
    if (blocked.length > 0) {
      // A turn that would fail on its first connector call is not run: the
      // trigger waits, says so once, and is silent until the connectors it
      // waits on are in another state.
      const waiting = `waiting for you to sign in to ${blocked.join(', ')}`;
      if (deferredSchedules.get(spec.id) === blocked.join(' ')) {
        return { sessionId, outcome: 'deferred', error: waiting };
      }
      deferredSchedules.set(spec.id, blocked.join(' '));
      const entry = await store.append(sessionId, {
        type: 'app',
        parentId: await store.leaf(sessionId),
        app: spec.app,
        kind: 'schedule/deferred',
        data: { schedule: spec.id, connectors: blocked },
      } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
      emitEntry(sessionId, entry);
      if (spec.notify !== 'none') {
        bus.emit({
          type: 'notify',
          title: apps.record(spec.app)?.manifest.name ?? spec.app,
          body: `A scheduled run is ${waiting}.`,
          sessionId,
        });
      }
      return { sessionId, outcome: 'deferred', error: waiting };
    }
    deferredSchedules.delete(spec.id);
    if (active.get(sessionId)) {
      return { sessionId, outcome: 'skipped', error: 'a turn was already running in the session' };
    }
    for (const entry of await store.repairInterrupted(sessionId).catch(() => [])) {
      emitEntry(sessionId, entry);
    }
    await appendUserEntry(
      sessionId,
      spec.app,
      spec.prompt,
      [],
      spec.heartbeat ? 'heartbeat' : 'scheduler',
      { kind: 'core' },
    );
    const turn: ActiveTurn = { controller: new AbortController(), queue: [], unattended: true };
    active.set(sessionId, turn);
    turn.done = runSessionTurn(sessionId, agent, turn);
    await turn.done;
    const path = await store.leafPath(sessionId);
    let error: string | undefined;
    for (let i = path.length - 1; i >= 0; i--) {
      const entry = path[i];
      if (entry.type === 'assistant') {
        error = entry.error;
        break;
      }
    }
    // Nobody is viewing a woken session, so the assistant's arrival is a
    // notification, its click opening that session.
    if (spec.notify === 'all' || (spec.notify === 'failures' && error)) {
      bus.emit({
        type: 'notify',
        title: apps.record(spec.app)?.manifest.name ?? spec.app,
        body: error ? 'A scheduled run failed.' : 'A scheduled run finished.',
        sessionId,
      });
    }
    return error ? { sessionId, outcome: 'failed', error } : { sessionId, outcome: 'ok' };
  }

  /** Writes one message into a session and starts its turn. A spawning
   *  app drives its subagent through here, so a child's turn runs on the
   *  same path a person's message does. */
  async function postTurn(sessionId: string, text: string, origin: UserOrigin): Promise<void> {
    if (!options.accepting()) throw new Error('shutting-down');
    const summary = store.summary(sessionId);
    if (!summary) throw new Error('no such session');
    if (active.get(sessionId)) throw new Error('the session is already running a turn');
    const agent = await apps.agent(summary.app, sessionId).catch(() => null);
    if (!agent) throw new Error(`app-disabled: ${summary.app}`);
    if ((await freeBytes(options.dataRoot)) < STORAGE_FLOOR_BYTES) throw new Error('storage.full');
    const by: Principal =
      typeof origin === 'object' ? { kind: 'app', id: origin.agent } : { kind: 'core' };
    await appendUserEntry(sessionId, agent.id, text, [], origin, by);
    const turn: ActiveTurn = { controller: new AbortController(), queue: [] };
    active.set(sessionId, turn);
    turn.done = runSessionTurn(sessionId, agent, turn);
  }

  /** The reply a session's turn ended on, once it has stopped writing. */
  async function awaitTurn(sessionId: string): Promise<{ text: string; stop: string }> {
    await active.get(sessionId)?.done?.catch(() => {});
    const path = await store.leafPath(sessionId);
    const last = [...path].reverse().find((entry) => entry.type === 'assistant');
    if (!last || last.type !== 'assistant') throw new Error('the session holds no reply');
    const text = last.parts
      .map((part) => (part.kind === 'text' ? part.text : ''))
      .join('')
      .trim();
    return { text: text || (last.error ?? ''), stop: last.stop };
  }

  /** Waits out the turns still in `active`. The set only shrinks here,
   *  because the accept gate is closed before the drain opens, so every
   *  resolved turn is one fewer and the count only falls. */
  async function drain(drainMs: number, onDraining?: (running: number) => void): Promise<number> {
    onDraining?.(active.size);
    if (active.size === 0) return 0;
    let draining = true;
    await new Promise<void>((resolveDrain) => {
      const settle = () => {
        draining = false;
        resolveDrain();
      };
      const bound = setTimeout(settle, drainMs);
      bound.unref();
      let pending = active.size;
      for (const turn of active.values()) {
        void (turn.done ?? Promise.resolve())
          .catch(() => {})
          .then(() => {
            if (!draining) return;
            onDraining?.(active.size);
            if (--pending === 0) {
              clearTimeout(bound);
              settle();
            }
          });
      }
    });
    return active.size;
  }

  // `serve` types its listener as the HTTP/2 union; this one is the plain
  // loopback HTTP server, whose `closeAllConnections` the shutdown needs.
  const server = await new Promise<Server>((resolveServer) => {
    const s = serve({ fetch: app.fetch, port: options.port, hostname: '127.0.0.1' }, () =>
      resolveServer(s as Server),
    );
  });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : options.port;

  return {
    port,
    http: server,
    runScheduled,
    postTurn,
    awaitTurn,
    drain,
    close: async () => {
      // The only abort of a running turn on the shutdown path: what is
      // left in `active` is what the drain's bound cut. A cut turn is
      // awaited until it has stopped writing, so the teardown that
      // follows never closes the store under an in-flight append.
      const stopped = [...active.values()].map((turn) => {
        turn.controller.abort();
        return turn.done?.catch(() => {});
      });
      await Promise.all(stopped);
      terminals.closeAll();
      await new Promise<void>((resolveClose, reject) => {
        server.close((e) => (e ? reject(e) : resolveClose()));
        // A surface's `GET /event` stream ends only when its socket does,
        // and the listener closes only once every connection has ended,
        // so an attached surface would hold the shutdown open forever.
        server.closeAllConnections();
      });
    },
  };
}
