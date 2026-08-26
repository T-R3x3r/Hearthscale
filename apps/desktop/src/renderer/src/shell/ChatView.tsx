/**
 * The chat stream and composer, per session. Assistant replies are plain
 * body text on the window surface; only the user gets a bubble. Reasoning
 * and tool calls share one disclosure grammar — a quiet line that folds
 * into "Worked for Ns" when the turn settles. The composer is glass
 * floating over the scroll; messages pass behind it through the frost.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { IMAGE_MARKER } from '@hearthscale/harness/src/events.ts';
import type { ChatMessage, ToolCall } from '@hearthscale/contract';
import type { SessionEvent } from '@hearthscale/harness';
import { Mark } from '@hearthscale/ui';
import { answerConsent, abortTurn, sendMessage } from '../api.ts';
import { toolChips } from '../plugins.tsx';
import {
  AttachPlusGlyph,
  ChevronDownGlyph,
  ChevronRightGlyph,
  CopyGlyph,
  LockClosedGlyph,
  LockOpenGlyph,
  PencilGlyph,
  RetryGlyph,
  SendGlyph,
  TurnMark,
} from './icons.tsx';

export type AccessLevel = 'Supervised' | 'Auto-accept edits' | 'Full access';

/** How a tool call reads in a disclosure line. Plugin-registered chips
 *  take precedence over the built-in map. */
function toolLabel(name: string, args: string): string {
  const plugin = toolChips.get(name);
  const chip =
    plugin ??
    (
      {
        read: { name: 'files', verb: 'read' },
        write: { name: 'files', verb: 'write' },
        edit: { name: 'files', verb: 'edit' },
        bash: { name: 'shell', verb: 'run' },
        create_image: { name: 'image', verb: 'create' },
      } as Record<string, { name: string; verb: string }>
    )[name] ?? { name, verb: 'run' };
  const path = pathOf(args);
  const base = `${chip.verb} ${chip.name}`;
  return path ? `${base} — ${path}` : base;
}

function pathOf(args: string): string | null {
  try {
    const parsed = JSON.parse(args) as { path?: unknown; command?: unknown };
    if (typeof parsed.path === 'string') return parsed.path;
    if (typeof parsed.command === 'string') return parsed.command;
    return null;
  } catch {
    return null;
  }
}

function folderOf(path: string): string {
  return path.replace(/[\\/][^\\/]*$/, '');
}

interface LiveTool {
  callId: string;
  name: string;
  arguments: string;
  startedAt: number;
  ms?: number;
  done: boolean;
  isError: boolean;
  result?: string;
  output?: string;
}

interface LiveConsent {
  consentId: string;
  name: string;
  arguments: string;
}

export interface ChatViewProps {
  sessionId: string | null;
  messages: ChatMessage[];
  greeting: string;
  draft: string;
  onDraftChange: (text: string) => void;
  /** Creates the session on first send and returns its id. */
  ensureSession: () => Promise<string>;
  refreshSessions: () => Promise<unknown>;
  subscribeTurn: (fn: (event: SessionEvent) => void) => () => void;
  model?: string;
  contextTokens: number;
  access: AccessLevel;
  onAccessClick: (e: ReactMouseEvent<HTMLElement>) => void;
  accessMenuOpen: boolean;
  onCtxClick: (e: ReactMouseEvent<HTMLElement>) => void;
  ctxMenuOpen: boolean;
  onContextPct: (pct: number) => void;
}

