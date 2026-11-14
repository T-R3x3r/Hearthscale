/**
 * The transcript's work: one record per tool call. The call's id is stable
 * across the log, so the model's request, the decision, an open card, the
 * result, the turn's end and what the live stream says while it runs all
 * fold into the one record the transcript draws. A call a tool body or a
 * view made is a record under the call it ran under.
 */
import {
  compactedView,
  type CallLabel,
  type CellOutcome,
  type Content,
  type DecisionBy,
  type Entry,
  type Session,
  type Structured,
} from '@hearthscale/contract';

export type WorkStatus =
  'running' | 'waiting' | 'completed' | 'failed' | 'declined' | 'stopped' | 'skipped' | 'unknown';

/** A picture, a sound or a text a call made. */
export interface MediaItem {
  asset: string;
  mediaType: string;
  name?: string;
}

export interface WorkEntry {
  /** The call id. */
  id: string;
  turn: string;
  /** The tool as the model called it. */
  name: string;
  /** How an app's or a connector's tool is shown, as the log recorded it. */
  label?: CallLabel;
  args: Record<string, unknown>;
  /** When the model asked for it, and when its result came. */
  at: string;
  endedAt: string | null;
  status: WorkStatus;
  /** The result's text, or what the call has printed so far while it
   *  runs. */
  output: string;
  /** The result's parts as the call answered them, for a view. */
  content: Content[];
  /** The result's structured object, for a view. */
  structured?: Structured;
  isError: boolean;
  media: MediaItem[];
  view?: { app: string; id: string };
  changedFiles: string[];
  /** Who let the call run or refused it, and the reason given. */
  decision?: { decision: 'run' | 'refused'; by: DecisionBy; reason?: string };
  /** The share done of the job the call runs, while it runs. */
  progress?: number;
  /** Why the job the call runs has not started, while it waits. */
  held?: string;
  /** The helper a `spawn_agent` call started. */
  child?: Session;
  /** The cell of a program, or the process of a command, that ran on past
   *  its call's answer; its state and output are the program's or the
   *  command's. */
  cell?: number;
  process?: number;
  /** Tier 1 of compaction shows the output to the model as a
   *  placeholder; a folded span has the fold's card instead. */
  cleared: boolean;
  /** The calls made while this one ran, in the order they were made. */
  nested: WorkEntry[];
}

/** What the live stream adds to the log while calls run. */
interface WorkLive {
  /** What each running call has printed, by call id. */
  outputs: ReadonlyMap<string, string>;
  /** The share done of each running job, by the call that submitted it. */
  progress: ReadonlyMap<string, number>;
  /** Why each job that has not started waits, by the call that submitted
   *  it. */
  waits: ReadonlyMap<string, string>;
  /** The session's helpers, by the call that started each. */
  children: ReadonlyMap<string, Session>;
}

/** The kinds a media row draws; any other asset stays named in the
 *  output text. */
const MEDIA = /^(image\/|audio\/|text\/plain$)/;

const CELL_STATUS: Record<CellOutcome, WorkStatus> = {
  finished: 'completed',
  failed: 'failed',
  stopped: 'stopped',
  lost: 'unknown',
};

/** What a call left running past its answer: a program's cell or a
 *  command's process, and how it ended once it has. */
interface Background {
  kind: 'cell' | 'process';
  number: number;
  end: { at: string; status: WorkStatus; output: string } | null;
}

/** The background work of each call, from the log. */
function backgroundOf(all: Entry[]): Map<string, Background> {
  const out = new Map<string, Background>();
  for (const entry of all) {
    if (entry.type === 'cell.started') {
      out.set(entry.callId, { kind: 'cell', number: entry.cell, end: null });
    }
    if (entry.type === 'process.started') {
      out.set(entry.callId, { kind: 'process', number: entry.process, end: null });
    }
    const held = 'callId' in entry ? out.get(entry.callId) : undefined;
    if (entry.type === 'cell.ended' && held) {
      held.end = {
        at: entry.at,
        status: CELL_STATUS[entry.outcome],
        output: [entry.output, entry.error].filter(Boolean).join('\n'),
      };
    }
    if (entry.type === 'process.ended' && held) {
      held.end = {
        at: entry.at,
        status:
          entry.outcome === 'exited'
            ? entry.code === 0
              ? 'completed'
              : 'failed'
            : entry.outcome === 'stopped'
              ? 'stopped'
              : 'unknown',
        output: [entry.output, entry.reason].filter(Boolean).join('\n'),
      };
    }
  }
  return out;
}

