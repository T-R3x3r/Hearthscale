/**
 * The words and marks of the transcript's work: one table of verbs for the
 * platform's own tools, the subject each one names, the program a command
 * runs, and the sentence a finished run of calls folds into. An app's or a
 * connector's tool takes its words and its mark from the label the log
 * recorded with the call; nothing here names an app's tools.
 */
import type { ChatIconRole, ModelKind } from '@hearthscale/contract';
import type { WorkEntry, WorkStatus } from './work.js';

/** What words a call needs from outside its own record. */
export interface WordContext {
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
  /** The subject is a sentence of its own, which a colon sets off. */
  quotes?: true;
}

const VERBS: Record<string, Verb> = {
  read: { running: 'Reading', done: 'Read', action: 'read', role: 'eye' },
  write: { running: 'Writing', done: 'Wrote', action: 'write', role: 'pen' },
  edit: { running: 'Editing', done: 'Edited', action: 'edit', role: 'pen' },
  find: { running: 'Finding', done: 'Found', action: 'find', role: 'search' },
  grep: { running: 'Searching for', done: 'Searched for', action: 'search for', role: 'search' },
  file_search: {
    running: 'Searching your files for',
    done: 'Searched your files for',
    action: 'search your files for',
    role: 'search',
  },
  bash: { running: 'Running', done: 'Ran', action: 'run', role: 'terminal' },
  exec: {
    running: 'Running a program',
    done: 'Ran a program',
    action: 'run a program',
    role: 'code',
  },
  python: { running: 'Running Python', done: 'Ran Python', action: 'run Python', role: 'code' },
  bash_wait: {
    running: 'Waiting for a command',
    done: 'Waited for a command',
    action: 'wait for a command',
    role: 'terminal',
  },
  exec_wait: {
    running: 'Waiting for a program',
    done: 'Waited for a program',
    action: 'wait for a program',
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
  ask: {
    running: 'Asking you',
    done: 'Asked you',
    action: 'ask you',
    role: 'question',
    quotes: true,
  },
  tool_search: {
    running: 'Looking for a tool',
    done: 'Looked for a tool',
    action: 'look for a tool',
    role: 'search',
  },
  tool_call: {
    running: 'Calling a tool',
    done: 'Called a tool',
    action: 'call a tool',
    role: 'hammer',
  },
};

/** A command that runs on in the background past its call's answer. */
const BACKGROUND: Verb = {
  running: 'Running in the background',
  done: 'Ran',
  action: 'run',
  role: 'terminal',
};

interface Generated {
  /** One of what the kind makes, and several of it. */
  what: string;
  many: string;
  role: ChatIconRole;
}

/** What a `generate` call of a kind with words of its own makes. */
const GENERATED: Partial<Record<ModelKind, Generated>> = {
  image: { what: 'an image', many: 'images', role: 'image' },
  video: { what: 'a video', many: 'videos', role: 'camera' },
  music: { what: 'music', many: 'pieces of music', role: 'music' },
  speech: { what: 'speech', many: 'speech files', role: 'speech' },
  transcription: { what: 'a transcription', many: 'transcriptions', role: 'transcript' },
  embedding: { what: 'embeddings', many: 'sets of embeddings', role: 'search' },
};

/** What a `generate` call makes, by its kind: the words of the kind, or
 *  for any other kind its word, as a result of that kind. */
const generatedOf = (args: Record<string, unknown>): Generated => {
  const kind = text(args.kind);
  return (
    GENERATED[kind] ?? {
      what: `a ${kind || 'job'} result`,
      many: `${kind || 'job'} results`,
      role: 'hammer',
    }
  );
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

/** A value as a string, empty when it is not one. */
export const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** The `input` object of a call's arguments, empty when there is none. */
export function inputOf(args: Record<string, unknown>): Record<string, unknown> {
  return args.input && typeof args.input === 'object'
    ? (args.input as Record<string, unknown>)
    : {};
}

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
    case 'file_search':
    case 'tool_search': {
      const queries = args.queries;
      if (typeof queries === 'string') return queries;
      return Array.isArray(queries) ? queries.filter((q) => typeof q === 'string').join(', ') : '';
    }
    default:
      return '';
  }
}

/** The words and the mark of one call, at a status. */
export function workLabel(
  entry: Pick<WorkEntry, 'name' | 'label' | 'args' | 'process'>,
  status: WorkStatus,
  ctx: WordContext,
): { label: string; mark: WorkMark } {
  const { name, args } = entry;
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
    const kind = generatedOf(args);
    const input = inputOf(args);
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
  const verb =
    (name === 'bash' || name === 'python') && entry.process !== undefined
      ? BACKGROUND
      : VERBS[name];
  if (verb) {
    const subject = subjectOf(name, args, ctx);
    const lead = form(verb, status);
    return {
      label: subject ? `${lead}${verb.quotes ? ':' : ''} ${subject}` : lead,
      mark: { role: verb.role },
    };
  }
  const { label } = entry;
  const mark: WorkMark = label?.icon
    ? { role: label.icon }
    : label?.source.kind === 'connector'
      ? { role: 'connector' }
      : label
        ? { app: label.source.id }
        : { role: 'hammer' };
  return { label: label?.title ?? 'A tool', mark };
}

/** A call's words with how far its job got: "Making an image, 42%" for
 *  `generate`, and the call's own label with the share for any other
 *  tool whose body submitted a job. */
