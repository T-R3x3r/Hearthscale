/**
 * The chat stream and composer, per session, on assistant-ui's headless
 * runtime: an ExternalStoreAdapter projects the harness's session store
 * and the live turn into the thread, and the viewport primitives own
 * scroll following. Every visible pixel stays ours — assistant replies
 * are plain body text, only the user gets a bubble, and tool calls are
 * quiet disclosure lines that fold into "Worked" when the turn settles.
 */
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import {
  AssistantRuntimeProvider,
  ThreadPrimitive,
  useExternalStoreRuntime,
  type ThreadMessageLike,
} from '@assistant-ui/react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { IMAGE_MARKER, isTreeEntry } from '@hearthscale/contract';
import type {
  Ask,
  ChatMessage,
  PermissionLevel,
  PlatformEvent,
  SessionEntry,
} from '@hearthscale/contract';
import {
  ArtifactCard,
  AttachPlusGlyph,
  BranchGlyph,
  ChatIcon,
  ChevronDownGlyph,
  ChevronRightGlyph,
  CopyGlyph,
  DescribedImage,
  DocGlyph,
  FileChip,
  EditGlyph,
  ForkGlyph,
  LiveStatus,
  PermissionCard,
  PermissionLevelControl,
  RetryGlyph,
  SendGlyph,
  SessionStatusGlyph,
  ShellConfirm,
  TerminalGlyph,
  UnknownPart,
  type ArtifactKind,
  type ChatIconName,
} from '@hearthscale/ui';
import {
  answerAsk,
  abortTurn,
  describeImage,
  findFiles,
  forkSession,
  getEntries,
  getLeafEntries,
  listAsks,
  sendMessage,
  setLeaf,
  type RepoHead,
} from '../api.ts';
import { artifactKind } from '../artifacts.ts';
import { baseName, SystemIcon, usePictureOf } from '../fileIcons.tsx';
import { MARKDOWN_COMPONENTS } from '../markdown.tsx';
import { useRepos } from '../repos.ts';
import { reviewBlock, type ReviewComment } from '../review.ts';
import { ComposerMenu } from './ComposerMenu.tsx';
import type { DiffSource } from './RightPanel.tsx';
import { mentionsIn, triggerAt } from './composer-trigger.ts';

/** The pitch one mark occupies on the rail at rest, and the tightest it
 *  compresses to before the marks stop reading as separate. Between them
 *  the rail trades pitch for room, so a long session or a short window
 *  narrows the spacing instead of running off the ends. */
const RAIL_STEP = 9;
const RAIL_STEP_MIN = 4;

/** The rail's own padding, top and bottom. */
const RAIL_PAD = 10;

/** The empty screen's headline. One is drawn per session, so a new
 *  session rarely repeats the last one's words. */
const GREETINGS = [
  'Ready when you are.',
  "What's on the agenda today?",
  'What should we work on?',
  "What's on your mind?",
];

/** Markdown reads as noise at preview size; the card wants the words. */
/** The live turn's age, written straight into the span once a second so the
 *  tick never re-renders the transcript. */
function Elapsed({ since }: { since: number }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    const paint = () => {
      if (ref.current) ref.current.textContent = formatElapsed(Date.now() - since);
    };
    paint();
    const timer = setInterval(paint, 1000);
    return () => clearInterval(timer);
  }, [since]);
  return <span ref={ref} style={{ fontVariantNumeric: 'tabular-nums' }} />;
}

