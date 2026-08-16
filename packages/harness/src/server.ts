/**
 * The session server: the harness as a headless local HTTP service. Every
 * surface — the desktop renderer over localhost, later the phone and the
 * webapp over iroh — is a client of this one API.
 *
 * Routes (all under the bearer token):
 *   POST /session               create a session
 *   GET  /session               list sessions, newest first
 *   GET  /session/:id           one session with its messages
 *   POST /session/:id/message   { text } — start a turn; 409 while one runs
 *   POST /session/:id/abort     cancel the running turn
 *   GET  /event                 SSE: every turn event, session-tagged
 */
import { randomUUID } from 'node:crypto';
import { serve, type ServerType } from '@hono/node-server';
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import type { TurnEvent } from './events.ts';
import { runTurn } from './loop.ts';
import { SessionStore, type SessionData } from './store.ts';
import type { Harness, InferenceProvider, PermissionPolicy } from './types.ts';

export interface ServerOptions {
  harness: Harness;
  provider: InferenceProvider;
  policy: PermissionPolicy;
  model: string;
  /** Directory holding the session files. */
  dataDir: string;
  /** 0 binds an ephemeral port; the return value carries the real one. */
  port: number;
  /** Bearer token every request must present. */
  token: string;
}

export interface HarnessServer {
  port: number;
  close(): Promise<void>;
}

/** An event as it appears on the SSE stream. */
export type SessionEvent = TurnEvent & { sessionId: string };

export async function startServer(options: ServerOptions): Promise<HarnessServer> {
  const store = new SessionStore(options.dataDir);
  await store.init();

  /** AbortControllers of the turns running right now, by session id. */
  const active = new Map<string, AbortController>();
  const listeners = new Set<(event: SessionEvent) => void>();
  const broadcast = (event: SessionEvent) => {
    for (const listener of listeners) listener(event);
  };

  const app = new Hono();

  app.use('*', async (c, next) => {
    if (c.req.header('authorization') !== `Bearer ${options.token}`) {
      return c.json({ error: 'unauthorized' }, 401);
    }
    await next();
  });

  app.post('/session', async (c) => {
    const now = new Date().toISOString();
    const session: SessionData = {
      id: randomUUID(),
      title: 'New session',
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
    const session = await store.read(c.req.param('id'));
    if (!session) return c.json({ error: 'no such session' }, 404);
    if (active.has(session.id)) return c.json({ error: 'a turn is already running' }, 409);

    const { text } = (await c.req.json().catch(() => ({}))) as { text?: string };
    if (!text) return c.json({ error: 'text is required' }, 400);

    session.messages.push({ role: 'user', content: text });
    if (session.messages.length === 1) session.title = text.slice(0, 80);

    const controller = new AbortController();
    active.set(session.id, controller);
    void runSessionTurn(session, controller.signal);
    return c.json({ started: true }, 202);
  });

  app.post('/session/:id/abort', (c) => {
    const controller = active.get(c.req.param('id'));
    if (!controller) return c.json({ error: 'no running turn' }, 404);
    controller.abort();
    return c.json({ aborted: true });
  });

  app.get('/event', (c) =>
    streamSSE(c, async (stream) => {
      const listener = (event: SessionEvent) => {
        void stream.writeSSE({ data: JSON.stringify(event) });
      };
      listeners.add(listener);
      await new Promise<void>((resolve) =>
        stream.onAbort(() => {
          listeners.delete(listener);
          resolve();
        }),
      );
    }),
  );

  /** Drives one turn to completion and persists the session it mutated. */
  async function runSessionTurn(session: SessionData, signal: AbortSignal): Promise<void> {
    try {
      for await (const event of runTurn({
        harness: options.harness,
        provider: options.provider,
        policy: options.policy,
        model: options.model,
        messages: session.messages,
        signal,
      })) {
        broadcast({ sessionId: session.id, ...event });
      }
    } finally {
      active.delete(session.id);
      session.updatedAt = new Date().toISOString();
      await store.write(session);
    }
  }

  const server = await new Promise<ServerType>((resolve) => {
    const s = serve({ fetch: app.fetch, port: options.port, hostname: '127.0.0.1' }, () =>
      resolve(s),
    );
  });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : options.port;

  return {
    port,
    close: () =>
      new Promise((resolve, reject) => {
        for (const controller of active.values()) controller.abort();
        server.close((e) => (e ? reject(e) : resolve()));
      }),
  };
}
