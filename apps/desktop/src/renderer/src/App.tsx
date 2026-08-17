import { useCallback, useEffect, useRef, useState } from 'react';
import { IMAGE_MARKER } from '@hearthscale/harness/src/events.ts';
import type { ChatMessage, ToolCall } from '@hearthscale/contract';
import type { SessionData, SessionEvent } from '@hearthscale/harness';
import {
  Button,
  ChatBubble,
  CodeBlock,
  Composer,
  ConversationRow,
  DeleteIcon,
  Menu,
  MenuItem,
  NewChatIcon,
  PermissionCard,
  SectionLabel,
  ShieldIcon,
  StreamingIndicator,
  TimelineEntry,
  Toggle,
  ToolChip,
  WorkingStatus,
} from '@hearthscale/ui';
import {
  abortTurn,
  answerConsent,
  createSession,
  deleteSession,
  listHarnesses,
  listSessions,
  sendMessage,
  subscribeEvents,
} from './api.ts';
import { toolChips } from './plugins.tsx';

/** How a tool call reads in the transcript: the tool family and the verb,
 *  which is what decides whether the chip is loud. Plugin-registered chips
 *  take precedence over the built-in map. */
function chipFor(name: string): { name: string; verb: string } {
  const plugin = toolChips.get(name);
  if (plugin) return plugin;
  switch (name) {
    case 'read':
      return { name: 'files', verb: 'read' };
    case 'write':
      return { name: 'files', verb: 'write' };
    case 'edit':
      return { name: 'files', verb: 'edit' };
    case 'bash':
      return { name: 'shell', verb: 'run' };
    case 'create_image':
      return { name: 'image', verb: 'create' };
    default:
      return { name, verb: 'run' };
  }
}

/** The path or command argument of a call, for display beside its chip. */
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
  done: boolean;
  isError: boolean;
  result?: string;
  /** Streaming snapshot of a running tool's output. */
  output?: string;
}

interface LiveConsent {
  consentId: string;
  name: string;
  arguments: string;
}

