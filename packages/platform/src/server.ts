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
 * Routes (all under the bearer token except the pre-auth `GET /hello`):
 *   GET  /hello                    { api, instanceId }; the full payload with auth
 *   GET  /harness                  the hosted agents: identities and tool names
 *   POST /session                  { harness? } — create a session
 *   GET  /session?app&updatedAfter summaries from the index, newest first
 *   GET  /session/:id              one summary
 *   GET  /session/:id/entries      NDJSON; ?after=<seq>, ?path=leaf
 *   POST /session/:id/message      { text, attach?, model?, expectedLeaf? } — start or steer a turn
 *   POST /session/:id/abort        cancel the running turn
 *   POST /session/:id/leaf         { leaf, expectedLeaf? } — rewind
 *   POST /session/:id/fork         a new session from the current path
 *   POST /session/:id/compact      fold history now
 *   PATCH /session/:id             { title }
 *   DELETE /session/:id            abort any turn and remove the session
 *   DELETE /session?app=           every session of one app
 *   GET  /session/:id/file/:name   one artifact from the session's files/
 *   GET  /ask · POST /ask/:id      open asks; first answer wins
 *   GET/POST /grant · POST /grant/revoke · GET/PUT /trust · GET /surface
 *   GET  /event?after=             SSE: replay, then live
 *   GET  /plugins …                the plugin catalog and bundles
 *   GET  /fs/list · /fs/read       the panel's file browser; deny-read asks
 */
