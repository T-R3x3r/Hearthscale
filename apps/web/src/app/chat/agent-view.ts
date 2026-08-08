/**
 * Turning what the wire actually carries into what the agent-surface design shows.
 *
 * The device sends an ordered list of `inference.part` records — `{partId,
 * status, title, detail}` — and nothing else about the tool behind them. The
 * design asks for three things that list does not literally contain: a plan, a
 * list of results, and a tool chip per step. All three are derived here, in
 * one place, so the transcript and the task panel can never disagree about
 * them.
 */
import type { StoredPart } from '../api.ts';

/** The `todo` tool's part title — the plan arrives as this part's `detail`. */
const PLAN_TITLE = 'Updating the plan';

export function isPlanPart(part: StoredPart): boolean {
  return part.title === PLAN_TITLE;
}

// ---------- Tool chips ----------

export interface ToolChipView {
  name: string;
  verb: string;
}

/**
 * Which tool a part came from, read back out of its title.
 *
 * ⚠️ **This is coupled to `Tool::title` in `client/core/src/agent/tools/`.**
 * The wire has no tool name on a part: `partId` is the model's tool-call id,
 * and the payload stops at `title`. Every native tool builds its title from a
 * fixed leading verb, so the prefix identifies it — but a title reworded on
 * the device silently drops its chip here, which is why an unrecognised title
 * returns `null` (no chip) rather than a guess. Putting `tool` on
 * `inference.part` would retire this function; that is a protocol change and
 * a client release, not a web change.
 */
export function toolChipOf(title: string): ToolChipView | null {
  for (const [pattern, chip] of PREFIXES) {
    if (pattern.test(title)) return chip;
  }
  // MCP tools title themselves `server: tool` or `server: tool — "hint"`.
  // Web search is deliberately excluded: it is a built-in with its own card.
  if (SEARCH_TITLE.test(title)) return null;
  const mcp = /^([A-Za-z0-9_.-]+): [A-Za-z0-9_-]+/.exec(title);
  return mcp?.[1] ? { name: mcp[1], verb: 'mcp' } : null;
}

const PREFIXES: [RegExp, ToolChipView][] = [
  [/^Reading /, { name: 'files', verb: 'read' }],
  [/^Listing /, { name: 'files', verb: 'read' }],
  [/^Searching/, { name: 'files', verb: 'search' }],
  [/^Writing /, { name: 'files', verb: 'write' }],
  [/^Editing /, { name: 'files', verb: 'edit' }],
  [/^Run(:| a command$)/, { name: 'shell', verb: 'run' }],
  [/^Fetching /, { name: 'web', verb: 'fetch' }],
  [/^Loading (the .+ |a )skill$/, { name: 'skills', verb: 'load' }],
  [/^Remembering this$/, { name: 'memory', verb: 'write' }],
  [/^Grant read/, { name: 'device', verb: 'access' }],
  [/^Compacting the conversation$/, { name: 'context', verb: 'compact' }],
  [new RegExp(`^${PLAN_TITLE}$`), { name: 'plan', verb: 'write' }],
];

// ---------- Web search ----------

/**
 * Web search is a built-in, not one of the user's connectors, so it never
 * wears a tool chip and never puts a turn on the timeline. Asking a question
 * and getting an answer with its sources is what a chat *is*; it should not
 * look like the agent went off and operated the machine.
 *
 * It reaches Exa over MCP because that is the only keyless route — `api.exa.ai`
 * answers 402 without a key, and the product deliberately ships without one —
 * so the part still arrives titled the way an MCP call is. Recognising it here
 * is what makes it a feature rather than a server.
 */
const SEARCH_TITLE = /^web_search(?: — "(.*)")?$/;

export interface SearchSource {
  /** `en.wikipedia.org` — the row's identity, and the favicon's origin. */
  host: string;
  url: string;
  title: string;
}

export interface WebSearchView {
  partId: string;
  query: string;
  running: boolean;
  failed: boolean;
  sources: SearchSource[];
}

export function isWebSearchPart(part: StoredPart): boolean {
  return SEARCH_TITLE.test(part.title);
}

