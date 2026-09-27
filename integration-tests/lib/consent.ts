/**
 * Helpers for the consent tests: a turn whose model asks for tool calls,
 * the log entries one call left, the reviewer's requests and a scripted
 * verdict, the cards open on the daemon, and a refusal's status and code.
 */
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Ask, Content, Entry } from '../../packages/contract/src/index.ts';
import { ClientError } from '../../packages/client/src/transport.ts';
import type { Daemon } from './daemon.ts';
import { ScriptedModel, type ChatRequest, type Responder, type ToolCallReply } from './model.ts';

export type EntryOf<T extends Entry['type']> = Extract<Entry, { type: T }>;

/** The reviewer's structured output carries this schema name. */
export const VERDICT = 'verdict';

/** The deadline an open card carries, from the moment it opened. */
export const ASK_DEADLINE_MS = 10 * 60_000;

export const posix = (path: string): string => path.replace(/\\/g, '/');

/** A folder in the daemon's scratch space holding `note.txt` with this
 *  text. */
export async function folderWith(
  daemon: Daemon,
  name: string,
  text: string,
): Promise<{ folder: string; file: string }> {
  const folder = join(daemon.scratch, name);
  await mkdir(folder, { recursive: true });
  const file = join(folder, 'note.txt');
  await writeFile(file, text);
  return { folder, file };
}

export function textOf(content: Content[]): string {
  return content.map((c) => (c.kind === 'text' ? c.text : '')).join('\n');
}

/** Starts a session of `app` whose first round asks for `calls`; the
 *  round after the results answers with plain text. */
export async function startTurn(
  daemon: Daemon,
  model: ScriptedModel,
  app: string,
  calls: ToolCallReply[],
  prompt = 'Please do this.',
): Promise<string> {
  model.queue({ toolCalls: calls });
  const session = await daemon.client.sessions.create({
    app,
    message: { parts: [{ kind: 'text', text: prompt }] },
  });
  return session.id;
}

/** A next message in a session whose first round asks for `calls`. */
export async function nextTurn(
  daemon: Daemon,
  model: ScriptedModel,
  session: string,
  calls: ToolCallReply[],
  prompt = 'Please do this too.',
): Promise<void> {
  model.queue({ toolCalls: calls });
  await daemon.client.sessions.post(session, {
    type: 'user.message',
    parts: [{ kind: 'text', text: prompt }],
  });
}

/** Waits until the session holds `count` finished turns. */
export function finished(daemon: Daemon, session: string, count = 1): Promise<Entry[]> {
  return daemon.waitFor(
    session,
    (entries) => entries.filter((e) => e.type === 'turn.finished').length >= count,
  );
}

/** One turn of `app` that asks for `calls`, run to its end. */
export async function runTurn(
  daemon: Daemon,
  model: ScriptedModel,
  app: string,
  calls: ToolCallReply[],
  prompt?: string,
): Promise<{ session: string; entries: Entry[] }> {
  const session = await startTurn(daemon, model, app, calls, prompt);
  return { session, entries: await finished(daemon, session) };
}

export function ofType<T extends Entry['type']>(entries: Entry[], type: T): EntryOf<T>[] {
  return entries.filter((e): e is EntryOf<T> => e.type === type);
}

/** Everything the log holds about one call, in the order the calls were
 *  prepared. */
export interface CallRecord {
  prepared: EntryOf<'call.prepared'>;
  args: Record<string, unknown>;
  decisions: EntryOf<'consent.decision'>[];
  dispatched: EntryOf<'call.dispatched'> | undefined;
  result: EntryOf<'tool.result'>;
}

export function calls(entries: Entry[]): CallRecord[] {
  return ofType(entries, 'call.prepared').map((prepared) => {
    const result = ofType(entries, 'tool.result').find((r) => r.callId === prepared.callId);
    assert.ok(result, `the call ${prepared.callId} (${prepared.name}) has a result`);
    return {
      prepared,
      args: JSON.parse(prepared.arguments) as Record<string, unknown>,
      decisions: ofType(entries, 'consent.decision').filter((d) => d.callId === prepared.callId),
      dispatched: ofType(entries, 'call.dispatched').find((d) => d.callId === prepared.callId),
      result,
    };
  });
}

