/**
 * The model's view of a branch under compaction, one rule for the daemon
 * that builds it and a transcript that marks it. A fold keeps its verbatim
 * entries and its tail. Tier 1 shows as one-line placeholders the results
 * outside the newest rounds and longer than its floor, and the reads that
 * a later read or write of the same path made obsolete; only results at or
 * before the watermark are subject to it.
 *
 * TypeScript mirror of `apps/platform/harness/src/projection.rs`, where the
 * daemon builds the view. The two are kept in sync by hand: a change to the
 * rule or its constants changes both files in the same commit.
 */
import type { Entry, Structured } from './platform.ts';

type ToolResult = Extract<Entry, { type: 'tool.result' }>;
type Prepared = Extract<Entry, { type: 'call.prepared' }>;

/** Tier 1 clears an old result only when it is longer than this. */
const CLEAR_CHARS = 1_000;

/** The most of a structured result a model reads, when no text of the
 *  result carries it. */
const STRUCTURED_CHARS = 50_000;

/** A structured result as a model reads it: its JSON, cut past
 *  `STRUCTURED_CHARS`. */
function structuredText(structured: Structured): string {
  const json = JSON.stringify(structured);
  return json.length <= STRUCTURED_CHARS
    ? json
    : `${json.slice(0, STRUCTURED_CHARS)}\n[cut here; the structured result has ${json.length} characters]`;
}

/** A tool result's text as the model reads it. */
function toolResultText(entry: ToolResult): string {
  const lines = entry.content.map((c) =>
    c.kind === 'text' ? c.text : c.kind === 'asset' ? `[asset ${c.asset}]` : `[link ${c.uri}]`,
  );
  if (entry.structured && !entry.content.some((c) => c.kind === 'text')) {
    lines.push(structuredText(entry.structured));
  }
  return lines.join('\n');
}

/** The file a read, write or edit call names, as `root/path`. */
function callFilePath(prepared: Prepared): string | null {
  if (!['read', 'write', 'edit'].includes(prepared.name)) return null;
  try {
    const args = JSON.parse(prepared.arguments) as { root?: unknown; path?: unknown };
    if (typeof args.path !== 'string') return null;
    return `${typeof args.root === 'string' ? args.root : ''}/${args.path}`;
  } catch {
    return null;
  }
}

/** The calls whose results tier 1 replaces in a view, under a watermark
 *  at `watermark` that keeps the newest `rounds` rounds. */
function clearedIn(view: Entry[], log: Entry[], watermark: number, rounds: number): Set<string> {
  const prepared = new Map<string, Prepared>();
  for (const e of log) if (e.type === 'call.prepared') prepared.set(e.callId, e);
  // The round of a result is the count of agent messages before it.
  const totalRounds = view.filter((e) => e.type === 'agent.message').length;
  const keepFrom = Math.max(0, totalRounds - rounds);
  // The last touch of every file path by a call in the view decides which
  // reads are obsolete.
  const lastTouch = new Map<string, number>();
  for (const e of view) {
    const call = e.type === 'tool.result' ? prepared.get(e.callId) : undefined;
    const file = call ? callFilePath(call) : null;
    if (call && file) lastTouch.set(file, Math.max(lastTouch.get(file) ?? 0, call.seq));
  }
  const out = new Set<string>();
  let round = 0;
  for (const entry of view) {
    if (entry.type === 'agent.message') round += 1;
    if (entry.type !== 'tool.result' || entry.seq > watermark) continue;
    const call = prepared.get(entry.callId);
    const file = call ? callFilePath(call) : null;
    const obsolete =
      file !== null && call?.name === 'read' && (lastTouch.get(file) ?? 0) > call.seq;
    const old = round < keepFrom && toolResultText(entry).length > CLEAR_CHARS;
    if (obsolete || old) out.add(entry.callId);
  }
  return out;
}

/** The model's view of a branch under the newest fold and clearing
 *  watermark: the entries it sees, before tier 1's placeholders; whether
 *  the fold applies; and the calls whose results tier 1 replaces. `log` is
 *  the whole session, which holds the calls outside the tree. A fold or a
 *  watermark written on another branch leaves this one as it is. */
export function compactedView(
  path: Entry[],
  log: Entry[],
  fold: { tailStart: string; kept: string[] } | null,
  cleared: { watermark: string; rounds: number } | null,
): { entries: Entry[]; folded: boolean; cleared: Set<string> } {
  let entries = path;
  const tailAt = fold ? path.findIndex((e) => e.id === fold.tailStart) : -1;
  if (fold && tailAt !== -1) {
    const kept = new Set(fold.kept);
    entries = [...path.slice(0, tailAt).filter((e) => kept.has(e.id)), ...path.slice(tailAt)];
  }
  const watermark = cleared && path.find((e) => e.id === cleared.watermark);
  return {
    entries,
    folded: tailAt !== -1,
    cleared:
      cleared && watermark ? clearedIn(entries, log, watermark.seq, cleared.rounds) : new Set(),
  };
}