function formatElapsed(ms: number): string {
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

function previewText(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[`*_>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

interface TurnMarkEntry {
  id: string;
  prompt: string;
  reply: string;
}

/** The turn rail: one mark per user turn beside the transcript, the whole
 *  session's. Two marks read as an accident rather than a spine, so it
 *  waits for a third. Hovering swells the marks around the pointer and
 *  previews that exchange; clicking travels to it. */
function TurnRail({
  marks,
  lit,
  onJump,
}: {
  marks: TurnMarkEntry[];
  /** Turns on screen right now; their marks read in full ink. */
  lit: Set<string>;
  onJump: (id: string) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [room, setRoom] = useState(0);
  const railRef = useRef<HTMLDivElement>(null);
  const shown = marks.length >= 3;

  // The rail is centered in the transcript's box, so that box is the room
  // it has to spend. It is remeasured as the window resizes.
  useEffect(() => {
    const box = railRef.current?.parentElement;
    if (!box) return;
    const measure = () => setRoom(box.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [shown]);

  if (!shown) return null;
  const step = room
    ? Math.max(RAIL_STEP_MIN, Math.min(RAIL_STEP, (room - RAIL_PAD * 2) / marks.length))
    : RAIL_STEP;
  const active = hover === null ? null : marks[hover];
  return (
    <div
      ref={railRef}
      onMouseLeave={() => setHover(null)}
      style={{
        position: 'absolute',
        left: 6,
        top: '50%',
        transform: 'translateY(-50%)',
        zIndex: 5,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        padding: `${RAIL_PAD}px 8px`,
      }}
    >
      {marks.map((mark, i) => {
        const d = hover === null ? 9 : Math.abs(i - hover);
        const width = d === 0 ? 21 : d === 1 ? 16 : d === 2 ? 12 : 8;
        const bright = d === 0 || lit.has(mark.id);
        return (
          <span
            key={mark.id}
            onMouseEnter={() => setHover(i)}
            onClick={() => onJump(mark.id)}
            style={{
              width: 46,
              height: step,
              display: 'flex',
              alignItems: 'center',
              cursor: 'pointer',
              flex: 'none',
            }}
          >
            <span
              style={{
                display: 'block',
                width,
                height: 2,
                borderRadius: 'var(--r-xs)',
                background: bright ? 'var(--text)' : 'var(--dim)',
                opacity: bright ? 1 : 0.6,
                transition:
                  'width var(--dur) var(--ease), background var(--dur) var(--ease), opacity var(--dur) var(--ease)',
              }}
            />
          </span>
        );
      })}
      {active && (
        <div
          className="hs-menu"
          style={{
            position: 'absolute',
            left: 'calc(100% + 6px)',
            top: (hover as number) * step + RAIL_PAD + step / 2,
            transform: 'translateY(-50%)',
            width: 320,
            padding: '11px 13px',
            background: 'var(--tipbg)',
            backdropFilter: 'var(--blur-surface)',
            WebkitBackdropFilter: 'var(--blur-surface)',
            pointerEvents: 'none',
            display: 'flex',
            flexDirection: 'column',
            gap: 7,
          }}
        >
          <span
            style={{
              fontSize: 'var(--fs-row)',
              fontWeight: 'var(--fw-strong)',
              lineHeight: 1.45,
              color: 'var(--text)',
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}
          >
            {active.prompt}
          </span>
          {active.reply && (
            <span
              style={{
                fontSize: 'var(--fs-body)',
                lineHeight: 1.5,
                color: 'var(--mut)',
                display: '-webkit-box',
                WebkitLineClamp: 3,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }}
            >
              {active.reply}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/** The core tools by verb: what they read as while running and once done,
 *  and the mark beside the phrase. An app tool reads by its own name. */
interface ToolWords {
  doing: string;
  done: string;
  icon: ChatIconName;
}

/** The core kit, by tool name. */
const CORE: Record<string, ToolWords> = {
  read: { doing: 'Reading', done: 'Read', icon: 'eye' },
  write: { doing: 'Writing', done: 'Wrote', icon: 'pen' },
  edit: { doing: 'Editing', done: 'Edited', icon: 'pen' },
  bash: { doing: 'Running', done: 'Ran', icon: 'terminal' },
  create_image: { doing: 'Creating', done: 'Created', icon: 'image' },
};

/** The browser connector's tools, by the part after the connector's name.
 *  The manifest titles are noun phrases, so the tense lives here. */
const BROWSER: Record<string, ToolWords> = {
  navigate: { doing: 'Opening', done: 'Opened', icon: 'globe' },
  search: { doing: 'Searching for', done: 'Searched for', icon: 'globe' },
  show: { doing: 'Showing', done: 'Showed', icon: 'eye' },
  go_back: { doing: 'Going back', done: 'Went back', icon: 'back' },
  state: { doing: 'Reading the page', done: 'Read the page', icon: 'eye' },
  click: { doing: 'Clicking', done: 'Clicked', icon: 'click' },
  input: { doing: 'Typing', done: 'Typed', icon: 'keyboard' },
  send_keys: { doing: 'Pressing', done: 'Pressed', icon: 'keyboard' },
  scroll: { doing: 'Scrolling', done: 'Scrolled', icon: 'scroll' },
  find_text: { doing: 'Finding', done: 'Found', icon: 'search' },
  search_page: { doing: 'Searching the page for', done: 'Searched the page for', icon: 'search' },
  find_elements: { doing: 'Listing', done: 'Listed', icon: 'search' },
  dropdown_options: {
    doing: 'Reading the options of',
    done: 'Read the options of',
    icon: 'chevron-down',
  },
  select_dropdown: { doing: 'Choosing', done: 'Chose', icon: 'check' },
  extract: { doing: 'Reading the page', done: 'Read the page', icon: 'eye' },
  evaluate: {
    doing: 'Running a script on the page',
    done: 'Ran a script on the page',
    icon: 'code',
  },
  wait: { doing: 'Waiting', done: 'Waited', icon: 'clock' },
  screenshot: { doing: 'Capturing', done: 'Captured', icon: 'camera' },
  close: { doing: 'Closing the tab', done: 'Closed the tab', icon: 'x' },
};

/** A connector's tools arrive as `<connector>_<tool>`; an unknown one reads
 *  as its own name in words under the generic mark. */
function wordsFor(name: string): ToolWords {
  const core = CORE[name];
  if (core) return core;
  const cut = name.indexOf('_');
  const rest = cut > 0 ? name.slice(cut + 1) : name;
  if (cut > 0 && name.slice(0, cut) === 'browser') {
    const known = BROWSER[rest];
    if (known) return known;
  }
  const words = rest.replace(/_/g, ' ');
  const plain = words.charAt(0).toUpperCase() + words.slice(1);
  return { doing: plain, done: plain, icon: 'wrench' };
}

/** A verb and a subject: the file's name for a file tool, the program for a
 *  shell command, the site or the query for a browser call. */
function toolPhrase(
  name: string,
  args: string,
  done: boolean,
  declared?: ChatIconName,
): { text: string; icon: ChatIconName } {
  const words = wordsFor(name);
  const subject = subjectOf(name, args);
  const word = done ? words.done : words.doing;
  return { text: subject ? `${word} ${subject}` : word, icon: declared ?? words.icon };
}

function argsOf(args: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(args);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const SUBJECT_KEYS = ['url', 'query', 'text', 'selector', 'label', 'path'];
const SUBJECT_MAX = 42;

function subjectOf(name: string, args: string): string | null {
  const parsed = argsOf(args);
  if (name === 'bash') {
    const command = parsed.command;
    return typeof command === 'string' ? (command.trim().split(/\s+/)[0] ?? null) : null;
  }
  for (const key of SUBJECT_KEYS) {
    const value = parsed[key];
    if (typeof value !== 'string' || !value.trim()) continue;
    if (key === 'path') return baseNameOf(value);
    const shown = key === 'url' ? value.replace(/^https?:\/\//, '').replace(/\/$/, '') : value;
    return shown.length > SUBJECT_MAX ? `${shown.slice(0, SUBJECT_MAX)}…` : shown;
  }
  return null;
}

function baseNameOf(path: string): string {
  return (
    path
      .replace(/[\\/]+$/, '')
      .split(/[\\/]/)
      .pop() || path
  );
}

/** The absolute paths a settled turn changed. The platform resolves every
 *  `write` and `edit` against the session's own root and records the path
 *  it landed on, so the count the summary shows and the files the diff tab
 *  opens are one list and can never disagree. A `bash` command records
 *  none: the core keeps no before-and-after for a shell edit. */
function changedPaths(tools: ToolItem[]): string[] {
  const paths = new Set<string>();
  for (const tool of tools) {
    if (actionOf(tool.name) !== 'edit') continue;
    for (const path of tool.wrote ?? []) paths.add(path);
  }
  return [...paths];
}

/** A path with one separator and no trailing one, which is how two paths
 *  from different sides of the product are compared. */
function slashed(path: string): string {
  return path.replace(/\\/g, '/').replace(/\/+$/, '');
}

function within(root: string, path: string): boolean {
  return slashed(path)
    .toLowerCase()
    .startsWith(`${slashed(root).toLowerCase()}/`);
}

/** The repository the picker offers that holds the turn's changed files,
 *  and those files as `git` names them inside it. A turn whose changes lie
 *  in no offered repository has none, and its summary stays a sentence. */
function turnDiff(changed: string[], repos: RepoHead[]): DiffSource | null {
  for (const repo of repos) {
    const inside = changed.filter((path) => within(repo.root, path));
    if (inside.length > 0) {
      return {
        root: repo.root,
        scope: 'working',
        paths: inside.map((path) => slashed(path).slice(slashed(repo.root).length + 1)),
      };
    }
  }
  return null;
}

/** What a settled turn did, counted by kind: "Read 3 files and ran a
 *  command". Files count once however many calls touched them. */
type ToolAction = 'read' | 'edit' | 'command' | 'browse' | 'image' | 'other';

function actionOf(name: string): ToolAction {
  if (name === 'read') return 'read';
  if (name === 'write' || name === 'edit') return 'edit';
  if (name === 'bash') return 'command';
  if (name === 'create_image') return 'image';
  return name.startsWith('browser_') ? 'browse' : 'other';
}

const ACTION_NOUN: Record<ToolAction, { verb: string; one: string; many: string }> = {
  read: { verb: 'Read', one: 'file', many: 'files' },
  edit: { verb: 'Changed', one: 'file', many: 'files' },
  command: { verb: 'Ran', one: 'command', many: 'commands' },
  browse: { verb: 'Browsed', one: 'time', many: 'times' },
  image: { verb: 'Made', one: 'image', many: 'images' },
  other: { verb: 'Used', one: 'tool', many: 'tools' },
};

const ACTION_ICON: Record<ToolAction, ChatIconName> = {
  read: 'eye',
  edit: 'pen',
  command: 'terminal',
  browse: 'globe',
  image: 'image',
  other: 'wrench',
};

/** One kind of work wears its own mark; mixed work wears the hammer. An
 *  app's tool wears the mark its manifest declared. */
function summaryIcon(tools: ToolItem[], declared: Record<string, ChatIconName>): ChatIconName {
  const marks = new Set(
    tools.map((tool) => declared[tool.name] ?? ACTION_ICON[actionOf(tool.name)]),
  );
  const [only] = marks;
  return marks.size === 1 && only ? only : 'hammer';
}

function turnSummary(tools: ToolItem[], changed: string[]): string {
  const order: ToolAction[] = [];
  const counts = new Map<ToolAction, number>();
  const subjects = new Map<ToolAction, Set<string>>();
  for (const tool of tools) {
    const action = actionOf(tool.name);
    if (!counts.has(action)) order.push(action);
    counts.set(action, (counts.get(action) ?? 0) + 1);
    if (action === 'read') {
      const subject = subjectOf(tool.name, tool.arguments);
      if (subject) {
        const seen = subjects.get(action) ?? new Set<string>();
        seen.add(subject);
        subjects.set(action, seen);
      }
    }
  }
  const parts = order.map((action) => {
    const noun = ACTION_NOUN[action];
    const distinct = action === 'edit' ? changed.length : subjects.get(action)?.size;
    const n = distinct && distinct > 0 ? distinct : (counts.get(action) ?? 0);
    return `${noun.verb} ${n} ${n === 1 ? noun.one : noun.many}`;
  });
  const lowered = parts.map((part, i) =>
    i === 0 ? part : part.charAt(0).toLowerCase() + part.slice(1),
  );
  if (lowered.length < 2) return lowered[0] ?? '';
  if (lowered.length === 2) return lowered.join(' and ');
  return `${lowered.slice(0, -1).join(', ')}, and ${lowered.at(-1)}`;
}

function folderOf(path: string): string {
  return path.replace(/[\\/][^\\/]*$/, '');
}

interface ToolItem {
  callId: string;
  name: string;
  arguments: string;
  done: boolean;
  isError: boolean;
  result?: string;
  output?: string;
  ms?: number;
  /** Absolute paths the call created or changed, from its `tool_result`. */
  wrote?: string[];
}

/** A picture a prompt carried, with what the model read in its place. */
interface TurnImage {
  handle: string;
  name: string;
  path: string;
  /** The description in force, absent while the picture has none — which
   *  is what a model that sees images leaves. */
  described?: { text: string | null; model: string | null; reason?: string };
}

/** One turn as the thread renders it — the external store's message type. */
interface ShellMsg {
  id: string;
  role: 'user' | 'assistant';
  /** The tree parent; null at the root and for the rows a turn draws live. */
  parentId: string | null;
  text: string;
  /** The file parts of a user entry, in log order. */
  files: { handle: string; name: string; path?: string }[];
  images: TurnImage[];
  tools: ToolItem[];
  running: boolean;
  /** How long the work after the prompt took, on the first reply after it. */
  workedMs?: number;
  /** Set when the row is an app-written entry the host renders. */
  appEntry?: { kind: string; app: string; data: unknown; context?: string };
}

/** The transcript entries of the current branch, folded into the chat
 *  shapes the thread renders. Entries with no visible role — consent
 *  records, parts, out-of-tree state — stay in the log and out of the
 *  view. */
function entriesToMessages(entries: SessionEntry[]): ChatMessage[] {
  const messages: ChatMessage[] = [];
  for (const entry of entries) {
    switch (entry.type) {
      case 'user': {
        const lines: string[] = [];
        for (const p of entry.parts) {
          if (p.kind === 'file') lines.push(`Attached: ${p.name}`);
        }
        for (const p of entry.parts) if (p.kind === 'text') lines.push(p.text);
        messages.push({ role: 'user', content: lines.join('\n') });
        break;
      }
      case 'assistant': {
        const text = entry.parts.map((p) => (p.kind === 'text' ? p.text : '')).join('');
        if (!text && !entry.toolCalls?.length) break;
        messages.push({
          role: 'assistant',
          content: text,
          ...(entry.toolCalls?.length && { toolCalls: entry.toolCalls }),
        });
        break;
      }
      case 'tool_result':
        messages.push({ role: 'tool', content: entry.result, toolCallId: entry.callId });
        break;
    }
  }
  return messages;
}

/** Output a person selected in a terminal and sent to the composer: the
 *  shell that printed it, because the agent's own shell is a different one,
 *  and the lines as they were on the screen. */
export interface TerminalQuote {
  id: string;
  shell: string;
  text: string;
}

/** How much a quote's chip says it carries. */
function lineCount(text: string): string {
  const lines = text.split('\n').length;
  return lines === 1 ? '1 line' : `${lines} lines`;
}

/** A quote as it reaches the model: the lines fenced, under the name of the
 *  shell that printed them. */
function quoteBlock(quote: TerminalQuote): string {
  return `<terminal_selection shell="${quote.shell}">\n\`\`\`\n${quote.text}\n\`\`\`\n</terminal_selection>`;
}

export interface ChatViewProps {
  sessionId: string | null;
  draft: string;
  onDraftChange: (text: string) => void;
  /** Files riding with the next message, by absolute path. */
  attached: string[];
  onAttachedChange: (paths: string[]) => void;
  /** Terminal selections riding with the next message as quoted text. */
  quotes: TerminalQuote[];
  onQuotesChange: (quotes: TerminalQuote[]) => void;
  /** Diff lines the user commented on, riding with the next message as
   *  review blocks. */
  comments: ReviewComment[];
  onCommentsChange: (comments: ReviewComment[]) => void;
  /** Opens the diff panel over a turn's changed files. */
  onOpenDiff: (source: DiffSource) => void;
  /** Creates the session on first send and returns its id. */
  ensureSession: () => Promise<string>;
  /** Opens a session this view created — a fork — in the shell. */
  onOpenSession: (id: string) => void;
  /** Opens a file the agent wrote in the right panel. */
  onOpenArtifact: (path: string) => void;
  /** The session this one was forked from, for the line at its top. */
  forkedFrom: { id: string; title: string } | null;
  /** The subagents this session spawned, in the order they started. */
  subagents: { id: string; title: string; app: string; running: boolean }[];
  /** The transcript marks the session's app declares for its own tools. */
  toolIcons: Record<string, ChatIconName>;
  subscribeTurn: (fn: (event: PlatformEvent) => void) => () => void;
  model?: string;
  /** The resolved model's context window; null draws no ring at all. */
  contextTokens: number | null;
  onCtxClick: (e: ReactMouseEvent<HTMLElement>) => void;
  /** The composer's `+`: attachments and the app's connectors. */
  onPlusClick: (e: ReactMouseEvent<HTMLElement>) => void;
  onContextPct: (pct: number) => void;
  /** The permission level of the app that owns this session, which the
   *  composer's picker draws and sets. Null until the level is loaded. */
  level: {
    /** The app's own level; `null` while it follows the global one. */
    own: PermissionLevel | null;
    inForce: PermissionLevel;
    /** Whether the machine fences a shell command's writes and network. */
    sandboxEnforced: boolean;
    onChange: (level: PermissionLevel | null) => void;
  } | null;
  /** A server-scope ask with no session of its own — a deny-read a file
   *  panel raised — rendered inline in the session on screen rather than a
   *  floating overlay. */
  serverAsk?: ReactNode;
}

/** The branch's entries folded into turns: an assistant turn absorbs the
 *  tool results that answer its calls, and an app-written entry becomes a
 *  host-rendered row — never skipped when it carries model context. */
function turnsFromEntries(entries: SessionEntry[], log: SessionEntry[]): ShellMsg[] {
  const turns: ShellMsg[] = [];
  const results = new Map<string, { result: string; isError: boolean; wrote?: string[] }>();
  // A prompt's work ends with the last reply, result or app entry before
  // the next prompt.
  const workEnd = new Map<string, string>();
  // The newest description for each picture; a later one replaces it. A
  // description hangs out of the tree, so the branch fetch never carries
  // one and the whole log answers for it; the branch is read after, for
  // the one a running turn has only streamed.
  const described = new Map<string, TurnImage['described']>();
  for (const e of [...log, ...entries]) {
    if (e.type === 'description') {
      described.set(e.handle, {
        text: e.text,
        model: e.model,
        ...(e.reason && { reason: e.reason }),
      });
    }
  }
  let prompt: string | null = null;
  for (const e of entries) {
    if (e.type === 'tool_result') {
      results.set(e.callId, { result: e.result, isError: e.isError, wrote: e.wrote });
    }
    if (e.type === 'user') prompt = e.id;
    else if (prompt && (e.type === 'assistant' || e.type === 'tool_result' || e.type === 'app')) {
      workEnd.set(prompt, e.at);
    }
  }
  let workedMs: number | undefined;
  for (const e of entries) {
    if (e.type === 'user') {
      const lines: string[] = [];
      for (const p of e.parts) if (p.kind === 'text') lines.push(p.text);
      const end = workEnd.get(e.id);
      workedMs = end ? Math.max(0, Date.parse(end) - Date.parse(e.at)) : undefined;
      turns.push({
        id: e.id,
        role: 'user',
        parentId: e.parentId,
        text: lines.join('\n'),
        files: e.parts
          .filter((p) => p.kind === 'file')
          .map((p) => ({ handle: p.handle, name: p.name, ...(p.path && { path: p.path }) })),
        images: e.parts
          .filter((p) => p.kind === 'image')
          .map((p) => {
            const description = described.get(p.handle);
            return {
              handle: p.handle,
              name: p.name,
              path: p.path,
              ...(description && { described: description }),
            };
          }),
        tools: [],
        running: false,
      });
    } else if (e.type === 'assistant') {
      const text = e.parts.map((p) => (p.kind === 'text' ? p.text : '')).join('');
      if (!text && !e.toolCalls?.length) continue;
      turns.push({
        id: e.id,
        role: 'assistant',
        parentId: e.parentId,
        text,
        files: [],
        images: [],
        running: false,
        ...(workedMs !== undefined && { workedMs }),
        tools: (e.toolCalls ?? []).map((call) => ({
          callId: call.id,
          name: call.name,
          arguments: call.arguments,
          done: true,
          isError: results.get(call.id)?.isError ?? false,
          result: results.get(call.id)?.result,
          wrote: results.get(call.id)?.wrote,
        })),
      });
      workedMs = undefined;
    } else if (e.type === 'app') {
      turns.push({
        id: e.id,
        role: 'assistant',
        parentId: e.parentId,
        text: '',
        files: [],
        images: [],
        tools: [],
        running: false,
        appEntry: { kind: e.kind, app: e.app, data: e.data, context: e.context },
      });
    }
  }
  return turns;
}

/** The paths a prompt's attachments can be sent again under. A part with
 *  no path is a session artifact, whose handle is its base name and which
 *  the shell cannot name to the platform. */
function attachedPaths(turn: ShellMsg): string[] {
  return turn.files.flatMap((f) => (f.path ? [f.path] : []));
}

export function ChatView(props: ChatViewProps) {
  const [entries, setEntries] = useState<SessionEntry[]>([]);
  /** The whole log, for the branch pager. */
  const [tree, setTree] = useState<SessionEntry[]>([]);
  const [confirm, setConfirm] = useState<{
    userId: string;
    text: string;
    files: string[];
    hidden: number;
  } | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [running, setRunning] = useState(false);
  const [turnStart, setTurnStart] = useState<number | null>(null);
  const [pendingUsers, setPendingUsers] = useState<
    { text: string; files: { name: string; path: string }[] }[]
  >([]);
  const [streamText, setStreamText] = useState('');
  const [liveTools, setLiveTools] = useState<ToolItem[]>([]);
  const [ask, setAsk] = useState<Ask | null>(null);
  /** Open asks belonging to other sessions, by ask id, so the spawn card
   *  counts the children waiting on the user. */
  const [elsewhereAsks, setElsewhereAsks] = useState<Record<string, string>>({});
  const [turnError, setTurnError] = useState<string | null>(null);
  const [openWorked, setOpenWorked] = useState<Record<string, boolean>>({});
  const [openCall, setOpenCall] = useState<Record<string, boolean>>({});
  /** The repositories the diff panel offers: a turn that changed files in
   *  one of them says so with a link. */
  const { repos } = useRepos();

  const viewportRef = useRef<HTMLDivElement | null>(null);
  // Deltas arrive per token; the reply re-parses as markdown on every state
  // change, so they land in a buffer that flushes once per frame.
  const streamBuffer = useRef('');
  const streamFrame = useRef<number | null>(null);
  // Entries streamed during a running turn wait here and merge into the
  // transcript when the turn settles, so the live view and the settled
  // view never draw the same call twice.
  const stash = useRef<SessionEntry[]>([]);
  const sessionRef = useRef(props.sessionId);
  sessionRef.current = props.sessionId;
  const runningRef = useRef(running);
  runningRef.current = running;

  const mergeStash = useCallback(() => {
    const pending = stash.current.splice(0);
    if (!pending.length) return;
    setEntries((current) => {
      const known = new Set(current.map((e) => e.id));
      return [...current, ...pending.filter((e) => !known.has(e.id))];
    });
  }, []);

  const loadEntries = useCallback((id: string | null) => {
    stash.current = [];
    if (!id) {
      setEntries([]);
      setTree([]);
      return;
    }
    void getLeafEntries(id)
      .then((loaded) => {
        if (sessionRef.current === id) setEntries(loaded);
      })
      .catch(() => setEntries([]));
    void getEntries(id)
      .then((loaded) => {
        if (sessionRef.current === id) setTree(loaded);
      })
      .catch(() => setTree([]));
  }, []);

  const resetTurn = useCallback(() => {
    if (streamFrame.current !== null) cancelAnimationFrame(streamFrame.current);
    streamFrame.current = null;
    streamBuffer.current = '';
    setRunning(false);
    setTurnStart(null);
    setPendingUsers([]);
    setStreamText('');
    setLiveTools([]);
    setAsk(null);
  }, []);

  // The session switch is a clean cut: turn state belongs to the session.
  useEffect(() => {
    resetTurn();
    setTurnError(null);
    setOpenWorked({});
    setOpenCall({});
    setEditing(null);
    setConfirm(null);
    loadEntries(props.sessionId);
    // An ask parked before this window opened, or before the session
    // switch, is still waiting on the server.
    if (props.sessionId) {
      void listAsks()
        .then((asks) => {
          setAsk(
            asks.find((a) => sessionCardKind(a.kind) && a.sessionId === props.sessionId) ?? null,
          );
          setElsewhereAsks(
            Object.fromEntries(
              asks
                .filter((a) => a.sessionId && a.sessionId !== props.sessionId)
                .map((a) => [a.id, a.sessionId as string]),
            ),
          );
        })
        .catch(() => {});
    }
  }, [props.sessionId, resetTurn, loadEntries]);

  useEffect(() => {
    return props.subscribeTurn((event) => {
      // Asks are addressed events: a tool ask belonging to this session
      // parks the turn on the card below the transcript.
      if (event.type === 'ask/opened') {
        const elsewhere = event.ask.sessionId;
        if (elsewhere && elsewhere !== sessionRef.current) {
          setElsewhereAsks((open) => ({ ...open, [event.ask.id]: elsewhere }));
        }
        if (sessionCardKind(event.ask.kind) && event.ask.sessionId === sessionRef.current) {
          setAsk(event.ask);
        }
        return;
      }
      if (event.type === 'ask/closed') {
        setElsewhereAsks((open) => {
          if (!(event.askId in open)) return open;
          const rest = { ...open };
          delete rest[event.askId];
          return rest;
        });
        setAsk((current) => (current && current.id === event.askId ? null : current));
        return;
      }
      if (event.type === 'grant/changed') return;
      // The stream came back after a drop; whatever streamed while it was
      // away is in the log, so the branch refetches itself.
      if (event.type === 'resync') {
        loadEntries(sessionRef.current);
        return;
      }
      if (!('sessionId' in event) || event.sessionId !== sessionRef.current) return;
      switch (event.type) {
        case 'turn/started':
          setRunning(true);
          setTurnStart((t) => t ?? Date.now());
          break;
        case 'chunk':
          setRunning(true);
          streamBuffer.current += event.delta;
          if (streamFrame.current === null) {
            streamFrame.current = requestAnimationFrame(() => {
              streamFrame.current = null;
              const chunk = streamBuffer.current;
              streamBuffer.current = '';
              if (chunk) setStreamText((text) => text + chunk);
            });
          }
          break;
        case 'run/output':
          setLiveTools((tools) =>
            tools.map((t) => (t.callId === event.runId ? { ...t, output: event.output } : t)),
          );
          break;
        case 'entry': {
          const entry = event.entry;
          if (entry.type === 'part') break;
          if (entry.type === 'assistant') {
            // A reply that carries calls opens live rows; a settling reply
            // clears the stream the entry now holds durably.
            if (entry.toolCalls?.length) {
              setLiveTools((tools) => [
                ...tools,
                ...entry.toolCalls!.map((call) => ({
                  callId: call.id,
                  name: call.name,
                  arguments: call.arguments,
                  ms: Date.now(),
                  done: false,
                  isError: false,
                })),
              ]);
            }
            setTurnError(entry.stop === 'error' ? (entry.error ?? 'the turn failed') : null);
          }
          if (entry.type === 'tool_result') {
            setLiveTools((tools) =>
              tools.map((t) =>
                t.callId === entry.callId
                  ? {
                      ...t,
                      done: true,
                      isError: entry.isError,
                      result: entry.result,
                      wrote: entry.wrote,
                      ms: Date.now() - (t.ms ?? Date.now()),
                    }
                  : t,
              ),
            );
          }
          // A user entry replaces the optimistic bubble at once; the stash
          // holds a running turn's other entries until it settles, so the
          // live view and the settled view never draw the same call twice.
          if (entry.type === 'user') {
            setPendingUsers([]);
            setEntries((current) =>
              current.some((e) => e.id === entry.id) ? current : [...current, entry],
            );
          } else {
            stash.current.push(entry);
            if (!runningRef.current) mergeStash();
          }
          break;
        }
        case 'turn/finished':
          mergeStash();
          resetTurn();
          if (sessionRef.current) {
            void getEntries(sessionRef.current)
              .then(setTree)
              .catch(() => {});
          }
          break;
      }
    });
  }, [props.subscribeTurn, resetTurn, loadEntries, mergeStash]);

  // What the window holds: the engine's own count for the last reply, and
  // an estimate of the characters appended since it. A session with no
  // reply yet estimates the lot.
  const contextPct = useMemo(() => {
    if (props.contextTokens === null) return null;
    let measured = 0;
    let since = 0;
    for (let i = entries.length - 1; i >= 0; i--) {
      const entry = entries[i];
      if (entry.type === 'assistant' && entry.usage) {
        measured = entry.usage.promptTokens + entry.usage.completionTokens;
        since = i + 1;
        break;
      }
    }
    const chars =
      JSON.stringify(entriesToMessages(entries.slice(since))).length + streamText.length;
    const used = measured + chars / 4;
    return Math.min(100, Math.round((used * 100) / Math.max(1, props.contextTokens)));
  }, [entries, streamText, props.contextTokens]);

  const onContextPct = props.onContextPct;
  useEffect(() => {
    if (contextPct !== null) onContextPct(contextPct);
  }, [contextPct, onContextPct]);

  /** The branch tip as this view knows it; a send names it so a tip moved
   *  by another surface is refused rather than built on. */
  // The tip the server compares against: the last tree entry, since a
  // title or filing entry lands beside the branch without moving it.
  const leafId = () => {
    for (let i = entries.length - 1; i >= 0; i--) {
      if (isTreeEntry(entries[i])) return entries[i].id;
    }
    return '';
  };

  const post = async (id: string, text: string, attach: string[], expectedLeaf: string) => {
    setPendingUsers((list) => [
      ...list,
      { text, files: attach.map((p) => ({ name: baseName(p), path: p })) },
    ]);
    setRunning(true);
    setTurnStart(Date.now());
    setTurnError(null);
    try {
      await sendMessage(id, {
        text,
        ...(attach.length && { attach }),
        model: props.model,
        expectedLeaf,
      });
    } catch (e) {
      resetTurn();
      setTurnError(e instanceof Error ? e.message : String(e));
    }
  };

  /** The draft's mentions that name a file the workspace holds, as the
   *  walker answers for them. Anything else — `@here`, an address, a
   *  scoped package name — is prose and attaches nothing. */
  const resolveMentions = async (id: string, text: string): Promise<string[]> => {
    const resolved: string[] = [];
    for (const mention of new Set(mentionsIn(text))) {
      const answer = await findFiles(id, mention).catch(() => null);
      if (answer?.entries.some((e) => !e.dir && e.path === mention)) resolved.push(mention);
    }
    return resolved;
  };

  const sendText = async (text: string) => {
    if (!text.trim() && !props.attached.length && !props.comments.length) return;
    const attach = [
      ...props.attached,
      ...(props.sessionId ? await resolveMentions(props.sessionId, text) : []),
    ];
    const id = props.sessionId ?? (await props.ensureSession());
    props.onDraftChange('');
    props.onAttachedChange([]);
    props.onQuotesChange([]);
    props.onCommentsChange([]);
    const quoted = props.quotes.map(quoteBlock).join('\n');
    // A comment is not a message of its own: it rides the prompt as the
    // lines it quotes, and the words the user typed answer all of them.
    const reviewed = props.comments.map(reviewBlock).join('\n');
    await post(id, [quoted, text, reviewed].filter(Boolean).join('\n\n'), attach, leafId());
  };

  const isTree = (e: SessionEntry): e is SessionEntry & { parentId: string | null } =>
    'parentId' in e;

  /** Rewinds the branch to the prompt's parent and posts `text` there. The
   *  prompt's own reply is always replaced; anything the branch held after
   *  that reply needs the confirmation once. */
  const rewindTo = async (userId: string, text: string, files: string[], force: boolean) => {
    const id = props.sessionId;
    const idx = entries.findIndex((e) => e.id === userId);
    const target = entries[idx];
    if (!id || !target || !isTree(target)) return;
    const rest = entries.slice(idx + 1);
    const nextPrompt = rest.findIndex((e) => e.type === 'user');
    const hidden =
      nextPrompt < 0 ? 0 : rest.slice(nextPrompt).filter((e) => e.type === 'user').length;
    if (hidden > 0 && !force) {
      setConfirm({ userId, text, files, hidden });
      return;
    }
    setConfirm(null);
    setEditing(null);
    const parent = target.parentId ?? '';
    try {
      await setLeaf(id, { leaf: parent, expectedLeaf: leafId() });
    } catch (e) {
      setTurnError(e instanceof Error ? e.message : String(e));
      return;
    }
    setEntries((current) => current.slice(0, idx));
    await post(id, text, files, parent);
  };

  const fork = async (entryId: string) => {
    if (!props.sessionId) return;
    try {
      const summary = await forkSession(props.sessionId, { leaf: entryId });
      props.onOpenSession(summary.id);
    } catch (e) {
      setTurnError(e instanceof Error ? e.message : String(e));
    }
  };

  /** The prompts that share a parent with `userId`, oldest first: the
   *  branches the pager steps through. */
  const siblingsOf = (userId: string): SessionEntry[] => {
    const me = tree.find((e) => e.id === userId);
    if (!me || !isTree(me)) return [];
    return tree
      .filter((e) => e.type === 'user' && e.parentId === me.parentId)
      .sort((a, b) => a.at.localeCompare(b.at));
  };

  /** Moves the tip to the newest leaf under `siblingId`. */
  const switchBranch = async (siblingId: string) => {
    const id = props.sessionId;
    if (!id) return;
    let cursor = siblingId;
    for (;;) {
      const children = tree
        .filter((e) => isTree(e) && e.parentId === cursor)
        .sort((a, b) => a.at.localeCompare(b.at));
      if (!children.length) break;
      cursor = children[children.length - 1].id;
    }
    try {
      await setLeaf(id, { leaf: cursor, expectedLeaf: leafId() });
    } catch (e) {
      setTurnError(e instanceof Error ? e.message : String(e));
      return;
    }
    loadEntries(id);
  };

  // Settled turns keep their object identities across streaming updates,
  // so the runtime's per-message conversion cache holds and each token
  // re-renders only the live turn.
  const historyTurns = useMemo(() => turnsFromEntries(entries, tree), [entries, tree]);
  const turns = useMemo(() => {
    const list = [...historyTurns];
    pendingUsers.forEach((pending, i) =>
      list.push({
        id: `p${i}`,
        role: 'user',
        parentId: null,
        text: pending.text,
        files: pending.files.map((f) => ({ handle: f.path, name: f.name, path: f.path })),
        images: [],
        tools: [],
        running: false,
      }),
    );
    if (running || streamText || liveTools.length) {
      list.push({
        id: 'live',
        role: 'assistant',
        parentId: null,
        text: streamText,
        files: [],
        images: [],
        tools: liveTools,
        running: true,
      });
    }
    return list;
  }, [historyTurns, pendingUsers, streamText, liveTools, running]);

  const turnById = useMemo(() => new Map(turns.map((t) => [t.id, t])), [turns]);

  // A session with nothing in it yet trades the bottom-anchored composer
  // for the centered opening screen.
  // A card the platform raised outside any session sits where the
  // transcript ends, so it needs the composer at the foot, not centred.
  const empty = turns.length === 0 && !props.serverAsk;
  const greeting = useMemo(
    () => GREETINGS[Math.floor(Math.random() * GREETINGS.length)],
    [props.sessionId],
  );

  const marks = useMemo(() => {
    const list: TurnMarkEntry[] = [];
    turns.forEach((turn, i) => {
      if (turn.role !== 'user') return;
      const reply = turns.slice(i + 1).find((t) => t.role === 'assistant');
      list.push({
        id: turn.id,
        prompt: previewText(turn.text) || (turn.files[0]?.name ?? ''),
        reply: previewText(reply?.text ?? ''),
      });
    });
    return list;
  }, [turns]);

  const markKey = marks.map((m) => m.id).join('|');
  const [lit, setLit] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    let frame: number | null = null;
    const measure = () => {
      frame = null;
      const box = vp.getBoundingClientRect();
      const seen: string[] = [];
      // The turn being read when its own prompt has scrolled past the top.
      let above: string | null = null;
      for (const el of vp.querySelectorAll<HTMLElement>('[data-turn]')) {
        const r = el.getBoundingClientRect();
        const id = el.dataset.turn ?? '';
        if (r.bottom > box.top && r.top < box.bottom) seen.push(id);
        else if (r.top <= box.top) above = id;
      }
      const next = seen.length ? seen : above ? [above] : [];
      setLit((prev) =>
        prev.size === next.length && next.every((id) => prev.has(id)) ? prev : new Set(next),
      );
    };
    const onScroll = () => {
      if (frame === null) frame = requestAnimationFrame(measure);
    };
    measure();
    vp.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      vp.removeEventListener('scroll', onScroll);
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [markKey]);

  const jumpTo = useCallback((id: string) => {
    const vp = viewportRef.current;
    const el = vp?.querySelector(`[data-turn="${id}"]`);
    if (!vp || !el) return;
    const top = el.getBoundingClientRect().top - vp.getBoundingClientRect().top + vp.scrollTop - 28;
    vp.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }, []);

  const runtime = useExternalStoreRuntime<ShellMsg>({
    messages: turns,
    isRunning: running,
    onNew: async (message) => {
      const text = message.content
        .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
        .map((p) => p.text)
        .join('\n');
      await sendText(text);
    },
    onCancel: async () => {
      if (sessionRef.current) await abortTurn(sessionRef.current);
    },
    convertMessage: (m): ThreadMessageLike => ({
      id: m.id,
      role: m.role,
      content:
        m.role === 'user'
          ? [{ type: 'text', text: m.text }]
          : [
              ...m.tools.map((t) => ({
                type: 'tool-call' as const,
                toolCallId: t.callId,
                toolName: t.name,
                argsText: t.arguments,
                result: t.result,
                isError: t.isError || undefined,
              })),
              ...(m.text ? [{ type: 'text' as const, text: m.text }] : []),
            ],
    }),
  });

  const answer = async (allow: boolean, grantPath?: string) => {
    if (!ask) return;
    // Allowing a session in another app is itself the durable allowance:
    // its subject is the app the card named.
    const grant =
      allow && ask.kind === 'sessions.spawn' && ask.facts.app
        ? { path: `app:${ask.facts.app}`, capability: 'sessions.spawn' as const }
        : grantPath
          ? { path: grantPath, capability: 'fs.write' as const }
          : null;
    await answerAsk(ask.id, { allow, ...(grant && { grant }) });
    setAsk(null);
  };

  const runningTool = [...liveTools].reverse().find((t) => !t.done);
  const activity = runningTool
    ? toolPhrase(runningTool.name, runningTool.arguments, false, props.toolIcons[runningTool.name])
    : { text: 'Thinking', icon: 'brain' as ChatIconName };

  const toggleWorked = useCallback(
    (id: string) => setOpenWorked((m) => ({ ...m, [id]: !m[id] })),
    [],
  );
  const toggleCall = useCallback(
    (cid: string) => setOpenCall((m) => ({ ...m, [cid]: !m[cid] })),
    [],
  );

  const renderTurn = (id: string) => {
    const turn = turnById.get(id);
    if (!turn) return null;
    if (turn.appEntry) {
      return (
        <UnknownPart
          kind={turn.appEntry.kind}
          app={turn.appEntry.app}
          data={turn.appEntry.data}
          context={turn.appEntry.context}
        />
      );
    }
    const synthetic = turn.id === 'live' || /^p\d+$/.test(turn.id);
    const locked = running || synthetic;
    if (turn.role === 'user') {
      const siblings = locked ? [] : siblingsOf(turn.id);
      const at = siblings.findIndex((e) => e.id === turn.id);
      return (
        <UserBubble
          id={turn.id}
          text={turn.text}
          files={turn.files}
          images={turn.images}
          sessionId={props.sessionId ?? ''}
          locked={locked}
          editing={editing?.id === turn.id ? editing.text : null}
          onEditChange={(text) => setEditing({ id: turn.id, text })}
          onEditSubmit={() => {
            if (editing && (editing.text.trim() || turn.files.length))
              void rewindTo(turn.id, editing.text, attachedPaths(turn), false);
          }}
          onEditCancel={() => setEditing(null)}
          onEdit={() => setEditing({ id: turn.id, text: turn.text })}
          onRegenerate={() => void rewindTo(turn.id, turn.text, attachedPaths(turn), false)}
          pager={
            siblings.length > 1 && at >= 0
              ? {
                  index: at,
                  count: siblings.length,
                  onStep: (delta) => void switchBranch(siblings[at + delta].id),
                }
              : null
          }
        />
      );
    }
    return (
      <AssistantTurn
        turn={turn}
        startedAt={turn.running ? turnStart : null}
        sessionId={props.sessionId ?? ''}
        workedOpen={openWorked[turn.id] ?? false}
        onToggleWorked={toggleWorked}
        openCall={openCall}
        onToggleCall={toggleCall}
        onFork={locked ? null : () => void fork(turn.id)}
        onOpenArtifact={props.onOpenArtifact}
        onOpenDiff={props.onOpenDiff}
        repos={repos}
        toolIcons={props.toolIcons}
      />
    );
  };

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <div style={{ position: 'absolute', inset: 0 }}>
        <ThreadPrimitive.Viewport
          ref={viewportRef}
          className="hs-scroll"
          style={{
            position: 'absolute',
            inset: 0,
            overflow: 'hidden auto',
            scrollbarGutter: 'stable both-edges',
            padding: '40px 0 224px',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 836,
              margin: 'auto auto 0',
              padding: '0 32px',
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            {props.forkedFrom && (
              <span
                style={{
                  alignSelf: 'center',
                  fontSize: 'var(--fs-cap)',
                  color: 'var(--dim)',
                  margin: '0 0 6px',
                }}
              >
                Forked from{' '}
                <span
                  className="hs-hovink hs-inkmut"
                  onClick={() => props.onOpenSession(props.forkedFrom!.id)}
                  style={{ cursor: 'pointer' }}
                >
                  {props.forkedFrom.title}
                </span>
              </span>
            )}
            <ThreadPrimitive.Messages>
              {({ message }) => renderTurn(message.id)}
            </ThreadPrimitive.Messages>
            {props.subagents.length > 0 && (
              <SpawnCard
                subagents={props.subagents}
                waiting={new Set(Object.values(elsewhereAsks))}
                onOpen={props.onOpenSession}
              />
            )}
            {ask && (
              <PermissionAsk
                ask={ask}
                onAllow={() => void answer(true)}
                onDeny={() => void answer(false)}
                onAlways={(folder) => void answer(true, folder)}
              />
            )}
            {props.serverAsk && (
              <div
                style={{
                  margin: '8px 0 2px',
                  padding: '13px 15px',
                  borderRadius: 'var(--r-card)',
                  border: 'var(--bw) dashed var(--cardb)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                {props.serverAsk}
              </div>
            )}

            {running && !streamText && !ask && (
              <LiveStatus icon={<ChatIcon name={activity.icon} />} label={activity.text} />
            )}

            {turnError && <ErrorCard error={turnError} />}
          </div>
        </ThreadPrimitive.Viewport>

        <TurnRail marks={marks} lit={lit} onJump={jumpTo} />
        {confirm && (
          <ShellConfirm
            title="Regenerate from here?"
            body={`A new reply replaces the old one. The ${confirm.hidden} exchange${confirm.hidden === 1 ? '' : 's'} after it will no longer show in this conversation; the branch pager above the prompt brings them back.`}
            action="Regenerate"
            onConfirm={() => void rewindTo(confirm.userId, confirm.text, confirm.files, true)}
            onCancel={() => setConfirm(null)}
          />
        )}

        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <div style={{ position: 'relative', width: '100%', maxWidth: 836, height: '100%' }}>
            <div
              style={{
                position: 'absolute',
                left: 29,
                right: 29,
                ...(empty ? { top: 0, bottom: 0, justifyContent: 'center' } : { bottom: 6 }),
                display: 'flex',
                flexDirection: 'column',
                // The column spans the whole transcript on the opening
                // screen, where a card the transcript holds sits beneath
                // it; only the composer itself takes the pointer.
                pointerEvents: 'none',
              }}
            >
              {empty && (
                <span
                  style={{
                    marginBottom: 24,
                    textAlign: 'center',
                    fontSize: 'var(--fs-hero)',
                    fontWeight: 'var(--fw-strong)',
                    letterSpacing: '-0.01em',
                    color: 'var(--text)',
                  }}
                >
                  {greeting}
                </span>
              )}
              {!empty && (
                <div
                  style={{
                    position: 'absolute',
                    bottom: '100%',
                    left: 0,
                    right: 0,
                    marginBottom: 12,
                    display: 'flex',
                    justifyContent: 'center',
                    zIndex: 6,
                    pointerEvents: 'none',
                  }}
                >
                  <ThreadPrimitive.ScrollToBottom
                    className="hs-jump hs-glassbtn"
                    onClick={(e) => {
                      e.preventDefault();
                      const vp = viewportRef.current;
                      vp?.scrollTo({ top: vp.scrollHeight, behavior: 'smooth' });
                    }}
                    style={{
                      pointerEvents: 'auto',
                      display: 'grid',
                      placeItems: 'center',
                      width: 30,
                      height: 30,
                      backdropFilter: 'var(--blur-surface)',
                      WebkitBackdropFilter: 'var(--blur-surface)',
                      color: 'var(--text)',
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  >
                    <ChevronDownGlyph size={12} />
                  </ThreadPrimitive.ScrollToBottom>
                </div>
              )}
              <div style={{ pointerEvents: 'auto' }}>
                <Composer
                  sessionId={props.sessionId}
                  draft={props.draft}
                  onDraftChange={props.onDraftChange}
                  attached={props.attached}
                  onDetach={(path) =>
                    props.onAttachedChange(props.attached.filter((p) => p !== path))
                  }
                  quotes={props.quotes}
                  onDropQuote={(id) =>
                    props.onQuotesChange(props.quotes.filter((q) => q.id !== id))
                  }
                  comments={props.comments}
                  onDropComment={(at) =>
                    props.onCommentsChange(props.comments.filter((_, n) => n !== at))
                  }
                  onSend={() => void sendText(props.draft)}
                  running={running}
                  onStop={() => {
                    if (props.sessionId) void abortTurn(props.sessionId);
                  }}
                  onCtxClick={props.onCtxClick}
                  onPlusClick={props.onPlusClick}
                  contextPct={contextPct}
                  level={props.level}
                />
              </div>
              {!empty && <div style={{ height: 10, flex: 'none' }} />}
            </div>
          </div>
        </div>
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 8,
            height: 48,
            background: 'linear-gradient(180deg,var(--win) 8%,transparent)',
            pointerEvents: 'none',
          }}
        />
      </div>
    </AssistantRuntimeProvider>
  );
}

function Composer({
  sessionId,
  draft,
  onDraftChange,
  attached,
  onDetach,
  quotes,
  onDropQuote,
  comments,
  onDropComment,
  onSend,
  running,
  onStop,
  onCtxClick,
  onPlusClick,
  contextPct,
  level,
}: {
  /** The session the typing menus search in; both are session-scoped, so
   *  a screen that holds no session yet opens neither. */
  sessionId: string | null;
  draft: string;
  onDraftChange: (text: string) => void;
  attached: string[];
  onDetach: (path: string) => void;
  quotes: TerminalQuote[];
  onDropQuote: (id: string) => void;
  comments: ReviewComment[];
  /** Drops the comment at that place in the list. */
  onDropComment: (at: number) => void;
  onSend: () => void;
  running: boolean;
  onStop: () => void;
  onCtxClick: (e: ReactMouseEvent<HTMLElement>) => void;
  onPlusClick: (e: ReactMouseEvent<HTMLElement>) => void;
  /** How full the window is, or null where there is no window to fill. */
  contextPct: number | null;
  level: ChatViewProps['level'];
}) {
  const taRef = useRef<HTMLTextAreaElement>(null);
  const [caret, setCaret] = useState(0);
  /** Where a menu was dismissed, so Escape closes it until the caret
   *  leaves the token it was opened on. */
  const [closedAt, setClosedAt] = useState<number | null>(null);
  const trigger = sessionId ? triggerAt(draft, caret) : null;
  const menu = trigger && trigger.start !== closedAt ? trigger : null;

  const applyMenu = (next: string, at: number) => {
    onDraftChange(next);
    requestAnimationFrame(() => {
      const ta = taRef.current;
      if (!ta) return;
      ta.focus();
      ta.setSelectionRange(at, at);
      setCaret(at);
    });
  };

  return (
    <div style={{ position: 'relative' }}>
      {menu && sessionId && (
        <ComposerMenu
          sessionId={sessionId}
          trigger={menu}
          draft={draft}
          onApply={applyMenu}
          onDismiss={() => setClosedAt(menu.start)}
        />
      )}
      <div
        style={{
          position: 'relative',
          zIndex: 1,
          borderRadius: 'var(--r-card)',
          background: 'var(--pane)',
          backdropFilter: 'var(--blur-surface)',
          WebkitBackdropFilter: 'var(--blur-surface)',
          border: 'var(--bw) solid var(--tipline)',
          boxShadow: 'inset 0 1px 0 var(--glossline), var(--shadow-float)',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: 0,
            left: '9%',
            right: '9%',
            height: 1,
            background: 'linear-gradient(90deg,transparent,var(--glimmer) 50%,transparent)',
            pointerEvents: 'none',
          }}
        />
        {(attached.length > 0 || quotes.length > 0 || comments.length > 0) && (
          <div
            className="hs-scroll"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 5,
              padding: '10px 12px 0',
              maxHeight: 104,
              overflow: 'hidden auto',
            }}
          >
            {quotes.map((quote) => (
              <FileChip
                key={quote.id}
                mark={<TerminalGlyph size={13} />}
                name={`${quote.shell} · ${lineCount(quote.text)}`}
                title={quote.text}
                onRemove={() => onDropQuote(quote.id)}
              />
            ))}
            {comments.map((comment, at) => (
              <FileChip
                key={`${comment.file}:${comment.range}`}
                mark={<BranchGlyph size={13} />}
                name={`${baseName(comment.file)} ${comment.range}`}
                title={[comment.file, comment.header, ...comment.lines].join('\n')}
                onRemove={() => onDropComment(at)}
              />
            ))}
            {attached.map((path) => (
              <FileChip
                key={path}
                mark={
                  <SystemIcon
                    path={path}
                    isDir={false}
                    size={14}
                    thumbnail
                    fallback={<DocGlyph size={13} />}
                  />
                }
                name={baseName(path)}
                title={path}
                onRemove={() => onDetach(path)}
              />
            ))}
          </div>
        )}
        <textarea
          ref={taRef}
          className="hs-ta hs-scroll"
          value={draft}
          onChange={(e) => {
            onDraftChange(e.target.value);
            setCaret(e.target.selectionStart);
          }}
          onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              onSend();
            }
          }}
          placeholder="Ask anything, attach pictures or files, let it do work for you"
          style={{
            margin: '14px 16px 4px',
            padding: 0,
            border: 'none',
            outline: 'none',
            background: 'transparent',
            resize: 'none',
            fontFamily: 'var(--font-app)',
            fontSize: 'var(--chat-size)',
            lineHeight: 1.55,
            color: 'var(--text)',
          }}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '6px 8px 8px' }}>
          <span
            className="hs-hovink hs-inkdim"
            title="Attach"
            onClick={onPlusClick}
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 30,
              height: 30,
              borderRadius: 'var(--r-row)',
              cursor: 'pointer',
            }}
          >
            <AttachPlusGlyph size={16} />
          </span>
          {level && (
            <PermissionLevelControl
              scope="app"
              level={level.own}
              inForce={level.inForce}
              onChange={level.onChange}
              sandboxEnforced={level.sandboxEnforced}
              dir="up"
            />
          )}
          <span style={{ flex: 1 }} />
          {contextPct !== null && (
            <span
              onClick={onCtxClick}
              style={{
                position: 'relative',
                display: 'grid',
                placeItems: 'center',
                width: 26,
                height: 26,
                marginRight: 4,
                cursor: 'pointer',
              }}
            >
              <ContextRing pct={contextPct} />
            </span>
          )}
          {running ? (
            <span
              onClick={onStop}
              style={{
                display: 'grid',
                placeItems: 'center',
                width: 30,
                height: 30,
                borderRadius: 'var(--r-round)',
                background: 'var(--accent-grad)',
                color: 'var(--accent-ink)',
                cursor: 'pointer',
                boxShadow: 'var(--accent-shadow)',
              }}
            >
              <svg width={12} height={12} viewBox="0 0 20 20">
                <rect x={5} y={5} width={10} height={10} rx={1.5} fill="currentColor" />
              </svg>
            </span>
          ) : draft.trim() ? (
            <span
              onClick={onSend}
              style={{
                display: 'grid',
                placeItems: 'center',
                width: 30,
                height: 30,
                borderRadius: 'var(--r-round)',
                background: 'var(--accent-grad)',
                color: 'var(--accent-ink)',
                cursor: 'pointer',
                boxShadow: 'var(--accent-shadow)',
              }}
            >
              <SendGlyph size={18} />
            </span>
          ) : (
            <span
              style={{
                display: 'grid',
                placeItems: 'center',
                width: 30,
                height: 30,
                borderRadius: 'var(--r-round)',
                background: 'var(--accent-grad-off)',
                color: 'var(--accent-ink)',
                cursor: 'default',
                opacity: 0.6,
                boxShadow:
                  'inset 0 0 0 1px rgba(255,255,255,.18),inset 0 1.5px 0 rgba(255,255,255,.45)',
              }}
            >
              <SendGlyph size={18} />
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function ContextRing({ pct }: { pct: number }) {
  return (
    <svg width={18} height={18} viewBox="0 0 20 20" style={{ transform: 'rotate(-90deg)' }}>
      <circle cx={10} cy={10} r={7.5} fill="none" stroke="var(--tipline)" strokeWidth={2.4} />
      <circle
        cx={10}
        cy={10}
        r={7.5}
        fill="none"
        stroke="var(--mut)"
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeDasharray={`${((pct / 100) * 47.1).toFixed(1)} 47.1`}
      />
    </svg>
  );
}

/** A prompt: the bubble, or the editor in its place, and the actions the
 *  branch allows — copy, edit, regenerate, and the pager where the log
 *  holds more than one prompt at this point. */
/** One picture a prompt carried: the picture itself, and behind a
 *  disclosure the words a model that cannot see it read instead. */
function PromptPicture({ image, sessionId }: { image: TurnImage; sessionId: string }) {
  const picture = usePictureOf(image.path);
  const [busy, setBusy] = useState(false);
  const described = image.described;
  return (
    <DescribedImage
      picture={
        picture ? (
          <img
            src={picture}
            alt={image.name}
            style={{
              maxWidth: '100%',
              maxHeight: 260,
              borderRadius: 'var(--r-mark)',
              display: 'block',
            }}
          />
        ) : (
          <FileChip mark={<DocGlyph size={13} />} name={image.name} title={image.path} />
        )
      }
      name={image.name}
      text={described?.text ?? null}
      model={described?.model ?? null}
      {...(described &&
        described.text === null && {
          gap:
            described.reason === 'over_cap'
              ? 'not described: more than ten images'
              : `could not be described: ${described.reason}`,
        })}
      busy={busy}
      onReprocess={() => {
        setBusy(true);
        void describeImage(sessionId, image.handle).finally(() => setBusy(false));
      }}
    />
  );
}

const UserBubble = memo(function UserBubble({
  id,
  text,
  files,
  images,
  sessionId,
  locked,
  editing,
  onEditChange,
  onEditSubmit,
  onEditCancel,
  onEdit,
  onRegenerate,
  pager,
}: {
  id: string;
  text: string;
  /** The files the prompt carried, drawn as chips above the bubble. */
  files: ShellMsg['files'];
  /** The pictures the prompt carried, each with what the model read. */
  images: TurnImage[];
  sessionId: string;
  /** No branch actions while a turn runs or the row is not yet in the log. */
  locked: boolean;
  /** The editor's text while this prompt is being edited. */
  editing: string | null;
  onEditChange: (text: string) => void;
  onEditSubmit: () => void;
  onEditCancel: () => void;
  onEdit: () => void;
  onRegenerate: () => void;
  pager: { index: number; count: number; onStep: (delta: -1 | 1) => void } | null;
}) {
  const action = (title: string, glyph: ReactNode, onClick: () => void) => (
    <span
      className="hs-hovink hs-inkdim"
      title={title}
      onClick={onClick}
      style={{
        display: 'grid',
        placeItems: 'center',
        width: 24,
        height: 24,
        cursor: 'pointer',
      }}
    >
      {glyph}
    </span>
  );
  return (
    <div
      className="hs-turn"
      data-turn={id}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-end',
        gap: 5,
        margin: '12px 0 2px',
      }}
    >
      {images.map((image) => (
        <PromptPicture key={image.handle} image={image} sessionId={sessionId} />
      ))}
      {files.length > 0 && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'flex-end',
            gap: 5,
            maxWidth: '62%',
          }}
        >
          {files.map((file) => (
            <FileChip
              key={file.handle}
              mark={
                file.path ? (
                  <SystemIcon
                    path={file.path}
                    isDir={false}
                    size={14}
                    thumbnail
                    fallback={<DocGlyph size={13} />}
                  />
                ) : (
                  <DocGlyph size={13} />
                )
              }
              name={file.name}
              {...(file.path && { title: file.path })}
            />
          ))}
        </div>
      )}
      {editing !== null ? (
        <textarea
          className="hs-ta"
          autoFocus
          value={editing}
          onChange={(e) => onEditChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              onEditCancel();
            } else if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              onEditSubmit();
            }
          }}
          rows={Math.min(12, Math.max(1, editing.split('\n').length))}
          style={{
            width: '62%',
            padding: '9px 14px',
            fontSize: 'var(--chat-size)',
            lineHeight: 1.5,
            borderRadius: 'var(--r-mark) var(--r-mark) var(--r-xs) var(--r-mark)',
            background: 'var(--bubu)',
            color: 'var(--bubut)',
            border: 'var(--bw) solid var(--accent)',
            outline: 'none',
            resize: 'none',
            fontFamily: 'inherit',
            boxSizing: 'border-box',
          }}
        />
      ) : (
        text && (
          <span
            style={{
              maxWidth: '62%',
              padding: '9px 14px',
              fontSize: 'var(--chat-size)',
              lineHeight: 1.5,
              borderRadius: 'var(--r-mark) var(--r-mark) var(--r-xs) var(--r-mark)',
              background: 'var(--bubu)',
              color: 'var(--bubut)',
              whiteSpace: 'pre-wrap',
            }}
          >
            {text}
          </span>
        )
      )}
      <div
        className="hs-abar"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 2,
          paddingRight: 2,
          margin: '-3px 0 -5px',
        }}
      >
        {pager && (
          <span
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 2,
              marginRight: 6,
              fontFamily: 'var(--font-mono)',
              fontSize: 'var(--fs-mono)',
              color: 'var(--dim)',
              userSelect: 'none',
            }}
          >
            <span
              className={pager.index > 0 ? 'hs-hovink' : undefined}
              onClick={pager.index > 0 ? () => pager.onStep(-1) : undefined}
              style={{ padding: '0 4px', cursor: pager.index > 0 ? 'pointer' : 'default' }}
            >
              ‹
            </span>
            {pager.index + 1} / {pager.count}
            <span
              className={pager.index < pager.count - 1 ? 'hs-hovink' : undefined}
              onClick={pager.index < pager.count - 1 ? () => pager.onStep(1) : undefined}
              style={{
                padding: '0 4px',
                cursor: pager.index < pager.count - 1 ? 'pointer' : 'default',
              }}
            >
              ›
            </span>
          </span>
        )}
        {text && action('Copy', <CopyGlyph />, () => void navigator.clipboard.writeText(text))}
        {!locked && editing === null && action('Edit', <EditGlyph size={13} />, onEdit)}
        {!locked &&
          editing === null &&
          action('Regenerate', <RetryGlyph size={13} />, onRegenerate)}
      </div>
    </div>
  );
});

