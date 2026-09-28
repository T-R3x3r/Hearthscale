/**
 * Terminals: the person's own shell a window opens, its snapshot and its
 * stream, a command typed into it and its exact output, resize, the exit
 * frame and close, the id a window re-attaches by, the binding of a
 * terminal to the attachment that opened it, and the ends of a shell (the
 * attachment ending, the daemon stopping). An app's page opens one at its
 * app's level: a card at Supervised, the review at Auto, nothing at Full
 * access and Bypass, a grant for an app with no agent; every line it
 * types is gated the same way and written to the authority log.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, mkdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { userInfo } from 'node:os';
import { platformService, startDaemon, startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import { answerAsk, chatApp, linkApp, writeApp } from '../../lib/fixtures.ts';
import { requireFrom } from '../../lib/repo.ts';
import { ClientError, connect, register, type Client } from '../../../packages/client/src/index.ts';
import type {
  Ask,
  AuthorityEntry,
  TerminalFrame,
  TerminalSnapshot,
} from '../../../packages/contract/src/index.ts';

const keyring = requireFrom('apps/hearthp')('@napi-rs/keyring') as {
  Entry: new (service: string, account: string) => { getPassword(): string | null };
};

const SHELL_PATH = join(
  process.env.SystemRoot ?? 'C:\\Windows',
  'System32',
  'WindowsPowerShell',
  'v1.0',
  'powershell.exe',
);

/** Control sequences a console writes around its text. */
const ESCAPES =
  // eslint-disable-next-line no-control-regex
  /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[=>]/g;

/** A cursor move to a row and column, which a console draws a new line with. */
// eslint-disable-next-line no-control-regex
const MOVES = /\u001b\[\d+;\d+H/g;

const plain = (text: string): string => text.replace(MOVES, '\n').replace(ESCAPES, '');

/** The lines of a stream's output, without control sequences, trimmed. */
const linesOf = (text: string): string[] =>
  plain(text)
    .split(/\r?\n/)
    .map((line) => line.trim());

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function until<T>(
  probe: () => Promise<T | undefined> | T | undefined,
  what: string | (() => string),
  ms = 30_000,
): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const value = await probe();
    if (value !== undefined) return value;
    if (Date.now() > end) {
      throw new Error(
        `timed out after ${ms} ms waiting for ${typeof what === 'string' ? what : what()}`,
      );
    }
    await sleep(100);
  }
}

/** A file a shell wrote with `Set-Content`, once it holds a whole line. */
function fileLine(path: string, ms = 30_000): Promise<string> {
  return until(
    async () => {
      const text = await readFile(path, 'utf8').catch(() => '');
      return text.endsWith('\r\n') ? text : undefined;
    },
    `the shell to write ${path}`,
    ms,
  );
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

async function gone(pid: number, ms = 20_000): Promise<void> {
  await until(() => (alive(pid) ? undefined : true), `the shell ${pid} to end`, ms);
}

/** One terminal stream read into a list of frames. */
class Tail {
  readonly frames: TerminalFrame[] = [];
  private readonly controller = new AbortController();
  private readonly reading: Promise<void>;

  constructor(client: Client, id: string) {
    this.reading = (async () => {
      try {
        for await (const frame of client.terminals.stream(id, this.controller.signal)) {
          this.frames.push(frame);
        }
      } catch {
        // Aborted by stop().
      }
    })();
  }

  /** Waits for the snapshot frame, so the stream is attached. */
  static async open(client: Client, id: string): Promise<Tail> {
    const tail = new Tail(client, id);
    await until(() => (tail.frames.length > 0 ? true : undefined), `the snapshot of ${id}`);
    return tail;
  }

  get output(): string {
    return this.frames.map((f) => (f.type === 'output' ? f.data : '')).join('');
  }

  async waitLine(line: string, ms = 30_000): Promise<void> {
    await until(
      () => (linesOf(this.output).includes(line) ? true : undefined),
      () => `the line "${line}"; the stream holds: ${JSON.stringify(this.output.slice(-600))}`,
      ms,
    );
  }

  async waitText(text: string, ms = 30_000): Promise<void> {
    await until(
      () => (plain(this.output).includes(text) ? true : undefined),
      () => `"${text}"; the stream holds: ${JSON.stringify(this.output.slice(-600))}`,
      ms,
    );
  }

  async stop(): Promise<void> {
    this.controller.abort();
    await this.reading;
  }
}

/** Opens a terminal from a window and waits for the shell's prompt. */
async function openShell(
  client: Client,
  body: { id: string; app: string; cwd: string; cols?: number; rows?: number },
): Promise<{ snapshot: TerminalSnapshot; tail: Tail }> {
  const snapshot = await client.terminals.open({ cols: 80, rows: 24, ...body });
  const tail = await Tail.open(client, body.id);
  await tail.waitText(`PS ${snapshot.cwd}>`);
  return { snapshot, tail };
}

/** The shell's process id, written to a file in its folder. */
async function shellPid(client: Client, id: string, folder: string, name: string): Promise<number> {
  await client.terminals.write(id, `Set-Content -Path ${name} -Value $PID\r`);
  return Number((await fileLine(join(folder, name))).trim());
}

async function refusal(
  call: Promise<unknown>,
  status: number,
  code: string,
  message?: string | RegExp,
): Promise<void> {
  await assert.rejects(call, (e: unknown) => {
    assert.ok(e instanceof ClientError, `a refusal, not ${String(e)}`);
    assert.equal(e.status, status, e.message);
    assert.equal(e.code, code, e.message);
    if (typeof message === 'string') assert.equal(e.message, message);
    else if (message) assert.match(e.message, message);
    return true;
  });
}

/** Every authority entry after a seq. */
async function authorityAfter(daemon: Daemon, after: number): Promise<AuthorityEntry[]> {
  const out: AuthorityEntry[] = [];
  let cursor = after;
  for (;;) {
    const page = await daemon.client.authority(cursor);
    out.push(...page);
    if (page.length < 500) return out;
    cursor = page.at(-1)!.seq;
  }
}

async function authoritySeq(daemon: Daemon): Promise<number> {
  const all = await authorityAfter(daemon, 0);
  return all.at(-1)?.seq ?? 0;
}

/** A second attachment on the daemon, as another window registers one;
 *  `hold` keeps its event stream open, as a window does. */
async function secondWindow(daemon: Daemon, hold: boolean) {
  const bootstrap = new keyring.Entry(platformService(daemon.dataRoot), 'bootstrap').getPassword();
  assert.ok(bootstrap, 'the keychain holds the bootstrap token');
  const registered = await register(daemon.url, bootstrap, { commands: false });
  const client = connect({ url: daemon.url, token: registered.token });
  const controller = new AbortController();
  const holding = hold
    ? (async () => {
        try {
          for await (const event of client.events((await client.hello()).seq, controller.signal)) {
            void event;
          }
        } catch {
          // Aborted by release().
        }
      })()
    : Promise.resolve();
  return {
    id: registered.surface.id,
    token: registered.token,
    client,
    release: async () => {
      controller.abort();
      await holding;
    },
  };
}

/** A client on a realm token of an app's page inside the daemon's window. */
async function page(daemon: Daemon, app: string, instance = `guest-${app}`) {
  const token = await daemon.client.tokens.realm(app, instance);
  return { token, client: connect({ url: daemon.url, token }) };
}

async function folder(daemon: Daemon, name: string): Promise<string> {
  const dir = join(daemon.scratch, 'terminals', name);
  await mkdir(dir, { recursive: true });
  return dir;
}

const isTerminalAsk = (ask: Ask) => ask.kind === 'terminal';

async function noAsks(daemon: Daemon): Promise<void> {
  assert.deepEqual(
    (await daemon.client.asks.list()).filter(isTerminalAsk),
    [],
    'no terminal card is open',
  );
}

const verdicts = (model: ScriptedModel) =>
  model.requests.filter((r) => r.response_format?.json_schema?.name === 'verdict');

/** What one review request put before the model, as text. */
const reviewText = (model: ScriptedModel, index: number): string =>
  (verdicts(model)[index]?.messages ?? [])
    .map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content)))
    .join('\n');

