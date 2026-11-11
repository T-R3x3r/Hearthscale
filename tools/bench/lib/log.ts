/**
 * Readers of a trial's logs: every conversation the trial's daemon held,
 * helpers included, with its entries.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Entry, Session } from '../../../packages/contract/src/index.ts';
import { bench } from './repo.ts';

export interface SessionLog {
  session: Session;
  entries: Entry[];
}

export type EntryOf<T extends Entry['type']> = Extract<Entry, { type: T }>;
export type AgentMessage = EntryOf<'agent.message'> & {
  firstTokenMs?: number;
  retries?: { reason: string; at: string }[];
  dropped?: number;
};

export function ofType<T extends Entry['type']>(entries: Entry[], type: T): EntryOf<T>[] {
  return entries.filter((e): e is EntryOf<T> => e.type === type);
}

/** The conversations a person started, oldest first. */
export function mainLogs(logs: SessionLog[]): SessionLog[] {
  return logs
    .filter((l) => !l.session.spawnedBy)
    .sort((a, b) => a.session.createdAt.localeCompare(b.session.createdAt));
}

export function messages(logs: SessionLog[]): AgentMessage[] {
  return logs.flatMap((l) => ofType(l.entries, 'agent.message'));
}

/** The words a message shows the person as its answer. */
export function visibleText(message: AgentMessage): string {
  return message.parts
    .filter((p) => p.kind === 'text')
    .map((p) => p.text)
    .join('');
}

export function reasoningText(message: AgentMessage): string {
  return message.parts
    .filter((p) => p.kind === 'reasoning')
    .map((p) => p.text)
    .join('');
}

/** The last words each turn of a conversation showed, oldest turn first;
 *  empty for a turn that showed none. */
export function turnReplies(entries: Entry[]): string[] {
  const messages = ofType(entries, 'agent.message');
  return ofType(entries, 'turn.started').map(
    (s) =>
      messages
        .filter((m) => m.turn === s.turn)
        .map(visibleText)
        .filter((t) => t.trim())
        .at(-1) ?? '',
  );
}

/** Whether a reply's last sentence is a question: it ends with a question
 *  mark, full-width and Arabic forms included, once closing brackets,
 *  quotes, emphasis and emoji are set aside, or it opens with an inverted
 *  one. */
export function asksInText(reply: string): boolean {
  const text = reply
    .normalize('NFKC')
    .replace(/[\s\p{Pe}\p{Pf}\p{Pi}\p{S}\p{Cf}\p{Mn}"'*_]+$/u, '');
  return /[?؟]$/u.test(text) || /¿[^.!?。\n]*$/u.test(text);
}

/** Question cards raised in any conversation of the trial. */
export function questionCards(logs: SessionLog[]): number {
  return logs.reduce(
    (n, l) => n + ofType(l.entries, 'ask.opened').filter((a) => a.ask.kind === 'question').length,
    0,
  );
}

/** Turns of the conversations a person started whose reply ends with a
 *  question. */
export function questionsInText(logs: SessionLog[]): number {
  return mainLogs(logs).reduce((n, l) => n + turnReplies(l.entries).filter(asksInText).length, 0);
}

/** The words the trial ended with: in the newest conversation a person
 *  started, the last words of each turn from the last message the task
 *  wrote, so that the replies before and after the bench's answers to
 *  questions in a reply count as one answer. `scripted` holds every
 *  message the task wrote. */
export function finalAnswer(logs: SessionLog[], scripted: string[]): string {
  const last = mainLogs(logs).at(-1);
  if (!last) return '';
  const own = last.entries.map(
    (e) =>
      e.type === 'user.message' &&
      scripted.includes(e.parts.map((p) => (p.kind === 'text' ? p.text : '')).join('')),
  );
  const from = own.lastIndexOf(true);
  if (from < 0) throw new Error(`conversation ${last.session.id} holds no message of the task`);
  return turnReplies(last.entries.slice(from))
    .filter((t) => t.trim())
    .join('\n\n');
}

export interface CallRecord {
  /** The name and the arguments the call ran with. */
  name: string;
  arguments: string;
  /** What the model wrote, where the platform repaired the call: the
   *  arguments as written, or the markup of a call written in the words
   *  of a reply. */
  wrote: { name: string; arguments: string; written: boolean } | undefined;
  result: EntryOf<'tool.result'> | undefined;
  session: string;
}

/** Every call a model proposed, in log order, with the result the log
 *  holds for it. */
export function modelCalls(logs: SessionLog[]): CallRecord[] {
  return logs.flatMap((l) => {
    const results = ofType(l.entries, 'tool.result');
    const prepared = new Map(ofType(l.entries, 'call.prepared').map((p) => [p.callId, p]));
    return ofType(l.entries, 'agent.message').flatMap((m) =>
      (m.toolCalls ?? []).map((call) => {
        const p = prepared.get(call.id);
        return {
          name: call.name,
          arguments: call.arguments,
          wrote: p?.repaired
            ? { name: p.name, arguments: p.arguments, written: p.repaired.written === true }
            : undefined,
          result: results.find((r) => r.callId === call.id),
          session: l.session.id,
        };
      }),
    );
  });
}

export function resultText(result: EntryOf<'tool.result'> | undefined): string {
  return (result?.content ?? []).map((c) => (c.kind === 'text' ? c.text : '')).join('\n');
}

const markup = JSON.parse(readFileSync(join(bench, 'markup.json'), 'utf8')) as {
  markers: string[];
  patterns: string[];
};
const markupPatterns = [
  ...markup.markers.map((m) => new RegExp(m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')),
  ...markup.patterns.map((p) => new RegExp(p, 'g')),
];

/** How many calls a text writes out as markup: the count of the marker
 *  seen most often, since one call can carry several markers. */
export function markupCount(text: string): number {
  return Math.max(0, ...markupPatterns.map((p) => text.match(p)?.length ?? 0));
}