import { execFile } from 'node:child_process';
import { open as openFile, readdir, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, parse, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { serve, type ServerType } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { streamSSE, stream as streamBody } from 'hono/streaming';
import {
  PLATFORM_API,
  type AskAnswer,
  type ChatMessage,
  type EntryPart,
  type GrantCapability,
  type PlatformEvent,
  type Principal,
  type SessionEntry,
} from '@hearthscale/contract';
import { maybeCompact, runTurn, shortId, type Harness } from '@hearthscale/agent';
import type { AuthorityLog } from './authority.ts';
import type { ConsentBroker } from './consent.ts';
import type { GrantStore } from './grants.ts';
import type { InferencePlane } from './inference.ts';
import { isInsideAny } from './paths.ts';
import type { PluginHost } from './plugins.ts';
import { freeBytes } from './storage.ts';
import type { SessionLogStore } from '@hearthscale/agent';
import type { SurfaceStore } from './surfaces.ts';
import type { TrustStore } from './trust.ts';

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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ARTIFACT_NAME = /^[0-9a-f]{8}\.[a-z0-9]{1,8}$/;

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

export interface ServerOptions {
  chat: Harness;
  plugins: PluginHost;
  inference: InferencePlane;
  broker: ConsentBroker;
  grants: GrantStore;
  trust: TrustStore;
  surfaces: SurfaceStore;
  authority: AuthorityLog;
  bus: EventBus;
  store: SessionLogStore;
  dataRoot: string;
  /** The deny-read set, applied to `/fs/*` like to every tool. */
  denyRead: string[];
  instanceId: string;
  /** 0 binds an ephemeral port; the return value carries the real one. */
  port: number;
  /** Bearer token the local surface presents; read from the keychain. */
  token: string;
}

export interface PlatformServer {
  port: number;
  close(): Promise<void>;
}

interface ActiveTurn {
  controller: AbortController;
  queue: { text: string; attach?: string[] }[];
  abortedBy?: string;
}

export async function startServer(options: ServerOptions): Promise<PlatformServer> {
  const { store, bus, broker } = options;

  const active = new Map<string, ActiveTurn>();
  let catalogSeq = 1;
  const bumpCatalog = () => catalogSeq++;

  const emitEntry = (sessionId: string, entry: SessionEntry) =>
    bus.emit({ type: 'entry', sessionId, seq: entry.seq, entry });

  const app = new Hono<{ Variables: { principal: Principal } }>();

  // Every surface is a browser-context client on a different origin (the
  // dev renderer on the Vite port, the packaged renderer on file:), and the
  // authorization header makes each request preflighted — so preflights
  // must be answered. Open CORS is safe here: this listener binds loopback
  // only, and the bearer token below is the boundary that matters. An iroh
  // listener answers no CORS headers.
  app.use('*', cors({ origin: '*', allowHeaders: ['authorization', 'content-type'] }));

  // `GET /hello` answers `{ api, instanceId }` before authentication —
  // enough to detect a stale discovery file, naming nothing else.
  app.use('*', async (c, next) => {
    const authorized = c.req.header('authorization') === `Bearer ${options.token}`;
    if (!authorized && !(c.req.method === 'GET' && c.req.path === '/hello')) {
      return c.json({ error: 'unauthorized' }, 401);
    }
    if (authorized) c.set('principal', { kind: 'surface', id: 'local' });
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
      inference: options.inference.status(),
      seq: store.currentSeq(),
      catalogSeq,
      index: store.indexProgress(),
    });
  });

  /** The built-in chat agent plus whatever enabled plugins contribute. */
  const allHarnesses = () => [options.chat, ...options.plugins.harnesses()];

  const harnessFor = (appId: string): Harness | null =>
    allHarnesses().find((h) => h.id === appId) ?? null;

  app.get('/harness', (c) =>
    c.json(
      allHarnesses().map((h) => ({
        id: h.id,
        tools: h.tools.map((t) => t.definition.name),
      })),
    ),
  );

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

  app.post('/session', async (c) => {
    const { harness } = (await c.req.json().catch(() => ({}))) as { harness?: string };
    if (harness && !harnessFor(harness)) {
      return c.json({ error: `no harness "${harness}"` }, 400);
    }
    const id = await store.create(harness ?? options.chat.id);
    bus.emit({ type: 'session/created', sessionId: id });
    return c.json(store.summary(id), 201);
  });

  app.get('/session', (c) => {
    const appId = c.req.query('app');
    const updatedAfter = c.req.query('updatedAfter');
    return c.json(store.list({ app: appId, updatedAfter }));
  });

  app.delete('/session', async (c) => {
    const appId = c.req.query('app');
    if (!appId) return c.json({ error: 'app is required' }, 400);
    const doomed = store.list({ app: appId });
    for (const row of doomed) {
      active.get(row.id)?.controller.abort();
      await store.delete(row.id);
      bus.emit({ type: 'session/deleted', sessionId: row.id });
    }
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

    const running = active.get(id);
    if (running) {
      running.queue.push({ text, ...(attach.length && { attach }) });
      return c.json({ queued: true }, 202);
    }

    const summary = store.summary(id);
    if (!summary) return c.json({ error: 'no such session' }, 404);
    const harness = harnessFor(summary.app);
    if (!harness) return c.json({ error: 'app-disabled', app: summary.app }, 409);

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
      const entry = await store.append(id, {
        type: 'settings',
        settings: { model: body.model },
      } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
      emitEntry(id, entry);
    }

    await appendUserEntry(id, harness.id, text, attach, 'user', c.get('principal'));

    const turn: ActiveTurn = { controller: new AbortController(), queue: [] };
    active.set(id, turn);
    void runSessionTurn(id, harness, turn);
    return c.json({ started: true }, 202);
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
    if (!(await store.entryExists(id, body.leaf))) {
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
    const forkId = await store.fork(id);
    bus.emit({ type: 'session/created', sessionId: forkId });
    return c.json(store.summary(forkId), 201);
  });

  app.post('/session/:id/compact', async (c) => {
    const id = c.req.param('id');
    if (active.has(id)) return c.json({ error: 'turn-running' }, 409);
    const summary = store.summary(id);
    if (!summary) return c.json({ error: 'no such session' }, 404);
    const harness = harnessFor(summary.app);
    if (!harness) return c.json({ error: 'app-disabled', app: summary.app }, 409);
    const models = await options.inference.ensure().catch(() => null);
    if (!models) return c.json({ error: 'inference-unreachable' }, 503);
    const entry = await maybeCompact(store, id, harness, {
      provider: options.inference.provider,
      summaryModel: models.summaryModel,
      contextTokens: models.contextTokens,
      signal: new AbortController().signal,
      force: true,
    });
    if (entry) {
      emitEntry(id, entry);
      bus.emit({ type: 'session/updated', sessionId: id });
    }
    return c.json({ compacted: entry !== null });
  });

  app.patch('/session/:id', async (c) => {
    const id = c.req.param('id');
    const body = (await c.req.json().catch(() => ({}))) as { title?: string };
    if (typeof body.title !== 'string' || !body.title.trim()) {
      return c.json({ error: 'title is required' }, 400);
    }
    if (!store.summary(id)) return c.json({ error: 'no such session' }, 404);
    const entry = await store.append(id, {
      type: 'title',
      title: body.title.trim().slice(0, 200),
    } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
    emitEntry(id, entry);
    bus.emit({ type: 'session/updated', sessionId: id });
    return c.json(store.summary(id));
  });

  app.delete('/session/:id', async (c) => {
    const id = c.req.param('id');
    active.get(id)?.controller.abort();
    await store.delete(id);
    bus.emit({ type: 'session/deleted', sessionId: id });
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
    const answer: AskAnswer = {
      allow: body.allow === true,
      ...(body.grant &&
        typeof body.grant.path === 'string' &&
        (body.grant.capability === 'fs.read' || body.grant.capability === 'fs.write') && {
          grant: { path: resolve(body.grant.path), capability: body.grant.capability },
        }),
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

  app.post('/grant', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      app?: string;
      path?: string;
      capability?: GrantCapability;
    };
    if (typeof body.path !== 'string' || !body.path) {
      return c.json({ error: 'path is required' }, 400);
    }
    if (body.capability !== 'fs.read' && body.capability !== 'fs.write') {
      return c.json({ error: 'capability must be fs.read or fs.write' }, 400);
    }
    const path = resolve(body.path);
    const appId = body.app ?? options.chat.id;
    const label = `${body.capability === 'fs.write' ? 'read and write' : 'read'} ${path}`;
    const grant = {
      principal: { kind: 'app', id: appId } as Principal,
      capability: body.capability,
      subject: path,
      label,
      createdAt: new Date().toISOString(),
    };
    if (await options.grants.add(grant)) {
      await options.authority.append('grant.added', label, { principal: grant.principal });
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

  app.get('/trust', (c) => c.json(options.trust.get()));

  app.put('/trust', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { global?: unknown; apps?: unknown };
    const next = {
      global: body.global === true,
      apps: Array.isArray(body.apps) ? body.apps.filter((a) => typeof a === 'string') : [],
    };
    await options.trust.set(next);
    await options.authority.append(
      'skip.changed',
      next.global
        ? 'skip everything for every app'
        : next.apps.length
          ? `skip everything for: ${next.apps.join(', ')}`
          : 'skip nothing',
    );
    return c.json(options.trust.get());
  });

  app.get('/surface', (c) => c.json(options.surfaces.list()));

  app.get('/plugins', (c) => c.json(options.plugins.list()));

  app.post('/plugins/:id/enable', async (c) => {
    try {
      const entry = await options.plugins.enable(c.req.param('id'));
      await options.authority.append('plugin.enabled', entry.manifest.name, {
        plugin: entry.manifest.id,
      });
      bumpCatalog();
      return c.json(entry);
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 404);
    }
  });

  app.post('/plugins/:id/disable', async (c) => {
    try {
      const entry = await options.plugins.disable(c.req.param('id'));
      await options.authority.append('plugin.disabled', entry.manifest.name, {
        plugin: entry.manifest.id,
      });
      bumpCatalog();
      return c.json(entry);
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 404);
    }
  });

  app.get('/plugins/:id/renderer.js', (c) => {
    const code = options.plugins.file(c.req.param('id'), 'renderer.js');
    if (code === null) return c.json({ error: 'no such file' }, 404);
    return c.text(code, 200, { 'content-type': 'text/javascript' });
  });

  app.get('/plugins/:id/styles.css', (c) => {
    const css = options.plugins.file(c.req.param('id'), 'styles.css');
    if (css === null) return c.json({ error: 'no such file' }, 404);
    return c.text(css, 200, { 'content-type': 'text/css' });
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

  app.get('/fs/read', async (c) => {
    const raw = c.req.query('path');
    if (!raw) return c.json({ error: 'path is required' }, 400);
    const path = resolve(raw);
    if (isInsideAny(path, options.denyRead) && !broker.approvedReads.has(path)) {
      // The surface's own click caused this, so the ask it answers is a
      // confirmation; approval keeps the path readable until restart.
      const principal = c.get('principal');
      void broker.ask('root', principal, {
        path,
        denyRead: true,
        want: 'fs.read',
        shape: 'file',
      });
      return c.json({ error: 'deny-read', path }, 403);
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
      const ping = setInterval(() => void stream.write(': ping\n\n'), 15_000);
      stream.onAbort(() => {
        closed = true;
        clearInterval(ping);
        unsubscribe();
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
  async function appendUserEntry(
    sessionId: string,
    appId: string,
    text: string,
    attach: string[],
    origin: 'user' | 'steer',
    by: Principal,
  ): Promise<SessionEntry> {
    const parts: EntryPart[] = [];
    for (const raw of attach) {
      const path = resolve(raw);
      const name = parse(path).base;
      const handle = shortId();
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

  /** Drives one turn to completion, mapping loop steps onto log entries
   *  and stream events. Messages queued too late to steer into a run
   *  become the next turn. */
  async function runSessionTurn(
    sessionId: string,
    harness: Harness,
    turn: ActiveTurn,
  ): Promise<void> {
    const signal = turn.controller.signal;
    bus.emit({ type: 'turn/started', sessionId });
    try {
      const models = await options.inference.ensure().catch(async (e: unknown) => {
        const leaf = await store.leaf(sessionId);
        const entry = await store.append(sessionId, {
          type: 'assistant',
          parentId: leaf,
          parts: [],
          model: '',
          inference: '',
          sandbox: 'none',
          stop: 'error',
          error: e instanceof Error ? e.message : String(e),
        } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
        emitEntry(sessionId, entry);
        return null;
      });
      if (!models) return;

      for (;;) {
        const compacted = await maybeCompact(store, sessionId, harness, {
          provider: options.inference.provider,
          summaryModel: models.summaryModel,
          contextTokens: models.contextTokens,
          signal,
        }).catch(() => null);
        if (compacted) emitEntry(sessionId, compacted);

        const view = await store.modelView(sessionId);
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
          harness,
          provider: options.inference.provider,
          gate: broker.gateFor(harness.id, sessionId, homedir(), signal),
          artifacts: {
            save: async (data, ext) => {
              const saved = await store.saveArtifact(sessionId, data, ext);
              return { name: saved.name, token: `file:${saved.handle}` };
            },
            resolve: (handle) => store.resolveHandle(sessionId, handle),
          },
          steer: async () => {
            const drained = turn.queue.splice(0);
            const messages: ChatMessage[] = [];
            for (const item of drained) {
              const entry = await appendUserEntry(
                sessionId,
                harness.id,
                item.text,
                item.attach ?? [],
                'steer',
                { kind: 'surface', id: 'local' },
              );
              tip = entry.id;
              const message = entryToMessage(entry);
              if (message) messages.push(message);
            }
            return messages;
          },
          model: view.model ?? models.model,
          messages: view.messages,
          signal,
        });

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
                model: view.model ?? models.model,
                inference: options.inference.providerId,
                sandbox: 'none',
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
                app: harness.id,
                decision: step.decision,
                by: step.by,
                ...(step.answeredBy && { answeredBy: step.answeredBy }),
                ...(step.grantAdded && { grantAdded: true }),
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
              });
              break;
            case 'finished':
              if (step.reason === 'cancelled' || step.reason === 'error') {
                await appendTree({
                  type: 'assistant',
                  parts: step.partialText ? [{ kind: 'text', text: step.partialText }] : [],
                  model: view.model ?? models.model,
                  inference: options.inference.providerId,
                  sandbox: 'none',
                  stop: step.reason,
                  ...(step.error && { error: step.error }),
                  ...(step.reason === 'cancelled' &&
                    turn.abortedBy && { abortedBy: turn.abortedBy }),
                });
              }
              break;
          }
        }

        const followUps = turn.queue.splice(0);
        if (signal.aborted || followUps.length === 0) break;
        for (const item of followUps) {
          await appendUserEntry(sessionId, harness.id, item.text, item.attach ?? [], 'user', {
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
      bus.emit({ type: 'session/updated', sessionId });
    }
  }

  const server = await new Promise<ServerType>((resolveServer) => {
    const s = serve({ fetch: app.fetch, port: options.port, hostname: '127.0.0.1' }, () =>
      resolveServer(s),
    );
  });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : options.port;

  return {
    port,
    close: () =>
      new Promise((resolveClose, reject) => {
        for (const turn of active.values()) turn.controller.abort();
        server.close((e) => (e ? reject(e) : resolveClose()));
      }),
  };
}

/** The model-facing rendering of one freshly appended user entry, for
 *  steering mid-run. */
function entryToMessage(entry: SessionEntry): ChatMessage | null {
  if (entry.type !== 'user') return null;
  const lines: string[] = [];
  const files = entry.parts.filter((p) => p.kind === 'file');
  if (files.length) {
    lines.push('Attached files, to open with the read tool:');
    for (const f of files) if (f.kind === 'file') lines.push(`- ${f.name} (file:${f.handle})`);
    lines.push('');
  }
  for (const p of entry.parts) if (p.kind === 'text') lines.push(p.text);
  return { role: 'user', content: lines.join('\n') };
}