export function progressLabel(
  entry: Pick<WorkEntry, 'name' | 'args'>,
  label: string,
  share: number,
): string {
  const percent = percentWords(share);
  if (entry.name !== 'generate') return `${label}, ${percent}`;
  return `Making ${generatedOf(entry.args).what}, ${percent}`;
}

/** What kind of work a call is, for the sentence a run folds into. */
type Action =
  | 'read'
  | 'change'
  | 'command'
  | 'program'
  | 'command-wait'
  | 'program-wait'
  | 'media'
  | 'note'
  | 'search'
  | 'handoff'
  | 'helper'
  | 'result'
  | 'question'
  | 'call'
  | 'source'
  | 'other';

function actionOf(entry: WorkEntry): { action: Action; source?: string } {
  const name = entry.name;
  if (name === 'read') return { action: text(entry.args.root) === MEMORY_ROOT ? 'note' : 'read' };
  if (name === 'write' || name === 'edit') return { action: 'change' };
  if (name === 'bash') return { action: 'command' };
  if (name === 'exec' || name === 'python') return { action: 'program' };
  if (name === 'bash_wait') return { action: 'command-wait' };
  if (name === 'exec_wait') return { action: 'program-wait' };
  if (name === 'generate') return { action: 'media' };
  if (name === 'memory') return { action: 'note' };
  if (name === 'find' || name === 'grep' || name === 'file_search' || name === 'tool_search') {
    return { action: 'search' };
  }
  if (name === 'spawn_agent') return { action: 'handoff' };
  if (name === 'message_agent' || name === 'wait_agents' || name === 'stop_agent') {
    return { action: 'helper' };
  }
  if (name === 'finish') return { action: 'result' };
  if (name === 'ask') return { action: 'question' };
  if (name === 'tool_call') return { action: 'call' };
  if (entry.label) return { action: 'source', source: entry.label.source.name };
  return { action: 'other' };
}

const count = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);

/** How often a thing was done, after it: nothing for once, " 3 times". */
const times = (n: number) => (n === 1 ? '' : ` ${n} times`);

function joined(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}

/** The one sentence a finished run of calls folds into: "Read 3 files,
 *  ran 2 commands and changed 1 file", "Used Scratch Echo". */
export function groupSentence(entries: WorkEntry[]): string {
  const read = entries.filter((e) => actionOf(e).action === 'read').length;
  // A file counts as changed once a call wrote it; a call that wrote
  // nothing, because it failed, was refused or still runs, only tried.
  const changes = entries.filter((e) => actionOf(e).action === 'change');
  const changedPaths = new Set(changes.flatMap((e) => e.changedFiles));
  const changed = changedPaths.size;
  const changedNames = new Set([...changedPaths].map(baseName));
  const tried = new Set(
    changes
      .filter((e) => e.changedFiles.length === 0)
      .map((e) => baseName(text(e.args.path)))
      .filter((name) => name && !changedNames.has(name)),
  ).size;
  const commands = entries.filter((e) => actionOf(e).action === 'command').length;
  const programs = entries.filter((e) => actionOf(e).action === 'program').length;
  const commandWaits = entries.filter((e) => actionOf(e).action === 'command-wait').length;
  const programWaits = entries.filter((e) => actionOf(e).action === 'program-wait').length;
  const media = entries.filter((e) => actionOf(e).action === 'media');
  const notes = entries.filter((e) => actionOf(e).action === 'note');
  const searches = entries.filter((e) => actionOf(e).action === 'search').length;
  const handoffs = entries.filter((e) => actionOf(e).action === 'handoff').length;
  const steered = entries.some((e) => actionOf(e).action === 'helper');
  const resulted = entries.some((e) => actionOf(e).action === 'result');
  const questions = entries.filter((e) => actionOf(e).action === 'question').length;
  const bridged = entries.filter((e) => actionOf(e).action === 'call').length;
  const sources = [
    ...new Set(
      entries.flatMap((e) => {
        const a = actionOf(e);
        return a.action === 'source' && a.source ? [a.source] : [];
      }),
    ),
  ];
  const others = entries.filter((e) => actionOf(e).action === 'other').length;
  const madeKinds = new Map<Generated, number>();
  for (const e of media) {
    const kind = generatedOf(e.args);
    madeKinds.set(kind, (madeKinds.get(kind) ?? 0) + 1);
  }
  const made = [...madeKinds].map(([kind, n]) => count(n, kind.what, kind.many));
  const saved = notes.filter((e) => e.name === 'memory').length;
  const noteReads = notes.length - saved;
  const parts = [
    read && `read ${count(read, '1 file', 'files')}`,
    changed && `changed ${count(changed, '1 file', 'files')}`,
    tried && `tried to change ${count(tried, '1 file', 'files')}`,
    commands && `ran ${count(commands, 'a command', 'commands')}`,
    programs && `ran ${count(programs, 'a program', 'programs')}`,
    commandWaits && `waited for a command${times(commandWaits)}`,
    programWaits && `waited for a program${times(programWaits)}`,
    made.length > 0 && `made ${joined(made)}`,
    noteReads && 'read your notes',
    saved && `saved ${count(saved, 'a note', 'notes')}`,
    searches && `searched ${count(searches, 'once', 'times')}`,
    handoffs && `started ${count(handoffs, 'a helper', 'helpers')}`,
    steered && 'worked with helpers',
    resulted && 'finished with a result',
    questions && `asked you ${count(questions, 'a question', 'questions')}`,
    bridged && `called ${count(bridged, 'a tool', 'tools')}`,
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

/** A share of a whole as a percent: "42%". */
export function percentWords(share: number): string {
  return `${Math.round(share * 100)}%`;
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
