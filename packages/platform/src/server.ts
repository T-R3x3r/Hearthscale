/**
 * The session API: one Hono app on a loopback listener. Every surface —
 * the desktop renderer, a paired remote surface later — is a client of
 * this one API, and every request carries a principal resolved from the
 * channel it arrived on: today the keychain token names the local surface.
 *
 * Routes (all under the bearer token except the pre-auth `GET /hello`):
 *   GET  /hello                 { api, instanceId }; the full payload with auth
 *   GET  /harness               the hosted agents: identities and tool names
 *   POST /session               { harness? } — create a session
 *   GET  /session               list sessions, newest first
 *   GET  /session/:id           one session with its messages
 *   POST /session/:id/message   { text } — start a turn; queues while one runs
 *   POST /session/:id/abort     cancel the running turn
 *   DELETE /session/:id         abort any turn and remove the session
 *   GET  /ask                   the open asks
 *   POST /ask/:id               { allow, grant? } — answer one; first wins
 *   GET  /grant                 every durable grant
 *   POST /grant                 { app, path, capability } — grant from the picker
 *   POST /grant/revoke          { principal, capability, subject }
 *   GET  /trust                 the skip state
 *   PUT  /trust                 { global, apps }
 *   GET  /surface               the paired surfaces
 *   GET  /image/:id             a PNG the image specialist produced
 *   GET  /event                 SSE: every platform event
 *   GET  /plugins               the plugin catalog with enabled state
 *   POST /plugins/:id/enable    enable; loads the harness half hot
 *   POST /plugins/:id/disable   disable; unloads it
 *   GET  /plugins/:id/renderer.js  the renderer half, for surfaces to run
 *   GET  /plugins/:id/styles.css   the plugin stylesheet
 *   GET  /fs/list?path=            directories and files at a path
 *   GET  /fs/read?path=            a text file's head; deny-read paths ask
 */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { open, readFile, readdir, type FileHandle } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, parse, resolve } from 'node:path';
import { promisify } from 'node:util';
import { serve, type ServerType } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { streamSSE } from 'hono/streaming';
import {
  PLATFORM_API,
  type AskAnswer,
  type GrantCapability,
  type PlatformEvent,
  type Principal,
  type SessionData,
} from '@hearthscale/contract';
import {
  contextMessages,
  maybeCompact,
  runTurn,
  SessionStore,
  type Harness,
} from '@hearthscale/agent';
import type { AuthorityLog } from './authority.ts';
import type { ConsentBroker } from './consent.ts';
import type { GrantStore } from './grants.ts';
import type { InferencePlane } from './inference.ts';
import { isInsideAny } from './paths.ts';
import type { PluginHost } from './plugins.ts';
import type { SurfaceStore } from './surfaces.ts';
import type { TrustStore } from './trust.ts';

const execFileAsync = promisify(execFile);

/** Built once: `localeCompare` builds a collator per call, and sorting five
 *  thousand names calls it sixty thousand times. */
const byName = new Intl.Collator(undefined, { sensitivity: 'base' }).compare;

/** How much of a file the panel can show, and so how much of one is read. */
const HEAD_BYTES = 262144;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The one funnel every event passes: the SSE stream reads from here and
 *  the broker writes into it. */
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
  store: SessionStore;
  imagesDir: string;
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