export function App() {
  const [sessions, setSessions] = useState<SessionData[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [toolCount, setToolCount] = useState<number | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);

  const [running, setRunning] = useState(false);
  const [pendingUsers, setPendingUsers] = useState<string[]>([]);
  const [streamText, setStreamText] = useState('');
  const [liveTools, setLiveTools] = useState<LiveTool[]>([]);
  const [consent, setConsent] = useState<LiveConsent | null>(null);
  const [grantChecked, setGrantChecked] = useState(false);
  const [turnError, setTurnError] = useState<string | null>(null);

  const currentIdRef = useRef(currentId);
  currentIdRef.current = currentId;
  const transcriptRef = useRef<HTMLDivElement | null>(null);

  // This view is the chat harness's surface: it lists its own sessions.
  // A session naming no harness runs under the default, which is chat.
  const refresh = useCallback(async () => {
    const list = (await listSessions()).filter((s) => !s.harness || s.harness === 'chat');
    setSessions(list);
    return list;
  }, []);

  const resetTurn = useCallback(() => {
    setRunning(false);
    setPendingUsers([]);
    setStreamText('');
    setLiveTools([]);
    setConsent(null);
    setGrantChecked(false);
  }, []);

  // One subscription for the window's lifetime; events for other sessions
  // are ignored rather than unsubscribed.
  useEffect(() => {
    const onEvent = (event: SessionEvent) => {
      if (event.sessionId !== currentIdRef.current) {
        // A turn another surface drove still updates the sidebar; with
        // nothing open, the freshest conversation opens.
        if (event.type === 'finished') {
          void refresh().then((list) => {
            if (!currentIdRef.current && list.length) setCurrentId(list[0].id);
          });
        }
        return;
      }
      // A turn may have been started by another surface; any activity event
      // means one is running here too.
      if (event.type !== 'finished') setRunning(true);
      switch (event.type) {
        case 'delta':
          setStreamText((text) => text + event.text);
          break;
        case 'toolStarted':
          setLiveTools((tools) => [
            ...tools,
            { callId: event.callId, name: event.name, arguments: event.arguments, done: false, isError: false },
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
                ? { ...t, done: true, isError: event.isError, result: event.result }
                : t,
            ),
          );
          break;
        case 'consentRequested':
          setConsent({ consentId: event.consentId, name: event.name, arguments: event.arguments });
          setGrantChecked(false);
          break;
        case 'consentAnswered':
          setConsent(null);
          break;
        case 'finished':
          setTurnError(event.reason === 'error' ? (event.error ?? 'the turn failed') : null);
          void refresh().then(resetTurn);
          break;
      }
    };
    const unsubscribe = subscribeEvents(onEvent);
    return unsubscribe;
  }, [refresh, resetTurn]);

  // First load: newest session opens, matching where the user left off.
  // Brief retries cover the server still binding; a persistent failure is
  // surfaced, never a silently empty sidebar.
  useEffect(() => {
    void (async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          const list = await refresh();
          if (list.length) setCurrentId(list[0].id);
          const harnesses = await listHarnesses();
          const chat = harnesses.find((h) => h.id === 'chat') ?? harnesses[0];
          setToolCount(chat.tools.length);
          return;
        } catch (e) {
          if (attempt >= 4) {
            setTurnError(`could not load sessions: ${e instanceof Error ? e.message : e}`);
            return;
          }
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
    })();
  }, [refresh]);

  // Any press outside the open row menu closes it.
  useEffect(() => {
    if (menuFor === null) return;
    const close = () => setMenuFor(null);
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [menuFor]);

  useEffect(() => {
    const el = transcriptRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [sessions, currentId, pendingUsers, streamText, liveTools, consent]);

  const current = sessions.find((s) => s.id === currentId) ?? null;

  const send = async () => {
    const text = draft.trim();
    if (!text) return;
    let id = currentId;
    if (!id) {
      const session = await createSession('chat');
      id = session.id;
      setSessions((list) => [session, ...list]);
      setCurrentId(id);
    }
    setDraft('');
    setPendingUsers((list) => [...list, text]);
    setRunning(true);
    setTurnError(null);
    try {
      await sendMessage(id, text);
    } catch (e) {
      setRunning(false);
      setPendingUsers([]);
      setTurnError(e instanceof Error ? e.message : String(e));
    }
  };

  const removeSession = async (id: string) => {
    setMenuFor(null);
    await deleteSession(id);
    const list = await refresh();
    if (currentId === id) {
      setCurrentId(list.length ? list[0].id : null);
      resetTurn();
    }
  };

  const newChat = async () => {
    const session = await createSession('chat');
    setSessions((list) => [session, ...list]);
    setCurrentId(session.id);
    resetTurn();
    setTurnError(null);
  };

  const openSession = (id: string) => {
    if (id === currentId) return;
    setCurrentId(id);
    resetTurn();
    setTurnError(null);
  };

  const answer = async (allow: boolean) => {
    if (!consent) return;
    const path = pathOf(consent.arguments);
    const grantable = consent.name === 'write' || consent.name === 'edit';
    const grantFolder = allow && grantChecked && grantable && path ? folderOf(path) : undefined;
    await answerConsent(consent.consentId, allow, grantFolder);
    setConsent(null);
  };

  const workingLabel = (() => {
    const active = liveTools.find((t) => !t.done);
    if (active) {
      const path = pathOf(active.arguments);
      return `Running ${active.name}${path ? ` on ${path}` : ''}`;
    }
    return 'Talking to your local model';
  })();

  return (
    <div style={{ display: 'flex', height: '100%', background: 'var(--bg)', color: 'var(--fg)' }}>
      <aside
        style={{
          width: 264,
          flexShrink: 0,
          display: 'flex',
          flexDirection: 'column',
          borderRight: '1px solid var(--line)',
          padding: '14px 10px',
          gap: 12,
        }}
      >
        <Button variant="gold" onClick={() => void newChat()}>
          <NewChatIcon size={18} />
          New chat
        </Button>
        <div style={{ padding: '0 8px' }}>
          <SectionLabel>Conversations</SectionLabel>
        </div>
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {sessions.map((s) => (
            <div key={s.id} style={{ position: 'relative' }}>
              <ConversationRow
                title={s.title}
                active={s.id === currentId}
                onOpen={() => openSession(s.id)}
                onOpenMenu={() => setMenuFor(menuFor === s.id ? null : s.id)}
              />
              {menuFor === s.id && (
                <div
                  style={{ position: 'absolute', right: 6, top: 34, zIndex: 40 }}
                  onMouseDown={(event) => event.stopPropagation()}
                >
                  <Menu>
                    <MenuItem
                      danger
                      icon={<DeleteIcon />}
                      onClick={() => void removeSession(s.id)}
                    >
                      Delete
                    </MenuItem>
                  </Menu>
                </div>
              )}
            </div>
          ))}
        </div>
      </aside>

      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <div ref={transcriptRef} style={{ flex: 1, overflowY: 'auto' }}>
          <div style={{ maxWidth: 760, margin: '0 auto', padding: '28px 24px 12px' }}>
            {current?.messages.map((message, index) => (
              <HistoricalMessage key={index} message={message} />
            ))}

            {pendingUsers.map((text, index) => (
              <ChatBubble key={index}>{text}</ChatBubble>
            ))}

            {liveTools.map((tool, index) => (
              <TimelineEntry
                key={tool.callId}
                tone={tool.done ? (tool.isError ? 'danger' : 'neutral') : 'active'}
                last={index === liveTools.length - 1 && !consent}
              >
                <ToolEntryBody name={tool.name} args={tool.arguments} />
                {!tool.done && tool.output && (
                  <div style={{ marginTop: 10, maxHeight: 260, overflowY: 'auto' }}>
                    <CodeBlock code={tool.output} language="output" />
                  </div>
                )}
                <ToolImage result={tool.result} />
              </TimelineEntry>
            ))}

            {consent && (
              <div style={{ marginBottom: 24 }}>
                <PermissionCard
                  icon={<ShieldIcon size={20} />}
                  label={
                    consent.name === 'write' || consent.name === 'edit'
                      ? 'Permission · file write'
                      : consent.name === 'bash'
                        ? 'Permission · run command'
                        : `Permission · ${consent.name}`
                  }
                  onAccept={() => void answer(true)}
                  onDecline={() => void answer(false)}
                >
                  <ConsentBody
                    consent={consent}
                    grantChecked={grantChecked}
                    onGrantChange={setGrantChecked}
                  />
                </PermissionCard>
              </div>
            )}

            {streamText && (
              <div>
                <StreamingIndicator />
                <AssistantText>{streamText}</AssistantText>
              </div>
            )}

            {running && !streamText && !consent && (
              <WorkingStatus label={workingLabel} meta="on this computer" />
            )}

            {turnError && (
              <div
                style={{
                  marginBottom: 24,
                  fontSize: 13.5,
                  color: 'var(--danger)',
                }}
              >
                The turn failed: {turnError}
              </div>
            )}

            {!current && !pendingUsers.length && (
              <div style={{ paddingTop: 120, textAlign: 'center', color: 'var(--fg3)' }}>
                <div style={{ fontSize: 15.5 }}>Your local model is ready.</div>
                <div style={{ marginTop: 6, fontSize: 13.5 }}>
                  Everything stays on this computer.
                </div>
              </div>
            )}
          </div>
        </div>

        <div style={{ maxWidth: 760, margin: '0 auto', width: '100%', padding: '0 24px 18px' }}>
          <Composer
            draft={draft}
            onDraftChange={setDraft}
            onSend={() => void send()}
            onStop={running && currentId ? () => void abortTurn(currentId) : null}
            canSend={Boolean(draft.trim())}
            toolCount={toolCount}
          />
        </div>
      </main>
    </div>
  );
}

/** The image behind a tool result's marker, or nothing. */
function ToolImage({ result }: { result?: string }) {
  const marker = result ? IMAGE_MARKER.exec(result) : null;
  return marker ? <SessionImage id={marker[1]} /> : null;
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
        marginTop: 10,
        maxWidth: 420,
        borderRadius: 'var(--r-lg, 10px)',
        border: '1px solid var(--line2)',
      }}
    />
  );
}