/** An assistant turn under its time line — "Working for" ticking while it
 *  runs, "Worked for" once it has settled. Running turns show live tool
 *  lines; settled turns fold them under one summary row above the reply.
 *  Memoized — settled turns keep stable props, so streaming re-renders only
 *  the live turn. */
const AssistantTurn = memo(function AssistantTurn({
  turn,
  startedAt,
  sessionId,
  workedOpen,
  onToggleWorked,
  openCall,
  onToggleCall,
  onFork,
  onOpenArtifact,
  onOpenDiff,
  repos,
  toolIcons,
}: {
  turn: ShellMsg;
  /** When the live turn started; null for a settled one. */
  startedAt: number | null;
  sessionId: string;
  workedOpen: boolean;
  onToggleWorked: (id: string) => void;
  openCall: Record<string, boolean>;
  onToggleCall: (id: string) => void;
  /** Forks a new session from this reply; null while the turn runs. */
  onFork: (() => void) | null;
  onOpenArtifact: (path: string) => void;
  /** Opens the files this turn changed, in the repository they sit in. */
  onOpenDiff: (source: DiffSource) => void;
  /** The repositories the diff panel's picker offers. */
  repos: RepoHead[];
  toolIcons: Record<string, ChatIconName>;
}) {
  const tools = turn.tools;
  const changed = changedPaths(tools);
  const diff = turnDiff(changed, repos);
  const timed = turn.running ? startedAt !== null : turn.workedMs !== undefined;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
      {timed && (
        <div
          style={{
            padding: '4px 4px 8px',
            borderBottom: 'var(--bw) solid var(--line)',
            fontSize: 'var(--fs-md)',
            color: 'var(--mut)',
            fontVariantNumeric: 'tabular-nums',
            userSelect: 'none',
          }}
        >
          {turn.running ? (
            <>
              Working for <Elapsed since={startedAt!} />
            </>
          ) : (
            `Worked for ${formatElapsed(turn.workedMs!)}`
          )}
        </div>
      )}
      {tools.length > 0 && turn.running && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7, margin: '6px 0 2px' }}>
          {tools.map((tool) => (
            <ToolLine
              key={tool.callId}
              tool={tool}
              sessionId={sessionId}
              icon={toolIcons[tool.name]}
              open={openCall[tool.callId] ?? false}
              onToggle={() => onToggleCall(tool.callId)}
            />
          ))}
        </div>
      )}
      {tools.length > 0 && !turn.running && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7, margin: '6px 0 0' }}>
          <div
            className="hs-work"
            onClick={() => onToggleWorked(turn.id)}
            style={{
              display: 'flex',
              alignItems: 'center',
              margin: '0 -4px',
              cursor: 'pointer',
            }}
          >
            <span
              style={{
                display: 'grid',
                placeItems: 'center',
                width: 24,
                height: 24,
                flex: 'none',
              }}
            >
              <ChatIcon name={summaryIcon(tools, toolIcons)} />
            </span>
            {/* The sentence itself is the link, so the row keeps opening
                the calls it folds. */}
            <span
              className={diff ? 'hs-hovink hs-inkmut' : 'hs-inkmut'}
              onClick={
                diff
                  ? (e) => {
                      e.stopPropagation();
                      onOpenDiff(diff);
                    }
                  : undefined
              }
              style={{
                fontSize: 'var(--fs-md)',
                userSelect: 'none',
                ...(diff && { textDecoration: 'underline', textUnderlineOffset: 3 }),
              }}
            >
              {turnSummary(tools, changed)}
            </span>
          </div>
          {workedOpen && (
            <div
              style={{
                position: 'relative',
                padding: '0 0 0 28px',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <span
                style={{
                  position: 'absolute',
                  left: 11,
                  top: 2,
                  bottom: 2,
                  width: 2,
                  borderRadius: 'var(--r-xs)',
                  background: 'var(--sline)',
                }}
              />
              {tools.map((tool) => (
                <ToolLine
                  key={tool.callId}
                  tool={tool}
                  sessionId={sessionId}
                  icon={toolIcons[tool.name]}
                  open={openCall[tool.callId] ?? false}
                  onToggle={() => onToggleCall(tool.callId)}
                />
              ))}
            </div>
          )}
          {tools.map((tool) => {
            const marker = tool.result ? IMAGE_MARKER.exec(tool.result) : null;
            return marker ? (
              <SessionImage key={tool.callId} sessionId={sessionId} name={marker[1]} />
            ) : null;
          })}
          {tools.flatMap((tool) =>
            (tool.wrote ?? []).map((path) => {
              const kind = artifactKind(path);
              return kind ? (
                <WrittenFile
                  key={`${tool.callId}:${path}`}
                  path={path}
                  kind={kind}
                  onOpen={onOpenArtifact}
                />
              ) : null;
            }),
          )}
        </div>
      )}
      {turn.text && (
        <div className="hs-turn" style={{ display: 'flex', flexDirection: 'column' }}>
          <div
            className="hs-md"
            style={{
              fontSize: 'var(--chat-size)',
              lineHeight: 'var(--chat-lh)',
              color: 'var(--text)',
              margin: '6px 0 2px',
            }}
          >
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS}>
              {turn.text}
            </ReactMarkdown>
          </div>
          {!turn.running && (
            <div
              style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '1px 0 2px -5px' }}
            >
              <div className="hs-abar" style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                <span
                  className="hs-hovink hs-inkdim"
                  onClick={() => void navigator.clipboard.writeText(turn.text)}
                  style={{
                    display: 'grid',
                    placeItems: 'center',
                    width: 24,
                    height: 24,
                    cursor: 'pointer',
                  }}
                >
                  <CopyGlyph />
                </span>
                {onFork && (
                  <span
                    className="hs-hovink hs-inkdim"
                    title="Fork from here"
                    onClick={onFork}
                    style={{
                      display: 'grid',
                      placeItems: 'center',
                      width: 24,
                      height: 24,
                      cursor: 'pointer',
                    }}
                  >
                    <ForkGlyph size={13} />
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
});

function ToolLine({
  tool,
  sessionId,
  icon,
  open,
  onToggle,
}: {
  tool: ToolItem;
  sessionId: string;
  /** The mark the app declared for this tool, where it declared one. */
  icon?: ChatIconName;
  open: boolean;
  onToggle: () => void;
}) {
  const phrase = toolPhrase(tool.name, tool.arguments, tool.done, icon);
  if (!tool.done) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minHeight: 24 }}>
          <span
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 24,
              height: 24,
              color: 'var(--dim)',
              flex: 'none',
            }}
          >
            <ChatIcon name={phrase.icon} />
          </span>
          <span style={{ fontSize: 'var(--fs-md)', color: 'var(--mut)' }}>{phrase.text}…</span>
        </div>
        {tool.output && (
          <pre
            className="hs-scroll"
            style={{
              margin: '0 0 0 14px',
              padding: '8px 11px',
              maxHeight: 180,
              overflow: 'auto',
              borderRadius: 'var(--r-row)',
              background: 'var(--tipbg)',
              border: 'var(--bw) solid var(--tipline)',
              fontFamily: 'var(--font-mono)',
              fontSize: 'var(--fs-mono-xs)',
              lineHeight: 1.6,
              color: 'var(--mut)',
              whiteSpace: 'pre-wrap',
            }}
          >
            {tool.output}
          </pre>
        )}
      </div>
    );
  }
  const marker = tool.result ? IMAGE_MARKER.exec(tool.result) : null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div
        className="hs-work"
        onClick={onToggle}
        style={{
          display: 'flex',
          alignItems: 'center',
          margin: '0 -4px',
          cursor: 'pointer',
        }}
      >
        <span
          className={tool.isError ? 'hs-inkbad' : undefined}
          style={{
            display: 'grid',
            placeItems: 'center',
            width: 24,
            height: 24,
            flex: 'none',
          }}
        >
          <ChatIcon name={tool.isError ? 'alert' : phrase.icon} />
        </span>
        <span
          className={tool.isError ? 'hs-inkbad' : 'hs-inkmut'}
          style={{ fontSize: 'var(--fs-md)', userSelect: 'none' }}
        >
          {phrase.text}
        </span>
        <ChevronRightGlyph size={11} style={{ transform: open ? 'rotate(90deg)' : undefined }} />
        {tool.ms !== undefined && tool.done && (
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 'var(--fs-mono-xs)',
            }}
          >
            {tool.ms >= 1000 ? `${(tool.ms / 1000).toFixed(1)}s` : `${tool.ms}ms`}
          </span>
        )}
      </div>
      {open && (
        <div
          style={{
            position: 'relative',
            padding: '0 0 0 28px',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <span
            style={{
              position: 'absolute',
              left: 11,
              top: 2,
              bottom: 2,
              width: 2,
              borderRadius: 'var(--r-xs)',
              background: 'var(--sline)',
            }}
          />
          <MonoBlock label="ARGUMENTS" text={tool.arguments} />
          {tool.result && !marker && <MonoBlock label="RESULT" text={tool.result} />}
        </div>
      )}
      {marker && <SessionImage sessionId={sessionId} name={marker[1]} />}
    </div>
  );
}