/** A result's text as the transcript shows it. */
function resultText(content: Content[]): string {
  return content
    .map((part) => {
      switch (part.kind) {
        case 'text':
          return part.text;
        case 'asset':
          return `${part.name ?? part.mediaType} (kept as a file)`;
        case 'resource_link':
          return part.name ? `${part.name} (${part.uri})` : part.uri;
      }
    })
    .join('\n');
}

/** The calls whose results the model sees as placeholders, under the
 *  log's newest fold and clearing watermark, as the daemon projects them. */
function clearedCalls(path: Entry[], all: Entry[]): Set<string> {
  let fold: Extract<Entry, { type: 'compaction.folded' }> | null = null;
  let cleared: Extract<Entry, { type: 'compaction.cleared' }> | null = null;
  for (const entry of all) {
    if (entry.type === 'compaction.folded') fold = entry;
    if (entry.type === 'compaction.cleared') cleared = entry;
  }
  return compactedView(path, all, fold, cleared).cleared;
}

function parsed(text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/** The turns that have ended: those with a `turn.finished`, and those a
 *  fork copied, which never started in this session. */
export function settledTurns(all: Entry[]): Set<string> {
  const started = new Set<string>();
  const settled = new Set<string>();
  for (const entry of all) {
    if (entry.type === 'turn.started') started.add(entry.turn);
    if (entry.type === 'turn.finished') settled.add(entry.turn);
  }
  for (const entry of all) {
    if (entry.type === 'agent.message' && !started.has(entry.turn)) settled.add(entry.turn);
  }
  return settled;
}

/** Every call on the path, by id, each with the calls made under it. */
export function workEntriesOf(path: Entry[], all: Entry[], live: WorkLive): Map<string, WorkEntry> {
  type Result = Extract<Entry, { type: 'tool.result' }>;
  type Prepared = Extract<Entry, { type: 'call.prepared' }>;
  const results = new Map<string, Result>();
  for (const entry of path) if (entry.type === 'tool.result') results.set(entry.callId, entry);
  const decisions = new Map<string, Extract<Entry, { type: 'consent.decision' }>>();
  const open = new Map<string, string>();
  const labels = new Map<string, CallLabel>();
  const under = new Map<string, Prepared[]>();
  const background = backgroundOf(all);
  for (const entry of all) {
    if (entry.type === 'consent.decision') decisions.set(entry.callId, entry);
    if (entry.type === 'ask.opened' && entry.ask.callId) open.set(entry.ask.id, entry.ask.callId);
    if (entry.type === 'ask.closed') open.delete(entry.ask);
    if (entry.type === 'call.prepared' && entry.label) labels.set(entry.callId, entry.label);
    if (entry.type === 'call.prepared' && entry.under !== undefined) {
      under.set(entry.under, [...(under.get(entry.under) ?? []), entry]);
    }
    if (entry.type === 'tool.result' && entry.under !== undefined) {
      results.set(entry.callId, entry);
    }
  }
  const waiting = new Set(open.values());
  const settled = settledTurns(all);
  const cleared = clearedCalls(path, all);

  // A call under another always gets its result, from the platform or
  // from the recovery at boot, so one without it still runs.
  const record = (
    call: { id: string; name: string; arguments: string },
    turn: string,
    at: string,
    nested: boolean,
  ): WorkEntry => {
    const result = results.get(call.id);
    const decision = decisions.get(call.id);
    const runsOn = background.get(call.id);
    const status = ((): WorkStatus => {
      if (runsOn) return runsOn.end?.status ?? 'running';
      if (decision?.decision === 'refused' && decision.decidedBy !== 'path') return 'declined';
      if (result) {
        if (result.outcome === 'completed') return result.isError ? 'failed' : 'completed';
        return result.outcome === 'cancelled' ? 'stopped' : result.outcome;
      }
      if (waiting.has(call.id)) return 'waiting';
      return settled.has(turn) && !nested ? 'stopped' : 'running';
    })();
    const content = result?.content ?? [];
    const child = live.children.get(call.id);
    const progress = live.progress.get(call.id);
    const held = live.waits.get(call.id);
    const label = labels.get(call.id);
    return {
      id: call.id,
      turn,
      name: call.name,
      ...(label && { label }),
      args: parsed(call.arguments),
      at,
      endedAt: runsOn ? (runsOn.end?.at ?? null) : (result?.at ?? null),
      status,
      output: runsOn?.end
        ? runsOn.end.output
        : (runsOn || !result) && live.outputs.has(call.id)
          ? live.outputs.get(call.id)!
          : result
            ? resultText(content)
            : '',
      content,
      ...(result?.structured && { structured: result.structured }),
      isError: result?.isError ?? false,
      media: content.flatMap((part) =>
        part.kind === 'asset' && MEDIA.test(part.mediaType)
          ? [
              {
                asset: part.asset,
                mediaType: part.mediaType,
                ...(part.name && { name: part.name }),
              },
            ]
          : [],
      ),
      ...(result?.view && { view: result.view }),
      changedFiles: result?.wrote ?? [],
      ...(decision && {
        decision: {
          decision: decision.decision,
          by: decision.decidedBy,
          ...(decision.reason && { reason: decision.reason }),
        },
      }),
      ...(status === 'running' && progress !== undefined && { progress }),
      ...(status === 'running' && held !== undefined && { held }),
      ...(child && { child }),
      ...(runsOn && { [runsOn.kind]: runsOn.number }),
      cleared: cleared.has(call.id),
      nested: (under.get(call.id) ?? []).map((p) =>
        record({ id: p.callId, name: p.name, arguments: p.arguments }, p.turn, p.at, true),
      ),
    };
  };

  const out = new Map<string, WorkEntry>();
  for (const entry of path) {
    if (entry.type !== 'agent.message') continue;
    for (const call of entry.toolCalls ?? []) {
      out.set(call.id, record(call, entry.turn, entry.at, false));
    }
  }
  return out;
}

/** A call and every call made under it, in the order they were made. */
export function callsUnder(entry: WorkEntry): WorkEntry[] {
  return [entry, ...entry.nested.flatMap(callsUnder)];
}

/** The files a call and every call made under it changed, each once. */
export function changedOf(entry: WorkEntry): string[] {
  const out = new Set<string>();
  const walk = (work: WorkEntry) => {
    for (const path of work.changedFiles) out.add(path);
    for (const inner of work.nested) walk(inner);
  };
  walk(entry);
  return [...out];
}

/** A file a turn drew on, by the `file:` address a core tool's result
 *  links to it by, at a page where the address names one with
 *  `#page=<n>`. */
export interface Cited {
  uri: string;
  /** The file's absolute path on the platform's machine. */
  path: string;
  page: number | null;
  /** What the link calls the file and its page. */
  name: string;
}

/** The file a `file:` address names on a disk of the platform's machine,
 *  in the path form of that machine: a drive letter makes a Windows path.
 *  Null for any other address, and for a path of the network or of a
 *  device: one with a host, or one that starts with two separators. */
function citedOf(uri: string, name?: string): Cited | null {
  let url: URL;
  let tail: string;
  try {
    url = new URL(uri);
    tail = decodeURIComponent(url.pathname);
  } catch {
    return null;
  }
  if (url.protocol !== 'file:' || url.host || !tail || /^\/[\\/]/.test(tail)) return null;
  const path = /^\/[A-Za-z]:\//.test(tail) ? tail.slice(1).replaceAll('/', '\\') : tail;
  const number = /^#page=(\d+)$/.exec(url.hash)?.[1];
  const page = number ? Number(number) : null;
  const named = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);
  return {
    uri,
    path,
    page,
    name: name ?? (page === null ? named : `${named}, page ${page}`),
  };
}

