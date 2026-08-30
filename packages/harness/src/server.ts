/**
 * The session server: the harness as a headless local HTTP service. Every
 * surface — the desktop renderer over localhost, later the phone and the
 * webapp over iroh — is a client of this one API.
 *
 * Routes (all under the bearer token):
 *   GET  /harness               the hosted harnesses: identities and tool names
 *   POST /session               { harness? } — create a session under a harness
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
 *   GET  /plugins               the plugin catalog with enabled state
 *   POST /plugins/:id/enable    enable; loads the harness half hot
 *   POST /plugins/:id/disable   disable; unloads it
 *   GET  /plugins/:id/renderer.js  the renderer half, for surfaces to run
 *   GET  /plugins/:id/styles.css   the plugin stylesheet
 *   GET  /fs/list?path=            directories and files at a path
 *   GET  /fs/read?path=            a text file's content (capped)
 */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, readdir, type FileHandle } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, parse, resolve } from 'node:path';
import { promisify } from 'node:util';
import { serve, type ServerType } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { streamSSE } from 'hono/streaming';
import type { ChatMessage } from '@hearthscale/contract';
import type { TurnEvent } from './events.ts';
import type { FolderGrants } from './grants.ts';
import { runTurn } from './loop.ts';
import type { PluginHost } from './plugins.ts';
import { SessionStore, type SessionData } from './store.ts';
import type { Harness, InferenceProvider, PermissionPolicy } from './types.ts';

const execFileAsync = promisify(execFile);

/** Built once: `localeCompare` builds a collator per call, and sorting five
 *  thousand names calls it sixty thousand times. */
const byName = new Intl.Collator(undefined, { sensitivity: 'base' }).compare;

/** How much of a file the panel can show, and so how much of one is read. */
const HEAD_BYTES = 262144;

export interface ServerOptions {
  /** The built-in harnesses. The first entry is the default for new
   *  sessions that name none; plugin harnesses join the set live. */
  harnesses: Harness[];
  plugins: PluginHost;
  provider: InferenceProvider;
  policy: PermissionPolicy;
  /** The store behind the policy's folder exception; consent answers with
   *  `grantFolder` and the grants routes write it. */
  grants: FolderGrants;
  model: string;
  /** The model that folds outgrown history into a summary — the bundle's
   *  utility model where one exists. */
  summaryModel: string;
  /** The chat model's context length; compaction triggers against it. */
  contextTokens: number;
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

  // Every surface is a browser-context client on a different origin (the
  // dev renderer on the Vite port, the packaged renderer on file:), and the
  // authorization header makes each request preflighted — so preflights
  // must be answered. Open CORS is safe here: the server binds loopback
  // only, and the bearer token below is the boundary that matters.
  app.use('*', cors({ origin: '*', allowHeaders: ['authorization', 'content-type'] }));

  app.use('*', async (c, next) => {
    if (c.req.header('authorization') !== `Bearer ${options.token}`) {
      return c.json({ error: 'unauthorized' }, 401);
    }
    await next();
  });

  /** Built-in harnesses plus whatever enabled plugins contribute now. */
  const allHarnesses = () => [...options.harnesses, ...options.plugins.harnesses()];

  /** The harness a session runs under. A session whose harness is gone —
   *  its plugin disabled or uninstalled — stays readable and runs under the
   *  default instead of becoming a dead file. */
  const harnessFor = (session: SessionData): Harness => {
    const harnesses = allHarnesses();
    return harnesses.find((h) => h.id === session.harness) ?? harnesses[0];
  };

  app.get('/harness', (c) =>
    c.json(
      allHarnesses().map((h) => ({
        id: h.id,
        tools: h.tools.map((t) => t.definition.name),
      })),
    ),
  );