/** The one call of a turn that made exactly one. */
export function onlyCall(entries: Entry[]): CallRecord {
  const all = calls(entries);
  assert.equal(all.length, 1, `one call, not ${all.map((c) => c.prepared.name).join(', ')}`);
  return all[0]!;
}

/** The reviewer's requests among everything the model was sent. */
export function reviews(model: ScriptedModel): ChatRequest[] {
  return model.requests.filter((r) => r.response_format?.json_schema?.name === VERDICT);
}

/** The text of the reviewer's user message. */
export function reviewText(request: ChatRequest): string {
  const user = request.messages.find((m) => m.role === 'user');
  assert.ok(user && typeof user.content === 'string', 'the review carries one user message');
  return user.content as string;
}

/** A responder that answers every review with this verdict, or with the
 *  verdict `pick` chooses for the action in words; everything else falls
 *  through to the model's defaults. */
export function verdicts(
  pick:
    | { risk: string; authorization: string; reason: string }
    | ((action: string) => { risk: string; authorization: string; reason: string } | string),
): Responder {
  return (request) => {
    if (request.response_format?.json_schema?.name !== VERDICT) return undefined;
    const chosen = typeof pick === 'function' ? pick(reviewText(request)) : pick;
    return { text: typeof chosen === 'string' ? chosen : JSON.stringify(chosen) };
  };
}

/** Polls the open cards until one matches; the card stays open. */
export async function openAsk(
  daemon: Daemon,
  match: (ask: Ask) => boolean,
  ms = 30_000,
): Promise<Ask> {
  const end = Date.now() + ms;
  let seen: Ask[] = [];
  while (Date.now() < end) {
    seen = await daemon.client.asks.list();
    const ask = seen.find(match);
    if (ask) return ask;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`no matching card opened; open: ${JSON.stringify(seen.map((a) => a.kind))}`);
}

/** Asserts that a call to the daemon was refused with this status, code
 *  and, when given, message. */
export async function refused(
  promise: Promise<unknown>,
  status: number,
  code: string,
  message?: string | RegExp,
): Promise<ClientError> {
  try {
    await promise;
  } catch (e) {
    assert.ok(e instanceof ClientError, `a ClientError, not ${String(e)}`);
    assert.equal(e.status, status, `status of: ${e.message}`);
    assert.equal(e.code, code, `code of: ${e.message}`);
    if (typeof message === 'string') assert.equal(e.message, message);
    else if (message) assert.match(e.message, message);
    return e;
  }
  assert.fail(`expected a ${status} ${code} refusal, but the call succeeded`);
}

/** A second scripted provider on the utility role whose server is then
 *  stopped, so no model resolves for the reviews; `restore` clears the
 *  role and removes the provider. */
export async function utilityDown(daemon: Daemon): Promise<{
  card: string;
  restore(): Promise<void>;
}> {
  const second = await new ScriptedModel().start();
  const provider = await daemon.client.providers.create({
    kind: 'openai-compatible',
    label: 'Stopped utility',
    baseUrl: second.url,
    tools: true,
    contextTokens: 32_768,
  });
  const end = Date.now() + 30_000;
  let card: string | undefined;
  while (!card && Date.now() < end) {
    card = (await daemon.client.models.list()).cards.find(
      (c) => c.provider === provider.id && c.state !== 'unavailable',
    )?.id;
    if (!card) await new Promise((r) => setTimeout(r, 200));
  }
  assert.ok(card, 'the second provider lists its model');
  await daemon.client.models.setRole('utility', card);
  await second.close();
  await daemon.client.providers.check(provider.id);
  return {
    card,
    restore: async () => {
      await daemon.client.models.setRole('utility', null);
      await daemon.client.providers.remove(provider.id);
    },
  };
}

/** The text of the tool message the model got for a call's result in the
 *  round after it. */
export function toolMessages(model: ScriptedModel): string[] {
  const last = model.turnRequests.at(-1);
  assert.ok(last, 'the model was called');
  return last.messages
    .filter((m) => m.role === 'tool')
    .map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content)));
}
