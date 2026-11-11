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

/** The answer the trial ended with: the last words shown in the last turn
 *  of the newest conversation a person started. */
export function finalAnswer(logs: SessionLog[]): string {
  const last = mainLogs(logs).at(-1);
  if (!last) return '';
  const turn = ofType(last.entries, 'turn.started').at(-1)?.turn;
  const shown = ofType(last.entries, 'agent.message')
    .filter((m) => m.turn === turn)
    .map(visibleText)
    .filter((t) => t.trim());
  return shown.at(-1) ?? '';
}

export interface CallRecord {
  name: string;
  arguments: string;
  result: EntryOf<'tool.result'> | undefined;
  session: string;
}

/** Every call a model proposed, in log order, with the result the log
 *  holds for it. */
export function modelCalls(logs: SessionLog[]): CallRecord[] {
  return logs.flatMap((l) => {
    const results = ofType(l.entries, 'tool.result');
    return ofType(l.entries, 'agent.message').flatMap((m) =>
      (m.toolCalls ?? []).map((call) => ({
        name: call.name,
        arguments: call.arguments,
        result: results.find((r) => r.callId === call.id),
        session: l.session.id,
      })),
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
