/**
 * The session server: the harness as a headless local HTTP service. Every
 * surface — the desktop renderer over localhost, later the phone and the
 * webapp over iroh — is a client of this one API.
 *
 * Routes (all under the bearer token):
 *   GET  /harness               the hosted harness's identity and tool names
 *   POST /session               create a session
 *   GET  /session               list sessions, newest first
 *   GET  /session/:id           one session with its messages
 *   POST /session/:id/message   { text } — start a turn; 409 while one runs
 *   POST /session/:id/abort     cancel the running turn
 *   DELETE /session/:id         abort any turn and remove the session
 *   POST /consent/:id           { allow, grantFolder? } — answer a parked call
 *   GET  /grants                the granted folders
 *   POST /grants/revoke         { folder } — drop a grant
 *   GET  /image/:id             a PNG the image specialist produced
 *   GET  /event                 SSE: every turn event, session-tagged
 */
import { randomUUID } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { serve, type ServerType } from '@hono/node-server';
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import type { TurnEvent } from './events.ts';
import type { FolderGrants } from './grants.ts';
import { runTurn } from './loop.ts';
import { SessionStore, type SessionData } from './store.ts';
import type { Harness, InferenceProvider, PermissionPolicy } from './types.ts';

export interface ServerOptions {
  harness: Harness;
  provider: InferenceProvider;
  policy: PermissionPolicy;
  /** The store behind the policy's folder exception; consent answers with
   *  `grantFolder` and the grants routes write it. */
  grants: FolderGrants;
  model: string;
  /** The harness data root; sessions live in its `sessions/` subfolder. */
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
  const store = new SessionStore(join(options.dataDir, 'sessions'));
  await store.init();
  const imagesDir = join(options.dataDir, 'images');
  await mkdir(imagesDir, { recursive: true });

  /** The turns running right now, by session id: the abort handle and the
   *  queue of user messages sent mid-turn (steered into the run when the
   *  loop next calls the model, or run as the next turn otherwise). */
  const active = new Map<string, { controller: AbortController; queue: string[] }>();
  /** Consent requests parked on a surface's answer, by consent id. */
  const pending = new Map<string, (allow: boolean) => void>();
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

  app.get('/harness', (c) =>
    c.json({
      id: options.harness.id,
      tools: options.harness.tools.map((t) => t.definition.name),
    }),
  );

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
    const { text } = (await c.req.json().catch(() => ({}))) as { text?: string };
    if (!text) return c.json({ error: 'text is required' }, 400);

    const running = active.get(c.req.param('id'));
    if (running) {
      running.queue.push(text);
      return c.json({ queued: true }, 202);
    }

    const session = await store.read(c.req.param('id'));
    if (!session) return c.json({ error: 'no such session' }, 404);

    session.messages.push({ role: 'user', content: text });
    if (session.messages.length === 1) session.title = text.slice(0, 80);
    // The user's side persists before the turn runs: a crash, quit or
    // forever-parked consent must never lose what they typed.
    session.updatedAt = new Date().toISOString();
    await store.write(session);

    const entry = { controller: new AbortController(), queue: [] };
    active.set(session.id, entry);
    void runSessionTurn(session, entry);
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

  app.post('/consent/:id', async (c) => {
    const answer = pending.get(c.req.param('id'));
    if (!answer) return c.json({ error: 'no such consent request' }, 404);
    const body = (await c.req.json().catch(() => ({}))) as {
      allow?: boolean;
      grantFolder?: string;
    };
    if (body.allow && body.grantFolder) await options.grants.add(body.grantFolder);
    pending.delete(c.req.param('id'));
    answer(Boolean(body.allow));
    return c.json({ answered: true });
  });

  app.get('/grants', (c) => c.json(options.grants.list()));

  app.post('/grants/revoke', async (c) => {
    const { folder } = (await c.req.json().catch(() => ({}))) as { folder?: string };
    if (!folder) return c.json({ error: 'folder is required' }, 400);
    await options.grants.remove(folder);
    return c.json({ revoked: true });
  });

  app.get('/image/:id', async (c) => {
    const id = c.req.param('id');
    if (!/^[0-9a-f-]+$/.test(id)) return c.json({ error: 'no such image' }, 404);
    try {
      const png = await readFile(join(imagesDir, `${id}.png`));
      return c.body(new Uint8Array(png), 200, { 'content-type': 'image/png' });
    } catch {
      return c.json({ error: 'no such image' }, 404);
    }
  });

  app.get('/event', (c) =>
    streamSSE(c, async (stream) => {
      const listener = (event: SessionEvent) => {
        void stream.writeSSE({ data: JSON.stringify(event) });
      };
      listeners.add(listener);
      // A long tool run emits nothing for minutes; comment pings keep the
      // idle stream from being reaped under any client or transport.
      const ping = setInterval(() => void stream.write(': ping\n\n'), 15_000);
      await new Promise<void>((resolve) =>
        stream.onAbort(() => {
          clearInterval(ping);
          listeners.delete(listener);
          resolve();
        }),
      );
    }),
  );

  /** Drives turns to completion and persists the session they mutate.
   *  Messages queued too late to steer into a run become the next turn. */
  async function runSessionTurn(
    session: SessionData,
    entry: { controller: AbortController; queue: string[] },
  ): Promise<void> {
    const signal = entry.controller.signal;
    try {
      do {
        for await (const event of runTurn({
          harness: options.harness,
          provider: options.provider,
          policy: options.policy,
          // Parks the loop until POST /consent/:id answers; an aborted turn
          // resolves every parked request as refused.
          consent: ({ consentId }) =>
            new Promise<boolean>((resolveAnswer) => {
              pending.set(consentId, resolveAnswer);
              signal.addEventListener(
                'abort',
                () => {
                  pending.delete(consentId);
                  resolveAnswer(false);
                },
                { once: true },
              );
            }),
          steer: () => entry.queue.splice(0),
          model: options.model,
          messages: session.messages,
          signal,
        })) {
          broadcast({ sessionId: session.id, ...event });
          // Each completed tool call is durable at once; a kill mid-turn
          // loses at most the reply being streamed.
          if (event.type === 'toolFinished') {
            session.updatedAt = new Date().toISOString();
            await store.write(session);
          }
        }
        const followUps = entry.queue.splice(0);
        if (signal.aborted || !followUps.length) break;
        for (const text of followUps) {
          session.messages.push({ role: 'user', content: text });
        }
        session.updatedAt = new Date().toISOString();
        await store.write(session);
      } while (true);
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
        for (const entry of active.values()) entry.controller.abort();
        server.close((e) => (e ? reject(e) : resolve()));
      }),
  };
}
