/**
 * The words and marks of the transcript's work: one table of verbs for the
 * platform's own tools, the subject each one names, the program a command
 * runs, and the sentence a finished run of calls folds into. An app's or a
 * connector's tool takes its words from the capability catalogue and its
 * mark from its manifest; nothing here names an app's tools.
 */
import type { CapabilityEntry, ChatIconRole } from '@hearthscale/contract';
import type { WorkEntry, WorkStatus } from './work.js';

/** What words a call needs from outside its own record. */
export interface WordContext {
  /** The catalogue the session's app sees, by the names the model calls. */
  tools: ReadonlyMap<string, CapabilityEntry>;
  /** The names of the files the person attached, by asset id. */
  assetNames: ReadonlyMap<string, string>;
  /** The titles of the conversation's helpers, by session id. */
  helpers: ReadonlyMap<string, string>;
}

/** What a call's row wears: a role mark, or the icon of the app that owns
 *  the tool. */
export type WorkMark = { role: ChatIconRole } | { app: string };

interface Verb {
  running: string;
  done: string;
  /** The infinitive the failed, declined and stopped forms build on. */
  action: string;
  role: ChatIconRole;
}

const VERBS: Record<string, Verb> = {
  read: { running: 'Reading', done: 'Read', action: 'read', role: 'eye' },
  write: { running: 'Writing', done: 'Wrote', action: 'write', role: 'pen' },
  edit: { running: 'Editing', done: 'Edited', action: 'edit', role: 'pen' },
  find: { running: 'Finding', done: 'Found', action: 'find', role: 'search' },
  grep: { running: 'Searching for', done: 'Searched for', action: 'search for', role: 'search' },
  bash: { running: 'Running', done: 'Ran', action: 'run', role: 'terminal' },
  exec: {
    running: 'Running a program',
    done: 'Ran a program',
    action: 'run a program',
    role: 'code',
  },
  spawn_agent: {
    running: 'Starting a helper',
    done: 'Started a helper',
    action: 'start a helper',
    role: 'agent',
  },
  message_agent: {
    running: 'Messaging a helper',
    done: 'Messaged a helper',
    action: 'message a helper',
    role: 'agent',
  },
  wait_agents: {
    running: 'Waiting for helpers',
    done: 'Helpers answered',
    action: 'wait for helpers',
    role: 'agent',
  },
  stop_agent: {
    running: 'Stopping a helper',
    done: 'Stopped a helper',
    action: 'stop a helper',
    role: 'agent',
  },
  finish: { running: 'Finishing', done: 'Finished with a result', action: 'finish', role: 'check' },
  ask: { running: 'Asking you', done: 'Asked you', action: 'ask you', role: 'question' },
  tool_search: {
    running: 'Looking for a tool',
    done: 'Looked for a tool',
    action: 'look for a tool',
    role: 'search',
  },
};

/** A command that runs on in the background past its call's answer. */
const BACKGROUND: Verb = {
  running: 'Running in the background',
  done: 'Ran',
  action: 'run',
  role: 'terminal',
};

const GENERATED: Record<string, { what: string; role: ChatIconRole }> = {
  image: { what: 'an image', role: 'image' },
  music: { what: 'music', role: 'music' },
  speech: { what: 'speech', role: 'speech' },
  transcription: { what: 'a transcription', role: 'transcript' },
};

/** The handle of the root a session keeps its notes in. */
const MEMORY_ROOT = 'memory';
/** The handle `read` takes for an attachment. */
const ASSET_ROOT = 'asset';
const PROMPT_CHARS = 42;
const QUESTION_CHARS = 60;

/** The last segment of a path, by either separator. */
export function baseName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

function cut(value: string, chars: number): string {
  const flat = value.replace(/\s+/g, ' ').trim();
  return flat.length > chars ? `${flat.slice(0, chars - 1).trimEnd()}…` : flat;
}

const WRAPPERS = new Set(['sudo', 'command', 'builtin', 'exec', 'time', 'nohup', 'env']);
const SETUP = new Set([
  'cd',
  'pushd',
  'popd',
  'export',
  'set',
  'source',
  '.',
  'set-location',
  'push-location',
  'pop-location',
]);
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'fish', 'cmd', 'powershell', 'pwsh']);
/** Shell words that come before the command of a part of a compound
 *  command, such as `do echo`. */
const OPENERS = new Set(['do', 'then', 'else', 'elif', 'while', 'until', 'if', '!', '{', '(']);
/** Shell words that begin or end a part of a compound command that runs
 *  no program of its own, such as `for i in 1 2` or `done`. */
const FRAMES = new Set(['for', 'select', 'case', 'done', 'fi', 'esac', '}', ')', '[', '[[']);

