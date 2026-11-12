/**
 * What a trial cost and how the model's calls came out, counted from the
 * logs. Format errors are counted from what the model wrote, which a
 * repaired call's `call.prepared` keeps, and from the platform's
 * refusals.
 */
import {
  markupCount,
  messages,
  mainLogs,
  modelCalls,
  ofType,
  questionCards,
  questionsInText,
  reasoningText,
  resultText,
  visibleText,
  type SessionLog,
} from './log.ts';
import type { Entry } from '../../../packages/contract/src/index.ts';

export interface FormatErrors {
  badJson: number;
  unknownTool: number;
  schema: number;
  textCall: number;
  cutCall: number;
  repeat: number;
  dropped: number;
}

export const FORMAT_KINDS: (keyof FormatErrors)[] = [
  'badJson',
  'unknownTool',
  'schema',
  'textCall',
  'cutCall',
  'repeat',
  'dropped',
];

export interface Metrics {
  turns: number;
  rounds: number;
  toolCalls: number;
  tokens: { prompt: number; completion: number; reasoning: number };
  roundMs: number | null;
  firstTokenMs: number[];
  retries: string[];
  compactions: number;
  helpers: number;
  formatErrors: FormatErrors;
  stopReasons: string[];
  askedWithCard: number;
  askedInText: number;
}

/** Arguments that end inside a string, an object or an array. */
export function cutOff(args: string): boolean {
  const text = args.trim();
  if (!text.startsWith('{')) return false;
  try {
    JSON.parse(text);
    return false;
  } catch {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (const ch of text) {
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
      } else if (ch === '"') inString = true;
      else if (ch === '{' || ch === '[') depth++;
      else if (ch === '}' || ch === ']') depth--;
    }
    return inString || depth > 0;
  }
}

const SCHEMA = [/Its definition as it is now:/, /^"[^"]+" (is required|must be )/];

/** Whether a text is a JSON object. */
function isObject(text: string): boolean {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  } catch {
    return false;
  }
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** The time of each model round: from the entry the round answered to the
 *  message it wrote. */
function roundTimes(entries: Entry[]): number[] {
  const times: number[] = [];
  let since: number | null = null;
  for (const e of entries) {
    const at = Date.parse(e.at);
    if (e.type === 'agent.message') {
      if (since !== null) times.push(at - since);
      since = at;
    } else if (e.type === 'turn.started' || e.type === 'tool.result' || e.type === 'ask.closed') {
      since = at;
    }
  }
  return times;
}

export function measure(logs: SessionLog[]): Metrics {
  const all = messages(logs);
  const calls = modelCalls(logs);
  const errors: FormatErrors = {
    badJson: 0,
    unknownTool: 0,
    schema: 0,
    textCall: 0,
    cutCall: 0,
    repeat: 0,
    dropped: 0,
  };
  for (const call of calls) {
    const text = resultText(call.result);
    const wrote = call.wrote;
    const written = wrote?.arguments ?? call.arguments;
    if (wrote?.written) errors.textCall++;
    else if (cutOff(written)) errors.cutCall++;
    else if (
      text.startsWith('refused: the arguments are not') ||
      (wrote && written.trim() !== '' && !isObject(written))
    )
      errors.badJson++;
    else if (
      text.startsWith('refused: there is no tool named') ||
      (wrote && wrote.name !== call.name)
    )
      errors.unknownTool++;
    else if (text.startsWith('refused: the same call')) errors.repeat++;
    else if (wrote || (call.result?.isError && SCHEMA.some((p) => p.test(text)))) errors.schema++;
  }
  for (const m of all) {
    errors.textCall += markupCount(visibleText(m)) + markupCount(reasoningText(m));
    errors.dropped += m.dropped ?? 0;
  }
  const usage = all.map(
    (m) => m.usage as { input: number; output: number; reasoning?: number } | undefined,
  );
  return {
    turns: mainLogs(logs).reduce((n, l) => n + ofType(l.entries, 'turn.finished').length, 0),
    rounds: all.filter((m) => m.stop !== 'refused').length,
    toolCalls: calls.length,
    tokens: {
      prompt: usage.reduce((n, u) => n + (u?.input ?? 0), 0),
      completion: usage.reduce((n, u) => n + (u?.output ?? 0), 0),
      reasoning: usage.reduce((n, u) => n + (u?.reasoning ?? 0), 0),
    },
    roundMs: median(logs.flatMap((l) => roundTimes(l.entries))),
    firstTokenMs: all.flatMap((m) => (m.firstTokenMs === undefined ? [] : [m.firstTokenMs])),
    retries: all.flatMap((m) => (m.retries ?? []).map((r) => r.reason)),
    compactions: logs.reduce(
      (n, l) =>
        n +
        l.entries.filter((e) => e.type === 'compaction.cleared' || e.type === 'compaction.folded')
          .length,
      0,
    ),
    helpers: logs.filter((l) => l.session.spawnedBy).length,
    formatErrors: errors,
    stopReasons: mainLogs(logs).flatMap((l) =>
      ofType(l.entries, 'turn.finished').map((f) => f.stopReason),
    ),
    askedWithCard: questionCards(logs),
    askedInText: questionsInText(logs),
  };
}
