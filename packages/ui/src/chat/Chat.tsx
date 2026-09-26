/**
 * The chat: the transcript of one session's current branch and the
 * composer under it, fed by a `ChatSource` the host fills. The desktop
 * fills it from the client; an app that draws the chat inside its own
 * realm fills it from its bridge, and the two draw the same thing. The
 * component fills the box it is given and owns nothing outside it: cards
 * stay the host's.
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Entry, PlatformEvent, SessionEvent } from '@hearthscale/contract';
import { ChatIcon, type ChatIconName } from '../chat-icons.js';
import { LiveStatus } from '../LiveStatus.js';
import { ViewFrame, type ViewSource, type ViewTarget } from '../view/ViewFrame.js';
import { ViewCovers, ViewSlot, type ViewSlotHost } from '../view/ViewSlot.js';
import {
  ChevronDownGlyph,
  ChevronRightGlyph,
  CopyGlyph,
  EditGlyph,
  PinGlyph,
  RetryGlyph,
} from '../shell-icons.js';
import { ShellConfirm } from '../ShellConfirm.js';
import { TOOL_WORDS } from '../AskCard.js';
import { Composer, type ComposerAttachment } from './Composer.js';
import { DescribedImage } from '../DescribedImage.js';
import { FileChip } from '../FileChip.js';
import { DocGlyph } from '../shell-icons.js';
import { Markdown } from './markdown.js';
import {
  leafOf,
  newestLeafUnder,
  openTurnOf,
  rowsOf,
  siblingsOf,
  type AgentRow,
  type FoldRow,
  type RowAsset,
  type ToolRow,
} from './rows.js';

/** How a host reaches the session the chat draws. Every method names the
 *  session, because the first message of a new chat creates it. */
/** Where a picture kept as an asset draws from: an address, or one that
 *  takes a fetch to know. */
export type AssetUrl = (asset: string) => string | Promise<string>;

/** How a chat hosts a result's view: framed in its own document, or as
 *  a box a native host outside the document lays a view over. */
export type ViewHost = { kind: 'frame'; source: ViewSource } | { kind: 'slot'; host: ViewSlotHost };

export interface ChatSource {
  entries(session: string, path: 'leaf' | 'all'): Promise<Entry[]>;
  /** Every event the host receives; the chat keeps the ones of its session. */
  events(listener: (event: PlatformEvent) => void): () => void;
  post(session: string, event: SessionEvent): Promise<unknown>;
  leaf(session: string, to: string | null, expectedLeaf: string | null): Promise<unknown>;
  assetUrl: AssetUrl;
  /** The vision model reads a picture of the session again. */
  describe(session: string, asset: string): Promise<void>;
  /** Pins or unpins a message; a pinned message survives every fold. */
  pin(session: string, entry: string, pinned: boolean): Promise<void>;
  /** How a result's view is hosted; absent, a result stays readable text. */
  views?: ViewHost;
}

export interface ChatProps {
  /** Null on the opening screen, before the first message creates one. */
  sessionId: string | null;
  source: ChatSource;
  /** Creates the session the first message goes into and answers its id;
   *  the host then renders the chat with that id. */
  ensureSession: () => Promise<string>;
  draft: string;
  onDraftChange: (text: string) => void;
  /** The attachments riding the next message, uploaded by the host. */
  attachments: ComposerAttachment[];
  /** Opens the host's file picker; a host with none leaves the control out. */
  onAttach?: () => void;
  onRemoveAttachment: (asset: string) => void;
  /** What sits first in the composer's toolbar. */
  composerLeading?: ReactNode;
  /** What sits above the transcript, such as the strip of children. */
  top?: ReactNode;
  /** Chips drawn over the composer: an agent's proposals for the turn. */
  chips?: ReactNode;
  /** The opening screen's headline. */
  greeting: string;
  /** What the running turn waits on before its first words, such as a
   *  model loading into memory. */
  waiting?: string;
}

/** The pitch one mark occupies on the rail at rest, the tightest it
 *  compresses to, and the rail's own padding. */
const RAIL_STEP = 9;
const RAIL_STEP_MIN = 4;
const RAIL_PAD = 10;

