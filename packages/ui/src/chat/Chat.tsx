/**
 * The chat: the transcript of one session's current branch and the
 * composer under it, or the composer alone, fed by a `ChatSource` the host
 * fills from its client. The component fills the box it is given and
 * owns nothing outside it: cards stay the host's.
 *
 * The transcript follows the newest words while the reader is at the end,
 * keeps a sent prompt near the top while its answer streams below it, and
 * stays where the reader scrolled to otherwise. The groups the person
 * opened and where they read are kept per conversation in the host's
 * records.
 */
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { JSONContent } from '@tiptap/core';
import { defaultRangeExtractor, useVirtualizer, type Range } from '@tanstack/react-virtual';
import {
  isTreeEntry,
  readingWords,
  type Entry,
  type Session,
  type UserPart,
} from '@hearthscale/contract';
import { Lightbox, type LightboxItem } from '../Lightbox.js';
import { tokenMs } from '../motion/motion.js';
import { AttachGlyph, ChevronDownGlyph, FolderGlyph, RestartGlyph } from '../shell-icons.js';
import { ShellConfirm } from '../ShellConfirm.js';
import { ThreadMark } from '../ThreadMark.js';
import type { ViewTarget } from '../view/ViewFrame.js';
import {
  ActivityGroupRow,
  LiveRow,
  OpenedRun,
  RunToggleRow,
  SpawnRow,
  WorkRow,
} from './ActivityRows.js';
import {
  ChatComposer,
  type ChatComposerHandle,
  type ChatContext,
  type SearchPlaces,
} from './ChatComposer.js';
import type { MarkdownLinks } from './markdown.js';
import { MediaRow, playAsset } from './Media.js';
import { AnswerActions, AssistantRow, promptPieces, QueuedRow, UserRow } from './Messages.js';
import type { ShelfItem } from './shelf.js';
import {
  ChatRuntimeContext,
  type ChatPlace,
  type ChatRecord,
  type ChatRecords,
  type ChatRuntime,
  type ChatSource,
  type Described,
} from './source.js';
import { sameData, useKeptRows, useSameData } from './stable.js';
import { readyText } from './stream-blocks.js';
import { promptText, timelineRowsOf, type LiveTurn, type TimelineRow } from './timeline.js';
import type { WordContext } from './tool-words.js';
import {
  AppEntryRow,
  ChangedFilesCard,
  CitationsCard,
  CompactionRow,
  NoticeRow,
  LevelMarkRow,
  TailMarkRow,
  ThinkingRow,
  TurnFoldRow,
  WorkingRow,
} from './TurnRows.js';
import { callsUnder, mediaOf, workEntriesOf, type MediaItem, type WorkEntry } from './work.js';

export type {
  AssetUrl,
  ChangedFile,
  ChatRecord,
  ChatRecords,
  ChatSource,
  Dictation,
  DictationListener,
} from './source.js';
export type { ChatContext, SearchPlace, SearchPlaces } from './ChatComposer.js';

/** A draft as the composer's editor holds it, chips and all. */
export type ChatDraft = JSONContent;

export interface ChatProps {
  /** Null on the opening screen, before the first message creates one. */
  sessionId: string | null;
  source: ChatSource;
  /** Creates the session the first message goes into and answers its id;
   *  the host then renders the chat with that id. */
  ensureSession: () => Promise<string>;
  /** The app and the project the first message creates the conversation
   *  in, where the composer's menus look before it exists. */
  app: string;
  project?: string;
  /** The project's name, which the opening screen says the conversation
   *  goes into. */
  destination?: string;
  /** `composer` draws the composer alone, at its own height, for a host
   *  that shows the conversation's transcript its own way or not at all. */
  layout: 'chat' | 'composer';
  /** How a reply shows while it streams: its words as they arrive, drawn
   *  once a frame, or a finished paragraph or code block at a time. */
  replies: 'tokens' | 'blocks';
  /** The draft and the shelf, which the host keeps per conversation. */
  draft: JSONContent | null;
  onDraftChange: (draft: JSONContent) => void;
  /** The composer never takes the keyboard focus by itself: the host
   *  shows the chat where the person does not work now. */
  quiet: boolean;
  shelf: ShelfItem[];
  onShelfChange: (items: ShelfItem[]) => void;
  /** What the window's views add to the model's context. */
  context: ChatContext;
  /** What leads the composer's footer: the level control. */
  composerLeading?: ReactNode;
  /** The models the conversation runs on, before the composer's tools. */
  composerModels?: ReactNode;
  /** The places of the file index the conversation's search may keep to,
   *  which the attach menu offers and the shelf shows. */
  composerPlaces?: SearchPlaces;
  /** A level change the control asked for and the platform refused, in
   *  the platform's words; the composer shows it. */
  levelRefused?: string;
  /** Requests and proposals the host docks on the composer. */
  dock?: ReactNode;
  /** A request waits in the dock: the editor rests until it is answered. */
  answering?: boolean;
  /** A question waits docked on the composer: the editor's words answer
   *  it. */
  answerText?(text: string): void;
  /** The opening screen's headline. */
  greeting: string;
  /** What the running turn waits on before its first words, such as a
   *  model loading into memory. */
  waiting?: string;
  /** The platform stopped: a running turn will not finish. */
  stopped?: boolean;
  /** The title of the conversation this one was forked from. */
  forkedFrom?: string;
  /** Opens another conversation: a helper, a fork. */
  onOpenSession?: (id: string) => void;
  /** Where the conversation's open groups and reading place are kept. */
  records: ChatRecords;
}

/** The pitch one mark occupies on the rail at rest, the tightest it
 *  compresses to, and the rail's own padding, which `.hs-turn-rail`
 *  sets. */
const RAIL_STEP = 9;
const RAIL_STEP_MIN = 4;
const RAIL_PAD = 10;

/** How near the end the reader must be for the transcript to follow the
 *  newest words again, and where a sent prompt is held from the top. */
const FOLLOW_BAND = 40;
const ANCHOR_OFFSET = 24;
/** Where a row the reader travels to stands from the top of the view. */
const REVEAL_OFFSET = 28;
/** The height a row is taken to have until it is drawn, and how many rows
 *  past each edge of the view are drawn. */
const ROW_ESTIMATE = 96;
const OVERSCAN = 6;
const RECORD_DELAY_MS = 400;
/** The least time between two draws of a reply that shows a finished
 *  block at a time. */
const STREAM_STEP_MS = 400;

/** A streaming reply's words so far, the way to cancel its next draw, and
 *  when it last drew. */
function idleStream() {
  return { text: '', reasoning: '', cancel: null as (() => void) | null, drawn: 0 };
}

type ScrollMode = 'follow' | 'anchor' | 'free';

/** The key a row keeps while it streams and once it is logged. */
const rowKey = (row: TimelineRow) => (row.kind === 'assistant' ? row.key : row.id);

/** A row with a call, at any depth, that runs one of `running`'s cells or
 *  processes. */
const runsWork = (running: { cells: number[]; processes: number[] }) => (row: TimelineRow) =>
  'entries' in row &&
  row.entries.some((e) => {
    const work = !('kind' in e) ? e : e.kind === 'work' ? e.work : null;
    return (
      work !== null &&
      callsUnder(work).some(
        (call) =>
          (call.cell !== undefined && running.cells.includes(call.cell)) ||
          (call.process !== undefined && running.processes.includes(call.process)),
      )
    );
  });

/** The keys of the rows at the two ends of a selection, a point beyond the
 *  list standing at its first or last row; `null` for a selection that
 *  does not reach into the list. */
type HeldRows = { from: string; to: string } | null;