function MonoBlock({ label, text }: { label: string; text: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <span
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: 'var(--fs-pip)',
          letterSpacing: '0.12em',
          color: 'var(--dim)',
        }}
      >
        {label}
      </span>
      <pre
        className="hs-scroll"
        style={{
          margin: 0,
          padding: '8px 11px',
          maxHeight: 220,
          overflow: 'auto',
          borderRadius: 'var(--r-row)',
          background: 'var(--tipbg)',
          border: 'var(--bw) solid var(--tipline)',
          fontFamily: 'var(--font-mono)',
          fontSize: 'var(--fs-mono-xs)',
          lineHeight: 1.6,
          color: 'var(--mut)',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
        }}
      >
        {text}
      </pre>
    </div>
  );
}

/** An image the specialist produced, fetched with the bearer token (an
 *  <img src> cannot carry it) and shown from an object URL. */
/** A file the turn wrote, as a card that opens it. The size comes from the
 *  same silent-read route the panel reads the bytes through, so the card
 *  states what is on disc rather than what the tool's sentence claimed. */
function WrittenFile({
  path,
  kind,
  onOpen,
}: {
  path: string;
  kind: ArtifactKind;
  onOpen: (path: string) => void;
}) {
  const [size, setSize] = useState<number | undefined>(undefined);
  useEffect(() => {
    setSize(undefined);
    void fetch(`${window.hearthscale.harnessUrl}/fs/read?path=${encodeURIComponent(path)}`, {
      headers: { authorization: `Bearer ${window.hearthscale.token}` },
    })
      .then((res) => (res.ok ? (res.json() as Promise<{ size: number }>) : null))
      .then((read) => setSize(read?.size));
  }, [path]);
  return (
    <ArtifactCard
      kind={kind}
      name={baseName(path)}
      title={path}
      size={size}
      onClick={() => onOpen(path)}
    />
  );
}