export function ChatView(props: ChatViewProps) {
  const [running, setRunning] = useState(false);
  const [turnStart, setTurnStart] = useState<number | null>(null);
  const [pendingUsers, setPendingUsers] = useState<string[]>([]);
  const [streamText, setStreamText] = useState('');
  const [liveTools, setLiveTools] = useState<LiveTool[]>([]);
  const [consent, setConsent] = useState<LiveConsent | null>(null);
  const [turnError, setTurnError] = useState<string | null>(null);
  const [jump, setJump] = useState(false);
  const [openWorked, setOpenWorked] = useState<Record<number, boolean>>({});
  const [openCall, setOpenCall] = useState<Record<string, boolean>>({});

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const followRef = useRef(true);
  const autoRef = useRef(false);
  const sessionRef = useRef(props.sessionId);
  sessionRef.current = props.sessionId;
  const accessRef = useRef(props.access);
  accessRef.current = props.access;

  const stick = useCallback(() => {
    const el = scrollRef.current;
    if (!el || !followRef.current) return;
    autoRef.current = true;
    el.scrollTop = el.scrollHeight - el.clientHeight;
    requestAnimationFrame(() => {
      autoRef.current = false;
    });
  }, []);

  const resetTurn = useCallback(() => {
    setRunning(false);
    setTurnStart(null);
    setPendingUsers([]);
    setStreamText('');
    setLiveTools([]);
    setConsent(null);
  }, []);

  // The session switch is a clean cut: turn state belongs to the session.
  useEffect(() => {
    resetTurn();
    setTurnError(null);
    setOpenWorked({});
    setOpenCall({});
    followRef.current = true;
    setJump(false);
    requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }, [props.sessionId, resetTurn]);

  useEffect(() => {
    return props.subscribeTurn((event) => {
      if (event.sessionId !== sessionRef.current) return;
      if (event.type !== 'finished') {
        setRunning(true);
        setTurnStart((t) => t ?? Date.now());
      }
      switch (event.type) {
        case 'delta':
          setStreamText((text) => text + event.text);
          break;
        case 'toolStarted':
          setLiveTools((tools) => [
            ...tools,
            {
              callId: event.callId,
              name: event.name,
              arguments: event.arguments,
              startedAt: Date.now(),
              done: false,
              isError: false,
            },
          ]);
          break;
        case 'toolUpdated':
          setLiveTools((tools) =>
            tools.map((t) => (t.callId === event.callId ? { ...t, output: event.output } : t)),
          );
          break;
        case 'toolFinished':
          setLiveTools((tools) =>
            tools.map((t) =>
              t.callId === event.callId
                ? {
                    ...t,
                    done: true,
                    isError: event.isError,
                    result: event.result,
                    ms: Date.now() - t.startedAt,
                  }
                : t,
            ),
          );
          break;
        case 'consentRequested': {
          const auto =
            accessRef.current === 'Full access' ||
            (accessRef.current === 'Auto-accept edits' &&
              (event.name === 'write' || event.name === 'edit'));
          if (auto) {
            void answerConsent(event.consentId, true);
          } else {
            setConsent({ consentId: event.consentId, name: event.name, arguments: event.arguments });
          }
          break;
        }
        case 'consentAnswered':
          setConsent(null);
          break;
        case 'finished':
          setTurnError(event.reason === 'error' ? (event.error ?? 'the turn failed') : null);
          void props.refreshSessions().then(resetTurn);
          break;
      }
    });
  }, [props.subscribeTurn, props.refreshSessions, resetTurn]);

  useEffect(() => {
    stick();
  }, [props.messages, pendingUsers, streamText, liveTools, consent, stick]);

  // Rough context estimate against the chat model, for the composer ring.
  useEffect(() => {
    const chars = JSON.stringify(props.messages).length + streamText.length;
    const pct = Math.min(100, Math.round(((chars / 4) * 100) / Math.max(1, props.contextTokens)));
    props.onContextPct(pct);
  }, [props.messages, streamText, props.contextTokens]);

  const send = async () => {
    const text = props.draft.trim();
    if (!text) return;
    const id = props.sessionId ?? (await props.ensureSession());
    props.onDraftChange('');
    setPendingUsers((list) => [...list, text]);
    setRunning(true);
    setTurnStart(Date.now());
    setTurnError(null);
    followRef.current = true;
    setJump(false);
    try {
      await sendMessage(id, text, props.model);
    } catch (e) {
      resetTurn();
      setTurnError(e instanceof Error ? e.message : String(e));
    }
  };

  const answer = async (allow: boolean, grantFolder?: string) => {
    if (!consent) return;
    await answerConsent(consent.consentId, allow, grantFolder);
    setConsent(null);
  };

  const hasContent = props.messages.length > 0 || pendingUsers.length > 0;
  const elapsed = turnStart ? ((Date.now() - turnStart) / 1000).toFixed(1) : null;

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <div
        className="hs-scroll"
        ref={scrollRef}
        onScroll={(e) => {
          if (autoRef.current) return;
          const el = e.currentTarget;
          const near = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
          followRef.current = near;
          setJump(!near);
        }}
        onWheel={(e) => {
          if (e.deltaY < 0 && followRef.current) {
            followRef.current = false;
            setJump(true);
          }
        }}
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
        <svg width={0} height={0} style={{ position: 'absolute' }}>
          <defs>
            <linearGradient id="hsmg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ffd77e" />
              <stop offset="1" stopColor="#ef8409" />
            </linearGradient>
          </defs>
        </svg>
        <div
          style={{
            width: '100%',
            maxWidth: 760,
            margin: 'auto auto 0',
            padding: '0 32px',
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          {!hasContent && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 14,
                padding: '40px 0 80px',
              }}
            >
              <Mark width={46} height={36} />
              <span style={{ fontSize: 19, fontWeight: 640, color: 'var(--text)' }}>
                {props.greeting}
              </span>
            </div>
          )}

          {props.messages.map((message, index) => (
            <HistoricalMessage
              key={index}
              message={message}
              workedOpen={openWorked[index] ?? false}
              onToggleWorked={() => setOpenWorked((m) => ({ ...m, [index]: !m[index] }))}
              openCall={openCall}
              onToggleCall={(id) => setOpenCall((m) => ({ ...m, [id]: !m[id] }))}
            />
          ))}

          {pendingUsers.map((text, index) => (
            <UserBubble key={`p${index}`} text={text} />
          ))}

          {liveTools.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7, margin: '6px 0 2px' }}>
              {liveTools.map((tool) => (
                <ToolLine
                  key={tool.callId}
                  label={toolLabel(tool.name, tool.arguments)}
                  running={!tool.done}
                  isError={tool.isError}
                  ms={tool.ms}
                  open={openCall[tool.callId] ?? false}
                  onToggle={() => setOpenCall((m) => ({ ...m, [tool.callId]: !m[tool.callId] }))}
                  args={tool.arguments}
                  result={tool.result}
                  output={tool.output}
                />
              ))}
            </div>
          )}

          {consent && (
            <PermissionAsk
              consent={consent}
              onAllow={() => void answer(true)}
              onDeny={() => void answer(false)}
              onAlways={(folder) => void answer(true, folder)}
            />
          )}

          {streamText && (
            <div
              style={{
                maxWidth: '70ch',
                fontSize: 13.5,
                lineHeight: 1.65,
                color: 'var(--text)',
                margin: '6px 0 2px',
                whiteSpace: 'pre-wrap',
              }}
            >
              {streamText}
            </div>
          )}

          {running && !streamText && !consent && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '6px 0 2px' }}>
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  background: 'var(--accent)',
                  flex: 'none',
                  margin: '0 2px',
                  animation: 'hsWork 1.5s ease-in-out infinite',
                }}
              />
              <span style={{ fontSize: 11.5, color: 'var(--mut)' }}>
                Thinking{elapsed ? ` · ${elapsed}s` : ''}
              </span>
            </div>
          )}

          {turnError && <ErrorCard error={turnError} />}
        </div>
      </div>

      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          justifyContent: 'center',
          pointerEvents: 'none',
        }}
      >
        <div style={{ position: 'relative', width: '100%', maxWidth: 760, height: '100%' }}>
          <div
            style={{
              position: 'absolute',
              left: 32,
              right: 32,
              bottom: 6,
              display: 'flex',
              flexDirection: 'column',
              pointerEvents: 'auto',
            }}
          >
            {jump && (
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
                  onClick={() => {
                    followRef.current = true;
                    setJump(false);
                    stick();
                  }}
                  title="Scroll to latest"
                  className="hs-glassbtn"
                  style={{
                    pointerEvents: 'auto',
                    display: 'grid',
                    placeItems: 'center',
                    width: 30,
                    height: 30,
                    borderRadius: '50%',
                    backdropFilter: 'blur(14px) saturate(1.35)',
                    WebkitBackdropFilter: 'blur(14px) saturate(1.35)',
                    color: 'var(--text)',
                    cursor: 'pointer',
                  }}
                >
                  <ChevronDownGlyph size={12} />
                </span>
              </div>
            )}
            <div
              style={{
                position: 'relative',
                zIndex: 1,
                borderRadius: 12,
                background: 'var(--hov)',
                backdropFilter: 'blur(14px) saturate(1.35)',
                WebkitBackdropFilter: 'blur(14px) saturate(1.35)',
                border: '1px solid var(--tipline)',
                boxShadow: 'inset 0 1px 0 var(--glossline),0 8px 28px rgba(0,0,0,.10)',
                overflow: 'hidden',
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
              <textarea
                className="hs-ta hs-scroll"
                value={props.draft}
                onChange={(e) => props.onDraftChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void send();
                  }
                }}
                placeholder="Message your hearth…"
                style={{
                  margin: '14px 16px 4px',
                  padding: 0,
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  resize: 'none',
                  fontFamily: 'var(--font-app)',
                  fontSize: 13,
                  lineHeight: 1.55,
                  color: 'var(--text)',
                }}
              />
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '6px 8px 8px' }}>
                <span
                  title="Attach"
                  className="hs-hovink"
                  style={{
                    display: 'grid',
                    placeItems: 'center',
                    width: 30,
                    height: 30,
                    borderRadius: 8,
                    color: 'var(--dim)',
                    cursor: 'pointer',
                  }}
                >
                  <AttachPlusGlyph size={16} />
                </span>
                <span
                  className={`hs-hovbox-ink${props.accessMenuOpen ? ' hs-boxsel' : ''}`}
                  onClick={props.onAccessClick}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    height: 28,
                    padding: '0 9px',
                    borderRadius: 8,
                    fontSize: 12,
                    color: 'var(--mut)',
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                >
                  {props.access === 'Supervised' && <LockClosedGlyph size={14} />}
                  {props.access === 'Auto-accept edits' && <PencilGlyph size={14} />}
                  {props.access === 'Full access' && <LockOpenGlyph size={14} />}
                  <span>{props.access}</span>
                  <ChevronDownGlyph size={10} style={{ color: 'var(--dim)' }} />
                </span>
                <span style={{ flex: 1 }} />
                <span
                  onClick={props.onCtxClick}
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
                  <ContextRing messages={props.messages} contextTokens={props.contextTokens} />
                </span>
                {running && props.sessionId ? (
                  <span
                    title="Stop"
                    onClick={() => void abortTurn(props.sessionId!)}
                    style={{
                      display: 'grid',
                      placeItems: 'center',
                      width: 30,
                      height: 30,
                      borderRadius: '50%',
                      background:
                        'radial-gradient(95% 130% at 50% 96%,#fff3c4 0%,#ffd77e 22%,#ffab38 48%,#ef8409 72%,#cf6404 100%)',
                      color: '#241505',
                      cursor: 'pointer',
                      boxShadow:
                        'inset 0 0 0 1px rgba(255,255,255,.22),inset 0 1.5px 0 rgba(255,255,255,.6),0 2px 8px rgba(240,138,18,.35)',
                    }}
                  >
                    <svg width={12} height={12} viewBox="0 0 20 20">
                      <rect x={5} y={5} width={10} height={10} rx={1.5} fill="currentColor" />
                    </svg>
                  </span>
                ) : props.draft.trim() ? (
                  <span
                    title="Send"
                    onClick={() => void send()}
                    style={{
                      display: 'grid',
                      placeItems: 'center',
                      width: 30,
                      height: 30,
                      borderRadius: '50%',
                      background:
                        'radial-gradient(95% 130% at 50% 96%,#fff3c4 0%,#ffd77e 22%,#ffab38 48%,#ef8409 72%,#cf6404 100%)',
                      color: '#241505',
                      cursor: 'pointer',
                      boxShadow:
                        'inset 0 0 0 1px rgba(255,255,255,.22),inset 0 1.5px 0 rgba(255,255,255,.6),0 2px 8px rgba(240,138,18,.35)',
                    }}
                  >
                    <SendGlyph size={18} />
                  </span>
                ) : (
                  <span
                    title="Send"
                    style={{
                      display: 'grid',
                      placeItems: 'center',
                      width: 30,
                      height: 30,
                      borderRadius: '50%',
                      background:
                        'radial-gradient(95% 130% at 50% 96%,#ecd7a8 0%,#dbb679 22%,#c39149 48%,#a97431 72%,#91601f 100%)',
                      color: '#3a2812',
                      cursor: 'default',
                      opacity: 0.6,
                      boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.18),inset 0 1.5px 0 rgba(255,255,255,.45)',
                    }}
                  >
                    <SendGlyph size={18} />
                  </span>
                )}
              </div>
            </div>
            <div style={{ height: 10, flex: 'none' }} />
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
  );
}