  app.post('/session', async (c) => {
    const { harness } = (await c.req.json().catch(() => ({}))) as { harness?: string };
    if (harness && !allHarnesses().some((h) => h.id === harness)) {
      return c.json({ error: `no harness "${harness}"` }, 400);
    }
    const now = new Date().toISOString();
    const session: SessionData = {
      id: randomUUID(),
      title: 'New session',
      harness: harness ?? options.harnesses[0].id,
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

    if (model) session.model = model;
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

  app.get('/plugins', (c) => c.json(options.plugins.list()));

  app.post('/plugins/:id/enable', async (c) => {
    try {
      return c.json(await options.plugins.enable(c.req.param('id')));
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 404);
    }
  });

  app.post('/plugins/:id/disable', async (c) => {
    try {
      return c.json(await options.plugins.disable(c.req.param('id')));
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

  // Reads are silent by policy; these serve the panel's file browser the
  // same way the read tool serves the model.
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
    return new Set(stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean));
  };
  app.get('/fs/list', async (c) => {
    // Resolved, because a client that walks up from `C:\Users` arrives at
    // `C:` — which names the drive's working directory, not its root, and
    // sends the listing somewhere nobody asked for.
    const path = resolve(c.req.query('path') || parse(homedir()).root);
    try {
      const entries = await readdir(path, { withFileTypes: true });
      const concealed = await hiddenIn(path);
      const shown = entries.filter((e) => !e.name.startsWith('.') && !concealed.has(e.name));
      return c.json({
        path,
        root: parse(path).root,
        dirs: shown.filter((e) => e.isDirectory()).map((e) => e.name).sort(byName),
        files: shown.filter((e) => e.isFile()).map((e) => e.name).sort(byName),
      });
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
    }
  });

  app.get('/fs/read', async (c) => {
    const path = c.req.query('path');
    if (!path) return c.json({ error: 'path is required' }, 400);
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

  /** Rough token count of what a request carries; chars/4 is close enough
   *  for a trigger threshold. */
  function estimateTokens(messages: ChatMessage[], harness: Harness): number {
    return Math.ceil((JSON.stringify(messages).length + harness.systemPrompt.length) / 4);
  }

  /** What the model sees: the summary (once one exists) plus the tail of
   *  the full transcript. */
  function contextMessages(session: SessionData): ChatMessage[] {
    if (!session.compaction) return [...session.messages];
    return [
      {
        role: 'user',
        content: `Summary of the conversation so far:\n${session.compaction.summary}`,
      },
      ...session.messages.slice(session.compaction.tailStart),
    ];
  }

  /** Folds outgrown history into the summary. The stored transcript is
   *  untouched; only the model's view shrinks. */
  async function maybeCompact(session: SessionData): Promise<void> {
    if (estimateTokens(contextMessages(session), harnessFor(session)) <= options.contextTokens * 0.7)
      return;

    // Keep the freshest quarter-budget of messages, starting on a user
    // message so the tail reads as a complete exchange.
    const tailStart = session.compaction?.tailStart ?? 0;
    let keep = session.messages.length;
    let size = 0;
    while (keep > tailStart) {
      size += Math.ceil(JSON.stringify(session.messages[keep - 1]).length / 4);
      if (size > options.contextTokens * 0.25) break;
      keep--;
    }
    while (keep < session.messages.length && session.messages[keep].role !== 'user') keep++;
    if (keep <= tailStart || keep >= session.messages.length) return;

    const folded = session.messages
      .slice(tailStart, keep)
      .map((m) => `${m.role}: ${m.content}`.slice(0, 800))
      .join('\n')
      .slice(-24_000);
    const prompt = [
      session.compaction ? `Current summary:\n${session.compaction.summary}\n` : '',
      'Fold the following conversation into one compact summary. Keep facts, decisions, file paths, tool outcomes and open tasks. Answer with only the summary.',
      folded,
    ].join('\n');

    let summary = '';
    for await (const chunk of options.provider.complete(
      { model: options.summaryModel, messages: [{ role: 'user', content: prompt }] },
      new AbortController().signal,
    )) {
      if (chunk.delta.content) summary += chunk.delta.content;
    }
    session.compaction = { summary: summary.trim(), tailStart: keep };
    await store.write(session);
  }

  /** Drives turns to completion and persists the session they mutate.
   *  Messages queued too late to steer into a run become the next turn. */
  async function runSessionTurn(
    session: SessionData,
    entry: { controller: AbortController; queue: string[] },
  ): Promise<void> {
    const signal = entry.controller.signal;
    try {
      do {
        await maybeCompact(session);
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
          harness: harnessFor(session),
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
          model: session.model ?? options.model,
          messages: context,
          signal,
        })) {
          broadcast({ sessionId: session.id, ...event });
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