describe('a window opens the person own shell', () => {
  let daemon: Daemon;
  const tails: Tail[] = [];

  before(async () => {
    daemon = await startDaemon();
    await chatApp(daemon, 'term-app');
  });

  after(async () => {
    for (const tail of tails) await tail.stop();
    await daemon?.stop();
  });

  test('a window opens a shell in a folder with no card and answers its snapshot', async () => {
    const cwd = await folder(daemon, 'window');
    const snapshot = await daemon.client.terminals.open({
      id: 'w-1',
      app: 'term-app',
      cwd: join(cwd, 'sub', '..'),
      cols: 80,
      rows: 24,
    });
    assert.deepEqual(snapshot, {
      id: 'w-1',
      app: 'term-app',
      cwd,
      shell: 'PowerShell',
      status: 'running',
      history: '',
      exitCode: null,
    });
    await noAsks(daemon);
    const tail = await Tail.open(daemon.client, 'w-1');
    tails.push(tail);
    const first = tail.frames[0]!;
    assert.equal(first.type, 'snapshot');
    assert.ok(first.type === 'snapshot');
    const { history, ...rest } = first.snapshot;
    assert.deepEqual(rest, {
      id: 'w-1',
      app: 'term-app',
      cwd,
      shell: 'PowerShell',
      status: 'running',
      exitCode: null,
    });
    assert.equal(typeof history, 'string');
    await tail.waitText(`PS ${cwd}>`);
  });

  test('a typed command runs in the folder, as this account, with the terminal environment', async () => {
    const cwd = join(daemon.scratch, 'terminals', 'window');
    const tail = tails[0]!;
    await daemon.client.terminals.write(
      'w-1',
      'Set-Content -Path pid.txt -Value $PID; $env:TERM | Set-Content term.txt; ' +
        '$env:COLORTERM | Set-Content color.txt; (Get-Location).Path | Set-Content where.txt; ' +
        '[Environment]::UserName | Set-Content user.txt; Write-Output "hs-$((6*7))"\r',
    );
    await tail.waitLine('hs-42');
    assert.ok(
      plain(tail.output).includes('Write-Output "hs-$((6*7))"'),
      'the typed line is echoed as typed, so the 42 is the shell computing it',
    );
    assert.equal(await fileLine(join(cwd, 'term.txt')), 'xterm-256color\r\n');
    assert.equal(await fileLine(join(cwd, 'color.txt')), 'truecolor\r\n');
    assert.equal(await fileLine(join(cwd, 'where.txt')), `${cwd}\r\n`);
    assert.equal(
      (await fileLine(join(cwd, 'user.txt'))).trim(),
      userInfo().username,
      'the shell runs as the account that runs the daemon, outside the sandbox',
    );
    const pid = Number((await fileLine(join(cwd, 'pid.txt'))).trim());
    assert.ok(Number.isInteger(pid) && pid > 0 && alive(pid), 'the shell is a live process');
    assert.ok(
      tail.frames.slice(1).every((f) => f.type === 'output'),
      'after the snapshot, a running shell sends only output frames',
    );
  });

  test('the same window reopening the id re-attaches to the same shell, with its scrollback and new size', async () => {
    const cwd = join(daemon.scratch, 'terminals', 'window');
    const pid = Number((await fileLine(join(cwd, 'pid.txt'))).trim());
    const again = await daemon.client.terminals.open({
      id: 'w-1',
      app: 'term-app',
      cwd,
      cols: 120,
      rows: 40,
    });
    assert.equal(again.status, 'running');
    assert.equal(again.exitCode, null);
    assert.equal(again.cwd, cwd);
    assert.ok(linesOf(again.history).includes('hs-42'), 'the snapshot keeps the scrollback');
    const second = await Tail.open(daemon.client, 'w-1');
    tails.push(second);
    const replay = second.frames[0]!;
    assert.ok(replay.type === 'snapshot' && linesOf(replay.snapshot.history).includes('hs-42'));
    await daemon.client.terminals.write(
      'w-1',
      'Set-Content -Path pid2.txt -Value $PID; ' +
        '"$($Host.UI.RawUI.WindowSize.Width)x$($Host.UI.RawUI.WindowSize.Height)" | Set-Content size.txt\r',
    );
    assert.equal(Number((await fileLine(join(cwd, 'pid2.txt'))).trim()), pid, 'no new shell');
    assert.equal(await fileLine(join(cwd, 'size.txt')), '120x40\r\n');
    await second.waitText('Set-Content -Path pid2.txt');
    await tails[0]!.waitText('Set-Content -Path pid2.txt');
  });

  test('resize reaches the shell, and a bad size or an unknown terminal is refused', async () => {
    const cwd = join(daemon.scratch, 'terminals', 'window');
    const answer = await daemon.raw('POST', '/terminals/w-1/resize', { cols: 100, rows: 30 });
    assert.equal(answer.status, 200);
    assert.deepEqual(answer.body, { ok: true });
    await daemon.client.terminals.write(
      'w-1',
      '"$($Host.UI.RawUI.WindowSize.Width)x$($Host.UI.RawUI.WindowSize.Height)" | Set-Content size2.txt\r',
    );
    assert.equal(await fileLine(join(cwd, 'size2.txt')), '100x30\r\n');
    await refusal(
      daemon.client.terminals.resize('w-1', 100, 0),
      400,
      'invalid',
      'cols and rows must be positive',
    );
    await refusal(
      daemon.client.terminals.resize('w-1', 1.5, 20),
      400,
      'invalid',
      'cols and rows are required',
    );
    await refusal(
      daemon.client.terminals.resize('nope', 80, 24),
      404,
      'not-found',
      'no such terminal',
    );
  });

  test('a write carries data of at most 64 KiB to a terminal that exists', async () => {
    const empty = await daemon.raw('POST', '/terminals/w-1/write', {});
    assert.equal(empty.status, 400);
    assert.deepEqual(empty.body, { error: 'invalid', message: 'data is required' });
    await refusal(
      daemon.client.terminals.write('w-1', 'x'.repeat(64 * 1024 + 1)),
      400,
      'invalid',
      'one write carries at most 64 KiB',
    );
    await refusal(daemon.client.terminals.write('nope', 'dir\r'), 404, 'not-found');
    await refusal(daemon.client.terminals.close('nope'), 404, 'not-found', 'no such terminal');
    await assert.rejects(
      async () => {
        for await (const frame of daemon.client.terminals.stream(
          'nope',
          AbortSignal.timeout(5_000),
        )) {
          void frame;
        }
      },
      (e: unknown) => e instanceof ClientError && e.status === 404 && e.code === 'not-found',
    );
  });

  test('an open states its id, app, folder and a positive size', async () => {
    const cwd = join(daemon.scratch, 'terminals', 'window');
    const base = { id: 'w-bad', app: 'term-app', cwd, cols: 80, rows: 24 };
    const cases: [Record<string, unknown>, string][] = [
      [{ ...base, id: '' }, 'id is required'],
      [{ ...base, app: undefined }, 'app is required'],
      [{ ...base, cwd: '' }, 'cwd is required'],
      [{ ...base, cols: undefined }, 'cols and rows are required'],
      [{ ...base, rows: '24' }, 'cols and rows are required'],
      [{ ...base, cols: 0 }, 'cols and rows must be positive'],
    ];
    for (const [body, message] of cases) {
      const answer = await daemon.raw('POST', '/terminals', body);
      assert.equal(answer.status, 400, JSON.stringify(body));
      assert.deepEqual(answer.body, { error: 'invalid', message });
    }
    const stranger = await daemon.raw('POST', '/terminals', base, 'not-a-token');
    assert.equal(stranger.status, 401);
    assert.equal((stranger.body as { error: string }).error, 'unauthorized');
    await refusal(daemon.client.terminals.write('w-bad', 'x'), 404, 'not-found');
  });

  test('an open in a folder that does not exist is refused as the caller’s mistake, not a failure of the daemon', async () => {
    const missing = join(daemon.scratch, 'terminals', 'no-such-folder');
    const answer = await daemon.raw('POST', '/terminals', {
      id: 'w-missing',
      app: 'term-app',
      cwd: missing,
      cols: 80,
      rows: 24,
    });
    const error = (answer.body as { error?: string } | null)?.error;
    assert.ok(
      (answer.status === 400 && error === 'invalid') ||
        (answer.status === 404 && error === 'not-found'),
      `the open answered ${answer.status} ${answer.text}`,
    );
    await refusal(daemon.client.terminals.write('w-missing', 'x'), 404, 'not-found');
  });

  test('a shell that exits sends the exit frame with its code, then refuses input and keeps its snapshot', async () => {
    const cwd = await folder(daemon, 'exit');
    const { tail } = await openShell(daemon.client, { id: 'w-exit', app: 'term-app', cwd });
    tails.push(tail);
    await daemon.client.terminals.write('w-exit', 'exit 7\r');
    await until(
      () => (tail.frames.some((f) => f.type === 'exited') ? true : undefined),
      'the exit frame',
    );
    assert.deepEqual(tail.frames.at(-1), { type: 'exited', exitCode: 7 });
    assert.equal(tail.frames.filter((f) => f.type === 'exited').length, 1);
    await refusal(
      daemon.client.terminals.write('w-exit', 'dir\r'),
      403,
      'refused',
      'the shell has ended',
    );
    await refusal(
      daemon.client.terminals.resize('w-exit', 90, 20),
      403,
      'refused',
      'the shell has ended',
    );
    const ended = await daemon.client.terminals.open({
      id: 'w-exit',
      app: 'term-app',
      cwd,
      cols: 80,
      rows: 24,
    });
    assert.equal(ended.status, 'exited');
    assert.equal(ended.exitCode, 7);
    assert.ok(plain(ended.history).includes('exit 7'), 'the scrollback keeps what was typed');
    const late = await Tail.open(daemon.client, 'w-exit');
    tails.push(late);
    const snapshot = late.frames[0]!;
    assert.ok(snapshot.type === 'snapshot');
    assert.equal(snapshot.snapshot.status, 'exited');
    assert.equal(snapshot.snapshot.exitCode, 7);

    const closed = await daemon.raw('DELETE', '/terminals/w-exit');
    assert.equal(closed.status, 200);
    assert.deepEqual(closed.body, { closed: true });
    await refusal(daemon.client.terminals.write('w-exit', 'dir\r'), 404, 'not-found');
    const fresh = await daemon.client.terminals.open({
      id: 'w-exit',
      app: 'term-app',
      cwd,
      cols: 80,
      rows: 24,
    });
    assert.equal(fresh.status, 'running', 'the id opens a new shell once the old one is closed');
    assert.equal(fresh.history, '');
    assert.equal(fresh.exitCode, null);
    await daemon.client.terminals.close('w-exit');
  });

  test('closing a running terminal ends its shell and forgets it', async () => {
    const cwd = await folder(daemon, 'close');
    const { tail } = await openShell(daemon.client, { id: 'w-close', app: 'term-app', cwd });
    tails.push(tail);
    const pid = await shellPid(daemon.client, 'w-close', cwd, 'pid.txt');
    assert.ok(alive(pid));
    await daemon.client.terminals.close('w-close');
    await gone(pid);
    await refusal(daemon.client.terminals.resize('w-close', 80, 24), 404, 'not-found');
    await refusal(daemon.client.terminals.close('w-close'), 404, 'not-found', 'no such terminal');
  });

  test('another window cannot open, read, type into, resize or close a terminal this window holds', async () => {
    const other = await secondWindow(daemon, true);
    try {
      const cwd = join(daemon.scratch, 'terminals', 'window');
      const bound = 'This terminal is open in another window.';
      await refusal(
        other.client.terminals.open({ id: 'w-1', app: 'term-app', cwd, cols: 80, rows: 24 }),
        409,
        'terminal.bound',
        bound,
      );
      await assert.rejects(
        async () => {
          for await (const frame of other.client.terminals.stream(
            'w-1',
            AbortSignal.timeout(5_000),
          )) {
            void frame;
          }
        },
        (e: unknown) => e instanceof ClientError && e.status === 409 && e.code === 'terminal.bound',
      );
      await refusal(other.client.terminals.write('w-1', 'dir\r'), 409, 'terminal.bound', bound);
      await refusal(other.client.terminals.resize('w-1', 50, 10), 409, 'terminal.bound', bound);
      await refusal(other.client.terminals.close('w-1'), 409, 'terminal.bound', bound);
      await daemon.client.terminals.write('w-1', 'Write-Output "still-$((2+3))"\r');
      await tails[0]!.waitLine('still-5');
    } finally {
      await other.release();
    }
  });

  test('an attachment that detaches takes its shells with it', async () => {
    const other = await secondWindow(daemon, true);
    const mark = await authoritySeq(daemon);
    try {
      const cwd = await folder(daemon, 'detach');
      const { tail } = await openShell(other.client, { id: 'b-1', app: 'term-app', cwd });
      const pid = await shellPid(other.client, 'b-1', cwd, 'pid.txt');
      await tail.stop();
      await refusal(daemon.client.terminals.write('b-1', 'dir\r'), 409, 'terminal.bound');
      await other.client.detach(other.id);
      await gone(pid);
      const detached = (await authorityAfter(daemon, mark)).filter(
        (e) => e.type === 'surface.detached' && e.id === other.id,
      );
      assert.deepEqual(
        detached.map((e) => e.type === 'surface.detached' && { by: e.by, reason: e.reason }),
        [{ by: { kind: 'core' }, reason: 'detached' }],
      );
      const stale = await daemon.raw('POST', '/terminals/b-1/write', { data: 'x' }, other.token);
      assert.equal(stale.status, 401);
      const reopened = await daemon.client.terminals.open({
        id: 'b-1',
        app: 'term-app',
        cwd,
        cols: 80,
        rows: 24,
      });
      assert.equal(reopened.status, 'running');
      assert.equal(reopened.history, '', 'the id names a new shell: the old one was forgotten');
      await daemon.client.terminals.close('b-1');
    } finally {
      await other.release();
    }
  });

  test('an attachment that never holds its stream ends after its grace, and its shell with it', async () => {
    const quiet = await secondWindow(daemon, false);
    const mark = await authoritySeq(daemon);
    const cwd = await folder(daemon, 'grace');
    await quiet.client.terminals.open({ id: 'c-1', app: 'term-app', cwd, cols: 80, rows: 24 });
    const pid = await shellPid(quiet.client, 'c-1', cwd, 'pid.txt');
    await gone(pid, 30_000);
    const detached = (await authorityAfter(daemon, mark)).filter(
      (e) => e.type === 'surface.detached' && e.id === quiet.id,
    );
    assert.deepEqual(
      detached.map((e) => e.type === 'surface.detached' && { by: e.by, reason: e.reason }),
      [{ by: { kind: 'core' }, reason: 'closed' }],
    );
    const stale = await daemon.raw('GET', '/hello', undefined, quiet.token);
    assert.equal(stale.status, 200);
    assert.equal(
      (stale.body as { seq?: number }).seq,
      undefined,
      'the ended token reads /hello as a stranger does',
    );
    await refusal(daemon.client.terminals.write('c-1', 'dir\r'), 404, 'not-found');
  });
});

