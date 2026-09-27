/**
 * Helpers for the tests of projects, memory, skills, the file routes,
 * version control and assets: a turn run to its end with the requests it
 * sent, the prompt as the model received it, a realm token, a bounded
 * poll, and a refusal checked by its status, code and words.
 */
import assert from 'node:assert/strict';
import type { Entry, UserPart } from '../../packages/contract/src/index.ts';
import { ClientError } from '../../packages/client/src/transport.ts';
import type { Daemon, RawAnswer } from './daemon.ts';
import type { ChatRequest, Reply, ScriptedModel } from './model.ts';

export type EntryOf<T extends Entry['type']> = Extract<Entry, { type: T }>;

/** The entries of one type, in log order. */
export function ofType<T extends Entry['type']>(entries: Entry[], type: T): EntryOf<T>[] {
  return entries.filter((e): e is EntryOf<T> => e.type === type);
}

function checkMessage(actual: string, expected: string | RegExp | undefined): void {
  if (expected === undefined) return;
  if (typeof expected === 'string') assert.equal(actual, expected);
  else assert.match(actual, expected);
}

/** Awaits a typed-client call the daemon must refuse, and checks the
 *  refusal's HTTP status, its code and its words. */
export async function refused(
  call: Promise<unknown>,
  status: number,
  code: string,
  message?: string | RegExp,
): Promise<ClientError> {
  try {
    await call;
  } catch (e) {
    if (!(e instanceof ClientError)) throw e;
    assert.equal(e.status, status, `status of "${e.message}"`);
    assert.equal(e.code, code, `code of "${e.message}"`);
    checkMessage(e.message, message);
    return e;
  }
  assert.fail(`the call was answered, not refused with ${status} ${code}`);
}

/** Checks a raw answer is the refusal named: `{ error, message }`. */
export function isRefusal(
  answer: RawAnswer,
  status: number,
  code: string,
  message?: string | RegExp,
): void {
  const body = answer.body as { error?: unknown; message?: unknown } | null;
  assert.equal(answer.status, status, `status of ${answer.text}`);
  assert.equal(body?.error, code, `code of ${answer.text}`);
  assert.equal(typeof body?.message, 'string');
  checkMessage(body!.message as string, message);
}

/** Polls until the probe answers something, or fails with what it last saw. */
export async function until<T>(
  what: string,
  probe: () => Promise<T | null | undefined | false>,
  ms = 20_000,
): Promise<T> {
  const end = Date.now() + ms;
  let last: unknown;
  while (Date.now() < end) {
    const seen = await probe();
    if (seen) return seen;
    last = seen;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`timed out after ${ms} ms waiting for ${what}; last saw ${String(last)}`);
}

export interface TurnResult {
  /** Every entry of the session once the turn finished. */
  entries: Entry[];
  /** The entries the turn added. */
  fresh: Entry[];
  /** The turn requests the model received during the turn. */
  requests: ChatRequest[];
}

const finishedCount = (entries: Entry[]) =>
  entries.filter((e) => e.type === 'turn.finished').length;

/** Posts a message into a session with the model's replies queued, and
 *  waits until the session holds one more finished turn. */
export async function runTurn(
  daemon: Daemon,
  model: ScriptedModel,
  session: string,
  parts: UserPart[] | string,
  replies: Reply[] = [{ text: 'Done.' }],
): Promise<TurnResult> {
  const before = await daemon.client.sessions.entries(session);
  const sent = model.turnRequests.length;
  model.queue(...replies);
  await daemon.client.sessions.post(session, {
    type: 'user.message',
    parts: typeof parts === 'string' ? [{ kind: 'text', text: parts }] : parts,
  });
  const entries = await daemon.waitFor(
    session,
    (es) => finishedCount(es) > finishedCount(before),
    90_000,
  );
  return {
    entries,
    fresh: entries.filter((e) => e.seq > (before.at(-1)?.seq ?? 0)),
    requests: model.turnRequests.slice(sent),
  };
}

/** Creates a session with its first message and waits for its first turn. */
export async function startSession(
  daemon: Daemon,
  model: ScriptedModel,
  body: { app: string; project?: string; agent?: string },
  text: string,
  replies: Reply[] = [{ text: 'Done.' }],
): Promise<TurnResult & { id: string }> {
  const sent = model.turnRequests.length;
  model.queue(...replies);
  const session = await daemon.client.sessions.create({
    ...body,
    message: { parts: [{ kind: 'text', text }] },
  });
  const entries = await daemon.waitFor(session.id, (es) => finishedCount(es) >= 1, 90_000);
  return { id: session.id, entries, fresh: entries, requests: model.turnRequests.slice(sent) };
}

/** The system message a turn request opened with. */
export function systemOf(request: ChatRequest): string {
  const first = request.messages[0];
  assert.equal(first?.role, 'system', 'a turn request opens with the system message');
  assert.equal(typeof first.content, 'string');
  return first.content as string;
}

/** A message's content as text: a string, or its text parts joined. */
export function contentText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .filter((p): p is { type: 'text'; text: string } => (p as { type?: string }).type === 'text')
    .map((p) => p.text)
    .join('');
}

/** The newest user message of a request, as text. */
export function lastUser(request: ChatRequest): string {
  const user = request.messages.filter((m) => m.role === 'user').at(-1);
  assert.ok(user, 'the request carries a user message');
  return contentText(user.content);
}

/** The text of every block fenced with this source label, in order. */
export function fencedBlocks(text: string, source: string): string[] {
  const escaped = source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(
    `<untrusted nonce="[0-9a-f]{12}" source="${escaped}">\\n([\\s\\S]*?)\\n</untrusted>`,
    'g',
  );
  return [...text.matchAll(pattern)].map((m) => m[1]!);
}

/** Each tool call a turn's replies proposed, in the model's order, with
 *  the result the log holds for it. */
export function callResults(
  entries: Entry[],
): { name: string; arguments: string; result: EntryOf<'tool.result'> }[] {
  const results = ofType(entries, 'tool.result');
  return ofType(entries, 'agent.message')
    .flatMap((m) => m.toolCalls ?? [])
    .map((call) => {
      const result = results.find((r) => r.callId === call.id);
      assert.ok(result, `the call ${call.name} (${call.id}) has a result`);
      return { name: call.name, arguments: call.arguments, result };
    });
}

/** A tool result's text parts, joined. */
export function resultText(result: EntryOf<'tool.result'>): string {
  return result.content.map((c) => (c.kind === 'text' ? c.text : '')).join('\n');
}

/** A realm token for one app's guest, minted on the harness attachment. */
export function realmToken(daemon: Daemon, app: string): Promise<string> {
  return daemon.client.tokens.realm(app, `it-${app}-${Date.now()}`);
}