function SessionImage({ sessionId, name }: { sessionId: string; name: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let revoked: string | null = null;
    void fetch(`${window.hearthscale.harnessUrl}/session/${sessionId}/file/${name}`, {
      headers: { authorization: `Bearer ${window.hearthscale.token}` },
    })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (blob) {
          revoked = URL.createObjectURL(blob);
          setUrl(revoked);
        }
      });
    return () => {
      if (revoked) URL.revokeObjectURL(revoked);
    };
  }, [sessionId, name]);
  if (!url) return null;
  return (
    <img
      src={url}
      alt="Generated image"
      style={{
        display: 'block',
        marginTop: 4,
        maxWidth: 420,
        borderRadius: 'var(--r-card)',
        border: 'var(--bw) solid var(--cardb)',
      }}
    />
  );
}

/** The children this session started: one card, the roster is the
 *  sidebar's. It counts the ones still working and the ones waiting on an
 *  answer, and a name opens that session. */
function SpawnCard({
  subagents,
  waiting,
  onOpen,
}: {
  subagents: { id: string; title: string; app: string; running: boolean }[];
  waiting: Set<string>;
  onOpen: (id: string) => void;
}) {
  const live = subagents.filter((child) => child.running).length;
  const needs = subagents.filter((child) => waiting.has(child.id)).length;
  return (
    <div
      style={{
        margin: '8px 0 2px',
        padding: '11px 14px',
        borderRadius: 'var(--r-card)',
        border: 'var(--bw) solid var(--cardb)',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: 'var(--fs-pip)',
            letterSpacing: '0.12em',
            color: 'var(--mut)',
          }}
        >
          {subagents.length === 1 ? '1 SUBAGENT' : `${subagents.length} SUBAGENTS`}
        </span>
        <span style={{ flex: 1 }} />
        {live > 0 && (
          <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--mut)' }}>{live} working</span>
        )}
        {needs > 0 && (
          <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text)' }}>{needs} needs you</span>
        )}
      </div>
      {subagents.map((child) => (
        <div
          key={child.id}
          className="hs-hovbox-ink hs-inkmut"
          onClick={() => onOpen(child.id)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '3px 4px',
            borderRadius: 'var(--r-row)',
            cursor: 'pointer',
            userSelect: 'none',
          }}
        >
          <SessionStatusGlyph state={child.running ? 'working' : 'rest'} />
          <span
            style={{
              flex: 1,
              minWidth: 0,
              fontSize: 'var(--fs-row)',
              color: 'var(--text)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {child.title}
          </span>
          {waiting.has(child.id) && (
            <span style={{ fontSize: 'var(--fs-cap)', color: 'var(--mut)' }}>needs you</span>
          )}
          <span style={{ fontSize: 'var(--fs-cap)', color: 'var(--dim)' }}>{child.app}</span>
        </div>
      ))}
    </div>
  );
}