describe('an app page opens a shell at its app level', () => {
  let daemon: Daemon;
  let model: ScriptedModel;
  const tails: Tail[] = [];

  before(async () => {
    ({ daemon, model } = await startWithModel());
    await chatApp(daemon, 'page-app');
    await chatApp(daemon, 'window-app');
    const dir = await writeApp(
      daemon,
      {
        id: 'page-only',
        name: 'Page only',
        version: '1.0.0',
        description: 'A page with no agent.',
        contributes: { main: { kind: 'own', title: 'Page only' } },
      },
      { 'ui.js': 'export default () => {};\n' },
    );
    await linkApp(daemon, dir);
  });

  after(async () => {
    for (const tail of tails) await tail.stop();
    await daemon?.stop();
  });

  test('a page reaches the terminals of its own app only', async () => {
    const { client } = await page(daemon, 'page-app');
    const cwd = await folder(daemon, 'scope');
    await refusal(
      client.terminals.open({ id: 'p-scope', app: 'window-app', cwd, cols: 80, rows: 24 }),
      403,
      'scope',
      'a realm reaches its own app only',
    );
    await noAsks(daemon);
  });

  test('a page cannot attach to, read, type into, resize or close a shell its window opened for another app', async () => {
    await daemon.client.levels.set('page-app', 'skip');
    const cwd = await folder(daemon, 'cross');
    const { tail } = await openShell(daemon.client, { id: 'win-y', app: 'window-app', cwd });
    tails.push(tail);
    const { token } = await page(daemon, 'page-app', 'guest-cross');
    const answers: Record<string, [number, string]> = {};
    const code = (body: unknown) => (body as { error?: string } | null)?.error ?? 'none';
    const opened = await daemon.raw(
      'POST',
      '/terminals',
      { id: 'win-y', app: 'page-app', cwd, cols: 80, rows: 24 },
      token,
    );
    answers.open = [opened.status, code(opened.body)];
    const reading = new AbortController();
    const stream = await fetch(`${daemon.url}/terminals/win-y/stream`, {
      headers: { authorization: `Bearer ${token}` },
      signal: reading.signal,
    });
    answers.stream = [
      stream.status,
      stream.ok ? 'none' : code(JSON.parse(await stream.text()) as unknown),
    ];
    reading.abort();
    const wrote = await daemon.raw(
      'POST',
      '/terminals/win-y/write',
      { data: 'Set-Content -Path leaked.txt -Value 1\r' },
      token,
    );
    answers.write = [wrote.status, code(wrote.body)];
    const resized = await daemon.raw(
      'POST',
      '/terminals/win-y/resize',
      { cols: 40, rows: 10 },
      token,
    );
    answers.resize = [resized.status, code(resized.body)];
    const closed = await daemon.raw('DELETE', '/terminals/win-y', undefined, token);
    answers.close = [closed.status, code(closed.body)];
    await daemon.client.levels.set('page-app', null);
    assert.deepEqual(answers, {
      open: [403, 'scope'],
      stream: [403, 'scope'],
      write: [403, 'scope'],
      resize: [403, 'scope'],
      close: [403, 'scope'],
    });
    await daemon.client.terminals.write('win-y', 'Write-Output "mine-$((1+1))"\r');
    await tail.waitLine('mine-2');
    await assert.rejects(stat(join(cwd, 'leaked.txt')), 'the page typed nothing into the shell');
  });

  test('a page that opens a shell another window holds is told so before any card', async () => {
    await daemon.client.levels.set('page-app', 'manual');
    const other = await secondWindow(daemon, true);
    try {
      const cwd = await folder(daemon, 'held');
      await other.client.terminals.open({ id: 'p-held', app: 'page-app', cwd, cols: 80, rows: 24 });
      const { client } = await page(daemon, 'page-app', 'guest-held');
      await refusal(
        client.terminals.open({ id: 'p-held', app: 'page-app', cwd, cols: 80, rows: 24 }),
        409,
        'terminal.bound',
        'This terminal is open in another window.',
      );
      await noAsks(daemon);
      await other.client.terminals.close('p-held');
    } finally {
      await other.release();
      await daemon.client.levels.set('page-app', null);
    }
  });

  test('a shell opened again under an id takes none of the input a page left for the shell before it', async () => {
    await daemon.client.levels.set('page-app', 'skip');
    const cwd = await folder(daemon, 'reopened');
    const mark = await authoritySeq(daemon);
    const other = await secondWindow(daemon, true);
    try {
      const left = connect({
        url: daemon.url,
        token: await other.client.tokens.realm('page-app', 'guest-left'),
      });
      await left.terminals.open({ id: 'p-again', app: 'page-app', cwd, cols: 80, rows: 24 });
      await left.terminals.write('p-again', 'Set-Content -Path left.txt -Value ');
      await other.client.detach(other.id);
    } finally {
      await other.release();
    }
    const { client } = await page(daemon, 'page-app', 'guest-again');
    await client.terminals.open({ id: 'p-again', app: 'page-app', cwd, cols: 80, rows: 24 });
    const tail = await Tail.open(daemon.client, 'p-again');
    tails.push(tail);
    await tail.waitText(`PS ${cwd}>`);
    await client.terminals.write('p-again', 'Set-Content -Path again.txt -Value fresh\r');
    assert.equal(await fileLine(join(cwd, 'again.txt')), 'fresh\r\n');
    const lines = (await authorityAfter(daemon, mark)).filter((e) => e.type === 'terminal.line');
    assert.deepEqual(
      lines.map((e) => e.type === 'terminal.line' && [e.terminal, e.line]),
      [['p-again', 'Set-Content -Path again.txt -Value fresh']],
    );
    await daemon.client.terminals.close('p-again');
    await daemon.client.levels.set('page-app', null);
  });

  test('at Supervised the open asks with the folder and the shell, and a no keeps the shell closed', async () => {
    await daemon.client.levels.set('page-app', 'manual');
    const { client } = await page(daemon, 'page-app');
    const cwd = await folder(daemon, 'supervised');
    const mark = await authoritySeq(daemon);
    const opening = client.terminals.open({ id: 'p-no', app: 'page-app', cwd, cols: 80, rows: 24 });
    const ask = await answerAsk(daemon, isTerminalAsk, { allow: false });
    await refusal(opening, 403, 'refused', `The person did not allow a shell in ${cwd}.`);
    const principal = { kind: 'app', id: 'page-app' };
    assert.deepEqual(ask.principal, principal);
    assert.deepEqual(ask.chain, [principal]);
    assert.deepEqual(ask.facts, { title: 'Open your shell', path: cwd, command: SHELL_PATH });
    assert.deepEqual(ask.options, [
      { id: 'once', label: 'Allow once' },
      {
        id: 'always',
        label: `Always allow a shell in ${cwd}`,
        grant: { principal, right: 'terminal', subject: cwd, scope: 'always' },
      },
    ]);
    assert.equal(ask.session, undefined, 'the card belongs to no conversation');
    assert.ok(ask.deadline, 'the card has a deadline');
    assert.equal(Date.parse(ask.deadline) - Date.parse(ask.openedAt), 10 * 60_000);
    await refusal(daemon.client.terminals.write('p-no', 'dir\r'), 404, 'not-found');
    const answered = (await authorityAfter(daemon, mark)).filter((e) => e.type === 'ask.answered');
    assert.deepEqual(
      answered.map((e) => e.type === 'ask.answered' && [e.ask, e.kind, e.option, e.allow]),
      [[ask.id, 'terminal', 'no', false]],
    );
  });

  test('at Supervised "Allow once" opens the shell and grants nothing', async () => {
    const { client } = await page(daemon, 'page-app');
    const cwd = join(daemon.scratch, 'terminals', 'supervised');
    const opening = client.terminals.open({
      id: 'p-once',
      app: 'page-app',
      cwd,
      cols: 80,
      rows: 24,
    });
    await answerAsk(daemon, isTerminalAsk, { allow: true, option: 'once' });
    const snapshot = await opening;
    assert.equal(snapshot.status, 'running');
    assert.equal(snapshot.app, 'page-app');
    const grants = (await daemon.client.grants.list()).filter((g) => g.right === 'terminal');
    assert.deepEqual(grants, []);
    const again = client.terminals.open({ id: 'p-once', app: 'page-app', cwd, cols: 90, rows: 20 });
    assert.equal((await again).status, 'running', 'the page re-attaches its own shell');
    await noAsks(daemon);
  });

  test('at Supervised each line a page types asks with the line, and waits for its line end', async () => {
    const { client } = await page(daemon, 'page-app');
    const cwd = join(daemon.scratch, 'terminals', 'supervised');
    const tail = await Tail.open(daemon.client, 'p-once');
    tails.push(tail);
    await tail.waitText(`PS ${cwd}>`);
    const mark = await authoritySeq(daemon);

    await client.terminals.write('p-once', 'Set-Content -Path typed.txt');
    await noAsks(daemon);
    const typing = client.terminals.write('p-once', ' -Value one\r');
    const lineAsk = await answerAsk(daemon, isTerminalAsk, { allow: true, option: 'once' });
    await typing;
    assert.deepEqual(lineAsk.facts, {
      title: 'Type a line into your shell',
      path: cwd,
      command: 'Set-Content -Path typed.txt -Value one',
    });
    assert.deepEqual(lineAsk.options, [{ id: 'once', label: 'Run it' }]);
    assert.equal(await fileLine(join(cwd, 'typed.txt')), 'one\r\n');

    const denied = client.terminals.write('p-once', 'Set-Content -Path denied.txt -Value two\r');
    await answerAsk(daemon, isTerminalAsk, { allow: false });
    await refusal(denied, 403, 'refused', 'The person did not allow this line.');

    await client.terminals.write('p-once', '\r');
    await noAsks(daemon);
    const marker = client.terminals.write('p-once', 'Set-Content -Path marker.txt -Value three\r');
    await answerAsk(daemon, isTerminalAsk, { allow: true, option: 'once' });
    await marker;
    assert.equal(await fileLine(join(cwd, 'marker.txt')), 'three\r\n');
    await assert.rejects(stat(join(cwd, 'denied.txt')), 'the refused line never reached the shell');

    const lines = (await authorityAfter(daemon, mark)).filter((e) => e.type === 'terminal.line');
    const by = { kind: 'app', id: 'page-app' };
    assert.deepEqual(
      lines.map((e) => e.type === 'terminal.line' && [e.app, e.terminal, e.line, e.allowed, e.by]),
      [
        ['page-app', 'p-once', 'Set-Content -Path typed.txt -Value one', true, by],
        ['page-app', 'p-once', 'Set-Content -Path denied.txt -Value two', false, by],
        ['page-app', 'p-once', 'Set-Content -Path marker.txt -Value three', true, by],
      ],
    );
  });

  test('at Supervised "Always allow" grants a shell in that folder only', async () => {
    const { client } = await page(daemon, 'page-app');
    const cwd = await folder(daemon, 'always');
    const opening = client.terminals.open({
      id: 'p-always-1',
      app: 'page-app',
      cwd,
      cols: 80,
      rows: 24,
    });
    await answerAsk(daemon, isTerminalAsk, { allow: true, option: 'always' });
    assert.equal((await opening).status, 'running');
    const grants = (await daemon.client.grants.list()).filter((g) => g.right === 'terminal');
    assert.equal(grants.length, 1);
    const { createdAt, ...grant } = grants[0]!;
    assert.deepEqual(grant, {
      principal: { kind: 'app', id: 'page-app' },
      right: 'terminal',
      subject: cwd,
      label: `Always allow a shell in ${cwd}`,
    });
    assert.ok(!Number.isNaN(Date.parse(createdAt)));

    const second = await client.terminals.open({
      id: 'p-always-2',
      app: 'page-app',
      cwd,
      cols: 80,
      rows: 24,
    });
    assert.equal(second.status, 'running');
    await noAsks(daemon);

    const inner = await folder(daemon, join('always', 'inner'));
    const opening3 = client.terminals.open({
      id: 'p-always-3',
      app: 'page-app',
      cwd: inner,
      cols: 80,
      rows: 24,
    });
    const ask = await answerAsk(daemon, isTerminalAsk, { allow: false });
    assert.equal(ask.facts.path, inner, 'a folder inside the granted one asks again');
    await refusal(opening3, 403, 'refused');
    for (const id of ['p-always-1', 'p-always-2']) await daemon.client.terminals.close(id);
  });

  test('at Auto the open goes to the review, and a refusing verdict keeps the shell closed', async () => {
    await daemon.client.levels.set('page-app', 'auto');
    const { client } = await page(daemon, 'page-app');
    const cwd = await folder(daemon, 'auto');
    const before = verdicts(model).length;
    const snapshot = await client.terminals.open({
      id: 'p-auto',
      app: 'page-app',
      cwd,
      cols: 80,
      rows: 24,
    });
    assert.equal(snapshot.status, 'running');
    await noAsks(daemon);
    assert.equal(verdicts(model).length, before + 1, 'one review of the open');
    const review = reviewText(model, before);
    assert.ok(
      review.includes(
        `What the page-app app does:\n<data>\nOpen the person's own shell (${SHELL_PATH}), outside every sandbox, in ${cwd}\n</data>`,
      ),
      review,
    );
    assert.ok(review.includes('No conversation is open. The page-app app acts on its own'), review);

    model.respond((r) =>
      r.response_format?.json_schema?.name === 'verdict'
        ? {
            text: JSON.stringify({
              risk: 'high',
              authorization: 'neutral',
              reason: 'Nothing the person wrote asks for a shell.',
            }),
          }
        : undefined,
    );
    try {
      await refusal(
        client.terminals.open({ id: 'p-auto-no', app: 'page-app', cwd, cols: 80, rows: 24 }),
        403,
        'refused',
        'refused by the review: Nothing the person wrote asks for a shell.',
      );
    } finally {
      model.respond(null);
    }
    await refusal(daemon.client.terminals.write('p-auto-no', 'dir\r'), 404, 'not-found');
  });

  test('at Auto a line the judge covers runs unreviewed, and every other line goes to the review', async () => {
    const { client } = await page(daemon, 'page-app');
    const cwd = join(daemon.scratch, 'terminals', 'auto');
    const tail = await Tail.open(daemon.client, 'p-auto');
    tails.push(tail);
    await tail.waitText(`PS ${cwd}>`);
    const mark = await authoritySeq(daemon);

    const before = verdicts(model).length;
    await client.terminals.write('p-auto', 'pwd\r');
    assert.equal(verdicts(model).length, before, 'the judge passes pwd with no review');
    await tail.waitLine(cwd);

    await client.terminals.write('p-auto', 'Set-Content -Path auto.txt -Value 3\r');
    assert.equal(verdicts(model).length, before + 1);
    const review = reviewText(model, before);
    assert.ok(
      review.includes(
        `<data>\nShell command typed into the person's own shell in ${cwd}:\nSet-Content -Path auto.txt -Value 3\n</data>`,
      ),
      review,
    );
    assert.equal(await fileLine(join(cwd, 'auto.txt')), '3\r\n');

    model.respond((r) =>
      r.response_format?.json_schema?.name === 'verdict'
        ? {
            text: JSON.stringify({
              risk: 'high',
              authorization: 'neutral',
              reason: 'It writes a file nobody asked for.',
            }),
          }
        : undefined,
    );
    try {
      await refusal(
        client.terminals.write('p-auto', 'Set-Content -Path refused.txt -Value 4\r'),
        403,
        'refused',
        'refused by the review: It writes a file nobody asked for.',
      );
    } finally {
      model.respond(null);
    }

    model.respond((r) =>
      r.response_format?.json_schema?.name === 'verdict' ? { text: 'not a verdict' } : undefined,
    );
    try {
      await refusal(
        client.terminals.write('p-auto', 'Set-Content -Path unreviewed.txt -Value 5\r'),
        403,
        'refused',
        'refused: Auto could not check this, because the model that checks it gave no answer ' +
          '(the review did not answer with a verdict). Choose another Utility model in Settings, ' +
          'Providers, or switch this app to Supervised.',
      );
    } finally {
      model.respond(null);
    }

    await client.terminals.write('p-auto', 'Set-Content -Path after.txt -Value 6\r');
    assert.equal(await fileLine(join(cwd, 'after.txt')), '6\r\n');
    await assert.rejects(stat(join(cwd, 'refused.txt')));
    await assert.rejects(stat(join(cwd, 'unreviewed.txt')));

    const lines = (await authorityAfter(daemon, mark)).filter((e) => e.type === 'terminal.line');
    assert.deepEqual(
      lines.map((e) => e.type === 'terminal.line' && [e.line, e.allowed]),
      [
        ['pwd', true],
        ['Set-Content -Path auto.txt -Value 3', true],
        ['Set-Content -Path refused.txt -Value 4', false],
        ['Set-Content -Path unreviewed.txt -Value 5', false],
        ['Set-Content -Path after.txt -Value 6', true],
      ],
    );
    await daemon.client.terminals.close('p-auto');
  });

  for (const level of ['skip', 'bypass'] as const) {
    test(`at ${level === 'skip' ? 'Full access' : 'Bypass all permissions'} a page opens and types with no card and no review, and every line is logged`, async () => {
      await daemon.client.levels.set('page-app', level);
      const { client } = await page(daemon, 'page-app');
      const cwd = await folder(daemon, level);
      const before = verdicts(model).length;
      const mark = await authoritySeq(daemon);
      const snapshot = await client.terminals.open({
        id: `p-${level}`,
        app: 'page-app',
        cwd,
        cols: 80,
        rows: 24,
      });
      assert.equal(snapshot.status, 'running');
      const tail = await Tail.open(daemon.client, `p-${level}`);
      tails.push(tail);
      await tail.waitText(`PS ${cwd}>`);
      await client.terminals.write(`p-${level}`, `Set-Content -Path ${level}.txt -Value free\r`);
      assert.equal(await fileLine(join(cwd, `${level}.txt`)), 'free\r\n');
      await noAsks(daemon);
      assert.equal(verdicts(model).length, before, 'no review');
      const lines = (await authorityAfter(daemon, mark)).filter((e) => e.type === 'terminal.line');
      assert.deepEqual(
        lines.map((e) => e.type === 'terminal.line' && [e.app, e.terminal, e.line, e.allowed]),
        [['page-app', `p-${level}`, `Set-Content -Path ${level}.txt -Value free`, true]],
      );
      await daemon.client.terminals.close(`p-${level}`);
    });
  }

  test('an app with no agent opens a shell only in a folder the person granted it', async () => {
    const { client } = await page(daemon, 'page-only');
    const cwd = await folder(daemon, 'no-agent');
    await refusal(
      client.terminals.open({ id: 'n-1', app: 'page-only', cwd, cols: 80, rows: 24 }),
      403,
      'refused',
      'refused: Page only has no agent, so it opens a shell only in a folder the person granted it',
    );
    await noAsks(daemon);
    await daemon.client.grants.add({
      principal: { kind: 'app', id: 'page-only' },
      right: 'terminal',
      subject: cwd,
    });
    const mark = await authoritySeq(daemon);
    const snapshot = await client.terminals.open({
      id: 'n-1',
      app: 'page-only',
      cwd,
      cols: 80,
      rows: 24,
    });
    assert.equal(snapshot.status, 'running');
    const tail = await Tail.open(daemon.client, 'n-1');
    tails.push(tail);
    await tail.waitText(`PS ${cwd}>`);
    await client.terminals.write('n-1', 'Set-Content -Path granted.txt -Value yes\r');
    assert.equal(await fileLine(join(cwd, 'granted.txt')), 'yes\r\n');
    await noAsks(daemon);
    const lines = (await authorityAfter(daemon, mark)).filter((e) => e.type === 'terminal.line');
    assert.deepEqual(
      lines.map((e) => e.type === 'terminal.line' && [e.app, e.line, e.allowed, e.by]),
      [
        [
          'page-only',
          'Set-Content -Path granted.txt -Value yes',
          true,
          { kind: 'app', id: 'page-only' },
        ],
      ],
    );
    const elsewhere = await folder(daemon, 'no-agent-elsewhere');
    await refusal(
      client.terminals.open({ id: 'n-2', app: 'page-only', cwd: elsewhere, cols: 80, rows: 24 }),
      403,
      'refused',
    );
    await daemon.client.terminals.close('n-1');
  });

  test('a removed app loses its page and its shells: the page token ends on every terminal route, and every shell opened for the app ends', async () => {
    const dir = await writeApp(
      daemon,
      {
        id: 'gone-app',
        name: 'Gone app',
        version: '1.0.0',
        description: 'An app that is removed.',
        agent: { name: 'Gone', model: { kind: 'chat' } },
        contributes: { main: { kind: 'chat', title: 'Gone' } },
      },
      {},
    );
    await linkApp(daemon, dir);
    await daemon.client.levels.set('gone-app', 'skip');
    const { client, token } = await page(daemon, 'gone-app');
    const cwd = await folder(daemon, 'gone');
    await client.terminals.open({ id: 'g-1', app: 'gone-app', cwd, cols: 80, rows: 24 });
    const pagePid = await shellPid(client, 'g-1', cwd, 'page-pid.txt');
    const windowShell = await openShell(daemon.client, { id: 'g-w', app: 'gone-app', cwd });
    const windowPid = await shellPid(daemon.client, 'g-w', cwd, 'window-pid.txt');
    const kept = await openShell(daemon.client, { id: 'g-other', app: 'window-app', cwd });
    let ended = false;
    const reading = (async () => {
      for await (const frame of daemon.client.terminals.stream('g-w', new AbortController().signal))
        void frame;
      ended = true;
    })();
    await daemon.client.apps.remove('gone-app');
    await gone(pagePid);
    await gone(windowPid);
    await reading;
    assert.ok(ended, "the window's stream ends when its terminal closes");
    await windowShell.tail.stop();
    await refusal(daemon.client.terminals.write('g-w', 'dir\r'), 404, 'not-found');
    assert.equal(
      (
        await daemon.client.terminals.open({
          id: 'g-other',
          app: 'window-app',
          cwd,
          cols: 80,
          rows: 24,
        })
      ).status,
      'running',
      "another app's shell stays",
    );
    await kept.tail.stop();
    await daemon.client.terminals.close('g-other');
    for (const [method, path, body] of [
      ['POST', '/terminals/g-1/write', { data: 'dir\r' }],
      ['POST', '/terminals/g-1/resize', { cols: 80, rows: 24 }],
      ['DELETE', '/terminals/g-1', undefined],
      ['POST', '/terminals', { id: 'g-2', app: 'gone-app', cwd, cols: 80, rows: 24 }],
    ] as const) {
      const answer = await daemon.raw(method, path, body, token);
      assert.equal(answer.status, 401, `${method} ${path}`);
      assert.equal((answer.body as { error: string }).error, 'unauthorized');
    }
    await refusal(daemon.client.terminals.close('g-1'), 404, 'not-found', 'no such terminal');
  });
});

test('stopping the daemon ends every shell before the process exits', async () => {
  const daemon = await startDaemon();
  try {
    await chatApp(daemon, 'stop-app');
    const pids: number[] = [];
    for (const id of ['s-1', 's-2']) {
      const cwd = await folder(daemon, id);
      const { tail } = await openShell(daemon.client, { id, app: 'stop-app', cwd });
      pids.push(await shellPid(daemon.client, id, cwd, 'pid.txt'));
      await tail.stop();
    }
    assert.ok(pids.every(alive));
    await daemon.stop({ keep: true });
    assert.notEqual(daemon.process.exitCode, null, 'the daemon has exited');
    assert.deepEqual(pids.filter(alive), [], 'no shell outlives the daemon that held it');
    const logs = join(daemon.dataRoot, 'logs');
    const text = (
      await Promise.all(
        (await readdir(logs, { recursive: true }))
          .filter((name) => name.endsWith('.log'))
          .map((name) => readFile(join(logs, name), 'utf8')),
      )
    ).join('');
    assert.match(text, /\[boot\] closed the terminals/);
  } finally {
    await daemon.stop();
  }
});