function heldRowsOf(list: HTMLElement, selection: Selection, rows: TimelineRow[]): HeldRows {
  const { anchorNode, focusNode } = selection;
  const root = list.getRootNode();
  if (anchorNode?.getRootNode() !== root || focusNode?.getRootNode() !== root || !rows.length)
    return null;
  const whole = document.createRange();
  whole.selectNodeContents(list);
  const fromSide = whole.comparePoint(anchorNode, selection.anchorOffset);
  const toSide = whole.comparePoint(focusNode, selection.focusOffset);
  if (fromSide === toSide && fromSide !== 0) return null;
  const at = (node: Node, offset: number, side: number): string | null => {
    if (side !== 0) return rowKey(side < 0 ? rows[0]! : rows[rows.length - 1]!);
    const inner =
      node === list
        ? list.children[Math.min(offset, list.children.length - 1)]
        : node instanceof Element
          ? node
          : node.parentElement;
    const row = rows[Number(inner?.closest<HTMLElement>('.hs-transcript-row')?.dataset.index)];
    return row ? rowKey(row) : null;
  };
  const from = at(anchorNode, selection.anchorOffset, fromSide);
  const to = at(focusNode, selection.focusOffset, toSide);
  return from !== null && to !== null ? { from, to } : null;
}

/** @category Chat */
export function Chat(props: ChatProps) {
  const { sessionId, source, records, layout } = props;
  const [path, setPath] = useState<Entry[]>([]);
  const [tree, setTree] = useState<Entry[]>([]);
  /** The session whose entries `path` and `tree` hold. */
  const [loaded, setLoaded] = useState<string | null>(null);
  const loadedRef = useRef(loaded);
  loadedRef.current = loaded;
  const [live, setLive] = useState<{ turn: string | null; since: number } | null>(null);
  const [pending, setPending] = useState<{ text: string; parts: UserPart[] } | null>(null);
  /** Steers sent while the turn runs, until the turn reads them. */
  const [queued, setQueued] = useState<string[]>([]);
  /** Moves after every turn and whenever what the session runs on may
   *  have changed, so what reads the session reads again. */
  const [version, setVersion] = useState(0);
  const [dropping, setDropping] = useState(false);
  const [streamText, setStreamText] = useState('');
  const [streamReasoning, setStreamReasoning] = useState('');
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [confirm, setConfirm] = useState<{ id: string; text: string; hidden: number } | null>(null);
  /** The notice of a refused message, a refused Stop or a conversation
   *  that could not be read. */
  const [failure, setFailure] = useState<string | null>(null);
  const refusedMessage = (e: unknown) =>
    setFailure(`The message was refused: ${e instanceof Error ? e.message : String(e)}`);
  const [outputs, setOutputs] = useState<ReadonlyMap<string, string>>(new Map());
  const [progress, setProgress] = useState<ReadonlyMap<string, number>>(new Map());
  const [waits, setWaits] = useState<ReadonlyMap<string, string>>(new Map());
  const [reading, setReading] = useState<{ processed: number; total: number } | null>(null);
  const [children, setChildren] = useState<Session[]>([]);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [lightbox, setLightbox] = useState<{ items: LightboxItem[]; start: number } | null>(null);
  const [atEnd, setAtEnd] = useState(true);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const spacerRef = useRef<HTMLDivElement | null>(null);
  const composeBoxRef = useRef<HTMLDivElement | null>(null);
  const composer = useRef<ChatComposerHandle | null>(null);
  const mode = useRef<ScrollMode>('follow');
  /** While anchored: whether the rows under the sent prompt fitted the
   *  view at the last placing, so its end showed above the composer. */
  const fitted = useRef(false);
  const restore = useRef<ChatPlace | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const kept = useRef<{ row: HTMLElement; top: number } | null>(null);
  const sessionRef = useRef(sessionId);
  sessionRef.current = sessionId;
  // Whether the conversation handed work to helpers, whose changes then
  // move its rows.
  const handsOff = useRef(false);
  // Deltas arrive a few words at a time and land in the stream's words.
  // Word by word, the reply draws them at the next frame; a block at a
  // time, it draws the words up to their last finished block, at most once
  // a step, so a block arrives whole and nothing else draws between the
  // steps.
  const stream = useRef(idleStream());
  const repliesRef = useRef(props.replies);
  repliesRef.current = props.replies;

  const drawStream = useCallback(() => {
    const held = stream.current;
    held.cancel = null;
    held.drawn = performance.now();
    const blocks = repliesRef.current === 'blocks';
    setStreamText(blocks ? readyText(held.text) : held.text);
    setStreamReasoning(blocks ? readyText(held.reasoning) : held.reasoning);
  }, []);

  const resetStream = useCallback(() => {
    stream.current.cancel?.();
    stream.current = idleStream();
    setStreamText('');
    setStreamReasoning('');
  }, []);

  useEffect(() => () => stream.current.cancel?.(), []);

  const resetTurn = useCallback(() => {
    resetStream();
    setLive(null);
    setPending(null);
    setOutputs(new Map());
    setProgress(new Map());
    setWaits(new Map());
    setReading(null);
  }, [resetStream]);

  const loadChildren = useCallback(
    async (id: string) => {
      const rows = await source.children(id);
      if (sessionRef.current === id) setChildren(rows);
    },
    [source],
  );

  const load = useCallback(
    async (id: string | null) => {
      if (!id) {
        handsOff.current = false;
        setPath([]);
        setTree([]);
        setLoaded(null);
        setChildren([]);
        return;
      }
      const [leaf, all] = await Promise.all([
        source.entries(id, 'leaf'),
        source.entries(id, 'all'),
      ]);
      if (sessionRef.current !== id) return;
      setPath(leaf);
      setTree(all);
      setLoaded(id);
      let openTurn: { turn: string; since: number } | null = null;
      for (const entry of all) {
        if (entry.type === 'turn.started')
          openTurn = { turn: entry.turn, since: Date.parse(entry.at) };
        if (entry.type === 'turn.finished' && openTurn?.turn === entry.turn) openTurn = null;
      }
      if (openTurn) {
        // The words of the reply the turn is writing, as far as the
        // platform kept them; the deltas that follow carry on from there.
        const reply = await source.reply(id);
        if (sessionRef.current !== id) return;
        setLive(openTurn);
        if (reply?.turn === openTurn.turn) {
          stream.current.text = reply.text;
          drawStream();
        }
      }
      handsOff.current = all.some(
        (e) => e.type === 'agent.message' && e.toolCalls?.some((c) => c.name === 'spawn_agent'),
      );
      if (handsOff.current) await loadChildren(id);
    },
    [source, loadChildren, drawStream],
  );

  // The session switch is a clean cut: turn state belongs to the session,
  // and the reader's place and open groups come back from its record.
  useEffect(() => {
    resetTurn();
    heldLinks.current = new Map();
    setFailure(null);
    setEditing(null);
    setConfirm(null);
    setChildren([]);
    const record = sessionId ? records.read(sessionId) : null;
    setOpen(new Set(record?.open ?? []));
    const place = record?.scroll;
    mode.current = place && place !== 'end' ? 'free' : 'follow';
    restore.current = place && place !== 'end' ? place : null;
    void load(sessionId).catch((e: unknown) => {
      if (sessionRef.current === sessionId)
        setFailure(
          `The conversation could not be read: ${e instanceof Error ? e.message : String(e)}`,
        );
    });
  }, [sessionId, load, resetTurn, records]);

  useEffect(() => {
    return source.events((event) => {
      const session = sessionRef.current;
      switch (event.type) {
        case 'resync':
          // The turn may have ended while nothing was heard; the log says
          // whether one still runs.
          resetTurn();
          setVersion((v) => v + 1);
          void load(session).catch(() => {});
          return;
        case 'provider.changed':
          setVersion((v) => v + 1);
          return;
        case 'run.output':
          if (event.session === session)
            setOutputs((m) => new Map(m).set(event.callId, event.output));
          return;
        case 'job.progress': {
          const job = event.job;
          if (job.session !== session || !job.callId) return;
          const call = job.callId;
          setProgress((m) => {
            const next = new Map(m);
            if (job.status === 'running') next.set(call, job.progress?.fraction ?? 0);
            else next.delete(call);
            return next;
          });
          setWaits((m) => {
            const next = new Map(m);
            if (job.status === 'running' && job.waiting) next.set(call, job.waiting);
            else next.delete(call);
            return next;
          });
          return;
        }
        case 'session.changed':
          if (event.session === session) setVersion((v) => v + 1);
          if (session && handsOff.current && event.session !== session) {
            void loadChildren(session).catch(() => {});
          }
          return;
        case 'prompt.progress':
          if (event.session === session)
            setReading({ processed: event.processed, total: event.total });
          return;
        case 'text.delta': {
          if (event.session !== session) return;
          setReading(null);
          setLive((l) => l ?? { turn: null, since: Date.now() });
          const held = stream.current;
          if (event.reasoning) held.reasoning += event.delta;
          else held.text += event.delta;
          if (held.cancel === null) {
            if (repliesRef.current === 'blocks') {
              const timer = setTimeout(
                drawStream,
                Math.max(0, held.drawn + STREAM_STEP_MS - performance.now()),
              );
              held.cancel = () => clearTimeout(timer);
            } else {
              const frame = requestAnimationFrame(drawStream);
              held.cancel = () => cancelAnimationFrame(frame);
            }
          }
          return;
        }
        case 'entry':
          break;
        default:
          return;
      }
      if (event.entry.session !== session) return;
      const entry = event.entry;
      const add = (current: Entry[]) =>
        current.some((e) => e.id === entry.id) ? current : [...current, entry];
      switch (entry.type) {
        case 'turn.started':
          setLive((l) => ({ turn: entry.turn, since: l?.since ?? Date.parse(entry.at) }));
          setTree(add);
          break;
        case 'user.message':
          // A message sent while the turn runs lands as a steer.
          if (entry.origin === 'steer') setQueued((q) => q.slice(1));
          else setPending(null);
          setPath(add);
          setTree(add);
          break;
        case 'agent.message':
          resetStream();
          setReading(null);
          setPath(add);
          setTree(add);
          if (entry.toolCalls?.some((c) => c.name === 'spawn_agent') && session) {
            handsOff.current = true;
            void loadChildren(session).catch(() => {});
          }
          break;
        case 'turn.finished':
          setTree(add);
          setQueued([]);
          setVersion((v) => v + 1);
          resetTurn();
          break;
        case 'session.leaf':
          void load(session).catch(() => {});
          break;
        case 'tool.result':
        case 'budget.reached':
        case 'repair.interrupted':
        case 'app.entry':
          // A call's result under another call has no parent and stays
          // off the path, as in the log.
          if (isTreeEntry(entry)) setPath(add);
          setTree(add);
          break;
        default:
          setTree(add);
      }
    });
  }, [source, load, loadChildren, drawStream, resetStream, resetTurn]);

  const work = useMemo(
    () =>
      workEntriesOf(path, tree, {
        outputs,
        progress,
        waits,
        children: new Map(children.flatMap((c) => (c.spawnedByCall ? [[c.spawnedByCall, c]] : []))),
      }),
    [path, tree, outputs, progress, waits, children],
  );

  const liveTurn: LiveTurn | null = useMemo(() => {
    if (!live && pending === null) return null;
    const asks = new Set<string>();
    for (const entry of tree) {
      if (entry.type === 'ask.opened') asks.add(entry.ask.id);
      if (entry.type === 'ask.closed') asks.delete(entry.ask);
    }
    return {
      turn: live?.turn ?? null,
      since: live?.since ?? Date.now(),
      text: streamText,
      reasoning: streamReasoning,
      waitingForYou: asks.size > 0,
    };
  }, [live, pending, tree, streamText, streamReasoning]);

  const fresh = useMemo(
    () =>
      timelineRowsOf({
        path,
        all: tree,
        work,
        live: liveTurn,
        pending,
        queued,
        open,
        stopped: props.stopped ?? false,
      }),
    [path, tree, work, liveTurn, pending, queued, open, props.stopped],
  );
  const rows = useKeptRows(fresh);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  // Only the rows near the view are drawn. The list stands below the fork
  // note, at `listTop` in the scrolled content, and its rows keep the
  // transcript's gap; every scroll behaviour below reads a row's place
  // from the list, whether the row is drawn or not.
  const [listTop, setListTop] = useState(0);
  const [rowGap, setRowGap] = useState(0);
  // A selection keeps the rows from one of its ends to the other drawn, so
  // it holds while the view moves and copies whole.
  const [held, setHeld] = useState<HeldRows>(null);
  useEffect(() => {
    const onSelect = () => {
      const box = listRef.current;
      const selection = document.getSelection();
      const next = box && selection ? heldRowsOf(box, selection, rowsRef.current) : null;
      setHeld((prev) => (prev?.from === next?.from && prev?.to === next?.to ? prev : next));
    };
    document.addEventListener('selectionchange', onSelect);
    return () => document.removeEventListener('selectionchange', onSelect);
  }, []);
  const rangeExtractor = useCallback(
    (range: Range) => {
      const near = defaultRangeExtractor(range);
      if (!held) return near;
      const keys = rowsRef.current.map(rowKey);
      const ends = [keys.indexOf(held.from), keys.indexOf(held.to)];
      if (ends.includes(-1)) return near;
      const drawn = new Set(near);
      for (let i = Math.min(...ends); i <= Math.max(...ends) && i < range.count; i++) drawn.add(i);
      return [...drawn].sort((a, b) => a - b);
    },
    [held],
  );
  const itemKey = useCallback((index: number) => rowKey(rows[index]!), [rows]);
  const list = useVirtualizer({
    count: rows.length,
    getScrollElement: () => viewportRef.current,
    estimateSize: () => ROW_ESTIMATE,
    getItemKey: itemKey,
    rangeExtractor,
    overscan: OVERSCAN,
    gap: rowGap,
    scrollMargin: listTop,
    scrollPaddingStart: REVEAL_OFFSET,
  });
  // The list's place is measured after each render in whole pixels: the
  // scroll position is rounded while the box's place is not, so a measure
  // in fractions moves with each render and never settles.
  useLayoutEffect(() => {
    const vp = viewportRef.current;
    const rowsBox = listRef.current;
    if (!vp || !rowsBox?.parentElement) return;
    setListTop(
      Math.round(
        rowsBox.getBoundingClientRect().top - vp.getBoundingClientRect().top + vp.scrollTop,
      ),
    );
    setRowGap(parseFloat(getComputedStyle(rowsBox.parentElement).rowGap) || 0);
  });

  const words = useSameData<WordContext>(
    useMemo(() => {
      const assetNames = new Map<string, string>();
      for (const entry of path) {
        if (entry.type !== 'user.message') continue;
        for (const part of entry.parts)
          if (part.kind === 'asset') assetNames.set(part.asset, part.name);
      }
      return {
        assetNames,
        helpers: new Map(children.map((c) => [c.id, c.title])),
      };
    }, [path, children]),
  );

  const described = useSameData(
    useMemo(() => {
      const out = new Map<string, Described>();
      for (const entry of tree) {
        if (entry.type !== 'asset.described') continue;
        out.set(entry.asset, {
          ...(entry.label && { label: entry.label }),
          ...(entry.text !== undefined && { text: entry.text }),
          ...(entry.reason && { reason: entry.reason }),
        });
      }
      return out;
    }, [tree]),
  );

  /** Every picture of a turn, in order, for the lightbox. */
  const turnMedia = useMemo(() => {
    const out = new Map<string, MediaItem[]>();
    for (const entry of work.values()) {
      const items = mediaOf(entry);
      if (items.length) out.set(entry.turn, [...(out.get(entry.turn) ?? []), ...items]);
    }
    return out;
  }, [work]);

  const showPictures = useCallback((items: LightboxItem[], start: number) => {
    setLightbox({ items, start });
  }, []);

  const turnMediaRef = useRef(turnMedia);
  turnMediaRef.current = turnMedia;
  const sourceRef = useRef(source);
  sourceRef.current = source;
  const showTurnPicture = useCallback(async (turn: string, asset: string) => {
    const source = sourceRef.current;
    const pictures = (turnMediaRef.current.get(turn) ?? []).filter((m) =>
      m.mediaType.startsWith('image/'),
    );
    const items: LightboxItem[] = await Promise.all(
      pictures.map(async (m) => {
        const name = m.name ?? 'picture';
        return {
          src: await source.assetUrl(m.asset),
          name,
          ...(source.saveAsset && { onSave: () => source.saveAsset?.(m.asset, name) }),
          ...(source.canOpen?.(name, m.mediaType) && {
            onOpen: (at: HTMLElement) => source.openAsset?.(m.asset, name, m.mediaType, at),
          }),
        };
      }),
    );
    setLightbox({
      items,
      start: Math.max(
        0,
        pictures.findIndex((m) => m.asset === asset),
      ),
    });
  }, []);

  /** The files each turn's calls made, which its answers link to and draw
   *  by name. */
  const turnFiles = useMemo(() => {
    const out = new Map<string, TurnFile[]>();
    for (const entry of work.values()) {
      const files = out.get(entry.turn) ?? [];
      for (const call of callsUnder(entry)) {
        for (const part of call.content) {
          if (part.kind === 'asset')
            files.push({ asset: part.asset, mediaType: part.mediaType, name: part.name });
        }
      }
      out.set(entry.turn, files);
    }
    return out;
  }, [work]);
  /** The links of each turn's answers, one set per turn for as long as its
   *  files stay as they are, so an answer draws its links and pictures
   *  again without mounting them again, and an answer whose turn did not
   *  change does not draw at all. */
  const heldLinks = useRef(
    new Map<string, { files: TurnFile[]; source: ChatSource; links: MarkdownLinks }>(),
  );
  const linksOf = (turn: string): MarkdownLinks => {
    const files = turnFiles.get(turn) ?? NO_FILES;
    const held = heldLinks.current.get(turn);
    if (held && held.source === source && sameData(held.files, files)) return held.links;
    const links = turnLinks(turn, files, source, showTurnPicture);
    heldLinks.current.set(turn, { files, source, links });
    return links;
  };

  // A record is taken when the reader moves and written a moment later; a
  // record of another conversation still waiting is written at once.
  const writeRecord = useRef<{
    session: string;
    record: ChatRecord;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  const saveRecord = useCallback(
    (openIds: ReadonlySet<string>) => {
      const session = sessionRef.current;
      if (!session) return;
      const vp = viewportRef.current;
      const top =
        vp && mode.current === 'free' ? list.getVirtualItemForOffset(vp.scrollTop) : undefined;
      const record: ChatRecord = {
        open: [...openIds],
        // A place still being restored stays the reader's place.
        scroll:
          restore.current ??
          (vp && top
            ? { row: String(top.key), offset: Math.round(vp.scrollTop - top.start) }
            : 'end'),
      };
      const waiting = writeRecord.current;
      if (waiting) {
        clearTimeout(waiting.timer);
        if (waiting.session !== session) records.write(waiting.session, waiting.record);
      }
      const timer = setTimeout(() => {
        writeRecord.current = null;
        records.write(session, record);
      }, RECORD_DELAY_MS);
      writeRecord.current = { session, record, timer };
    },
    [records, list],
  );

  // The pressed row stays where it is: the view stops following the end
  // until the reader returns there.
  const toggle = useCallback((id: string, row: HTMLElement | null) => {
    if (row) kept.current = { row, top: row.getBoundingClientRect().top };
    mode.current = 'free';
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  useEffect(() => saveRecord(open), [open, saveRecord]);

  // The host hands a new callback on each of its draws; the rows reach the
  // newest one through one that stays.
  const openSessionRef = useRef(props.onOpenSession);
  openSessionRef.current = props.onOpenSession;
  const canOpenSession = props.onOpenSession !== undefined;
  const openSession = useCallback((id: string) => openSessionRef.current?.(id), []);
  const runtime: ChatRuntime = useMemo(
    () => ({
      source,
      session: sessionId,
      words,
      open,
      described,
      toggle,
      ...(canOpenSession && { openSession }),
      showPictures,
    }),
    [source, sessionId, words, open, described, toggle, canOpenSession, openSession, showPictures],
  );

  const gliding = useRef(false);
  gliding.current = live !== null && props.replies === 'blocks';

  // Where the view goes after the rows change: back to the reader's place
  // on a restored conversation, to the end while following, to the sent
  // prompt while anchored, and the pressed row stays where it was.
  const place = useCallback(() => {
    const vp = viewportRef.current;
    const spacer = spacerRef.current;
    if (!vp || !spacer) return;
    const rowsBox = listRef.current;
    if (mode.current === 'anchor' && rowsBox) {
      const prompt =
        list.measurementsCache[rowsRef.current.findLastIndex((r) => r.kind === 'user')];
      if (prompt) {
        // The room under the prompt must reach a viewport's height, less
        // the offset it is held at; the spacer makes up what the rows lack.
        // A transcript shorter than the view stands at its bottom, so the
        // spacer moves the list: the prompt's place is read from the
        // list's place at each step, and its place in the list from the
        // list's measures.
        const inList = prompt.start - list.options.scrollMargin;
        const promptTop = () =>
          rowsBox.getBoundingClientRect().top -
          vp.getBoundingClientRect().top +
          vp.scrollTop +
          inList;
        spacer.style.height = '0px';
        const below = vp.scrollHeight - promptTop();
        const missing = vp.clientHeight - ANCHOR_OFFSET - below;
        fitted.current = missing >= 0;
        spacer.style.height = `${Math.max(0, missing)}px`;
        vp.scrollTop = promptTop() - ANCHOR_OFFSET;
        return;
      }
    }
    spacer.style.height = '0px';
    if (mode.current !== 'follow') return;
    // A streaming reply's blocks land a few at a time; following the end
    // glides to each one rather than jumping, unless motion is reduced.
    if (gliding.current && tokenMs(vp, '--dur') > 0) {
      vp.scrollTo({ top: vp.scrollHeight, behavior: 'smooth' });
    } else vp.scrollTop = vp.scrollHeight;
  }, [list]);

  // A restored place waits for the rows of its conversation, then holds
  // until the view stands on it with its row drawn at its measured height,
  // which takes the rows being tall enough to reach it: the list moves the
  // view by the first measure of a row the view starts in. Until then every
  // change of height tries again. A place whose row the conversation no
  // longer has gives way to the end.
  const restored = useCallback(() => {
    const vp = viewportRef.current;
    const want = restore.current;
    if (!vp || want === null) return false;
    if (loadedRef.current !== sessionRef.current) return true;
    const drawn = list.getVirtualItems();
    const index = rowsRef.current.findIndex((row) => rowKey(row) === want.row);
    const row = index < 0 ? undefined : list.measurementsCache[index];
    if (!row) {
      restore.current = null;
      mode.current = 'follow';
      return false;
    }
    const target = Math.max(0, row.start + want.offset);
    const box = list.elementsCache.get(row.key);
    const measured =
      drawn.some((item) => item.index === index) &&
      box?.isConnected === true &&
      Math.abs(box.getBoundingClientRect().height - row.size) < 1;
    if (measured && Math.abs(vp.scrollTop - target) < 1) {
      restore.current = null;
      setAtEnd(vp.scrollHeight - vp.scrollTop - vp.clientHeight < FOLLOW_BAND);
    } else vp.scrollTop = target;
    return true;
  }, [list]);

  // The rows move with the list's own place in the content as well.
  useLayoutEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    if (restored()) return;
    if (kept.current) {
      const { row, top } = kept.current;
      kept.current = null;
      vp.scrollTop += row.getBoundingClientRect().top - top;
      return;
    }
    place();
  }, [rows, listTop, place, restored]);

  // Late content, a picture arriving or a view growing, moves the end, and
  // so does a viewport that grows or shrinks. A viewport that a split or a
  // resize changes keeps an end that showed in view: an anchored prompt
  // whose rows fitted lets go of its place and follows the end. This
  // effect and the two after it bind to the elements of the layout on
  // screen, and bind again to the new ones when the layout changes.
  useEffect(() => {
    const content = contentRef.current;
    const vp = viewportRef.current;
    if (!content || !vp) return;
    const observer = new ResizeObserver((entries) => {
      if (restored()) return;
      if (mode.current === 'anchor' && fitted.current && entries.some((e) => e.target === vp)) {
        mode.current = 'follow';
      }
      if (mode.current !== 'free') place();
    });
    observer.observe(content);
    observer.observe(vp);
    return () => observer.disconnect();
  }, [place, restored, layout]);

  // The room under the last row is the composer's height, which grows with
  // its drawers, a docked card and a longer draft.
  useEffect(() => {
    const vp = viewportRef.current;
    const box = composeBoxRef.current;
    if (!vp || !box) return;
    const observer = new ResizeObserver(() => {
      vp.style.setProperty('--compose-height', `${box.offsetHeight}px`);
      if (restored()) return;
      if (mode.current !== 'free') place();
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, [place, restored, layout]);

  // Following stops only on a gesture that moves the view away from the
  // end: a wheel up in the transcript itself, a press on its scroll bar,
  // or a key that pages up; it resumes when the reader is back at the end.
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (event: WheelEvent) => {
      restore.current = null;
      if (event.deltaY >= 0) return;
      const scroller = (event.target as HTMLElement).closest('.hs-scroll');
      if (scroller === vp) mode.current = 'free';
    };
    const onPointer = (event: PointerEvent) => {
      restore.current = null;
      if (event.target === vp && event.offsetX >= vp.clientWidth) mode.current = 'free';
    };
    const onKey = (event: KeyboardEvent) => {
      restore.current = null;
      if (['PageUp', 'Home', 'ArrowUp'].includes(event.key)) mode.current = 'free';
    };
    const onScroll = () => {
      // A place still being restored is not the reader's doing; the view
      // settling on it ends the restore.
      if (restore.current !== null) {
        restored();
        return;
      }
      const distance = vp.scrollHeight - vp.scrollTop - vp.clientHeight;
      if (
        mode.current === 'free' &&
        distance < FOLLOW_BAND &&
        (spacerRef.current?.offsetHeight ?? 0) === 0
      ) {
        mode.current = 'follow';
      }
      setAtEnd(mode.current !== 'free' || distance < FOLLOW_BAND);
      saveRecord(openRef.current);
    };
    vp.addEventListener('wheel', onWheel, { passive: true });
    vp.addEventListener('pointerdown', onPointer);
    vp.addEventListener('keydown', onKey);
    vp.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      vp.removeEventListener('wheel', onWheel);
      vp.removeEventListener('pointerdown', onPointer);
      vp.removeEventListener('keydown', onKey);
      vp.removeEventListener('scroll', onScroll);
    };
  }, [saveRecord, restored, layout]);
  const openRef = useRef(open);
  openRef.current = open;

  // The pill that returns to the end shows once the reader has been away
  // for a moment, and goes at once.
  const [pill, setPill] = useState(false);
  useEffect(() => {
    if (atEnd) {
      setPill(false);
      return;
    }
    const timer = setTimeout(() => setPill(true), 150);
    return () => clearTimeout(timer);
  }, [atEnd]);
  /** Scrolls the first row that answers to the top of the view; the list
   *  keeps the target while the rows on the way are drawn and measured. */
  const reveal = useCallback(
    (which: (row: TimelineRow) => boolean) => {
      const index = rowsRef.current.findIndex(which);
      if (index < 0) return;
      restore.current = null;
      mode.current = 'free';
      list.scrollToIndex(index, { align: 'start', behavior: 'smooth' });
    },
    [list],
  );

  /** The prompts on screen, else the last one above the view. */
  const seenTurns = useCallback((): string[] => {
    const vp = viewportRef.current;
    if (!vp) return [];
    const top = vp.scrollTop;
    const bottom = top + vp.clientHeight;
    const seen: string[] = [];
    let above: string | null = null;
    rowsRef.current.forEach((row, index) => {
      const at = list.measurementsCache[index];
      if (row.kind !== 'user' || !at) return;
      if (at.end > top && at.start < bottom) seen.push(row.id);
      else if (at.start <= top) above = row.id;
    });
    return seen.length ? seen : above ? [above] : [];
  }, [list]);
  const toEnd = () => {
    restore.current = null;
    mode.current = 'follow';
    const vp = viewportRef.current;
    if (spacerRef.current) spacerRef.current.style.height = '0px';
    vp?.scrollTo({ top: vp.scrollHeight, behavior: 'smooth' });
    setAtEnd(true);
  };

  const leaf = useMemo(() => {
    for (let i = path.length - 1; i >= 0; i--) {
      const entry = path[i]!;
      if (isTreeEntry(entry)) return entry.id;
    }
    return null;
  }, [path]);

  /** Posts a message: its words show at once; its parts are built once
   *  the conversation exists, the first message creating it. A message
   *  sent while the turn runs steers it and waits as a queued row, and
   *  the view stays where it is. */
  const send = async (shown: string, build: (session: string) => Promise<UserPart[]>) => {
    setFailure(null);
    const wasRunning = live !== null;
    if (wasRunning) setQueued((q) => [...q, shown]);
    else {
      restore.current = null;
      mode.current = 'anchor';
      setPending({ text: shown, parts: [] });
      setLive({ turn: null, since: Date.now() });
    }
    try {
      const id = sessionId ?? (await props.ensureSession());
      const parts = await build(id);
      if (!wasRunning) setPending({ text: shown, parts });
      await source.post(id, {
        type: 'user.message',
        parts,
        ...(sessionId && !wasRunning && { expectedLeaf: leaf }),
      });
      return true;
    } catch (e) {
      if (wasRunning) setQueued((q) => q.filter((t) => t !== shown));
      else resetTurn();
      refusedMessage(e);
      return false;
    }
  };

  const queuedRef = useRef(queued);
  queuedRef.current = queued;
  /** Stops the running turn; the steers it had not read go back to the
   *  person. */
  const interrupt = () => {
    if (sessionId) {
      void source
        .post(sessionId, { type: 'user.interrupt' })
        .catch((e: unknown) =>
          setFailure(`Stop was refused: ${e instanceof Error ? e.message : String(e)}`),
        );
    }
    const left = queuedRef.current;
    setQueued([]);
    return left;
  };

  const helpers = useMemo(
    () => children.filter((c) => c.status === 'running' || c.status === 'requires_action'),
    [children],
  );
  /** The cells of the conversation's programs and the processes of its
   *  commands that run now. */
  const background = useMemo(() => {
    const cells = new Set<number>();
    const processes = new Set<number>();
    for (const entry of tree) {
      if (entry.type === 'cell.started') cells.add(entry.cell);
      if (entry.type === 'cell.ended') cells.delete(entry.cell);
      if (entry.type === 'process.started') processes.add(entry.process);
      if (entry.type === 'process.ended') processes.delete(entry.process);
    }
    return { cells: [...cells], processes: [...processes] };
  }, [tree]);
  const viewWork = () => {
    const helper = helpers[0];
    if (helper) {
      props.onOpenSession?.(helper.id);
      return;
    }
    reveal(runsWork(background));
  };
  const stopWork = () => {
    for (const child of helpers) {
      void source.post(child.id, { type: 'user.interrupt' }).catch(() => {});
    }
    if (!sessionId) return;
    // A helper runs inside a call of the conversation's turn.
    if (live && helpers.length > 0)
      void source.post(sessionId, { type: 'user.interrupt' }).catch(() => {});
    for (const cell of background.cells) {
      void source.stopCell(sessionId, cell).catch(() => {});
    }
    for (const process of background.processes) {
      void source.stopProcess(sessionId, process).catch(() => {});
    }
  };

  const prompts = useMemo(
    () =>
      path.filter((e): e is Extract<Entry, { type: 'user.message' }> => e.type === 'user.message'),
    [path],
  );

  /** Rewinds the branch to a prompt's parent and posts `words` there with
   *  the blocks and the files the prompt carried. The prompt's own reply
   *  is always replaced; anything the branch held after that reply needs
   *  the confirmation once. */
  const rewindTo = async (id: string, words: string, force: boolean) => {
    if (!sessionId) return;
    const at = prompts.findIndex((p) => p.id === id);
    const target = prompts[at];
    if (!target) return;
    const hidden = prompts.length - at - 1;
    if (hidden > 0 && !force) {
      setConfirm({ id, text: words, hidden });
      return;
    }
    const text = [...promptPieces(promptText(target)).blocks, words].filter(Boolean).join('\n\n');
    setConfirm(null);
    setEditing(null);
    setFailure(null);
    try {
      await source.leaf(sessionId, target.parent, leaf);
    } catch (e) {
      refusedMessage(e);
      return;
    }
    setPath((current) =>
      current.slice(
        0,
        current.findIndex((e) => e.id === id),
      ),
    );
    setPending({ text, parts: target.parts.filter((p) => p.kind !== 'text') });
    setLive({ turn: null, since: Date.now() });
    restore.current = null;
    mode.current = 'anchor';
    try {
      await source.post(sessionId, {
        type: 'user.message',
        parts: [
          ...(text.trim() ? [{ kind: 'text' as const, text }] : []),
          ...target.parts.filter((p) => p.kind !== 'text'),
        ],
        expectedLeaf: target.parent,
      });
    } catch (e) {
      resetTurn();
      refusedMessage(e);
    }
  };

  /** Moves the tip to the newest leaf under a sibling prompt. */
  const switchBranch = async (siblingId: string) => {
    if (!sessionId) return;
    try {
      await source.leaf(sessionId, newestLeafUnder(tree, siblingId), leaf);
      await load(sessionId);
    } catch (e) {
      refusedMessage(e);
    }
  };

  const empty = rows.length === 0 && pending === null && live === null;
  const promptTexts = useMemo(
    () => prompts.map((p) => promptPieces(promptText(p)).words).filter(Boolean),
    [prompts],
  );
  const lastAnswer = useMemo(() => {
    for (let i = path.length - 1; i >= 0; i--) {
      const entry = path[i]!;
      if (
        entry.type === 'agent.message' &&
        entry.parts.some((p) => p.kind === 'text' && p.text.trim())
      ) {
        return entry.id;
      }
    }
    return null;
  }, [path]);

  const marks = useMemo(
    () =>
      prompts.map((prompt, i) => {
        const next = prompts[i + 1];
        const reply = path
          .filter(
            (e) => e.type === 'agent.message' && e.seq > prompt.seq && (!next || e.seq < next.seq),
          )
          .flatMap((e) => (e.type === 'agent.message' ? e.parts : []))
          .filter((p) => p.kind === 'text')
          .map((p) => p.text)
          .join(' ');
        const file = prompt.parts.find((p) => p.kind === 'asset');
        return {
          id: prompt.id,
          prompt:
            previewText(promptPieces(promptText(prompt)).words) ||
            (file?.kind === 'asset' ? file.name : ''),
          reply: previewText(reply),
        };
      }),
    [prompts, path],
  );
  const jumpTo = useCallback(
    (id: string) => reveal((row) => row.kind === 'user' && row.id === id),
    [reveal],
  );

  const viewOf = (entry: WorkEntry): ReactNode => {
    if (!entry.view || !source.views || !sessionId) return null;
    const target: ViewTarget = {
      app: entry.view.app,
      view: entry.view.id,
      session: sessionId,
      call: entry.id,
      arguments: entry.args,
      result: {
        content: entry.content,
        ...(entry.structured && { structured: entry.structured }),
        isError: entry.isError,
      },
    };
    return source.views(target);
  };

  /** Each prompt's place among the prompts that share its parent. */
  const branches = useMemo(() => branchesOf(tree), [tree]);
  // The rows reach what the chat does through one set of actions that
  // stays for the chat's life, each of which does what the newest draw
  // would.
  const latest = useRef({ editing, tree, rewindTo, switchBranch, showTurnPicture, viewOf });
  latest.current = { editing, tree, rewindTo, switchBranch, showTurnPicture, viewOf };
  const actions: RowActions = useMemo(
    () => ({
      edit: (id, text) => setEditing({ id, text }),
      cancelEdit: () => setEditing(null),
      submitEdit: (id, carried) => {
        const held = latest.current.editing;
        if (held && (held.text.trim() || carried))
          void latest.current.rewindTo(id, held.text, false);
      },
      regenerate: (id, words) => void latest.current.rewindTo(id, words, false),
      step: (id, delta) => {
        const siblings = siblingsOf(latest.current.tree, id);
        const sibling = siblings[siblings.findIndex((e) => e.id === id) + delta];
        if (sibling) void latest.current.switchBranch(sibling.id);
      },
      picture: (turn, asset) => void latest.current.showTurnPicture(turn, asset),
      view: (entry) => latest.current.viewOf(entry),
    }),
    [],
  );

  const drawRow = (row: TimelineRow): ReactNode => {
    switch (row.kind) {
      case 'user': {
        const branch = live || !row.entry ? undefined : branches.get(row.id);
        return (
          <PromptItem
            key={row.id}
            row={row}
            locked={live !== null || !row.entry}
            editing={editing?.id === row.id ? editing.text : null}
            branchIndex={branch?.index ?? 0}
            branchCount={branch?.count ?? 0}
            actions={actions}
          />
        );
      }
      case 'assistant':
        return (
          <AssistantRow
            key={row.key}
            id={row.id}
            at={row.at}
            text={row.text}
            reasoning={row.reasoning === true}
            meta={row.meta}
            links={linksOf(row.turn)}
            streaming={row.id === 'live:answer' ? props.replies : null}
          />
        );
      case 'assistant-meta':
        return <AnswerItem key={row.id} row={row} />;
      case 'activity-group':
        return <ActivityGroupRow key={row.id} row={row} />;
      case 'work-live':
        return <LiveRow key={row.id} row={row} />;
      case 'work-toggle':
        return <RunToggleRow key={row.id} row={row} />;
      case 'work':
        return row.opened ? (
          <OpenedRun key={row.id} entries={row.entries} />
        ) : (
          <WorkRow key={row.id} entry={row.entries[0]!} />
        );
      case 'spawn':
        return <SpawnRow key={row.id} row={row} />;
      case 'media':
        return <MediaItem key={row.id} row={row} actions={actions} />;
      case 'view':
        return <ViewItem key={row.id} work={row.work} actions={actions} />;
      case 'citations':
        return <CitationsCard key={row.id} row={row} />;
      case 'changed-files':
        return <ChangedFilesCard key={row.id} row={row} />;
      case 'turn-fold':
        return <TurnFoldRow key={row.id} row={row} />;
      case 'working': {
        const waiting =
          props.waiting ?? (reading && readingWords(reading.processed, reading.total));
        return <WorkingRow key={row.id} row={row} {...(waiting && { waiting })} />;
      }
      case 'thinking':
        return <ThinkingRow key={row.id} row={row} />;
      case 'compaction':
        return <CompactionRow key={row.id} row={row} />;
      case 'thread-mark':
        return <TailMarkRow key={row.id} />;
      case 'level':
        return <LevelMarkRow key={row.id} level={row.level} />;
      case 'notice':
        return <NoticeRow key={row.id} row={row} />;
      case 'app-entry':
        return <AppEntryRow key={row.id} row={row} />;
      case 'queued':
        return <QueuedRow key={row.id} text={row.text} />;
    }
  };

  // Alone, or over an empty transcript it covers, the composer shows the
  // failure on its shelf, where the transcript would show it otherwise.
  const failureOnShelf = layout === 'composer' || empty;
  const refusedHere = [
    ...(props.levelRefused ? [props.levelRefused] : []),
    ...(failureOnShelf && failure ? [failure] : []),
  ];
  const composeBox = (
    <div ref={composeBoxRef} className="hs-compose-box">
      <ChatComposer
        ref={composer}
        key={sessionId ?? `new:${props.app}`}
        sessionId={sessionId}
        target={
          sessionId
            ? { session: sessionId }
            : { app: props.app, ...(props.project && { project: props.project }) }
        }
        running={live !== null && !props.stopped}
        answering={props.answering ?? false}
        {...(props.answerText && { answerText: props.answerText })}
        draft={props.draft}
        {...(props.quiet && { quiet: true })}
        onDraftChange={props.onDraftChange}
        shelf={props.shelf}
        onShelfChange={props.onShelfChange}
        prompts={promptTexts}
        lastAnswer={lastAnswer}
        helpers={helpers}
        programs={background.cells.length}
        commands={background.processes.length}
        version={version}
        dock={props.dock}
        leading={props.composerLeading}
        models={props.composerModels}
        {...(props.composerPlaces && { places: props.composerPlaces })}
        {...(refusedHere.length > 0 && { refused: refusedHere })}
        context={props.context}
        send={send}
        interrupt={interrupt}
        viewWork={viewWork}
        stopWork={stopWork}
      />
    </div>
  );
  const pictures = lightbox && (
    <Lightbox items={lightbox.items} start={lightbox.start} onClose={() => setLightbox(null)} />
  );

  if (layout === 'composer') {
    return (
      <ChatRuntimeContext.Provider value={runtime}>
        <div className="hs-chat" data-layout="composer">
          {composeBox}
          {pictures}
        </div>
      </ChatRuntimeContext.Provider>
    );
  }

  return (
    <ChatRuntimeContext.Provider value={runtime}>
      <div className="hs-chat">
        <div
          className="hs-chat-body"
          onDragEnter={(e) => {
            if (source.takeFiles && e.dataTransfer.types.includes('Files')) setDropping(true);
          }}
          onDragOver={(e) => {
            if (dropping) e.preventDefault();
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
          }}
          onDrop={(e) => {
            if (!dropping) return;
            e.preventDefault();
            setDropping(false);
            composer.current?.take([...e.dataTransfer.files]);
          }}
        >
          {dropping && (
            <div className="hs-drop-overlay">
              <span className="hs-drop-pill">
                <AttachGlyph size={14} />
                Drop files to attach
              </span>
            </div>
          )}
          <div ref={viewportRef} className="hs-scroll hs-chat-scroll" tabIndex={-1}>
            <div ref={contentRef} className="hs-transcript">
              {props.forkedFrom && (
                <div className="hs-fork-origin">
                  <ThreadMark>Forked from {props.forkedFrom}</ThreadMark>
                </div>
              )}
              <div
                ref={listRef}
                className="hs-transcript-rows"
                style={{ height: list.getTotalSize() }}
              >
                {list.getVirtualItems().map((item) => (
                  <div
                    key={item.key}
                    ref={list.measureElement}
                    data-index={item.index}
                    className="hs-transcript-row"
                    style={{ transform: `translateY(${item.start - listTop}px)` }}
                  >
                    {drawRow(rows[item.index]!)}
                  </div>
                ))}
              </div>
              {failure && !failureOnShelf && (
                <NoticeRow
                  row={{
                    kind: 'notice',
                    id: 'refused',
                    tone: 'bad',
                    text: failure,
                  }}
                />
              )}
              <div ref={spacerRef} className="hs-transcript-spacer" />
            </div>
          </div>

          <TurnRail marks={marks} viewport={viewportRef} seen={seenTurns} onJump={jumpTo} />

          {confirm && (
            <ShellConfirm
              title="Regenerate from here?"
              body={`A new reply replaces the old one. The ${confirm.hidden} exchange${confirm.hidden === 1 ? '' : 's'} after it will no longer show in this conversation; the branch pager under the prompt brings them back.`}
              action="Regenerate"
              icon={<RestartGlyph size={13} />}
              onConfirm={() => void rewindTo(confirm.id, confirm.text, true)}
              onCancel={() => setConfirm(null)}
            />
          )}

          <div className="hs-compose-layer">
            <div className="hs-compose-wrap">
              <div className="hs-compose-position" data-empty={empty ? 'true' : 'false'}>
                {empty && <span className="hs-chat-greeting">{props.greeting}</span>}
                {empty && props.destination && (
                  <span className="hs-chat-destination">
                    <FolderGlyph size={13} />
                    New conversation in {props.destination}
                  </span>
                )}
                {!empty && pill && (
                  <div className="hs-jump-place">
                    <button type="button" className="hs-jump hs-glassbtn" onClick={toEnd}>
                      <ChevronDownGlyph size={12} />
                      Scroll to end
                    </button>
                  </div>
                )}
                {composeBox}
              </div>
            </div>
          </div>
          <div className="hs-chat-fade" />
        </div>
        {pictures}
      </div>
    </ChatRuntimeContext.Provider>
  );
}

/** What a row asks of the chat, through one set of actions for the
 *  chat's life. */
interface RowActions {
  edit(id: string, text: string): void;
  cancelEdit(): void;
  /** Rewinds to the prompt with the words being edited, when there are
   *  words or the prompt carries more than words. */
  submitEdit(id: string, carried: boolean): void;
  regenerate(id: string, words: string): void;
  step(id: string, delta: -1 | 1): void;
  picture(turn: string, asset: string): void;
  view(entry: WorkEntry): ReactNode;
}

/** A prompt's row; it draws again only for a change of the prompt, of its
 *  edit or of its branches. */
const PromptItem = memo(function PromptItem({
  row,
  locked,
  editing,
  branchIndex,
  branchCount,
  actions,
}: {
  row: Extract<TimelineRow, { kind: 'user' }>;
  locked: boolean;
  editing: string | null;
  branchIndex: number;
  branchCount: number;
  actions: RowActions;
}) {
  const carried =
    (row.entry?.parts.some((p) => p.kind !== 'text') ?? false) ||
    promptPieces(row.text).blocks.length > 0;
  return (
    <UserRow
      at={row.at}
      entry={row.entry}
      {...(row.parts && { parts: row.parts })}
      text={row.text}
      locked={locked}
      editing={editing}
      onEditChange={(text) => actions.edit(row.id, text)}
      onEditSubmit={() => actions.submitEdit(row.id, carried)}
      onEditCancel={actions.cancelEdit}
      onEdit={() => actions.edit(row.id, promptPieces(row.text).words)}
      onRegenerate={() => actions.regenerate(row.id, promptPieces(row.text).words)}
      pager={
        branchCount > 1
          ? { index: branchIndex, count: branchCount, onStep: (d) => actions.step(row.id, d) }
          : null
      }
    />
  );
});

/** The actions of a final answer, below the calls that followed it. */
const AnswerItem = memo(function AnswerItem({
  row,
}: {
  row: Extract<TimelineRow, { kind: 'assistant-meta' }>;
}) {
  return (
    <div className="hs-turn">
      <AnswerActions answer={row.answer} text={row.text} at={row.at} />
    </div>
  );
});

const MediaItem = memo(function MediaItem({
  row,
  actions,
}: {
  row: Extract<TimelineRow, { kind: 'media' }>;
  actions: RowActions;
}) {
  return <MediaRow row={row} onPicture={(asset) => actions.picture(row.turn, asset)} />;
});

const ViewItem = memo(function ViewItem({
  work,
  actions,
}: {
  work: WorkEntry;
  actions: RowActions;
}) {
  return <div className="hs-view-row">{actions.view(work)}</div>;
});

/** Each prompt's place among the prompts that share its parent, oldest
 *  first, and how many there are: the branches its pager steps through. */
function branchesOf(tree: Entry[]): Map<string, { index: number; count: number }> {
  const byParent = new Map<string | null, Extract<Entry, { type: 'user.message' }>[]>();
  for (const entry of tree) {
    if (entry.type !== 'user.message') continue;
    const held = byParent.get(entry.parent) ?? [];
    held.push(entry);
    byParent.set(entry.parent, held);
  }
  const out = new Map<string, { index: number; count: number }>();
  for (const prompts of byParent.values()) {
    prompts.sort((a, b) => a.at.localeCompare(b.at));
    prompts.forEach((prompt, index) => out.set(prompt.id, { index, count: prompts.length }));
  }
  return out;
}

/** A file a call of a turn made. */
interface TurnFile {
  asset: string;
  mediaType: string;
  name: string | undefined;
}

const NO_FILES: TurnFile[] = [];

/** The links of one turn's answers: a web address opens through the host;
 *  a file of the turn named by its name opens or draws, its address asked
 *  for once. */
function turnLinks(
  turn: string,
  files: TurnFile[],
  source: ChatSource,
  showTurnPicture: (turn: string, asset: string) => Promise<void>,
): MarkdownLinks {
  type FileLink = ReturnType<MarkdownLinks['file']>;
  const fileLink = (name: string): FileLink => {
    const match = files.find((f) => f.name === name);
    if (!match) return null;
    const label = match.name ?? name;
    if (match.mediaType.startsWith('image/')) {
      return {
        picture: source.assetUrl(match.asset),
        open: () => void showTurnPicture(turn, match.asset),
      };
    }
    return {
      picture: null,
      open: (at: HTMLElement) => {
        if (match.mediaType.startsWith('audio/') && playAsset(match.asset)) return;
        if (source.canOpen?.(label, match.mediaType)) {
          source.openAsset?.(match.asset, label, match.mediaType, at);
        }
      },
    };
  };
  const found = new Map<string, FileLink>();
  return {
    open: (href) => source.openLink(href),
    file: (name) => {
      if (!found.has(name)) found.set(name, fileLink(name));
      return found.get(name) ?? null;
    },
  };
}

/** The prompts that share a parent with one prompt, oldest first: the
 *  branches the pager steps through. */
function siblingsOf(tree: Entry[], id: string): Entry[] {
  const me = tree.find((e) => e.id === id);
  if (!me || !isTreeEntry(me)) return [];
  return tree
    .filter((e) => e.type === 'user.message' && e.parent === me.parent)
    .sort((a, b) => a.at.localeCompare(b.at));
}

/** The newest leaf under an entry: where a branch switch lands. */
function newestLeafUnder(tree: Entry[], id: string): string {
  let cursor = id;
  for (;;) {
    const children = tree
      .filter((e) => isTreeEntry(e) && e.parent === cursor)
      .sort((a, b) => a.at.localeCompare(b.at));
    const last = children.at(-1);
    if (!last) return cursor;
    cursor = last.id;
  }
}

/** Markdown reads as noise at preview size; the rail wants the words. */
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

interface TurnMark {
  id: string;
  prompt: string;
  reply: string;
}

/** The turn rail: one mark per prompt beside the transcript, the whole
 *  session's. Two marks read as an accident rather than a spine, so it
 *  waits for a third. Hovering swells the marks around the pointer and
 *  previews that exchange; clicking travels to it. From the keyboard, the
 *  arrow keys move along the marks and Enter travels. */
function TurnRail({
  marks,
  viewport,
  seen,
  onJump,
}: {
  marks: TurnMark[];
  viewport: { current: HTMLDivElement | null };
  /** The prompts the marks read in full ink for. */
  seen: () => string[];
  onJump: (id: string) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [room, setRoom] = useState(0);
  const [lit, setLit] = useState<Set<string>>(() => new Set());
  const railRef = useRef<HTMLDivElement>(null);
  const shown = marks.length >= 3;
  const markKey = marks.map((m) => m.id).join('|');

  useEffect(() => {
    const box = railRef.current?.parentElement;
    if (!box) return;
    const measure = () => setRoom(box.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [shown]);

  // The marks of the prompts on screen read in full ink; with none on
  // screen, the mark of the last prompt above the view.
  useEffect(() => {
    const vp = viewport.current;
    if (!vp || !shown) return;
    let frame: number | null = null;
    const measure = () => {
      frame = null;
      const next = seen();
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
  }, [markKey, shown, viewport, seen]);

  if (!shown) return null;
  const step = room
    ? Math.max(RAIL_STEP_MIN, Math.min(RAIL_STEP, (room - RAIL_PAD * 2) / marks.length))
    : RAIL_STEP;
  const active = hover === null ? null : marks[hover];
  return (
    <div
      className="hs-turn-rail"
      ref={railRef}
      role="navigation"
      aria-label="Prompts"
      tabIndex={0}
      onMouseLeave={() => setHover(null)}
      onBlur={() => setHover(null)}
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const delta = event.key === 'ArrowDown' ? 1 : -1;
          setHover((h) =>
            Math.max(0, Math.min(marks.length - 1, (h ?? (delta > 0 ? -1 : marks.length)) + delta)),
          );
        } else if (event.key === 'Enter' && hover !== null) {
          onJump(marks[hover]!.id);
        }
      }}
    >
      {marks.map((mark, i) => {
        const d = hover === null ? 9 : Math.abs(i - hover);
        const width = d === 0 ? 21 : d === 1 ? 16 : d === 2 ? 12 : 8;
        const bright = d === 0 || lit.has(mark.id);
        return (
          <span
            key={mark.id}
            className="hs-turn-rail-mark"
            onMouseEnter={() => setHover(i)}
            onClick={() => onJump(mark.id)}
            style={{ height: step }}
          >
            <span
              className="hs-turn-rail-line"
              data-bright={bright ? 'true' : 'false'}
              style={{ width }}
            />
          </span>
        );
      })}
      {active && (
        <div
          className="hs-menu hs-turn-preview"
          style={{ top: (hover as number) * step + RAIL_PAD + step / 2 }}
        >
          <span className="hs-turn-preview-title">{active.prompt}</span>
          {active.reply && <span className="hs-turn-preview-sub">{active.reply}</span>}
        </div>
      )}
    </div>
  );
}