function ContextRing({
  messages,
  contextTokens,
}: {
  messages: ChatMessage[];
  contextTokens: number;
}) {
  const chars = JSON.stringify(messages).length;
  const pct = Math.min(100, Math.round(((chars / 4) * 100) / Math.max(1, contextTokens)));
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

function UserBubble({ text }: { text: string }) {
  return (
    <div
      className="hs-turn"
      style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 5, margin: '12px 0 2px' }}
    >
      <span
        style={{
          maxWidth: '62%',
          padding: '8px 13px',
          fontSize: 13,
          lineHeight: 1.5,
          borderRadius: '10px 10px 2px 10px',
          background: 'var(--bubu)',
          color: 'var(--bubut)',
          whiteSpace: 'pre-wrap',
        }}
      >
        {text}
      </span>
      <div
        className="hs-abar"
        style={{ display: 'flex', alignItems: 'center', gap: 2, paddingRight: 2, margin: '-3px 0 -5px' }}
      >
        <span
          title="Copy"
          className="hs-hovink"
          onClick={() => void navigator.clipboard.writeText(text)}
          style={{ display: 'grid', placeItems: 'center', width: 24, height: 24, color: 'var(--dim)', cursor: 'pointer' }}
        >
          <CopyGlyph />
        </span>
      </div>
    </div>
  );
}