/**
 * One search, as the card renders it.
 *
 * The completed part's detail is one `title<TAB>url` per line, distilled on
 * the device by `WebSearch::result_detail` — the several kilobytes Exa
 * actually returns never travel and are never stored. A part with no such
 * lines yields a card with no sources, which is the right way for this to
 * fail: the alternative is a card that invents citations.
 */
export function webSearchOf(part: StoredPart): WebSearchView {
  const query = SEARCH_TITLE.exec(part.title)?.[1] ?? '';
  const seen = new Set<string>();
  const sources: SearchSource[] = [];

  for (const line of (part.detail ?? '').split('\n')) {
    const [title, url] = line.split('\t');
    if (!url) continue;
    let host: string;
    try {
      host = new URL(url).hostname.replace(/^www\./, '');
    } catch {
      continue;
    }
    if (seen.has(host)) continue;
    seen.add(host);
    sources.push({ host, url, title: title?.trim() || host });
  }

  return {
    partId: part.partId,
    query,
    running: part.status === 'pending' || part.status === 'running',
    failed: part.status === 'failed',
    sources,
  };
}

// ---------- The plan ----------

export type PlanStepState = 'done' | 'running' | 'pending';

export interface PlanStep {
  label: string;
  state: PlanStepState;
}

/**
 * The agent's plan, parsed out of the markdown checklist `todo` rewrites each
 * time it is called. The tool documents three markers — `- [ ]` not started,
 * `- [~]` in progress, `- [x]` done — and anything else in the brackets is
 * read as in progress too, since a model reaching for `- [>]` or `- [*]` means
 * the same thing and deserves a right answer rather than a wrong one.
 *
 * `live` covers the models that only ever emit done and pending: while the
 * turn is still running, the first not-started step is the one being worked
 * on, which is true by construction — the whole list is rewritten every time
 * an item changes state.
 */
export function parsePlan(markdown: string, live: boolean): PlanStep[] {
  const steps: PlanStep[] = [];
  for (const line of markdown.split('\n')) {
    const match = /^\s*[-*]\s*\[(.)\]\s*(.+?)\s*$/.exec(line);
    const marker = match?.[1];
    const label = match?.[2];
    if (marker === undefined || label === undefined) continue;
    steps.push({
      label,
      state: marker === 'x' || marker === 'X' ? 'done' : marker === ' ' ? 'pending' : 'running',
    });
  }

  if (live && !steps.some((step) => step.state === 'running')) {
    const next = steps.find((step) => step.state === 'pending');
    if (next) next.state = 'running';
  }
  return steps;
}

/** The plan as it stands: the last `todo` call wins, because each one is a
 *  full rewrite. Empty when the turn never needed one. */
export function planOf(parts: StoredPart[], live: boolean): PlanStep[] {
  const latest = [...parts].reverse().find((part) => isPlanPart(part) && part.detail);
  return latest?.detail ? parsePlan(latest.detail, live) : [];
}

// ---------- Results ----------

export interface ResultRow {
  partId: string;
  name: string;
  meta: string;
  kind: string;
}

/**
 * What the turn produced, as opposed to what it looked at: the completed calls
 * that changed something. A read leaves nothing behind and never appears here.
 */
export function resultsOf(parts: StoredPart[]): ResultRow[] {
  const rows: ResultRow[] = [];
  for (const part of parts) {
    if (part.status !== 'completed') continue;
    const written = /^(Writing|Editing) (.+)$/.exec(part.title);
    if (written?.[1] && written[2]) {
      rows.push({
        partId: part.partId,
        name: written[2],
        meta: written[1] === 'Writing' ? 'Written by the agent' : 'Edited by the agent',
        kind: 'file',
      });
      continue;
    }
    if (part.title === 'Remembering this') {
      rows.push({
        partId: part.partId,
        name: part.detail ?? 'A note',
        meta: 'Added to the agent’s memory on the device',
        kind: 'note',
      });
    }
  }
  return rows;
}

// ---------- The working indicator ----------

/** Whole seconds, never finer — a jittering decimal reads as instrumentation
 *  rather than as how long the work has taken. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(total / 60);
  return minutes > 0 ? `${minutes}m ${total % 60}s` : `${total}s`;
}