/** Assistant prose: plain body text on the page background, no bubble. */
function AssistantText({ children }: { children: string }) {
  return (
    <div
      style={{
        marginBottom: 28,
        fontSize: 14.5,
        lineHeight: 1.65,
        whiteSpace: 'pre-wrap',
      }}
    >
      {children}
    </div>
  );
}

/** A tool call's line in the timeline: the chip, then the path it touched. */
function ToolEntryBody({ name, args }: { name: string; args: string }) {
  const chip = chipFor(name);
  const path = pathOf(args);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 26 }}>
      <ToolChip name={chip.name} verb={chip.verb} />
      {path && (
        <span
          style={{
            fontFamily: 'var(--mono, monospace)',
            fontSize: 12,
            color: 'var(--fg2)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {path}
        </span>
      )}
    </div>
  );
}

/** The consent card's body: the scope sentence, and for file writes the
 *  folder-grant toggle — the only durable allow that exists. */
function ConsentBody({
  consent,
  grantChecked,
  onGrantChange,
}: {
  consent: LiveConsent;
  grantChecked: boolean;
  onGrantChange: (checked: boolean) => void;
}) {
  const path = pathOf(consent.arguments);
  if (consent.name === 'bash' && path) {
    return (
      <>
        The agent wants to run{' '}
        <span style={{ fontFamily: 'var(--mono, monospace)', fontSize: 13 }}>{path}</span>.
      </>
    );
  }
  if (!(consent.name === 'write' || consent.name === 'edit') || !path) {
    return <>The agent wants to run {consent.name}.</>;
  }
  return (
    <>
      The agent wants to {consent.name}{' '}
      <span style={{ fontFamily: 'var(--mono, monospace)', fontSize: 13 }}>{path}</span>.
      <span
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          marginTop: 12,
          fontSize: 13,
          color: 'var(--fg2)',
        }}
      >
        <Toggle
          checked={grantChecked}
          onChange={onGrantChange}
          aria-label="Always allow writes in this folder"
        />
        Always allow writes in{' '}
        <span style={{ fontFamily: 'var(--mono, monospace)', fontSize: 12.5 }}>
          {folderOf(path)}
        </span>
      </span>
    </>
  );
}

/** One stored message. Tool results are folded into their call's entry and
 *  render nothing — except an image marker, which renders its image. */
function HistoricalMessage({ message }: { message: ChatMessage }) {
  if (message.role === 'user') return <ChatBubble>{message.content}</ChatBubble>;
  if (message.role === 'tool') {
    const marker = IMAGE_MARKER.exec(message.content);
    return marker ? (
      <div style={{ marginBottom: 24 }}>
        <SessionImage id={marker[1]} />
      </div>
    ) : null;
  }
  if (message.role !== 'assistant') return null;
  return (
    <>
      {message.toolCalls?.map((call: ToolCall, index: number) => (
        <TimelineEntry
          key={call.id}
          tone="neutral"
          last={index === (message.toolCalls?.length ?? 0) - 1}
        >
          <ToolEntryBody name={call.name} args={call.arguments} />
        </TimelineEntry>
      ))}
      {message.content && <AssistantText>{message.content}</AssistantText>}
    </>
  );
}
