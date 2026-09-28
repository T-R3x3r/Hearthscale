/**
 * The terminal routes: the person's own shell, outside every sandbox,
 * held by the attachment that opened it and bound to it on every route.
 * A window opens one for the person with no card. An app page that opens
 * one, and every line it types into it, goes at the app's level: Bypass
 * all permissions and Full access run it, Auto sends the open and each
 * line to the reviewer, Supervised asks for the open and for each line.
 * A page's input is held until its line ends and reaches the shell only
 * when allowed; every line is written to the authority log. An app with
 * no agent has no level and opens a shell only where the person granted
 * it one. The stream is a byte stream of its own with a keepalive and a
 * bound queue, because one `dir /s` would overflow the event bus for
 * every surface.
 */
import { stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import type { PrincipalRef, ReviewRecord, TerminalFrame } from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import type { GrantStore } from '../authority/grants.ts';
import type { LevelStore } from '../authority/levels.ts';
import type { AuthorityLog } from '../authority/log.ts';
import { Refusal, ownApp, refusing, scoped, type Variables } from '../authority/principals.ts';
import type { Asks } from '../consent/asks.ts';
import { judge } from '../consent/judge.ts';
import { reviewRuns, unreviewed } from '../consent/ladder.ts';
import { shellPath, type Terminals } from '../env/terminals.ts';

/** The most one write may carry. */
const TERMINAL_WRITE_BYTES = 64 * 1024;
/** Frames a stream may queue before the oldest output is dropped. */
const QUEUE_MAX = 2000;

export interface TerminalRoutesOptions {
  terminals: Terminals;
  catalogue: AppCatalogue;
  grants: GrantStore;
  levels: LevelStore;
  asks: Asks;
  authority: AuthorityLog;
  /** One reviewer turn for an act outside any conversation; throws where
   *  no review could be obtained. */
  review(app: string, session: null, action: string, signal: AbortSignal): Promise<ReviewRecord>;
}

export function terminalRoutes(options: TerminalRoutesOptions): Hono<{ Variables: Variables }> {
  const { terminals, catalogue, grants, levels, asks, authority, review } = options;
  const app = new Hono<{ Variables: Variables }>();
  app.use('*', scoped('surface', 'realm'));

  /** Per terminal, a page's input past its last line end. */
  const held = new Map<string, string>();
  /** Per terminal, the page writes in order: a line waits for the one
   *  before it to be decided. */
  const queues = new Map<string, Promise<unknown>>();

  const holder = (c: { get(key: 'caller'): Variables['caller'] }): string =>
    c.get('caller').attachment.id;

  const bound = (c: { get(key: 'caller'): Variables['caller'] }, id: string): void => {
    const snapshot = terminals.snapshot(id);
    if (!snapshot) throw new Refusal('not-found', 'no such terminal');
    ownApp(c.get('caller'), snapshot.app);
    if (terminals.holderOf(id) !== holder(c)) {
      throw new Refusal('terminal.bound', 'This terminal is open in another window.');
    }
  };

  /** An app page asks for a shell in a folder: null to open it, or the
   *  refusal in words. */
  const pageOpens = async (appId: string, cwd: string, shell: string): Promise<string | null> => {
    const principal: PrincipalRef = { kind: 'app', id: appId };
    const manifest = catalogue.manifest(appId);
    if (grants.covers(principal, 'terminal', cwd)) return null;
    if (!manifest?.agent) {
      return `refused: ${manifest?.name ?? appId} has no agent, so it opens a shell only in a folder the person granted it`;
    }
    const level = levels.levelFor(appId);
    if (level === 'bypass' || level === 'skip') return null;
    if (level === 'auto') {
      return reviewed(
        appId,
        `Open the person's own shell (${shell}), outside every sandbox, in ${cwd}`,
      );
    }
    const answer = await asks.askOutside({
      kind: 'terminal',
      principal,
      chain: [principal],
      facts: { title: 'Open your shell', path: cwd, command: shell },
      options: [
        { id: 'once', label: 'Allow once' },
        {
          id: 'always',
          label: `Always allow a shell in ${cwd}`,
          grant: { principal, right: 'terminal', subject: cwd, scope: 'always' },
        },
      ],
    });
    return answer.allow ? null : `The person did not allow a shell in ${cwd}.`;
  };

  /** One line an app page typed: null to pass it to the shell, or the
   *  refusal in words. */
  const pageTypes = async (appId: string, cwd: string, line: string): Promise<string | null> => {
    const principal: PrincipalRef = { kind: 'app', id: appId };
    const manifest = catalogue.manifest(appId);
    if (!manifest?.agent) return null;
    const level = levels.levelFor(appId);
    if (level === 'bypass' || level === 'skip') return null;
    if (level === 'auto') {
      if (await judge(line)) return null;
      return reviewed(appId, `Shell command typed into the person's own shell in ${cwd}:\n${line}`);
    }
    const answer = await asks.askOutside({
      kind: 'terminal',
      principal,
      chain: [principal],
      facts: { title: 'Type a line into your shell', path: cwd, command: line },
      options: [{ id: 'once', label: 'Run it' }],
    });
    return answer.allow ? null : 'The person did not allow this line.';
  };

  const reviewed = async (appId: string, action: string): Promise<string | null> => {
    let verdict: ReviewRecord;
    try {
      verdict = await review(appId, null, action, new AbortController().signal);
    } catch (e) {
      return unreviewed(e);
    }
    return reviewRuns(verdict) ? null : `refused by the review: ${verdict.reason}`;
  };

  app.post('/', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      id?: unknown;
      app?: unknown;
      cwd?: unknown;
      cols?: unknown;
      rows?: unknown;
    };
    if (typeof body.id !== 'string' || !body.id) throw new Refusal('invalid', 'id is required');
    if (typeof body.app !== 'string' || !body.app) throw new Refusal('invalid', 'app is required');
    const caller = c.get('caller');
    ownApp(caller, body.app);
    if (typeof body.cwd !== 'string' || !body.cwd) throw new Refusal('invalid', 'cwd is required');
    if (!Number.isInteger(body.cols) || !Number.isInteger(body.rows)) {
      throw new Refusal('invalid', 'cols and rows are required');
    }
    const cols = body.cols as number;
    const rows = body.rows as number;
    if (cols < 1 || rows < 1) throw new Refusal('invalid', 'cols and rows must be positive');
    const cwd = resolve(body.cwd);
    const existing = terminals.snapshot(body.id);
    if (existing) ownApp(caller, existing.app);
    if (existing && existing.app !== body.app) {
      throw new Refusal('invalid', 'this terminal belongs to another app');
    }
    if (
      !existing &&
      !(await stat(cwd).then(
        (s) => s.isDirectory(),
        () => false,
      ))
    ) {
      throw new Refusal('invalid', `${cwd} is not a folder`);
    }
    const shell = await refusing('unavailable', shellPath);
    const holding = terminals.holderOf(body.id);
    if (holding !== null && holding !== holder(c))
      throw new Refusal('terminal.bound', 'This terminal is open in another window.');
    if (caller.scope === 'realm' && holding === null) {
      const refusal = await pageOpens(body.app, cwd, shell);
      if (refusal) throw new Refusal('refused', refusal);
    }
    const opened = terminals.open({
      id: body.id,
      app: body.app,
      cwd,
      cols,
      rows,
      surface: holder(c),
    });
    if (!opened.ok) throw new Refusal('terminal.bound', 'This terminal is open in another window.');
    // A new shell under an id takes none of the input a page left for the
    // shell that id named before.
    if (!existing) {
      held.delete(body.id);
      queues.delete(body.id);
    }
    return c.json(opened.snapshot);
  });

  app.get('/:id/stream', (c) => {
    const id = c.req.param('id');
    bound(c, id);
    const opening = terminals.snapshot(id)!;
    return streamSSE(c, async (stream) => {
      const queue: TerminalFrame[] = [{ type: 'snapshot', snapshot: opening }];
      let wake: (() => void) | null = null;
      let closed = false;
      const detach = terminals.attach(id, {
        frame: (frame) => {
          if (closed) return;
          if (queue.length >= QUEUE_MAX) {
            // The bound: the oldest output goes, the snapshot and an exit never do.
            const at = queue.findIndex((f) => f.type === 'output');
            if (at >= 0) queue.splice(at, 1);
          }
          queue.push(frame);
          wake?.();
        },
        // A terminal closed under the stream ends it; the client reads the
        // end as the shell gone.
        closed: () => {
          closed = true;
          wake?.();
        },
      });
      const ping = setInterval(() => void stream.write(': ping\n\n'), 15_000);
      const stop = () => {
        closed = true;
        clearInterval(ping);
        detach?.();
        wake?.();
      };
      stream.onAbort(stop);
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
      stop();
    });
  });

  app.post('/:id/write', async (c) => {
    const id = c.req.param('id');
    bound(c, id);
    const body = (await c.req.json().catch(() => ({}))) as { data?: unknown };
    if (typeof body.data !== 'string') throw new Refusal('invalid', 'data is required');
    if (Buffer.byteLength(body.data, 'utf8') > TERMINAL_WRITE_BYTES) {
      throw new Refusal('invalid', 'one write carries at most 64 KiB');
    }
    const caller = c.get('caller');
    if (caller.scope !== 'realm') {
      if (terminals.write(id, body.data) === 'exited')
        throw new Refusal('refused', 'the shell has ended');
      return c.json({ ok: true });
    }
    const appId = caller.realm.app;
    const cwd = terminals.snapshot(id)!.cwd;
    const data = body.data;
    const turn = (queues.get(id) ?? Promise.resolve()).then(async () => {
      let rest = (held.get(id) ?? '') + data;
      for (let end = rest.search(/[\r\n]/); end >= 0; end = rest.search(/[\r\n]/)) {
        const cut = rest[end] === '\r' && rest[end + 1] === '\n' ? end + 2 : end + 1;
        const typed = rest.slice(0, cut);
        rest = rest.slice(cut);
        const line = typed.replace(/[\r\n]+$/, '');
        const refusal = line.trim() ? await pageTypes(appId, cwd, line) : null;
        if (line.trim()) {
          await authority.append(caller.principal, {
            type: 'terminal.line',
            app: appId,
            terminal: id,
            line,
            allowed: refusal === null,
          });
        }
        if (refusal) {
          held.set(id, '');
          return refusal;
        }
        if (terminals.write(id, typed) === 'exited') return 'the shell has ended';
      }
      held.set(id, rest);
      return null;
    });
    queues.set(
      id,
      turn.catch(() => {}),
    );
    const refusal = await turn;
    if (refusal) throw new Refusal('refused', refusal);
    return c.json({ ok: true });
  });

  app.post('/:id/resize', async (c) => {
    const id = c.req.param('id');
    bound(c, id);
    const body = (await c.req.json().catch(() => ({}))) as { cols?: unknown; rows?: unknown };
    if (!Number.isInteger(body.cols) || !Number.isInteger(body.rows)) {
      throw new Refusal('invalid', 'cols and rows are required');
    }
    const cols = body.cols as number;
    const rows = body.rows as number;
    if (cols < 1 || rows < 1) throw new Refusal('invalid', 'cols and rows must be positive');
    if (terminals.resize(id, cols, rows) === 'exited')
      throw new Refusal('refused', 'the shell has ended');
    return c.json({ ok: true });
  });

  app.delete('/:id', (c) => {
    const id = c.req.param('id');
    bound(c, id);
    terminals.close(id);
    held.delete(id);
    queues.delete(id);
    return c.json({ closed: true });
  });

  return app;
}