/** The commands of a command line: split at `&&`, `||`, `;`, `|` and line
 *  ends outside quotes. */
function segmentsOf(line: string): string[] {
  const out: string[] = [];
  let quote: string | null = null;
  let start = 0;
  for (let at = 0; at < line.length; at += 1) {
    const c = line[at]!;
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === ';' || c === '\n' || c === '|' || (c === '&' && line[at + 1] === '&')) {
      out.push(line.slice(start, at));
      if (line[at + 1] === c) at += 1;
      start = at + 1;
    }
  }
  out.push(line.slice(start));
  return out;
}

/** The words of one command segment, quotes taken off. */
function wordsOf(segment: string): string[] {
  return [...segment.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]!);
}

/** The program a command line runs, as a person names it: the first
 *  segment that neither sets up the shell nor frames a compound command,
 *  past wrappers, the words that open a part of a compound command and
 *  variable assignments, without its folder or extension. A shell asked to
 *  run a command names that command's program. */
function commandProgram(command: string, depth = 0): string | null {
  for (const segment of segmentsOf(command)) {
    const words = wordsOf(segment.trim());
    let i = 0;
    while (i < words.length) {
      const word = words[i]!;
      if (/^\$?[A-Za-z_][\w:]*=/.test(word) || WRAPPERS.has(word.toLowerCase())) i += 1;
      else if (word === '&' || OPENERS.has(word)) i += 1;
      else break;
    }
    const first = words[i];
    if (!first || SETUP.has(first.toLowerCase()) || FRAMES.has(first)) continue;
    const program = baseName(first).replace(/\.(exe|cmd|bat|ps1|sh)$/i, '');
    if (SHELLS.has(program.toLowerCase()) && depth < 2) {
      const flag = words.findIndex((w, at) => at > i && /^(-c|\/c|-command)$/i.test(w));
      const inner = flag >= 0 ? words.slice(flag + 1).join(' ') : '';
      if (inner) return commandProgram(inner, depth + 1) ?? program;
    }
    return program;
  }
  return null;
}

/** The tool a bus call reaches: `tool_call`'s first call. */
function targetOf(entry: WorkEntry): { name: string; args: Record<string, unknown> } | null {
  if (entry.name === 'tool_call') {
    const calls = entry.args.calls;
    const first = Array.isArray(calls) ? (calls[0] as Record<string, unknown> | undefined) : null;
    if (!first || typeof first.name !== 'string') return null;
    const args = first.arguments;
    return {
      name: first.name,
      args: args && typeof args === 'object' ? (args as Record<string, unknown>) : {},
    };
  }
  return null;
}

/** A form of a verb for a status. */
function form(verb: Verb, status: WorkStatus): string {
  switch (status) {
    case 'running':
    case 'waiting':
      return verb.running;
    case 'failed':
      return `Failed to ${verb.action}`;
    case 'declined':
      return `Declined to ${verb.action}`;
    case 'stopped':
    case 'skipped':
    case 'unknown':
      return `Stopped ${verb.running.charAt(0).toLowerCase()}${verb.running.slice(1)}`;
    default:
      return verb.done;
  }
}

/** The subject a platform tool names: a file, a program, a query. */
function subjectOf(name: string, args: Record<string, unknown>, ctx: WordContext): string {
  switch (name) {
    case 'read':
      return text(args.root) === ASSET_ROOT
        ? (ctx.assetNames.get(text(args.path)) ?? 'an attachment')
        : baseName(text(args.path)) || text(args.root);
    case 'write':
    case 'edit':
      return baseName(text(args.path));
    case 'find':
      return text(args.query);
    case 'grep':
      return text(args.pattern);
    case 'bash':
      return commandProgram(text(args.command)) ?? 'a command';
    case 'spawn_agent':
      return cut(text(args.title) || text(args.task), PROMPT_CHARS);
    case 'ask':
      return cut(text(args.question), QUESTION_CHARS);
    case 'message_agent':
    case 'stop_agent':
      return cut(ctx.helpers.get(text(args.agent_id)) ?? '', PROMPT_CHARS);
    case 'wait_agents': {
      const ids = Array.isArray(args.ids) ? args.ids : [];
      return cut(
        ids
          .flatMap((id) => (typeof id === 'string' ? [ctx.helpers.get(id) ?? ''] : []))
          .filter(Boolean)
          .join(', '),
        PROMPT_CHARS,
      );
    }
    case 'tool_search': {
      const queries = args.queries;
      return Array.isArray(queries) ? queries.filter((q) => typeof q === 'string').join(', ') : '';
    }
    default:
      return '';
  }
}