function ToolLine({
  label,
  running,
  isError,
  ms,
  open,
  onToggle,
  args,
  result,
  output,
}: {
  label: string;
  running: boolean;
  isError: boolean;
  ms?: number;
  open: boolean;
  onToggle: () => void;
  args: string;
  result?: string;
  output?: string;
}) {
  if (running) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: '50%',
              background: 'var(--accent)',
              flex: 'none',
              margin: '0 2px',
              animation: 'hsWork 1.5s ease-in-out infinite',
            }}
          />
          <span style={{ fontSize: 12, color: 'var(--mut)' }}>{label}…</span>
        </div>
        {output && (
          <pre
            className="hs-scroll"
            style={{
              margin: '0 0 0 14px',
              padding: '8px 11px',
              maxHeight: 180,
              overflow: 'auto',
              borderRadius: 8,
              background: 'var(--tipbg)',
              border: '1px solid var(--tipline)',
              fontFamily: 'var(--font-mono)',
              fontSize: 10.5,
              lineHeight: 1.6,
              color: 'var(--mut)',
              whiteSpace: 'pre-wrap',
            }}
          >
            {output}
          </pre>
        )}
      </div>
    );
  }
  const marker = result ? IMAGE_MARKER.exec(result) : null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div
        className="hs-work"
        onClick={onToggle}
        style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}
      >
        {isError ? (
          <svg width={10} height={10} viewBox="0 0 10 10" style={{ color: 'var(--bad)', flex: 'none' }}>
            <path d="M0.8 0.8l8.4 8.4M9.2 0.8 0.8 9.2" stroke="currentColor" strokeWidth={1.4} fill="none" />
          </svg>
        ) : (
          <ChevronRightGlyph
            size={10}
            style={{ color: 'var(--dim)', transform: open ? 'rotate(90deg)' : undefined }}
          />
        )}
        <span style={{ fontSize: 12, color: 'var(--mut)', userSelect: 'none' }}>{label}</span>
        {ms !== undefined && (
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--dim)' }}>
            {ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`}
          </span>
        )}
      </div>
      {open && (
        <div
          style={{
            position: 'relative',
            padding: '0 0 0 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <span
            style={{
              position: 'absolute',
              left: 4,
              top: 2,
              bottom: 2,
              width: 2,
              borderRadius: 1,
              background: 'var(--sline)',
            }}
          />
          <MonoBlock label="ARGUMENTS" text={args} />
          {result && !marker && <MonoBlock label="RESULT" text={result} />}
        </div>
      )}
      {marker && <SessionImage id={marker[1]} />}
    </div>
  );
}

function MonoBlock({ label, text }: { label: string; text: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <span
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: 9,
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
          borderRadius: 8,
          background: 'var(--tipbg)',
          border: '1px solid var(--tipline)',
          fontFamily: 'var(--font-mono)',
          fontSize: 10.5,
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
function SessionImage({ id }: { id: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let revoked: string | null = null;
    void fetch(`${window.hearthscale.harnessUrl}/image/${id}`, {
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
  }, [id]);
  if (!url) return null;
  return (
    <img
      src={url}
      alt="Generated image"
      style={{
        display: 'block',
        marginTop: 4,
        maxWidth: 420,
        borderRadius: 12,
        border: '1px solid var(--cardb)',
      }}
    />
  );
}

/** The permission ask: dashed border, no fill — nothing has happened yet. */
function PermissionAsk({
  consent,
  onAllow,
  onDeny,
  onAlways,
}: {
  consent: LiveConsent;
  onAllow: () => void;
  onDeny: () => void;
  onAlways: (folder: string) => void;
}) {
  const path = pathOf(consent.arguments);
  const grantable = (consent.name === 'write' || consent.name === 'edit') && path;
  const label =
    consent.name === 'write' || consent.name === 'edit'
      ? 'PERMISSION · FILE WRITE'
      : consent.name === 'bash'
        ? 'PERMISSION · RUN COMMAND'
        : `PERMISSION · ${consent.name.toUpperCase()}`;
  return (
    <div
      style={{
        margin: '8px 0 2px',
        padding: '13px 15px',
        borderRadius: 12,
        border: '1px dashed var(--cardb)',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <LockClosedGlyph size={13} style={{ color: 'var(--mut)' }} />
        <span
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: 9.5,
            letterSpacing: '0.12em',
            color: 'var(--mut)',
          }}
        >
          {label}
        </span>
      </div>
      <span style={{ fontSize: 13, color: 'var(--text)', lineHeight: 1.6 }}>
        The agent wants to {consent.name === 'bash' ? 'run' : consent.name}{' '}
        {path && (
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 11.5,
              padding: '1px 6px',
              borderRadius: 6,
              background: 'var(--hov)',
              wordBreak: 'break-all',
            }}
          >
            {path}
          </span>
        )}
        {!path && consent.name}.
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        {grantable ? (
          <span
            className="hs-glassbtn hs-hovink"
            onClick={() => onAlways(folderOf(path))}
            style={{
              padding: '5px 12px',
              borderRadius: 8,
              fontSize: 12,
              color: 'var(--mut)',
              cursor: 'pointer',
              userSelect: 'none',
            }}
          >
            Always allow in this folder
          </span>
        ) : (
          <span />
        )}
        <span style={{ flex: 1 }} />
        <span
          className="hs-glassbtn"
          onClick={onDeny}
          style={{
            padding: '5px 14px',
            borderRadius: 8,
            fontSize: 12.5,
            color: 'var(--text)',
            cursor: 'pointer',
            userSelect: 'none',
          }}
        >
          Deny
        </span>
        <span
          onClick={onAllow}
          style={{
            padding: '5px 16px',
            borderRadius: 8,
            fontSize: 12.5,
            fontWeight: 600,
            color: '#241505',
            cursor: 'pointer',
            userSelect: 'none',
            background:
              'radial-gradient(95% 130% at 50% 96%,#fff3c4 0%,#ffd77e 22%,#ffab38 48%,#ef8409 72%,#cf6404 100%)',
            boxShadow:
              'inset 0 0 0 1px rgba(255,255,255,.22),inset 0 1.5px 0 rgba(255,255,255,.6),0 2px 8px rgba(240,138,18,.35)',
          }}
        >
          Allow
        </span>
      </div>
    </div>
  );
}

/** A failure is a fact, not a gate: glass card, the glyph carries the color. */
function ErrorCard({ error }: { error: string }) {
  return (
    <div
      style={{
        margin: '8px 0 2px',
        padding: '12px 14px',
        borderRadius: 12,
        background: 'var(--hov)',
        border: '1px solid var(--tipline)',
        boxShadow: 'inset 0 1px 0 var(--glossline)',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <svg width={11} height={11} viewBox="0 0 10 10" style={{ color: 'var(--bad)', flex: 'none' }}>
          <path d="M0.8 0.8l8.4 8.4M9.2 0.8 0.8 9.2" stroke="currentColor" strokeWidth={1.4} fill="none" />
        </svg>
        <span
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: 9.5,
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
          borderRadius: 8,
          background: 'var(--tipbg)',
          fontFamily: 'var(--font-mono)',
          fontSize: 10.5,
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

/** One stored message in the new grammar: user bubble, or an assistant
 *  turn whose tool calls fold into a "Worked" line above the reply. */
function HistoricalMessage({
  message,
  workedOpen,
  onToggleWorked,
  openCall,
  onToggleCall,
}: {
  message: ChatMessage;
  workedOpen: boolean;
  onToggleWorked: () => void;
  openCall: Record<string, boolean>;
  onToggleCall: (id: string) => void;
}) {
  if (message.role === 'user') return <UserBubble text={message.content} />;
  if (message.role === 'tool') {
    const marker = IMAGE_MARKER.exec(message.content);
    return marker ? <SessionImage id={marker[1]} /> : null;
  }
  if (message.role !== 'assistant') return null;
  const calls = message.toolCalls ?? [];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
      {calls.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7, margin: '6px 0 0' }}>
          <div
            className="hs-work"
            onClick={onToggleWorked}
            style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}
          >
            <span style={{ fontSize: 13.5, color: 'var(--mut)', userSelect: 'none' }}>
              Worked · {calls.length} {calls.length === 1 ? 'step' : 'steps'}
            </span>
            <ChevronRightGlyph
              size={10}
              style={{ color: 'var(--dim)', transform: workedOpen ? 'rotate(90deg)' : undefined }}
            />
          </div>
          {workedOpen && (
            <div
              style={{
                position: 'relative',
                padding: '0 0 0 14px',
                display: 'flex',
                flexDirection: 'column',
                gap: 7,
              }}
            >
              <span
                style={{
                  position: 'absolute',
                  left: 4,
                  top: 2,
                  bottom: 2,
                  width: 2,
                  borderRadius: 1,
                  background: 'var(--sline)',
                }}
              />
              {calls.map((call: ToolCall) => (
                <ToolLine
                  key={call.id}
                  label={toolLabel(call.name, call.arguments)}
                  running={false}
                  isError={false}
                  open={openCall[call.id] ?? false}
                  onToggle={() => onToggleCall(call.id)}
                  args={call.arguments}
                />
              ))}
            </div>
          )}
        </div>
      )}
      {message.content && (
        <div className="hs-turn" style={{ display: 'flex', flexDirection: 'column' }}>
          <div
            style={{
              maxWidth: '70ch',
              fontSize: 13.5,
              lineHeight: 1.65,
              color: 'var(--text)',
              margin: '6px 0 2px',
              whiteSpace: 'pre-wrap',
            }}
          >
            {message.content}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '1px 0 2px -5px' }}>
            <div className="hs-abar" style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <span
                title="Copy"
                className="hs-hovink"
                onClick={() => void navigator.clipboard.writeText(message.content)}
                style={{ display: 'grid', placeItems: 'center', width: 24, height: 24, color: 'var(--dim)', cursor: 'pointer' }}
              >
                <CopyGlyph />
              </span>
              <span
                title="Retry"
                className="hs-hovink"
                style={{ display: 'grid', placeItems: 'center', width: 24, height: 24, color: 'var(--dim)', cursor: 'pointer' }}
              >
                <RetryGlyph />
              </span>
            </div>
            <TurnMark />
          </div>
        </div>
      )}
    </div>
  );
}
