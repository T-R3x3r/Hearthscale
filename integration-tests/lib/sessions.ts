/**
 * Helpers for the session and turn tests: a recorder of the daemon's event
 * stream, the check of a refusal, readers of a session's log and of the
 * requests the scripted model received, and apps written with files of
 * their own.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { ClientError } from '../../packages/client/src/index.ts';
import type { AppRecord, Entry, PlatformEvent } from '../../packages/contract/src/index.ts';
import type { Daemon } from './daemon.ts';
import { linkApp, writeApp } from './fixtures.ts';
import type { ChatRequest, ScriptedModel } from './model.ts';

export type EntryOf<T extends Entry['type']> = Extract<Entry, { type: T }>;

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const SHORT_ID = /^[0-9a-f]{8}$/;
export const NONCE = /nonce="[0-9a-f]{12}"/g;

/** Every entry of one type, in log order. */
export function ofType<T extends Entry['type']>(entries: Entry[], type: T): EntryOf<T>[] {
  return entries.filter((e): e is EntryOf<T> => e.type === type);
}

/** The one entry of a type; fails when there is none or more than one. */
export function only<T extends Entry['type']>(entries: Entry[], type: T): EntryOf<T> {
  const found = ofType(entries, type);
  assert.equal(found.length, 1, `exactly one ${type}; the log holds ${types(entries).join(', ')}`);
  return found[0]!;
}

export function types(entries: Entry[]): string[] {
  return entries.map((e) => e.type);
}

/** The text parts of a message joined. */
export function textOf(entry: { parts: readonly { kind: string; text?: string }[] }): string {
  return entry.parts
    .filter((p) => p.kind === 'text')
    .map((p) => p.text ?? '')
    .join('');
}

/** A chat message's content as one string. */
export function contentOf(message: ChatRequest['messages'][number]): string {
  if (typeof message.content === 'string') return message.content;
  return (message.content as { type: string; text?: string }[])
    .map((p) => (p.type === 'text' ? (p.text ?? '') : `[${p.type}]`))
    .join('\n');
}

/** A tool message's text as the tool gave it: the platform sends a tool's
 *  text fenced as untrusted, with the tool's name as its source; a text
 *  of the platform's own, such as "(no output)", has no fence. */
export function unfenced(text: string): string {
  const fence =
    /^<untrusted nonce="([0-9a-f]+)" source="tool [^"]*">\n([\s\S]*)\n<\/untrusted nonce="\1">$/;
  return fence.exec(text)?.[2] ?? text;
}

/** Waits until the session's log holds `count` finished turns. */
export async function turnsDone(
  daemon: Daemon,
  session: string,
  count = 1,
  ms = 60_000,
): Promise<Entry[]> {
  return daemon.waitFor(session, (es) => ofType(es, 'turn.finished').length >= count, ms);
}

/** Posts a message and waits for the turn it starts to finish. */
export async function exchange(
  daemon: Daemon,
  session: string,
  text: string,
  ms = 60_000,
): Promise<Entry[]> {
  const before = ofType(await daemon.client.sessions.entries(session), 'turn.finished').length;
  const answer = await daemon.client.sessions.post(session, {
    type: 'user.message',
    parts: [{ kind: 'text', text }],
  });
  assert.deepEqual(answer, { started: true });
  return turnsDone(daemon, session, before + 1, ms);
}

/** A path as the harness shows it to a model: with forward slashes on
 *  Windows. */
export function shownPath(path: string): string {
  return process.platform === 'win32' ? path.replaceAll('\\', '/') : path;
}

/** Awaits a call the daemon must refuse, and checks the status, the code
 *  and the message of the refusal. */
export async function refused(
  call: Promise<unknown>,
  status: number,
  code: string,
  message?: string | RegExp,
): Promise<ClientError> {
  try {
    await call;
  } catch (e) {
    assert.ok(e instanceof ClientError, `a ClientError, not ${String(e)}`);
    assert.equal(e.status, status, `status of "${e.message}"`);
    assert.equal(e.code, code, `code of "${e.message}"`);
    if (typeof message === 'string') assert.equal(e.message, message);
    else if (message) assert.match(e.message, message);
    return e;
  }
  assert.fail(`the call was answered instead of refused with ${status} ${code}`);
}

/** The chat requests that were not structured-output side calls and
 *  whose messages carry the marker. */
export function requestsWith(model: ScriptedModel, marker: string): ChatRequest[] {
  return model.turnRequests.filter((r) => r.messages.some((m) => contentOf(m).includes(marker)));
}

/** The eight hex characters a folder, a file or a skill handle carries. */
export function pathHash(path: string): string {
  return createHash('sha256').update(resolve(path)).digest('hex').slice(0, 8);
}

/** The estimator every layer and meter of the daemon counts with: a digit,
 *  and a character beside a digit that is not a letter, one token each;
 *  the rest four UTF-16 units to a token. */
export function tokensOf(text: string): number {
  const chars = [...text];
  const digit = (c: string | undefined) => c !== undefined && c >= '0' && c <= '9';
  let tight = 0;
  let loose = 0;
  chars.forEach((c, i) => {
    if (digit(c) || (!/\p{Alphabetic}/u.test(c) && (digit(chars[i - 1]) || digit(chars[i + 1])))) {
      tight += 1;
    } else {
      loose += c.length;
    }
  });
  return tight + Math.ceil(loose / 4);
}