/** The words and the mark of one call, at a status. */
export function workLabel(
  entry: Pick<WorkEntry, 'name' | 'args' | 'process'>,
  status: WorkStatus,
  ctx: WordContext,
): { label: string; mark: WorkMark } {
  const { name, args } = entry;
  const target = targetOf(entry as WorkEntry);
  if (target) return workLabel({ name: target.name, args: target.args }, status, ctx);
  if (name === 'read' && text(args.root) === MEMORY_ROOT) {
    return {
      label: status === 'running' ? 'Reading your notes' : 'Read your notes',
      mark: { role: 'lightbulb' },
    };
  }
  if (name === 'memory') {
    const forget = text(args.action) === 'forget';
    const verb: Verb = forget
      ? {
          running: 'Forgetting a note',
          done: 'Forgot a note',
          action: 'forget a note',
          role: 'lightbulb',
        }
      : {
          running: 'Saving a note',
          done: 'Saved a note',
          action: 'save a note',
          role: 'lightbulb',
        };
    const title = text(args.title);
    return {
      label: title ? `${form(verb, status)}: ${title}` : form(verb, status),
      mark: { role: verb.role },
    };
  }
  if (name === 'generate') {
    const kind = GENERATED[text(args.kind)] ?? GENERATED.image!;
    const input =
      args.input && typeof args.input === 'object' ? (args.input as Record<string, unknown>) : {};
    const verb: Verb = {
      running: `Making ${kind.what}`,
      done: `Made ${kind.what}`,
      action: `make ${kind.what}`,
      role: kind.role,
    };
    const prompt = cut(text(input.prompt) || text(input.text), PROMPT_CHARS);
    return {
      label: prompt ? `${form(verb, status)}: ${prompt}` : form(verb, status),
      mark: { role: verb.role },
    };
  }
  const verb = name === 'bash' && entry.process !== undefined ? BACKGROUND : VERBS[name];
  if (verb) {
    const subject = subjectOf(name, args, ctx);
    return {
      label: subject ? `${form(verb, status)} ${subject}` : form(verb, status),
      mark: { role: verb.role },
    };
  }
  const tool = ctx.tools.get(name);
  const mark: WorkMark = tool?.icon
    ? { role: tool.icon }
    : tool?.id.startsWith('connector:')
      ? { role: 'connector' }
      : tool
        ? { app: tool.source }
        : { role: 'hammer' };
  return { label: tool?.title ?? 'A tool', mark };
}

/** A call's words with how far its job got: "Making an image, 42 %" for
 *  `generate`, and the call's own label with the share for any other
 *  tool whose body submitted a job. */
export function progressLabel(
  entry: Pick<WorkEntry, 'name' | 'args'>,
  label: string,
  share: number,
): string {
  const percent = `${Math.round(share * 100)} %`;
  if (entry.name !== 'generate') return `${label}, ${percent}`;
  const kind = GENERATED[text(entry.args.kind)] ?? GENERATED.image!;
  return `Making ${kind.what}, ${percent}`;
}

/** What kind of work a call is, for the sentence a run folds into. */
type Action =
  | 'read'
  | 'change'
  | 'command'
  | 'program'
  | 'media'
  | 'note'
  | 'search'
  | 'handoff'
  | 'helper'
  | 'result'
  | 'source'
  | 'other';

function actionOf(entry: WorkEntry, ctx: WordContext): { action: Action; source?: string } {
  const target = targetOf(entry);
  const name = target && entry.name === 'tool_call' ? target.name : entry.name;
  if (name === 'read') return { action: text(entry.args.root) === MEMORY_ROOT ? 'note' : 'read' };
  if (name === 'write' || name === 'edit') return { action: 'change' };
  if (name === 'bash') return { action: 'command' };
  if (name === 'exec') return { action: 'program' };
  if (name === 'generate') return { action: 'media' };
  if (name === 'memory') return { action: 'note' };
  if (name === 'find' || name === 'grep' || name === 'tool_search') return { action: 'search' };
  if (name === 'spawn_agent') return { action: 'handoff' };
  if (name === 'message_agent' || name === 'wait_agents' || name === 'stop_agent') {
    return { action: 'helper' };
  }
  if (name === 'finish') return { action: 'result' };
  const tool = ctx.tools.get(name);
  if (tool) return { action: 'source', source: tool.sourceName };
  return { action: 'other' };
}

const count = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);

function joined(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}

/** The one sentence a finished run of calls folds into: "Read 3 files,
 *  ran 2 commands and changed 1 file", "Used Scratch Echo". */
