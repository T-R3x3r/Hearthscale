/**
 * The terminal routes: the person's own shell, outside every sandbox,
 * held by the attachment that opened it and bound to it on every route.
 * The folder must be inside the root set and carry a `terminal` grant for
 * the window's app; a missing grant raises the card that mints it. The
 * stream is a byte stream of its own with a keepalive and a bound queue,
 * because one `dir /s` would overflow the event bus for every surface.
 */
import { resolve } from 'node:path';
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import type { AskOption, PrincipalRef, TerminalFrame } from '@hearthscale/contract';
import type { GrantStore } from '../authority/grants.ts';
import { Refusal, ownApp, scoped, type Variables } from '../authority/principals.ts';
import type { Asks } from '../consent/asks.ts';
import { Reach } from '../consent/reach.ts';
import { shellPath, type Terminals } from '../env/terminals.ts';

/** The most one write may carry. */
const TERMINAL_WRITE_BYTES = 64 * 1024;
/** Frames a stream may queue before the oldest output is dropped. */
const QUEUE_MAX = 2000;

export interface TerminalRoutesOptions {
  terminals: Terminals;
  reach: Reach;
  grants: GrantStore;
  asks: Asks;
}

export function terminalRoutes(options: TerminalRoutesOptions): Hono<{ Variables: Variables }> {
  const { terminals, reach, grants, asks } = options;
  const app = new Hono<{ Variables: Variables }>();
  app.use('*', scoped('surface', 'realm'));

  /** The cards open per folder, so one click raises one card. */
  const asking = new Set<string>();

  const holder = (c: { get(key: 'caller'): Variables['caller'] }): string =>
    c.get('caller').attachment!.id;

  const bound = (c: { get(key: 'caller'): Variables['caller'] }, id: string): void => {
    const snapshot = terminals.snapshot(id);
    if (!snapshot) throw new Refusal('not-found', 'no such terminal');
    if (terminals.holderOf(id) !== holder(c)) {
      throw new Refusal('terminal.bound', 'This terminal is open in another window.');
    }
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
    ownApp(c.get('caller'), body.app);
    if (typeof body.cwd !== 'string' || !body.cwd) throw new Refusal('invalid', 'cwd is required');
    if (!Number.isInteger(body.cols) || !Number.isInteger(body.rows)) {
      throw new Refusal('invalid', 'cols and rows are required');
    }
    const cols = body.cols as number;
    const rows = body.rows as number;
    if (cols < 1 || rows < 1) throw new Refusal('invalid', 'cols and rows must be positive');
    const cwd = resolve(body.cwd);
    const principal: PrincipalRef = { kind: 'app', id: body.app };
    let shell: string;
    try {
      shell = shellPath();
    } catch (e) {
      throw new Refusal('unavailable', e instanceof Error ? e.message : String(e));
    }
    const verdict = reach.check(cwd, body.app, 'folder');
    if (verdict !== 'ok') throw new Refusal('refused', Reach.words(verdict));
    if (!grants.covers(principal, 'terminal', cwd)) {
      if (!asking.has(cwd)) {
        asking.add(cwd);
        const options: AskOption[] = [
          {
            id: 'yes',
            label: `Allow a shell in ${cwd}`,
            grant: { principal, right: 'terminal', subject: cwd, scope: 'always' },
          },
        ];
        void asks
          .askOutside({
            kind: 'terminal',
            principal,
            chain: [principal],
            facts: { path: cwd, command: shell },
            options,
          })
          .finally(() => asking.delete(cwd));
      }
      throw new Refusal('refused', 'Approve the card to run a shell in this folder.');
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
      const detach = terminals.attach(id, (frame) => {
        if (closed) return;
        if (queue.length >= QUEUE_MAX) {
          // The bound: the oldest output goes, the snapshot and an exit never do.
          const at = queue.findIndex((f) => f.type === 'output');
          if (at >= 0) queue.splice(at, 1);
        }
        queue.push(frame);
        wake?.();
      });
      const ping = setInterval(() => void stream.write(': ping\n\n'), 15_000);
      stream.onAbort(() => {
        closed = true;
        clearInterval(ping);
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

  app.post('/:id/write', async (c) => {
    const id = c.req.param('id');
    bound(c, id);
    const body = (await c.req.json().catch(() => ({}))) as { data?: unknown };
    if (typeof body.data !== 'string') throw new Refusal('invalid', 'data is required');
    if (Buffer.byteLength(body.data, 'utf8') > TERMINAL_WRITE_BYTES) {
      throw new Refusal('invalid', 'one write carries at most 64 KiB');
    }
    if (terminals.write(id, body.data) === 'exited')
      throw new Refusal('refused', 'the shell has ended');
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
    return c.json({ closed: true });
  });

  return app;
}