/** @category Chat */
export function Chat(props: ChatProps) {
  const { sessionId, source } = props;
  const [path, setPath] = useState<Entry[]>([]);
  const [tree, setTree] = useState<Entry[]>([]);
  const [running, setRunning] = useState(false);
  const [turnStart, setTurnStart] = useState<number | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [streamText, setStreamText] = useState('');
  const [streamReasoning, setStreamReasoning] = useState('');
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [confirm, setConfirm] = useState<{ id: string; text: string; hidden: number } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [openReasoning, setOpenReasoning] = useState<Record<string, boolean>>({});
  const [openTools, setOpenTools] = useState<Record<string, boolean>>({});
  // What each running call has printed so far, by call id.
  const [outputs, setOutputs] = useState<Record<string, string>>({});
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const composeRef = useRef<HTMLDivElement | null>(null);
  // The composer lies over the transcript's foot; a view a native host
  // draws over the transcript stops at its edge.
  const covers = useCallback(
    () => (composeRef.current ? [composeRef.current.getBoundingClientRect()] : []),
    [],
  );
  const sessionRef = useRef(sessionId);
  sessionRef.current = sessionId;
  // Deltas arrive per token; the reply re-parses as Markdown on every state
  // change, so they land in buffers that flush once per frame.
  const buffers = useRef({ text: '', reasoning: '', frame: null as number | null });

  const flush = useCallback(() => {
    const held = buffers.current;
    held.frame = null;
    if (held.text) setStreamText((t) => t + held.text);
    if (held.reasoning) setStreamReasoning((t) => t + held.reasoning);
    held.text = '';
    held.reasoning = '';
  }, []);

  const resetTurn = useCallback(() => {
    if (buffers.current.frame !== null) cancelAnimationFrame(buffers.current.frame);
    buffers.current = { text: '', reasoning: '', frame: null };
    setRunning(false);
    setTurnStart(null);
    setPending(null);
    setStreamText('');
    setStreamReasoning('');
  }, []);

  const load = useCallback(
    async (id: string | null) => {
      if (!id) {
        setPath([]);
        setTree([]);
        return;
      }
      const [leaf, all] = await Promise.all([
        source.entries(id, 'leaf'),
        source.entries(id, 'all'),
      ]);
      if (sessionRef.current !== id) return;
      setPath(leaf);
      setTree(all);
      const open = openTurnOf(all);
      if (open) {
        setRunning(true);
        setTurnStart(Date.parse(open.since));
        setStreamText(open.text);
      }
    },
    [source],
  );

  // The session switch is a clean cut: turn state belongs to the session.
  useEffect(() => {
    resetTurn();
    setOutputs({});
    setFailure(null);
    setEditing(null);
    setConfirm(null);
    void load(sessionId).catch(() => {});
  }, [sessionId, load, resetTurn]);

  useEffect(() => {
    return source.events((event) => {
      if (event.type === 'resync') {
        void load(sessionRef.current).catch(() => {});
        return;
      }
      if (event.type === 'run.output') {
        if (event.session !== sessionRef.current) return;
        setOutputs((m) => ({ ...m, [event.callId]: event.output }));
        return;
      }
      if (event.type === 'text.delta') {
        if (event.session !== sessionRef.current) return;
        setRunning(true);
        const held = buffers.current;
        if (event.reasoning) held.reasoning += event.delta;
        else held.text += event.delta;
        if (held.frame === null) held.frame = requestAnimationFrame(flush);
        return;
      }
      if (event.type !== 'entry' || event.entry.session !== sessionRef.current) return;
      const entry = event.entry;
      switch (entry.type) {
        case 'turn.started':
          setRunning(true);
          setTurnStart((t) => t ?? Date.parse(entry.at));
          break;
        case 'user.message':
          setPending(null);
          setPath((current) =>
            current.some((e) => e.id === entry.id) ? current : [...current, entry],
          );
          setTree((current) =>
            current.some((e) => e.id === entry.id) ? current : [...current, entry],
          );
          break;
        case 'agent.message':
          if (buffers.current.frame !== null) {
            cancelAnimationFrame(buffers.current.frame);
            buffers.current = { text: '', reasoning: '', frame: null };
          }
          setStreamText('');
          setStreamReasoning('');
          setPath((current) =>
            current.some((e) => e.id === entry.id) ? current : [...current, entry],
          );
          setTree((current) =>
            current.some((e) => e.id === entry.id) ? current : [...current, entry],
          );
          break;
        case 'turn.finished':
          resetTurn();
          break;
        case 'session.leaf':
          void load(sessionRef.current).catch(() => {});
          break;
        case 'tool.result':
        case 'budget.reached':
        case 'repair.interrupted':
          setPath((current) =>
            current.some((e) => e.id === entry.id) ? current : [...current, entry],
          );
          setTree((current) =>
            current.some((e) => e.id === entry.id) ? current : [...current, entry],
          );
          break;
        default:
          setTree((current) =>
            current.some((e) => e.id === entry.id) ? current : [...current, entry],
          );
      }
    });
  }, [source, load, flush, resetTurn]);

  const rows = useMemo(() => rowsOf(path, tree), [path, tree]);
  const leaf = leafOf(path);

  const send = async (text: string) => {
    const attachments = props.attachments;
    if (!text.trim() && attachments.length === 0) return;
    props.onDraftChange('');
    for (const a of attachments) props.onRemoveAttachment(a.asset);
    setFailure(null);
    const wasRunning = running;
    try {
      const id = sessionId ?? (await props.ensureSession());
      if (!wasRunning) {
        setPending(text);
        setRunning(true);
        setTurnStart(Date.now());
      }
      await source.post(id, {
        type: 'user.message',
        parts: [
          ...(text.trim() ? [{ kind: 'text' as const, text }] : []),
          ...attachments.map((a) => ({
            kind: 'asset' as const,
            asset: a.asset,
            name: a.name,
            mediaType: a.mediaType,
          })),
        ],
        ...(sessionId && !wasRunning && { expectedLeaf: leaf }),
      });
    } catch (e) {
      resetTurn();
      setFailure(e instanceof Error ? e.message : String(e));
    }
  };

  const interrupt = () => {
    if (sessionId) void source.post(sessionId, { type: 'user.interrupt' }).catch(() => {});
  };

  /** Rewinds the branch to a prompt's parent and posts `text` there. The
   *  prompt's own reply is always replaced; anything the branch held after
   *  that reply needs the confirmation once. */
  const rewindTo = async (id: string, text: string, force: boolean) => {
    if (!sessionId) return;
    const at = rows.findIndex((r) => r.id === id);
    const target = rows[at];
    if (
      !target ||
      target.kind === 'tool' ||
      target.kind === 'fold' ||
      target.kind === 'fold-failed'
    )
      return;
    const hidden = rows.slice(at + 1).filter((r) => r.kind === 'user').length;
    if (hidden > 0 && !force) {
      setConfirm({ id, text, hidden });
      return;
    }
    setConfirm(null);
    setEditing(null);
    setFailure(null);
    try {
      await source.leaf(sessionId, target.parent, leaf);
    } catch (e) {
      setFailure(e instanceof Error ? e.message : String(e));
      return;
    }
    setPath((current) =>
      current.slice(
        0,
        current.findIndex((e) => e.id === id),
      ),
    );
    setPending(text);
    setRunning(true);
    setTurnStart(Date.now());
    try {
      await source.post(sessionId, {
        type: 'user.message',
        parts: [{ kind: 'text', text }],
        expectedLeaf: target.parent,
      });
    } catch (e) {
      resetTurn();
      setFailure(e instanceof Error ? e.message : String(e));
    }
  };

  /** Moves the tip to the newest leaf under a sibling prompt. */
  const switchBranch = async (siblingId: string) => {
    if (!sessionId) return;
    try {
      await source.leaf(sessionId, newestLeafUnder(tree, siblingId), leaf);
      await load(sessionId);
    } catch (e) {
      setFailure(e instanceof Error ? e.message : String(e));
    }
  };

  // The viewport follows the stream while the reader is at the bottom and
  // stays put once they scrolled up to read.
  const [atBottom, setAtBottom] = useState(true);
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onScroll = () => setAtBottom(vp.scrollHeight - vp.scrollTop - vp.clientHeight < 40);
    vp.addEventListener('scroll', onScroll, { passive: true });
    return () => vp.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => {
    const vp = viewportRef.current;
    if (vp && atBottom) vp.scrollTop = vp.scrollHeight;
  }, [rows, streamText, streamReasoning, pending, atBottom]);

  const empty = rows.length === 0 && !pending && !running;
  const live = running || streamText || streamReasoning;

  const marks = useMemo(
    () =>
      rows.flatMap((row, i) =>
        row.kind === 'user'
          ? [
              {
                id: row.id,
                prompt: previewText(row.text),
                reply: previewText(
                  rows.slice(i + 1).find((r): r is AgentRow => r.kind === 'agent')?.text ?? '',
                ),
              },
            ]
          : [],
      ),
    [rows],
  );
  const jumpTo = useCallback((id: string) => {
    const vp = viewportRef.current;
    const el = vp?.querySelector(`[data-turn="${id}"]`);
    if (!vp || !el) return;
    const top = el.getBoundingClientRect().top - vp.getBoundingClientRect().top + vp.scrollTop - 28;
    vp.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }, []);

  return (
    <ViewCovers.Provider value={covers}>
      <div className="hs-chat">
        {props.top}
        <div className="hs-chat-body">
          <div ref={viewportRef} className="hs-scroll hs-chat-scroll">
            <div className="hs-transcript">
              {rows.map((row) => {
                if (row.kind === 'user') {
                  const siblings = running ? [] : siblingsOf(tree, row.id);
                  const at = siblings.findIndex((e) => e.id === row.id);
                  return (
                    <UserBubble
                      key={row.id}
                      id={row.id}
                      text={row.text}
                      attachments={row.attachments}
                      assetUrl={source.assetUrl}
                      onDescribe={(asset) =>
                        sessionId ? source.describe(sessionId, asset) : Promise.resolve()
                      }
                      pinned={row.pinned}
                      onPin={() => {
                        if (sessionId)
                          void source.pin(sessionId, row.id, !row.pinned).catch(() => {});
                      }}
                      locked={running}
                      editing={editing?.id === row.id ? editing.text : null}
                      onEditChange={(text) => setEditing({ id: row.id, text })}
                      onEditSubmit={() => {
                        if (editing?.text.trim()) void rewindTo(row.id, editing.text, false);
                      }}
                      onEditCancel={() => setEditing(null)}
                      onEdit={() => setEditing({ id: row.id, text: row.text })}
                      onRegenerate={() => void rewindTo(row.id, row.text, false)}
                      pager={
                        siblings.length > 1 && at >= 0
                          ? {
                              index: at,
                              count: siblings.length,
                              onStep: (d) => void switchBranch(siblings[at + d]!.id),
                            }
                          : null
                      }
                    />
                  );
                }
                if (row.kind === 'fold') {
                  return <FoldCard key={row.id} row={row} />;
                }
                if (row.kind === 'fold-failed') {
                  return (
                    <FailureCard
                      key={row.id}
                      label="THE SUMMARY FAILED"
                      text={`${row.reason} (on ${row.model}). Earlier messages stay as they are.`}
                    />
                  );
                }
                if (row.kind === 'tool') {
                  return (
                    <ToolLine
                      key={row.id}
                      row={row}
                      assetUrl={source.assetUrl}
                      open={openTools[row.id] ?? false}
                      onToggle={() => setOpenTools((m) => ({ ...m, [row.id]: !m[row.id] }))}
                      output={outputs[row.id]}
                      view={
                        row.result?.view && source.views && sessionId
                          ? { host: source.views, session: sessionId }
                          : null
                      }
                    />
                  );
                }
                return (
                  <AgentTurn
                    key={row.id}
                    row={row}
                    reasoningOpen={openReasoning[row.id] ?? false}
                    onToggleReasoning={() =>
                      setOpenReasoning((m) => ({ ...m, [row.id]: !m[row.id] }))
                    }
                  />
                );
              })}
              {pending && (
                <UserBubble
                  id="pending"
                  text={pending}
                  attachments={[]}
                  assetUrl={source.assetUrl}
                  onDescribe={() => Promise.resolve()}
                  pinned={false}
                  onPin={() => {}}
                  locked
                  editing={null}
                  onEditChange={() => {}}
                  onEditSubmit={() => {}}
                  onEditCancel={() => {}}
                  onEdit={() => {}}
                  onRegenerate={() => {}}
                  pager={null}
                />
              )}
              {live && (
                <div className="hs-turn-details">
                  {turnStart !== null && (
                    <div className="hs-turn-summary">
                      Working for <Elapsed since={turnStart} />
                    </div>
                  )}
                  {streamReasoning && (
                    <ReasoningBlock
                      text={streamReasoning}
                      open={openReasoning.live ?? false}
                      onToggle={() => setOpenReasoning((m) => ({ ...m, live: !m.live }))}
                      live
                    />
                  )}
                  {streamText ? (
                    <div className="hs-turn hs-assistant-turn">
                      <Markdown>{streamText}</Markdown>
                    </div>
                  ) : (
                    !streamReasoning &&
                    (props.waiting ? (
                      <LiveStatus icon={<ChatIcon name="clock" />} label={props.waiting} />
                    ) : (
                      <LiveStatus icon={<ChatIcon name="brain" />} label="Thinking" />
                    ))
                  )}
                </div>
              )}
              {failure && <FailureCard label="THE MESSAGE WAS REFUSED" text={failure} />}
            </div>
          </div>

          <TurnRail marks={marks} viewport={viewportRef} onJump={jumpTo} />

          {confirm && (
            <ShellConfirm
              title="Regenerate from here?"
              body={`A new reply replaces the old one. The ${confirm.hidden} exchange${confirm.hidden === 1 ? '' : 's'} after it will no longer show in this conversation; the branch pager above the prompt brings them back.`}
              action="Regenerate"
              onConfirm={() => void rewindTo(confirm.id, confirm.text, true)}
              onCancel={() => setConfirm(null)}
            />
          )}

          <div className="hs-compose-layer">
            <div className="hs-compose-wrap">
              <div
                ref={composeRef}
                className="hs-compose-position"
                style={empty ? { top: 0, bottom: 0, justifyContent: 'center' } : { bottom: 6 }}
              >
                {empty && <span className="hs-chat-greeting">{props.greeting}</span>}
                {!empty && !atBottom && (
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
                    <span
                      className="hs-jump hs-glassbtn"
                      onClick={() => {
                        const vp = viewportRef.current;
                        vp?.scrollTo({ top: vp.scrollHeight, behavior: 'smooth' });
                      }}
                    >
                      <ChevronDownGlyph size={12} />
                    </span>
                  </div>
                )}
                {props.chips && <div className="hs-chat-chips">{props.chips}</div>}
                <div style={{ pointerEvents: 'auto' }}>
                  <Composer
                    draft={props.draft}
                    onDraftChange={props.onDraftChange}
                    onSend={() => void send(props.draft)}
                    running={running}
                    onStop={interrupt}
                    placeholder="Ask anything, or tell it what to do"
                    attachments={props.attachments}
                    {...(props.onAttach && { onAttach: props.onAttach })}
                    onRemoveAttachment={props.onRemoveAttachment}
                    leading={props.composerLeading}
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
      </div>
    </ViewCovers.Provider>
  );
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