/** The ask kinds that park a card below this session's transcript: the
 *  tool and sandbox gates, the browser-profile gate (§7.11), the connector
 *  gate, and any app-declared kind (`app:<id>/<kind>`) such as the browser
 *  handoff. */
function sessionCardKind(kind: string): boolean {
  return (
    kind === 'tool' ||
    kind === 'sandbox.violation' ||
    kind === 'origin.read' ||
    kind === 'connector.use' ||
    kind === 'sessions.spawn' ||
    kind.startsWith('app:')
  );
}

/** The permission ask. The card states what will happen from core-computed
 *  facts: the resolved path, the command, the tool name, and the reason a
 *  command review sent the call here. A grant is never offered on a
 *  deny-read path, whose ladder step outranks every grant. */
function PermissionAsk({
  ask,
  onAllow,
  onDeny,
  onAlways,
}: {
  ask: Ask;
  onAllow: () => void;
  onDeny: () => void;
  onAlways: (folder: string) => void;
}) {
  const tool = ask.facts.tool ?? '';
  const path = ask.facts.path ?? null;
  const detail = ask.facts.command ?? path;
  const grantable = (tool === 'write' || tool === 'edit') && path && !ask.facts.denyRead;
  const violation = ask.kind === 'sandbox.violation';
  const origin = ask.kind === 'origin.read' ? (ask.facts.origin ?? '') : null;
  const connector = ask.kind === 'connector.use' ? (ask.facts.connector ?? '') : null;
  /** A `sessions.spawn` ask: the app the agent would work through. */
  const spawnApp = ask.kind === 'sessions.spawn' ? (ask.facts.app ?? '') : null;
  /** An app-declared ask (`app:<id>/<kind>`): the app that raised it. */
  const appAsk = ask.kind.startsWith('app:') ? ask.kind.slice(4).split('/')[0] : null;
  /** The kinds with no sentence of their own take the gate's own. */
  const plain = origin === null && connector === null && spawnApp === null && !appAsk;
  const who = ask.principal.kind === 'app' ? ask.principal.id : 'The agent';
  const review = ask.facts.review ?? null;
  const denied = [...(ask.facts.paths ?? []), ...(ask.facts.hosts ?? [])];
  const chip: CSSProperties = {
    fontFamily: 'var(--font-mono)',
    fontSize: 'var(--fs-cap)',
    padding: '1px 6px',
    borderRadius: 'var(--r-ctl)',
    background: 'var(--hov)',
    wordBreak: 'break-all',
  };
  const label =
    origin !== null
      ? 'PERMISSION · YOUR BROWSER PROFILE'
      : connector !== null
        ? 'PERMISSION · CONNECTOR'
        : spawnApp !== null
          ? 'PERMISSION · ANOTHER APP'
          : appAsk
            ? `THE ${appAsk.toUpperCase()} APP ASKS`
            : violation
              ? ask.facts.notPreChecked
                ? 'PERMISSION · NOT PRE-CHECKED'
                : 'PERMISSION · SANDBOX'
              : ask.facts.denyRead
                ? 'PERMISSION · PROTECTED PATH'
                : tool === 'write' || tool === 'edit'
                  ? 'PERMISSION · FILE WRITE'
                  : tool === 'bash'
                    ? ask.facts.unsandboxed
                      ? 'PERMISSION · RUN COMMAND (UNSANDBOXED)'
                      : 'PERMISSION · RUN COMMAND'
                    : `PERMISSION · ${tool.toUpperCase()}`;
  return (
    <PermissionCard
      label={label}
      detail={
        review && (
          <>
            The review sent this to you: {review.reason}
            {review.correctness && <> It also found a likely mistake: {review.correctness}</>}
          </>
        )
      }
      extra={
        grantable && (
          <span
            className="hs-glassbtn hs-hovink hs-inkmut"
            onClick={() => onAlways(folderOf(path as string))}
            style={{
              padding: '5px 12px',
              fontSize: 'var(--fs-sm)',
              cursor: 'pointer',
              userSelect: 'none',
            }}
          >
            Always allow in this folder
          </span>
        )
      }
      onAccept={onAllow}
      onDecline={onDeny}
    >
      {origin !== null && (
        <>
          {who} wants to read websites through your browser profile. Your cookies go with the
          request, so it reads what your account can see — on <span style={chip}>{origin}</span>{' '}
          now, and on any other site from here on.
        </>
      )}
      {connector !== null && (
        <>
          {who} wants to use <span style={chip}>{tool}</span> from the{' '}
          <span style={chip}>{connector}</span> connector. Allowing covers every tool of that
          connector from now on.
        </>
      )}
      {spawnApp !== null && (
        <>
          {who} wants to run part of this work in the <span style={chip}>{spawnApp}</span> app. The
          session it starts runs under that app, with that app's own permissions. Allowing covers
          every session it starts there from now on.
        </>
      )}
      {appAsk && <>{ask.facts.argumentsText ?? 'The app asks for your go-ahead.'}</>}
      {plain && <>The agent wants to {tool === 'bash' ? 'run' : tool} </>}
      {plain && detail && <span style={chip}>{detail}</span>}
      {plain && <>{!detail && tool}.</>}
      {ask.facts.denyRead && (
        <> This path holds credentials or another program's secrets, so even a read asks.</>
      )}
      {violation && ask.facts.notPreChecked && (
        <> It ran too long to pre-check, so nothing about it is known.</>
      )}
      {violation && denied.length > 0 && (
        <>
          {' '}
          The quiet sandbox denied{' '}
          {denied.map((item, i) => (
            <span key={item}>
              {i > 0 && ', '}
              <span style={chip}>{item}</span>
            </span>
          ))}
          . Allowing runs it again with that access.
        </>
      )}
      {ask.facts.unsandboxed && !violation && (
        <> This machine has no sandbox enforcement, so nothing fences what it does.</>
      )}
      {ask.facts.sandbox && <> It runs under the app's own sandbox ({ask.facts.sandbox}).</>}
    </PermissionCard>
  );
}

/** A failure is a fact, not a gate: glass card, the glyph carries the color. */
function ErrorCard({ error }: { error: string }) {
  return (
    <div
      style={{
        margin: '8px 0 2px',
        padding: '12px 14px',
        borderRadius: 'var(--r-card)',
        background: 'var(--hov)',
        border: 'var(--bw) solid var(--tipline)',
        boxShadow: 'inset 0 1px 0 var(--glossline)',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <svg
          width={11}
          height={11}
          viewBox="0 0 10 10"
          style={{ color: 'var(--bad)', flex: 'none' }}
        >
          <path
            d="M0.8 0.8l8.4 8.4M9.2 0.8 0.8 9.2"
            stroke="currentColor"
            strokeWidth={1.4}
            fill="none"
          />
        </svg>
        <span
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: 'var(--fs-pip)',
            letterSpacing: '0.12em',
            color: 'var(--mut)',
          }}
        >
          THE TURN FAILED
        </span>
      </div>
      <pre
        style={{
          margin: 0,
          padding: '8px 11px',
          borderRadius: 'var(--r-row)',
          background: 'var(--tipbg)',
          fontFamily: 'var(--font-mono)',
          fontSize: 'var(--fs-mono-xs)',
          lineHeight: 1.6,
          color: 'var(--mut)',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
        }}
      >
        {error}
      </pre>
    </div>
  );
}