/** The files a call of the core tools drew on: each file `read` opened,
 *  and the document `file_search` gave whole, which its structured result
 *  names in `whole`; none of the passages a search found. A link of an
 *  app's or a connector's tool names no file. */
function drawnOn(work: WorkEntry): Cited[] {
  if (work.label !== undefined) return [];
  const whole = work.name === 'file_search' ? work.structured?.whole : undefined;
  if (work.name !== 'read' && typeof whole !== 'string') return [];
  return work.content.flatMap((part) => {
    const cited = part.kind === 'resource_link' ? citedOf(part.uri, part.name) : null;
    return cited && (work.name === 'read' || cited.path === whole) ? [cited] : [];
  });
}

/** The files the core tools' calls among a call and every call made under
 *  it drew on, each address once. */
export function citationsOf(entry: WorkEntry): Cited[] {
  const out = new Map<string, Cited>();
  const walk = (work: WorkEntry) => {
    for (const cited of drawnOn(work)) if (!out.has(cited.uri)) out.set(cited.uri, cited);
    for (const inner of work.nested) walk(inner);
  };
  walk(entry);
  return [...out.values()];
}

/** A call's pictures, sounds and texts with those of every call made
 *  under it, each once. */
export function mediaOf(entry: WorkEntry): MediaItem[] {
  const seen = new Set<string>();
  const out: MediaItem[] = [];
  const walk = (work: WorkEntry) => {
    for (const item of work.media) {
      if (seen.has(item.asset)) continue;
      seen.add(item.asset);
      out.push(item);
    }
    for (const inner of work.nested) walk(inner);
  };
  walk(entry);
  return out;
}