/** Polls until the predicate holds; fails with what was seen last. */
export async function until<T>(
  read: () => Promise<T> | T,
  holds: (value: T) => boolean,
  what: string,
  ms = 30_000,
): Promise<T> {
  const end = Date.now() + ms;
  let last: T = await read();
  while (!holds(last)) {
    if (Date.now() > end) {
      throw new Error(
        `timed out after ${ms} ms waiting for ${what}; last seen: ${JSON.stringify(last)}`,
      );
    }
    await new Promise((r) => setTimeout(r, 150));
    last = await read();
  }
  return last;
}

/** An app written with the files it names and linked; the manifest is
 *  merged over the naming fields of a test app. */
export async function appWith(
  daemon: Daemon,
  manifest: Record<string, unknown> & { id: string },
  files: Record<string, string>,
): Promise<AppRecord> {
  const dir = await writeApp(
    daemon,
    {
      name: `Test ${manifest.id}`,
      version: '1.0.0',
      description: `A test app named ${manifest.id}.`,
      ...manifest,
    },
    files,
  );
  return linkApp(daemon, dir);
}

/** A test app that runs commands, at Full access. */
export async function shellApp(daemon: Daemon, id: string): Promise<void> {
  await appWith(
    daemon,
    {
      id,
      agent: {
        name: id,
        model: { kind: 'chat', tools: true },
        prompt: ['prompt.md'],
        tools: ['bash', 'bash_wait'],
        roots: ['workspace'],
      },
    },
    { 'prompt.md': 'You run commands.' },
  );
  await daemon.client.levels.set(id, 'skip');
}

/** The text of a conversation's first tool result. */
export function toolText(entries: Entry[]): string {
  const [result] = ofType(entries, 'tool.result');
  return (result!.content as { kind: string; text?: string }[]).map((p) => p.text ?? '').join('');
}

/** What one command answers, in a conversation of its own. */
export async function runCommand(
  daemon: Daemon,
  model: ScriptedModel,
  app: string,
  command: string,
  yieldSeconds?: number,
): Promise<string> {
  const args = { command, ...(yieldSeconds !== undefined && { yield_s: yieldSeconds }) };
  model.queue({ toolCalls: [{ name: 'bash', arguments: args }] }, { text: 'Ran it.' });
  const { id } = await daemon.client.sessions.create({ app });
  return toolText(await exchange(daemon, id, 'Run the command.'));
}

/**
 * Every event the daemon's stream carries from the moment it opened,
 * for as long as the recorder runs. `sync()` answers a position once
 * every event raised before it has arrived, and the readers answer what
 * arrived after a position.
 */
export class Recorder {
  readonly events: PlatformEvent[] = [];
  private readonly controller = new AbortController();
  private reading: Promise<void> = Promise.resolve();

  private constructor(private readonly daemon: Daemon) {}

  static async open(daemon: Daemon): Promise<Recorder> {
    const recorder = new Recorder(daemon);
    const seq = (await daemon.client.hello()).seq;
    recorder.reading = (async () => {
      try {
        for await (const event of daemon.client.events(seq, recorder.controller.signal)) {
          recorder.events.push(event);
        }
      } catch {
        // Aborted at close.
      }
    })();
    const end = Date.now() + 15_000;
    while (!recorder.events.some((e) => e.type === 'level.changed')) {
      if (Date.now() > end) throw new Error('the event stream never carried an event');
      await recorder.barrier();
      await new Promise((r) => setTimeout(r, 200));
    }
    return recorder;
  }

  /** Raises one `level.changed` by setting the global level to itself. */
  private async barrier(): Promise<void> {
    const { global } = await this.daemon.client.levels.get();
    await this.daemon.client.levels.set(undefined, global);
  }

  /** The position after every event raised so far: one stream carries its
   *  events in order, so once a barrier raised now arrives, everything
   *  raised before it has arrived too. */
  async sync(ms = 15_000): Promise<number> {
    const seen = this.events.filter((e) => e.type === 'level.changed').length;
    await this.barrier();
    const end = Date.now() + ms;
    while (this.events.filter((e) => e.type === 'level.changed').length <= seen) {
      if (Date.now() > end) throw new Error(`the barrier event did not arrive in ${ms} ms`);
      await new Promise((r) => setTimeout(r, 50));
    }
    return this.events.length;
  }

  since(mark: number): PlatformEvent[] {
    return this.events.slice(mark);
  }

  /** The events after the mark that name the session. */
  about(session: string, mark = 0): PlatformEvent[] {
    return this.since(mark).filter((e) => {
      switch (e.type) {
        case 'entry':
          return e.entry.session === session;
        case 'session.changed':
        case 'text.delta':
        case 'run.output':
        case 'suggestion':
          return e.session === session;
        case 'session.deleted':
          return e.id === session;
        default:
          return false;
      }
    });
  }

  /** Waits for an event after the mark that satisfies the predicate. */
  async waitFor(
    holds: (event: PlatformEvent) => boolean,
    mark = 0,
    ms = 30_000,
  ): Promise<PlatformEvent> {
    const end = Date.now() + ms;
    for (;;) {
      const found = this.since(mark).find(holds);
      if (found) return found;
      if (Date.now() > end) {
        throw new Error(
          `timed out after ${ms} ms; the stream carried: ${this.since(mark)
            .map((e) => (e.type === 'entry' ? `entry:${e.entry.type}` : e.type))
            .join(', ')}`,
        );
      }
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  async close(): Promise<void> {
    this.controller.abort();
    await this.reading;
  }
}

/** The kinds of the events a session saw, entries named by their type. */
export function kinds(events: PlatformEvent[]): string[] {
  return events.map((e) => (e.type === 'entry' ? `entry:${e.entry.type}` : e.type));
}
