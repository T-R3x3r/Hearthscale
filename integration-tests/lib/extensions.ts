/**
 * Helpers the connector, capability and Marketplace tests share: a poll
 * with a deadline, one turn run to its end on the scripted model, the
 * text of a result, and the files and keychain entries the daemon keeps.
 */
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ClientError } from '../../packages/client/src/transport.ts';
import type { Content, Entry, Session, UserPart } from '../../packages/contract/src/index.ts';
import type { Daemon } from './daemon.ts';
import { platformService } from './daemon.ts';
import type { Reply, ScriptedModel } from './model.ts';
import { requireFrom } from './repo.ts';

const keyring = requireFrom('apps/hearthp')('@napi-rs/keyring') as {
  Entry: new (service: string, account: string) => { getPassword(): string | null };
};

/** Polls until `probe` answers something truthy; fails with the last
 *  value seen when the deadline passes. */
export async function until<T>(
  what: string,
  probe: () => Promise<T | null | undefined | false>,
  ms = 60_000,
  everyMs = 150,
): Promise<T> {
  const end = Date.now() + ms;
  let last: unknown;
  while (Date.now() < end) {
    const value = await probe();
    if (value) return value;
    last = value;
    await new Promise((r) => setTimeout(r, everyMs));
  }
  throw new Error(`${what} did not happen in ${ms} ms; last seen: ${JSON.stringify(last)}`);
}

/** Asserts that a client call is refused with this code, status and
 *  message. */
export async function refusedWith(
  call: Promise<unknown>,
  code: string,
  status: number,
  words: string | RegExp,
): Promise<void> {
  await assert.rejects(call, (e: unknown) => {
    assert.ok(e instanceof ClientError, `a ClientError, not ${String(e)}`);
    assert.equal(e.code, code, e.message);
    assert.equal(e.status, status, e.message);
    if (typeof words === 'string') assert.equal(e.message, words);
    else assert.match(e.message, words);
    return true;
  });
}

/** Asserts that a raw answer is the refusal body with this code. */
export function assertRefusal(
  answer: { status: number; body: unknown },
  status: number,
  code: string,
  words: string | RegExp,
): void {
  assert.equal(answer.status, status, JSON.stringify(answer.body));
  const body = answer.body as { error?: string; message?: string };
  assert.equal(body.error, code, JSON.stringify(body));
  if (typeof words === 'string') assert.equal(body.message, words);
  else assert.match(body.message ?? '', words);
}

/** The text parts of a result, joined. */
export function textOf(content: Content[]): string {
  return content
    .filter((c) => c.kind === 'text')
    .map((c) => (c as { text: string }).text)
    .join('\n');
}

export function message(text: string): { parts: UserPart[] } {
  return { parts: [{ kind: 'text', text }] };
}

/** Starts a session of `app` with one message and the replies its turn
 *  gets, and waits for the turn to finish. */
export async function runSession(
  daemon: Daemon,
  model: ScriptedModel,
  app: string,
  text: string,
  replies: Reply[],
): Promise<{ session: Session; entries: Entry[] }> {
  model.queue(...replies);
  const session = await daemon.client.sessions.create({ app, message: message(text) });
  const entries = await daemon.waitFor(session.id, (es) =>
    es.some((e) => e.type === 'turn.finished'),
  );
  return { session, entries };
}

/** Sends one more message to a session and waits for its turn to finish. */
export async function nextTurn(
  daemon: Daemon,
  model: ScriptedModel,
  session: string,
  text: string,
  replies: Reply[],
): Promise<Entry[]> {
  const before = (await daemon.client.sessions.entries(session)).filter(
    (e) => e.type === 'turn.finished',
  ).length;
  model.queue(...replies);
  await daemon.client.sessions.post(session, { type: 'user.message', parts: message(text).parts });
  return daemon.waitFor(
    session,
    (es) => es.filter((e) => e.type === 'turn.finished').length > before,
  );
}

/** A JSON file of the data root, parsed. */
export async function dataFile<T>(daemon: Daemon, ...path: string[]): Promise<T> {
  return JSON.parse(await readFile(join(daemon.dataRoot, ...path), 'utf8')) as T;
}

/** Everything the daemon's local log holds, every day of it. */
export async function localLog(daemon: Daemon): Promise<string> {
  const root = join(daemon.dataRoot, 'logs');
  const out: string[] = [];
  for (const month of await readdir(root).catch(() => [])) {
    for (const day of await readdir(join(root, month)).catch(() => [])) {
      out.push(await readFile(join(root, month, day), 'utf8'));
    }
  }
  return out.join('');
}

/** A value the platform keychain holds for this daemon, or null. */
export function keychainValue(daemon: Daemon, account: string): string | null {
  try {
    return new keyring.Entry(platformService(daemon.dataRoot), account).getPassword();
  } catch {
    return null;
  }
}