export function groupSentence(entries: WorkEntry[], ctx: WordContext): string {
  const read = entries.filter((e) => actionOf(e, ctx).action === 'read').length;
  // A file counts as changed once a call wrote it; a call that wrote
  // nothing, because it failed, was refused or still runs, only tried.
  const changes = entries.filter((e) => actionOf(e, ctx).action === 'change');
  const changedPaths = new Set(changes.flatMap((e) => e.changedFiles));
  const changed = changedPaths.size;
  const changedNames = new Set([...changedPaths].map(baseName));
  const tried = new Set(
    changes
      .filter((e) => e.changedFiles.length === 0)
      .map((e) => baseName(text(e.args.path)))
      .filter((name) => name && !changedNames.has(name)),
  ).size;
  const commands = entries.filter((e) => actionOf(e, ctx).action === 'command').length;
  const programs = entries.filter((e) => actionOf(e, ctx).action === 'program').length;
  const media = entries.filter((e) => actionOf(e, ctx).action === 'media');
  const notes = entries.filter((e) => actionOf(e, ctx).action === 'note');
  const searches = entries.filter((e) => actionOf(e, ctx).action === 'search').length;
  const handoffs = entries.filter((e) => actionOf(e, ctx).action === 'handoff').length;
  const steered = entries.some((e) => actionOf(e, ctx).action === 'helper');
  const resulted = entries.some((e) => actionOf(e, ctx).action === 'result');
  const sources = [
    ...new Set(
      entries.flatMap((e) => {
        const a = actionOf(e, ctx);
        return a.action === 'source' && a.source ? [a.source] : [];
      }),
    ),
  ];
  const others = entries.filter((e) => actionOf(e, ctx).action === 'other').length;
  const madeKinds = new Map<string, number>();
  for (const e of media) {
    const kind = text(e.args.kind) || 'image';
    madeKinds.set(kind, (madeKinds.get(kind) ?? 0) + 1);
  }
  const made = [...madeKinds].map(([kind, n]) =>
    kind === 'image'
      ? count(n, 'an image', 'images')
      : kind === 'music'
        ? count(n, 'music', 'pieces of music')
        : kind === 'speech'
          ? count(n, 'speech', 'speech files')
          : count(n, 'a transcription', 'transcriptions'),
  );
  const saved = notes.filter((e) => e.name === 'memory').length;
  const noteReads = notes.length - saved;
  const parts = [
    read && `read ${count(read, '1 file', 'files')}`,
    changed && `changed ${count(changed, '1 file', 'files')}`,
    tried && `tried to change ${count(tried, '1 file', 'files')}`,
    commands && `ran ${count(commands, 'a command', 'commands')}`,
    programs && `ran ${count(programs, 'a program', 'programs')}`,
    made.length > 0 && `made ${joined(made)}`,
    noteReads && 'read your notes',
    saved && `saved ${count(saved, 'a note', 'notes')}`,
    searches && `searched ${count(searches, 'once', 'times')}`,
    handoffs && `started ${count(handoffs, 'a helper', 'helpers')}`,
    steered && 'worked with helpers',
    resulted && 'finished with a result',
    sources.length > 0 && `used ${joined(sources)}`,
    others && `used ${count(others, 'a tool', 'tools')}`,
  ].filter((p): p is string => typeof p === 'string' && p.length > 0);
  const sentence = joined(parts);
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}`;
}

/** The mark of a finished run: its one kind's, else the hammer. */
export function groupMark(entries: WorkEntry[], ctx: WordContext): WorkMark {
  const marks = entries.map((e) => workLabel(e, 'completed', ctx).mark);
  const first = marks[0];
  if (!first) return { role: 'hammer' };
  const same = marks.every((m) =>
    'role' in first ? 'role' in m && m.role === first.role : 'app' in m && m.app === first.app,
  );
  return same ? first : { role: 'hammer' };
}

/** A size at the largest unit that still leaves a number worth reading:
 *  "512 bytes", "3.2 MB", "14 GB". */
export function sizeWords(bytes: number): string {
  if (bytes < 1024) return `${bytes} ${bytes === 1 ? 'byte' : 'bytes'}`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let n = bytes / 1024;
  let unit = 0;
  while (n >= 1024 && unit < units.length - 1) {
    n /= 1024;
    unit += 1;
  }
  return `${n.toFixed(n < 10 ? 1 : 0)} ${units[unit]}`;
}

/** A duration in the transcript's compact form: "120ms", "4.2s", "22s",
 *  "1h 2m 3s". */
export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.max(0, Math.round(ms))}ms`;
  if (ms < 10_000) return `${(ms / 1000).toFixed(1).replace(/\.0$/, '')}s`;
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = s % 60;
  return h > 0 ? `${h}h ${m}m ${rest}s` : `${m}m ${rest}s`;
}
