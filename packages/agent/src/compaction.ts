/**
 * Compaction: an entry, not a rewrite. Once the leaf path outgrows the
 * window, the outgrown stretch is folded into a summary the model sees in
 * place of it; the stored transcript stays complete and only the model's
 * view shrinks.
 */
import type { SessionEntry } from '@hearthscale/contract';
import { SessionLogStore } from './session/store.ts';
import type { InferenceProvider } from './types.ts';

/** What the next request will carry: the engine's own count for the last
 *  reply, plus a characters/4 estimate of everything appended from that
 *  reply on. A path with no measured reply yet estimates the lot. */
/** The engine's own count for the last reply plus an estimate of what
 *  was appended since. A fold newer than that count replaces it: the
 *  model's next view is the summary and the kept tail, and nothing else. */
function estimateTokens(path: SessionEntry[], systemPrompt: string): number {
  let measured = 0;
  let since = 0;
  let fold: { at: number; summary: string; tailStart: string } | null = null;
  for (let i = path.length - 1; i >= 0; i--) {
    const entry = path[i];
    if (entry.type === 'compaction' && !fold) {
      fold = { at: i, summary: entry.summary, tailStart: entry.tailStart };
    }
    if (entry.type === 'assistant' && entry.usage) {
      measured = entry.usage.promptTokens;
      since = i;
      break;
    }
  }
  let appended: number;
  if (fold && fold.at >= since) {
    const from = path.findIndex((e) => e.id === fold.tailStart);
    measured = 0;
    appended = fold.summary.length + JSON.stringify(path.slice(Math.max(0, from))).length;
  } else {
    appended = JSON.stringify(path.slice(since)).length;
  }
  return measured + Math.ceil((appended + systemPrompt.length) / 4);
}

export interface CompactionOptions {
  provider: InferenceProvider;
  /** The model that folds history: the resolved `utility` card's own
   *  model id. */
  summaryModel: string;
  /** The provider that folds history, recorded on the entry so a summary
   *  that left the machine says so. */
  summaryProvider: string;
  /** The chat model's context length; compaction triggers against it. */
  contextTokens: number;
  /** The turn's own signal: an aborted turn aborts its compaction too. */
  signal: AbortSignal;
  force?: boolean;
}

/** Appends a compaction entry when the context has outgrown the window;
 *  answers the appended entry, or null when nothing was folded. */
export async function maybeCompact(
  store: SessionLogStore,
  sessionId: string,
  systemPrompt: string,
  options: CompactionOptions,
): Promise<SessionEntry | null> {
  const path = await store.leafPath(sessionId);
  const tokensBefore = estimateTokens(path, systemPrompt);
  if (!options.force && tokensBefore <= options.contextTokens * 0.7) return null;

  let tailStart: string | null = null;
  for (const entry of path) {
    if (entry.type === 'compaction') tailStart = entry.tailStart;
  }
  const from = tailStart ? path.findIndex((e) => e.id === tailStart) : 0;
  const candidates = path.slice(Math.max(0, from));

  // Keep the freshest quarter-budget, starting on a user entry or on the
  // assistant entry that opens a tool round, so the tail never splits a
  // call from its results — a long chain of tool rounds inside one turn
  // folds at a round boundary.
  let keep = candidates.length;
  let size = 0;
  while (keep > 0) {
    size += Math.ceil(JSON.stringify(candidates[keep - 1]).length / 4);
    if (size > options.contextTokens * 0.25) break;
    keep--;
  }
  while (
    keep < candidates.length &&
    candidates[keep].type !== 'user' &&
    candidates[keep].type !== 'assistant'
  ) {
    keep++;
  }
  if (keep <= 0 || keep >= candidates.length) return null;

  const folded = candidates
    .slice(0, keep)
    .map(describeEntry)
    .filter(Boolean)
    .join('\n')
    .slice(-24_000);
  let previous: Extract<SessionEntry, { type: 'compaction' }> | null = null;
  for (const entry of path) {
    if (entry.type === 'compaction') previous = entry;
  }
  const prompt = [
    previous ? `Current summary:\n${previous.summary}\n` : '',
    'Fold the following conversation into one compact summary. Keep facts, decisions, file paths, tool outcomes and open tasks. Answer with only the summary.',
    folded,
  ].join('\n');

  let summary = '';
  for await (const chunk of options.provider.complete(
    { model: options.summaryModel, messages: [{ role: 'user', content: prompt }] },
    options.signal,
  )) {
    if (chunk.delta.content) summary += chunk.delta.content;
  }

  const leaf = await store.leaf(sessionId);
  return store.append(sessionId, {
    type: 'compaction',
    parentId: leaf,
    summary: summary.trim(),
    tailStart: candidates[keep].id,
    tokensBefore,
    model: options.summaryModel,
    inference: options.summaryProvider,
  } as Omit<SessionEntry, 'id' | 'at' | 'seq'>);
}

function describeEntry(entry: SessionEntry): string {
  switch (entry.type) {
    case 'user':
      return `user: ${entry.parts.map((p) => (p.kind === 'text' ? p.text : `[file ${p.name}]`)).join(' ')}`.slice(
        0,
        800,
      );
    case 'assistant':
      return `assistant: ${entry.parts.map((p) => (p.kind === 'text' ? p.text : '')).join('')}`.slice(
        0,
        800,
      );
    case 'tool_result':
      return `tool ${entry.name}: ${entry.result}`.slice(0, 800);
    default:
      return '';
  }
}