/** The live turn's age, written straight into the span once a second so
 *  the tick never re-renders the transcript. */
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

/** A picture kept as an asset, drawn once its address is known. */
function AssetPicture({
  assetUrl,
  asset,
  alt,
}: {
  assetUrl: AssetUrl;
  asset: string;
  alt: string;
}) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const url = assetUrl(asset);
    if (typeof url === 'string') setSrc(url);
    else {
      void url.then(
        (known) => {
          if (live) setSrc(known);
        },
        () => undefined,
      );
    }
    return () => {
      live = false;
    };
  }, [assetUrl, asset]);
  return src ? <img className="hs-chat-picture" src={src} alt={alt} /> : null;
}

const UserBubble = memo(function UserBubble({
  id,
  text,
  attachments,
  assetUrl,
  onDescribe,
  pinned,
  onPin,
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
  attachments: RowAsset[];
  assetUrl: AssetUrl;
  /** The vision model reads a picture again; the new words arrive as an entry. */
  onDescribe: (asset: string) => Promise<void>;
  pinned: boolean;
  onPin: () => void;
  /** No branch actions while a turn runs or the row is not yet in the log. */
  locked: boolean;
  editing: string | null;
  onEditChange: (text: string) => void;
  onEditSubmit: () => void;
  onEditCancel: () => void;
  onEdit: () => void;
  onRegenerate: () => void;
  pager: { index: number; count: number; onStep: (delta: -1 | 1) => void } | null;
}) {
  const action = (title: string, glyph: ReactNode, onClick: () => void) => (
    <span className="hs-hovink hs-inkdim hs-chat-action" title={title} onClick={onClick}>
      {glyph}
    </span>
  );
  /** The pictures the vision model is reading again right now. */
  const [describing, setDescribing] = useState<Set<string>>(new Set());
  const describe = (asset: string) => {
    setDescribing((held) => new Set([...held, asset]));
    void onDescribe(asset).finally(() =>
      setDescribing((held) => new Set([...held].filter((a) => a !== asset))),
    );
  };
  return (
    <div className="hs-turn hs-user-turn" data-turn={id}>
      {editing !== null ? (
        <textarea
          className="hs-ta hs-user-edit"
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
        />
      ) : (
        <>
          {attachments.length > 0 && (
            <div className="hs-user-files">
              {attachments.map((a) =>
                a.mediaType.startsWith('image/') && a.description ? (
                  <DescribedImage
                    key={a.asset}
                    picture={
                      <AssetPicture assetUrl={assetUrl} asset={a.asset} alt={a.name ?? ''} />
                    }
                    name={a.name ?? a.asset.slice(0, 8)}
                    text={a.description.text}
                    model={a.description.model}
                    {...(a.description.gap && { gap: a.description.gap })}
                    onReprocess={() => describe(a.asset)}
                    busy={describing.has(a.asset)}
                  />
                ) : a.mediaType.startsWith('image/') ? (
                  <AssetPicture
                    key={a.asset}
                    assetUrl={assetUrl}
                    asset={a.asset}
                    alt={a.name ?? ''}
                  />
                ) : (
                  <FileChip
                    key={a.asset}
                    mark={<DocGlyph size={14} />}
                    name={a.name ?? a.asset.slice(0, 8)}
                  />
                ),
              )}
            </div>
          )}
          {text && (
            <span className="hs-user-bubble" data-pinned={pinned ? 'true' : 'false'}>
              {text}
            </span>
          )}
        </>
      )}
      <div className="hs-abar hs-user-actions">
        {pinned && (
          <span className="hs-inkdim hs-chat-action" title="Pinned: survives every fold">
            <PinGlyph size={13} />
          </span>
        )}
        {pager && (
          <span className="hs-chat-pager">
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
        {action('Copy', <CopyGlyph />, () => void navigator.clipboard.writeText(text))}
        {id !== 'pending' && action(pinned ? 'Unpin' : 'Pin', <PinGlyph size={13} />, onPin)}
        {!locked && editing === null && action('Edit', <EditGlyph size={13} />, onEdit)}
        {!locked &&
          editing === null &&
          action('Regenerate', <RetryGlyph size={13} />, onRegenerate)}
      </div>
    </div>
  );
});

/** The mark a core tool's row carries. */
const TOOL_ICONS: Record<string, ChatIconName> = {
  read: 'eye',
  write: 'pen',
  edit: 'pen',
  find: 'search',
  grep: 'search',
  bash: 'terminal',
};

/** The one thing a call names, for its folded line. */
function callSummary(name: string, argumentsText: string): string {
  try {
    const args = JSON.parse(argumentsText) as Record<string, unknown>;
    const pick = (keys: string[]) =>
      keys.map((k) => args[k]).find((v) => typeof v === 'string' && v) as string | undefined;
    if (name === 'bash') return pick(['command']) ?? '';
    if (name === 'grep')
      return `/${pick(['pattern']) ?? ''}/ in ${pick(['path', 'root']) ?? ''}`.trim();
    if (name === 'find')
      return `${pick(['query']) ?? ''} in ${pick(['path', 'root']) ?? ''}`.trim();
    const path = pick(['path']);
    const root = pick(['root']);
    return path
      ? root && !/^[A-Za-z]:|^[\\/]/.test(path)
        ? `${root}/${path}`
        : path
      : (root ?? '');
  } catch {
    return argumentsText.slice(0, 80);
  }
}

/** One tool call, folded to a line: the mark, the words, what it named
 *  and how it ended; open, the arguments and the result. */
/** The newest lines of a running call's output the row shows. */
const LIVE_LINES = 12;

const ToolLine = memo(function ToolLine({
  row,
  assetUrl,
  open,
  onToggle,
  output,
  view,
}: {
  row: ToolRow;
  assetUrl: AssetUrl;
  open: boolean;
  onToggle: () => void;
  /** What the call has printed so far, while it runs. */
  output: string | undefined;
  /** The host of the result's view, when the row has one and the chat
   *  is a session. */
  view: { host: ViewHost; session: string } | null;
}) {
  const target: ViewTarget | null =
    view && row.result?.view
      ? {
          app: row.result.view.app,
          view: row.result.view.id,
          session: view.session,
          call: row.id,
          toolName: row.name,
          arguments: parseArguments(row.arguments),
          result: { content: row.result.content, isError: row.result.isError },
        }
      : null;
  const word = TOOL_WORDS[row.name] ?? row.name;
  const refused = row.decision?.decision === 'refused';
  const status = row.waiting
    ? 'waiting for your answer'
    : !row.result
      ? refused
        ? 'refused'
        : row.settled
          ? 'no result'
          : 'running'
      : row.result.cleared
        ? 'done, output cleared'
        : row.result.outcome === 'unknown'
          ? 'Interrupted; outcome unknown'
          : row.result.outcome === 'cancelled'
            ? 'stopped'
            : row.result.outcome === 'skipped'
              ? 'skipped'
              : row.result.isError
                ? 'failed'
                : 'done';
  const live = row.waiting || (!row.result && !refused && !row.settled);
  return (
    <div className="hs-tool-row" data-turn={row.id} data-status={status.split(' ')[0]}>
      <div className="hs-hovbox hs-tool-line" onClick={onToggle}>
        <span className="hs-tool-mark">
          <ChatIcon name={TOOL_ICONS[row.name] ?? 'wrench'} />
        </span>
        <span className="hs-tool-word">{word}</span>
        <span className="hs-tool-summary">{callSummary(row.name, row.arguments)}</span>
        <span className="hs-tool-status">
          {live && <LiveStatus label={status} />}
          {!live && status}
        </span>
        <span className="hs-tool-chevron">
          {open ? <ChevronDownGlyph size={11} /> : <ChevronRightGlyph size={11} />}
        </span>
      </div>
      {live && output && (
        <div className="hs-tool-details">
          <pre className="hs-tool-pre">{output.split('\n').slice(-LIVE_LINES).join('\n')}</pre>
        </div>
      )}
      {target && view?.host.kind === 'frame' && (
        <ViewFrame target={target} source={view.host.source} mode="inline" />
      )}
      {target && view?.host.kind === 'slot' && <ViewSlot target={target} host={view.host.host} />}
      {row.result?.assets.some((a) => a.mediaType.startsWith('image/')) && (
        <div className="hs-chat-pictures">
          {row.result.assets
            .filter((a) => a.mediaType.startsWith('image/'))
            .map((a) => (
              <AssetPicture key={a.asset} assetUrl={assetUrl} asset={a.asset} alt={a.name ?? ''} />
            ))}
        </div>
      )}
      {open && (
        <div className="hs-tool-details">
          <pre className="hs-tool-pre">{row.arguments}</pre>
          {row.decision?.reason && <div className="hs-tool-reason">{row.decision.reason}</div>}
          {row.result && <pre className="hs-tool-pre">{row.result.text || '(no output)'}</pre>}
        </div>
      )}
    </div>
  );
});

/** The arguments a call was recorded with, as an object. */
function parseArguments(text: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/** What a reply's ending says when it is not a clean end. */
const ENDINGS: Partial<Record<AgentRow['stop'], string>> = {
  cancelled: 'Stopped here.',
  interrupted: 'Interrupted: Hearthscale stopped while this reply was streaming.',
  length: 'The reply reached the model’s length limit.',
  budget: 'The session’s budget stopped this reply.',
};

const AgentTurn = memo(function AgentTurn({
  row,
  reasoningOpen,
  onToggleReasoning,
}: {
  row: AgentRow;
  reasoningOpen: boolean;
  onToggleReasoning: () => void;
}) {
  const ending = ENDINGS[row.stop];
  return (
    <div className="hs-turn-details" data-turn={row.id}>
      {row.workedMs !== undefined && row.stop !== 'refused' && (
        <div className="hs-turn-summary">Worked for {formatElapsed(row.workedMs)}</div>
      )}
      {row.reasoning && (
        <ReasoningBlock text={row.reasoning} open={reasoningOpen} onToggle={onToggleReasoning} />
      )}
      {row.text && (
        <div className="hs-turn hs-assistant-turn">
          <Markdown>{row.text}</Markdown>
          <div className="hs-assistant-footer">
            <div className="hs-abar hs-assistant-actions">
              <span
                className="hs-hovink hs-inkdim hs-chat-action"
                title="Copy"
                onClick={() => void navigator.clipboard.writeText(row.text)}
              >
                <CopyGlyph />
              </span>
            </div>
          </div>
        </div>
      )}
      {row.stop === 'refused' && (
        <FailureCard label="THE TURN DID NOT RUN" text={row.error ?? 'refused'} />
      )}
      {row.stop === 'error' && (
        <FailureCard label="THE TURN FAILED" text={row.error ?? 'the turn failed'} />
      )}
      {ending && (
        <span className="hs-chat-date" style={{ alignSelf: 'flex-start' }}>
          {ending}
        </span>
      )}
    </div>
  );
});

/** The model's reasoning, folded under one line. */
function ReasoningBlock({
  text,
  open,
  onToggle,
  live,
}: {
  text: string;
  open: boolean;
  onToggle: () => void;
  live?: boolean;
}) {
  return (
    <div className="hs-work-group">
      <div className="hs-work hs-work-toggle" onClick={onToggle}>
        <span className="hs-work-mark">
          <ChatIcon name="brain" />
        </span>
        <span className="hs-inkmut" style={{ fontSize: 'var(--fs-md)', userSelect: 'none' }}>
          {live ? 'Thinking' : 'Thought'}
        </span>
        <ChevronRightGlyph size={11} style={{ transform: open ? 'rotate(90deg)' : undefined }} />
      </div>
      {open && (
        <pre
          className="hs-scroll"
          style={{
            margin: '0 0 0 28px',
            padding: '8px 11px',
            maxHeight: 260,
            overflow: 'auto',
            borderRadius: 'var(--r-row)',
            background: 'var(--tipbg)',
            border: 'var(--bw) solid var(--tipline)',
            fontSize: 'var(--fs-sm)',
            lineHeight: 1.6,
            color: 'var(--mut)',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            fontFamily: 'var(--font-app)',
          }}
        >
          {text}
        </pre>
      )}
    </div>
  );
}

/** A failure is a fact, not a gate: glass card, the glyph carries the colour. */
/** A fold: the card opens to the summary the model reads in place of
 *  the earlier messages, names the model, and says when the summary was
 *  written away from this machine. */
function FoldCard({ row }: { row: FoldRow }) {
  const [open, setOpen] = useState(false);
  const where =
    row.location === 'local'
      ? `written on this computer by ${row.model}`
      : `written by ${row.model}; the earlier messages left this computer for ${row.provider}`;
  return (
    <div
      className="hs-fold-card"
      data-turn={row.id}
      style={{
        margin: '8px 0 2px',
        padding: '10px 14px',
        borderRadius: 'var(--r-card)',
        background: 'var(--hov)',
        border: 'var(--bw) solid var(--tipline)',
        boxShadow: 'inset 0 1px 0 var(--glossline)',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div
        className="hs-hovink hs-inkmut"
        onClick={() => setOpen((o) => !o)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          cursor: 'pointer',
          userSelect: 'none',
        }}
      >
        <ChatIcon name="compact" />
        <span style={{ flex: 1, fontSize: 'var(--fs-body)' }}>
          Earlier messages were summarised to fit this model
        </span>
        <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--dim)' }}>
          {row.tokensBefore.toLocaleString('en-GB')} → {row.tokensAfter.toLocaleString('en-GB')}{' '}
          tokens
        </span>
        {open ? <ChevronDownGlyph size={11} /> : <ChevronRightGlyph size={11} />}
      </div>
      {open && (
        <>
          <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--dim)' }}>
            The summary was {where}.
          </span>
          <div className="hs-fold-summary">
            <Markdown>{row.summary}</Markdown>
          </div>
        </>
      )}
    </div>
  );
}

function FailureCard({ label, text }: { label: string; text: string }) {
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
          {label}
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
        {text}
      </pre>
    </div>
  );
}

interface TurnMark {
  id: string;
  prompt: string;
  reply: string;
}

/** The turn rail: one mark per prompt beside the transcript, the whole
 *  session's. Two marks read as an accident rather than a spine, so it
 *  waits for a third. Hovering swells the marks around the pointer and
 *  previews that exchange; clicking travels to it. */
function TurnRail({
  marks,
  viewport,
  onJump,
}: {
  marks: TurnMark[];
  viewport: { current: HTMLDivElement | null };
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

  // The marks of the turns on screen read in full ink.
  useEffect(() => {
    const vp = viewport.current;
    if (!vp || !shown) return;
    let frame: number | null = null;
    const measure = () => {
      frame = null;
      const box = vp.getBoundingClientRect();
      const seen: string[] = [];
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
  }, [markKey, shown, viewport]);

  if (!shown) return null;
  const step = room
    ? Math.max(RAIL_STEP_MIN, Math.min(RAIL_STEP, (room - RAIL_PAD * 2) / marks.length))
    : RAIL_STEP;
  const active = hover === null ? null : marks[hover];
  return (
    <div
      className="hs-turn-rail"
      ref={railRef}
      onMouseLeave={() => setHover(null)}
      style={{ padding: `${RAIL_PAD}px 8px` }}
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
