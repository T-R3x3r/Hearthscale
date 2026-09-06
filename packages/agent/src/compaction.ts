/**
 * Compaction: an entry, not a rewrite. Once the leaf path outgrows the
 * window, the outgrown stretch is folded into a summary the model sees in
 * place of it; the stored transcript stays complete and only the model's
 * view shrinks.
 */
import type { ChatMessage, SessionEntry } from '@hearthscale/contract';
import { SessionLogStore } from './session/store.ts';
import type { InferenceProvider } from './types.ts';

/** Rough token count of what a request carries; chars/4 is close enough
 *  for a trigger threshold. */
function estimateTokens(messages: ChatMessage[], systemPrompt: string): number {
  return Math.ceil((JSON.stringify(messages).length + systemPrompt.length) / 4);
}

export interface CompactionOptions {
  provider: InferenceProvider;
  /** The model that folds history: the catalogue's `utility` row, which is
   *  always one on this device, since a fold sends the whole transcript. */
  summaryModel: string;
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
  const view = await store.modelView(sessionId);
  const tokensBefore = estimateTokens(view.messages, systemPrompt);
  if (!options.force && tokensBefore <= options.contextTokens * 0.7) return null;

  const path = await store.leafPath(sessionId);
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