export async function startServer(options: ServerOptions): Promise<PlatformServer> {
  const { store, bus, broker } = options;

  /** The turns running right now, by session id: the abort handle and the
   *  queue of user messages sent mid-turn (steered into the run when the
   *  loop next calls the model, or run as the next turn otherwise). */
  const active = new Map<string, { controller: AbortController; queue: string[] }>();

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
    });
  });

  /** The built-in chat agent plus whatever enabled plugins contribute. */
  const allHarnesses = () => [options.chat, ...options.plugins.harnesses()];

  /** The agent a session runs under; null when its plugin is disabled or
   *  uninstalled — the session stays readable, a new turn answers 409. */
  const harnessFor = (session: SessionData): Harness | null =>
    allHarnesses().find((h) => h.id === (session.harness ?? options.chat.id)) ?? null;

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
  app.use('/session/:id/*', async (c, next) => {
    if (!UUID.test(c.req.param('id'))) return c.json({ error: 'no such session' }, 404);
    await next();
  });
  app.use('/session/:id', async (c, next) => {
    if (!UUID.test(c.req.param('id'))) return c.json({ error: 'no such session' }, 404);
    await next();
  });

  app.post('/session', async (c) => {
    const { harness } = (await c.req.json().catch(() => ({}))) as { harness?: string };
    if (harness && !allHarnesses().some((h) => h.id === harness)) {
      return c.json({ error: `no harness "${harness}"` }, 400);
    }
    const now = new Date().toISOString();
    const session: SessionData = {
      id: randomUUID(),
      title: 'New session',
      harness: harness ?? options.chat.id,
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    await store.write(session);
    return c.json(session, 201);
  });

  app.get('/session', async (c) => c.json(await store.list()));

  app.get('/session/:id', async (c) => {
    const session = await store.read(c.req.param('id'));
    return session ? c.json(session) : c.json({ error: 'no such session' }, 404);
  });

  app.post('/session/:id/message', async (c) => {
    const { text, model } = (await c.req.json().catch(() => ({}))) as {
      text?: string;
      model?: string;
    };
    if (!text) return c.json({ error: 'text is required' }, 400);

    const running = active.get(c.req.param('id'));
    if (running) {
      running.queue.push(text);
      return c.json({ queued: true }, 202);
    }

    const session = await store.read(c.req.param('id'));
    if (!session) return c.json({ error: 'no such session' }, 404);
    const harness = harnessFor(session);
    if (!harness) {
      return c.json({ error: 'app-disabled', app: session.harness ?? options.chat.id }, 409);
    }

    if (model) session.model = model;
    session.messages.push({ role: 'user', content: text });
    if (session.messages.length === 1) session.title = text.slice(0, 80);
    // The user's side persists before the turn runs: a crash, quit or
    // forever-parked consent must never lose what they typed.
    session.updatedAt = new Date().toISOString();
    await store.write(session);

    const entry = { controller: new AbortController(), queue: [] };
    active.set(session.id, entry);
    void runSessionTurn(session, harness, entry);
    return c.json({ started: true }, 202);
  });

  app.delete('/session/:id', async (c) => {
    const id = c.req.param('id');
    active.get(id)?.controller.abort();
    await store.remove(id);
    return c.json({ deleted: true });
  });

  app.post('/session/:id/abort', (c) => {
    const entry = active.get(c.req.param('id'));
    if (!entry) return c.json({ error: 'no running turn' }, 404);
    entry.queue.length = 0;
    entry.controller.abort();
    return c.json({ aborted: true });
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

  app.get('/image/:id', async (c) => {
    const id = c.req.param('id');
    if (!/^[0-9a-f-]+$/.test(id)) return c.json({ error: 'no such image' }, 404);
    try {
      const png = await readFile(join(options.imagesDir, `${id}.png`));
      return c.body(new Uint8Array(png), 200, { 'content-type': 'image/png' });
    } catch {
      return c.json({ error: 'no such image' }, 404);
    }
  });

  app.get('/plugins', (c) => c.json(options.plugins.list()));

  app.post('/plugins/:id/enable', async (c) => {
    try {
      const entry = await options.plugins.enable(c.req.param('id'));
      await options.authority.append('plugin.enabled', entry.manifest.name, {
        plugin: entry.manifest.id,
      });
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
  // applies here like in every path that opens a file: paths inside it
  // answer 403, and reading one first raises an ask the surface answers.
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
    let file: FileHandle | null = null;
    try {
      file = await open(path, 'r');
      const buffer = Buffer.alloc(HEAD_BYTES);
      const { bytesRead } = await file.read(buffer, 0, HEAD_BYTES, 0);
      const { size } = await file.stat();
      const head = buffer.subarray(0, bytesRead);
      // A NUL in the head marks binary; the panel shows a stub instead.
      if (head.subarray(0, 8000).includes(0)) return c.json({ path, binary: true, size });
      return c.json({ path, binary: false, size, text: head.toString('utf8') });
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
    } finally {
      await file?.close();
    }
  });

  app.get('/event', (c) =>
    streamSSE(c, async (stream) => {
      const listener = (event: PlatformEvent) => {
        void stream.writeSSE({ data: JSON.stringify(event) });
      };
      const unsubscribe = bus.subscribe(listener);
      // A long tool run emits nothing for minutes; comment pings keep the
      // idle stream from being reaped under any client or transport.
      const ping = setInterval(() => void stream.write(': ping\n\n'), 15_000);
      await new Promise<void>((resolveStream) =>
        stream.onAbort(() => {
          clearInterval(ping);
          unsubscribe();
          resolveStream();
        }),
      );
    }),
  );

  /** Drives turns to completion and persists the session they mutate.
   *  Messages queued too late to steer into a run become the next turn. */
  async function runSessionTurn(
    session: SessionData,
    harness: Harness,
    entry: { controller: AbortController; queue: string[] },
  ): Promise<void> {
    const signal = entry.controller.signal;
    try {
      const models = await options.inference.ensure().catch((e: unknown) => {
        bus.emit({
          type: 'finished',
          reason: 'error',
          error: e instanceof Error ? e.message : String(e),
          sessionId: session.id,
        });
        return null;
      });
      if (!models) return;

      for (;;) {
        if (
          await maybeCompact(session, harness, {
            provider: options.inference.provider,
            summaryModel: models.summaryModel,
            contextTokens: models.contextTokens,
          })
        ) {
          await store.write(session);
        }
        // The loop works on the model's view; whatever it appends there is
        // synced back onto the full transcript as it lands.
        const context = contextMessages(session);
        let synced = context.length;
        const sync = () => {
          session.messages.push(...context.slice(synced));
          synced = context.length;
          session.updatedAt = new Date().toISOString();
        };

        for await (const event of runTurn({
          harness,
          provider: options.inference.provider,
          gate: broker.gateFor(harness.id, session.id, homedir(), signal),
          steer: () => entry.queue.splice(0),
          model: session.model ?? models.model,
          messages: context,
          signal,
        })) {
          bus.emit({ sessionId: session.id, ...event });
          // Each completed tool call is durable at once; a kill mid-turn
          // loses at most the reply being streamed.
          if (event.type === 'toolFinished') {
            sync();
            await store.write(session);
          }
        }
        sync();
        const followUps = entry.queue.splice(0);
        if (signal.aborted || !followUps.length) {
          await store.write(session);
          break;
        }
        for (const text of followUps) {
          session.messages.push({ role: 'user', content: text });
        }
        session.updatedAt = new Date().toISOString();
        await store.write(session);
      }
    } finally {
      active.delete(session.id);
      session.updatedAt = new Date().toISOString();
      await store.write(session);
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
        for (const entry of active.values()) entry.controller.abort();
        server.close((e) => (e ? reject(e) : resolveClose()));
      }),
  };
}
