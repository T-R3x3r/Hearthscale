/**
 * Compaction: folds outgrown history into a summary. The stored transcript
 * is untouched; only the model's view shrinks.
 */
import type { ChatMessage, SessionData } from '@hearthscale/contract';
import type { Harness, InferenceProvider } from './types.ts';

/** Rough token count of what a request carries; chars/4 is close enough
 *  for a trigger threshold. */
function estimateTokens(messages: ChatMessage[], harness: Harness): number {
  return Math.ceil((JSON.stringify(messages).length + harness.systemPrompt.length) / 4);
}

/** What the model sees: the summary (once one exists) plus the tail of
 *  the full transcript. */
export function contextMessages(session: SessionData): ChatMessage[] {
  if (!session.compaction) return [...session.messages];
  return [
    {
      role: 'user',
      content: `Summary of the conversation so far:\n${session.compaction.summary}`,
    },
    ...session.messages.slice(session.compaction.tailStart),
  ];
}

export interface CompactionOptions {
  provider: InferenceProvider;
  /** The model that folds history — the bundle's utility model where one
   *  exists. */
  summaryModel: string;
  /** The chat model's context length; compaction triggers against it. */
  contextTokens: number;
}

/** Updates `session.compaction` in place when the context has outgrown
 *  the window; the caller owns persistence. */
export async function maybeCompact(
  session: SessionData,
  harness: Harness,
  options: CompactionOptions,
): Promise<boolean> {
  if (estimateTokens(contextMessages(session), harness) <= options.contextTokens * 0.7) {
    return false;
  }

  // Keep the freshest quarter-budget of messages, starting on a user
  // message so the tail reads as a complete exchange.
  const tailStart = session.compaction?.tailStart ?? 0;
  let keep = session.messages.length;
  let size = 0;
  while (keep > tailStart) {
    size += Math.ceil(JSON.stringify(session.messages[keep - 1]).length / 4);
    if (size > options.contextTokens * 0.25) break;
    keep--;
  }
  while (keep < session.messages.length && session.messages[keep].role !== 'user') keep++;
  if (keep <= tailStart || keep >= session.messages.length) return false;

  const folded = session.messages
    .slice(tailStart, keep)
    .map((m) => `${m.role}: ${m.content}`.slice(0, 800))
    .join('\n')
    .slice(-24_000);
  const prompt = [
    session.compaction ? `Current summary:\n${session.compaction.summary}\n` : '',
    'Fold the following conversation into one compact summary. Keep facts, decisions, file paths, tool outcomes and open tasks. Answer with only the summary.',
    folded,
  ].join('\n');

  let summary = '';
  for await (const chunk of options.provider.complete(
    { model: options.summaryModel, messages: [{ role: 'user', content: prompt }] },
    new AbortController().signal,
  )) {
    if (chunk.delta.content) summary += chunk.delta.content;
  }
  session.compaction = { summary: summary.trim(), tailStart: keep };
  return true;
}
