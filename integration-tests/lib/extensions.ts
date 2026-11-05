/**
 * Helpers the platform tests share: a poll with a deadline, the tools an
 * agent reaches the capability bus through, one turn run to its end on the
 * scripted model, the text of a result, the newest user message of a
 * request, and the files and keychain entries the daemon keeps.
 */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Content, Entry, Session, UserPart } from '../../packages/contract/src/index.ts';
import type { Daemon } from './daemon.ts';
import { keyring, platformService } from './daemon.ts';
import type { Reply, ScriptedModel } from './model.ts';

/** The two tools an agent finds and calls the capability bus's tools with. */
export const BRIDGE = ['tool_search', 'tool_call'];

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

/** The text parts of a result, joined. */
export function textOf(content: Content[]): string {
  return content
    .filter((c) => c.kind === 'text')
    .map((c) => (c as { text: string }).text)
    .join('\n');
}

function message(text: string): { parts: UserPart[] } {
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

/** A value a keychain service holds for this daemon, the platform's
 *  unless another is named, or null. */
export function keychainValue(
  daemon: Daemon,
  account: string,
  service = platformService(daemon.dataRoot),
): string | null {
  try {
    return new keyring.Entry(service, account).getPassword();
  } catch {
    return null;
  }
}

/** Waits for a value to leave the keychain. Windows' credential manager does
 *  not sequence the work of different programs, so this one can read what the
 *  daemon deleted for some milliseconds more. */
export async function keychainGone(
  daemon: Daemon,
  account: string,
  service = platformService(daemon.dataRoot),
): Promise<void> {
  const end = Date.now() + 2_000;
  while (keychainValue(daemon, account, service) !== null) {
    if (Date.now() > end) throw new Error(`the keychain still holds ${account}`);
    await new Promise((r) => setTimeout(r, 5));
  }
}
