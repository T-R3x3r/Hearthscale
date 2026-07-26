import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { ChatMessage } from '@hearthscale/protocol';
import { useAppPath } from '../route-paths.tsx';
import {
  appendConversationTurn,
  createConversation,
  deleteConversation,
  getConversation,
  getRuntimeConfig,
  listConversations,
  listDevices,
  renameConversation,
  updateAssistantMessage,
  type AssistantMessageUpdate,
  type ConversationDetail,
  type ConversationSummary,
  type DeviceSummary,
  type PersistedMessage,
} from '../api.ts';
import { ChatTranscript } from './ChatTranscript.tsx';
import { ConversationSidebar } from './ConversationSidebar.tsx';
import { useRelay, type RelayInferenceMessage, type RelayStatus } from './useRelay.ts';

const MAX_PROMPT_CHARS = 32_000;

interface ActiveGeneration {
  requestId: string;
  conversationId: string;
  messageId: string;
  content: string;
  revision: number;
  phase: 'streaming' | 'stopping' | 'saving';
  terminal: boolean;
  checkpointTimer: ReturnType<typeof setTimeout> | null;
}

export function ChatPage() {
  const { conversationId } = useParams<{ conversationId?: string }>();
  const navigate = useNavigate();
  const toApp = useAppPath();
  const [devices, setDevices] = useState<DeviceSummary[] | null>(null);
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [sidebarError, setSidebarError] = useState<string | null>(null);
  const [conversation, setConversation] = useState<ConversationDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [brokerUrl, setBrokerUrl] = useState<string | null | undefined>(undefined);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [selectedModel, setSelectedModel] = useState('');
  const [draft, setDraft] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [persistenceWarning, setPersistenceWarning] = useState<string | null>(null);
  const [activityVersion, setActivityVersion] = useState(0);
  const activeRef = useRef<ActiveGeneration | null>(null);
  const skipConversationLoadRef = useRef<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const refreshConversations = useCallback(async () => {
    const result = await listConversations({ limit: 50 });
    if (!result.ok) {
      setSidebarError(result.error);
      setConversations((current) => current ?? []);
      return;
    }
    setConversations(result.data.conversations);
    setNextCursor(result.data.nextCursor);
    setSidebarError(null);
  }, []);

  const loadMoreConversations = useCallback(async () => {
    if (!nextCursor) return;
    const result = await listConversations({ limit: 50, cursor: nextCursor });
    if (!result.ok) {
      setSidebarError(result.error);
      return;
    }
    setConversations((current) => [...(current ?? []), ...result.data.conversations]);
    setNextCursor(result.data.nextCursor);
    setSidebarError(null);
  }, [nextCursor]);

  const refreshDevices = useCallback(async () => {
    const result = await listDevices();
    if (!result.ok) {
      setDeviceError(result.error);
      setDevices((current) => current ?? []);
      return;
    }
    setDevices(result.data.devices);
    setDeviceError(null);
  }, []);

  useEffect(() => {
    void getRuntimeConfig().then((result) => {
      if (result.ok) {
        setBrokerUrl(result.data.brokerWebSocketUrl);
      } else {
        setBrokerUrl(null);
        setPageError(result.error);
      }
    });
    void refreshConversations();
    void refreshDevices();
    const deviceTimer = setInterval(() => void refreshDevices(), 5_000);
    return () => clearInterval(deviceTimer);
  }, [refreshConversations, refreshDevices]);

  useEffect(() => {
    if (!conversationId) {
      setConversation(null);
      setDetailLoading(false);
      setDetailError(null);
      return;
    }
    if (skipConversationLoadRef.current === conversationId) {
      skipConversationLoadRef.current = null;
      setDetailLoading(false);
      return;
    }

    let cancelled = false;
    setDetailLoading(true);
    setDetailError(null);
    setConversation(null);
    void getConversation(conversationId).then((result) => {
      if (cancelled) return;
      setDetailLoading(false);
      if (!result.ok) {
        setDetailError(result.error);
        return;
      }
      setConversation(result.data.conversation);
      const target = result.data.conversation.device;
      if (target?.available) setSelectedDeviceId(target.id);
      setSelectedModel(result.data.conversation.model);
    });
    return () => {
      cancelled = true;
    };
  }, [conversationId]);

  const onlineDevices = useMemo(() => (devices ?? []).filter((device) => device.online), [devices]);
  const selectedDevice = useMemo(
    () => onlineDevices.find((device) => device.id === selectedDeviceId) ?? null,
    [onlineDevices, selectedDeviceId],
  );

  // Presence can change underneath the form. Keep a still-valid user choice;
  // otherwise move to the first device/model that can actually receive work.
  useEffect(() => {
    if (activeRef.current || devices === null) return;
    if (!onlineDevices.some((device) => device.id === selectedDeviceId)) {
      setSelectedDeviceId(onlineDevices[0]?.id ?? '');
    }
  }, [devices, onlineDevices, selectedDeviceId]);

  useEffect(() => {
    if (activeRef.current) return;
    const models = selectedDevice?.models ?? [];
    if (!models.some((model) => model.id === selectedModel)) {
      setSelectedModel(models[0]?.id ?? '');
    }
  }, [selectedDevice, selectedModel]);

  const settleActive = useCallback(
    async (active: ActiveGeneration, update: AssistantMessageUpdate) => {
      if (activeRef.current !== active || active.terminal) return;
      active.terminal = true;
      active.phase = 'saving';
      if (active.checkpointTimer !== null) {
        clearTimeout(active.checkpointTimer);
        active.checkpointTimer = null;
      }

      setConversation((current) =>
        patchMessage(current, active.messageId, localPatchFromUpdate(update)),
      );
      setActivityVersion((version) => version + 1);

      const result = await updateAssistantMessage(active.conversationId, active.messageId, update);

      if (result.ok) {
        setConversation((current) => patchMessage(current, active.messageId, result.data.message));
      } else {
        setPersistenceWarning(
          `The answer reached the browser, but its final state could not be saved: ${result.error}`,
        );
      }

      if (activeRef.current === active) {
        activeRef.current = null;
        setActivityVersion((version) => version + 1);
      }
      void refreshConversations();
    },
    [refreshConversations],
  );

  const checkpointStreaming = useCallback((active: ActiveGeneration) => {
    if (active.terminal || active.checkpointTimer !== null) return;
    active.checkpointTimer = setTimeout(() => {
      active.checkpointTimer = null;
      if (active.terminal) return;
      const snapshot = {
        content: active.content,
        revision: active.revision,
        status: 'streaming' as const,
      };
      void updateAssistantMessage(active.conversationId, active.messageId, snapshot).then(
        (result) => {
          if (!result.ok) {
            setPersistenceWarning(`Live answer checkpoint could not be saved: ${result.error}`);
          }
        },
      );
    }, 250);
  }, []);

  const onRelayMessage = useCallback(
    (message: RelayInferenceMessage) => {
      const active = activeRef.current;
      if (!active || message.payload.requestId !== active.requestId || active.terminal) return;

      if (message.type === 'inference.chunk') {
        active.content += message.payload.delta;
        active.revision += 1;
        setConversation((current) =>
          patchMessage(current, active.messageId, {
            content: active.content,
            revision: active.revision,
            status: 'streaming',
            updatedAt: new Date().toISOString(),
          }),
        );
        checkpointStreaming(active);
        return;
      }

      active.revision += 1;
      if (message.type === 'inference.done') {
        if (message.payload.finishReason === 'cancelled') {
          void settleActive(active, {
            content: active.content,
            revision: active.revision,
            status: 'cancelled',
          });
        } else {
          void settleActive(active, {
            content: active.content,
            revision: active.revision,
            status: 'complete',
            finishReason: message.payload.finishReason,
          });
        }
        return;
      }

      if (message.payload.code === 'CANCELLED') {
        void settleActive(active, {
          content: active.content,
          revision: active.revision,
          status: 'cancelled',
        });
        return;
      }
      void settleActive(active, {
        content: active.content,
        revision: active.revision,
        status: 'error',
        errorCode: message.payload.code,
        errorMessage: message.payload.message,
      });
    },
    [checkpointStreaming, settleActive],
  );

  const onRelayDisconnect = useCallback(() => {
    const active = activeRef.current;
    if (!active || active.terminal) return;
    active.revision += 1;
    void settleActive(active, {
      content: active.content,
      revision: active.revision,
      status: 'error',
      errorCode: 'INTERNAL',
      errorMessage:
        'The relay connection was lost. This request was not replayed to avoid a duplicate answer.',
    });
  }, [settleActive]);

  const relay = useRelay(brokerUrl, {
    onMessage: onRelayMessage,
    onDisconnect: onRelayDisconnect,
    onProtocolError: setPageError,
  });

  // A route change outside chat closes the relay, which makes the broker cancel
  // the device request. Best-effort persistence prevents a forever-streaming
  // row when React unmounts before the socket's close callback can run.
  useEffect(
    () => () => {
      const active = activeRef.current;
      if (!active || active.terminal) return;
      active.terminal = true;
      if (active.checkpointTimer !== null) clearTimeout(active.checkpointTimer);
      void updateAssistantMessage(active.conversationId, active.messageId, {
        content: active.content,
        revision: active.revision + 1,
        status: 'error',
        errorCode: 'INTERNAL',
        errorMessage: 'Generation was interrupted when the chat page closed.',
      });
    },
    [],
  );

  const startGeneration = async (event: FormEvent) => {
    event.preventDefault();
    const content = draft.trim();
    if (content === '' || content.length > MAX_PROMPT_CHARS || submitting || activeRef.current) {
      return;
    }
    if (!selectedDevice || !selectedModel) {
      setPageError('Choose an online device and one of its installed models.');
      return;
    }
    if (relay.status !== 'connected') {
      setPageError('The relay must be connected before a prompt can be sent.');
      return;
    }

    setSubmitting(true);
    setPageError(null);
    setPersistenceWarning(null);
    const requestId = crypto.randomUUID();
    const result = conversationId
      ? await appendConversationTurn(conversationId, {
          content,
          requestId,
          deviceId: selectedDevice.id,
          model: selectedModel,
        })
      : await createConversation({
          content,
          requestId,
          deviceId: selectedDevice.id,
          model: selectedModel,
        });

    if (!result.ok) {
      setSubmitting(false);
      setPageError(result.error);
      return;
    }

    const detail = result.data.conversation;
    const assistant = detail.messages.find(
      (message) =>
        message.role === 'assistant' &&
        message.requestId === requestId &&
        message.status === 'streaming',
    );
    if (!assistant) {
      setSubmitting(false);
      setPageError('The conversation was saved without a writable response slot.');
      return;
    }

    const active: ActiveGeneration = {
      requestId,
      conversationId: detail.id,
      messageId: assistant.id,
      content: assistant.content,
      revision: assistant.revision,
      phase: 'streaming',
      terminal: false,
      checkpointTimer: null,
    };
    activeRef.current = active;
    setActivityVersion((version) => version + 1);
    setConversation(detail);
    setDraft('');

    if (!conversationId) {
      skipConversationLoadRef.current = detail.id;
      void navigate(toApp(`/chat/${detail.id}`), { replace: true });
    }

    const sent = relay.sendChat({
      requestId,
      deviceId: selectedDevice.id,
      model: selectedModel,
      messages: toInferenceHistory(detail.messages),
    });
    setSubmitting(false);
    void refreshConversations();

    if (!sent) {
      active.revision += 1;
      void settleActive(active, {
        content: active.content,
        revision: active.revision,
        status: 'error',
        errorCode: 'INTERNAL',
        errorMessage: 'The prompt was saved, but the relay connection closed before it was sent.',
      });
    }
  };

  const stopGeneration = () => {
    const active = activeRef.current;
    if (!active || active.terminal || active.phase === 'stopping') return;
    active.phase = 'stopping';
    setActivityVersion((version) => version + 1);
    if (relay.cancel(active.requestId)) return;

    active.revision += 1;
    void settleActive(active, {
      content: active.content,
      revision: active.revision,
      status: 'error',
      errorCode: 'INTERNAL',
      errorMessage: 'The relay disconnected before the stop request could be delivered.',
    });
  };

  const selectConversation = (id: string) => {
    if (activeRef.current) return;
    setPageError(null);
    void navigate(toApp(`/chat/${id}`));
  };

  const newConversation = () => {
    if (activeRef.current) return;
    setPageError(null);
    setDetailError(null);
    void navigate(toApp('/chat'));
    textareaRef.current?.focus();
  };

  const renameSavedConversation = async (id: string, title: string): Promise<boolean> => {
    const result = await renameConversation(id, title);
    if (!result.ok) {
      setSidebarError(result.error);
      return false;
    }
    setConversations(
      (current) => current?.map((item) => (item.id === id ? { ...item, title } : item)) ?? [],
    );
    setConversation((current) => (current?.id === id ? { ...current, title } : current));
    return true;
  };

  const removeConversation = async (item: ConversationSummary) => {
    if (activeRef.current) return;
    if (!confirm(`Delete “${item.title}” and all of its messages?`)) return;
    const result = await deleteConversation(item.id);
    if (!result.ok) {
      setSidebarError(result.error);
      return;
    }
    setConversations((current) => current?.filter(({ id }) => id !== item.id) ?? []);
    if (conversationId === item.id) void navigate(toApp('/chat'), { replace: true });
  };

  const reusePrompt = (assistantSequence: number) => {
    const priorUser = [...(conversation?.messages ?? [])]
      .reverse()
      .find((message) => message.role === 'user' && message.sequence < assistantSequence);
    if (!priorUser) return;
    setDraft(priorUser.content);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(priorUser.content.length, priorUser.content.length);
    });
  };

  const onComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  };

  const active = activeRef.current;
  void activityVersion; // State is the render trigger; the source of truth stays in the ref.
  const canSend =
    draft.trim() !== '' &&
    draft.trim().length <= MAX_PROMPT_CHARS &&
    selectedDevice !== null &&
    selectedModel !== '' &&
    relay.status === 'connected' &&
    !submitting &&
    !active;

  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden border-x border-line lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">
      <ConversationSidebar
        conversations={conversations}
        currentId={conversationId}
        nextCursor={nextCursor}
        disabled={active !== null}
        error={sidebarError}
        onNew={newConversation}
        onSelect={selectConversation}
        onRename={renameSavedConversation}
        onDelete={removeConversation}
        onLoadMore={loadMoreConversations}
      />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-ink">
        <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-line px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{conversation?.title ?? 'New chat'}</p>
            <RelayBadge status={relay.status} />
          </div>

          <label className="flex items-center gap-2 text-xs text-fg-muted">
            <span className="hidden sm:inline">Device</span>
            <select
              aria-label="Device"
              value={selectedDeviceId}
              onChange={(event) => setSelectedDeviceId(event.target.value)}
              disabled={active !== null || onlineDevices.length === 0}
              className="max-w-48 border border-line-strong bg-panel px-2 py-1.5 text-fg outline-none focus:border-gold disabled:opacity-50"
            >
              {onlineDevices.length === 0 && <option value="">No device online</option>}
              {onlineDevices.map((device) => (
                <option key={device.id} value={device.id}>
                  {device.name ?? 'Unnamed device'}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-2 text-xs text-fg-muted">
            <span className="hidden sm:inline">Model</span>
            <select
              aria-label="Model"
              value={selectedModel}
              onChange={(event) => setSelectedModel(event.target.value)}
              disabled={active !== null || !selectedDevice || selectedDevice.models.length === 0}
              className="max-w-52 border border-line-strong bg-panel px-2 py-1.5 text-fg outline-none focus:border-gold disabled:opacity-50"
            >
              {(selectedDevice?.models.length ?? 0) === 0 && (
                <option value="">No model available</option>
              )}
              {selectedDevice?.models.map((model) => (
                <option key={model.id} value={model.id}>
                  {model.name}
                </option>
              ))}
            </select>
          </label>
        </header>

        <ChatNotices
          relayStatus={relay.status}
          deviceError={deviceError}
          pageError={pageError}
          persistenceWarning={persistenceWarning}
          hasDevices={(devices?.length ?? 0) > 0}
          hasOnlineDevices={onlineDevices.length > 0}
          onReconnect={relay.reconnect}
          onDismissError={() => setPageError(null)}
        />

        <div
          role="log"
          aria-label="Conversation transcript"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        >
          {detailLoading ? (
            <p className="px-6 py-10 text-sm text-fg-muted">Loading conversation…</p>
          ) : detailError ? (
            <div className="mx-auto max-w-lg px-6 py-16 text-center">
              <p className="mb-4 text-sm text-gold-light">{detailError}</p>
              <button
                type="button"
                onClick={newConversation}
                className="bg-gold px-4 py-2 text-sm font-medium text-gold-ink"
              >
                Start a new chat
              </button>
            </div>
          ) : (
            <ChatTranscript
              messages={conversation?.messages ?? []}
              activeMessageId={active?.messageId ?? null}
              onReusePrompt={reusePrompt}
            />
          )}
        </div>

        <form
          onSubmit={(event) => void startGeneration(event)}
          className="shrink-0 border-t border-line bg-panel px-4 py-4"
        >
          <div className="mx-auto max-w-3xl border border-line-strong bg-ink focus-within:border-gold">
            <label htmlFor="chat-prompt" className="sr-only">
              Message your local model
            </label>
            <textarea
              ref={textareaRef}
              id="chat-prompt"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onComposerKeyDown}
              rows={3}
              maxLength={MAX_PROMPT_CHARS}
              placeholder={
                onlineDevices.length === 0
                  ? 'Bring a paired device online to start chatting'
                  : 'Message your local model'
              }
              disabled={active !== null}
              className="block max-h-52 min-h-20 w-full resize-y bg-transparent px-4 py-3 text-sm leading-6 outline-none placeholder:text-fg-faint disabled:opacity-60"
            />
            <div className="flex items-center justify-between gap-3 border-t border-line px-3 py-2">
              <p className="text-[11px] text-fg-faint">
                Enter to send · Shift+Enter for a new line
                {draft.length > MAX_PROMPT_CHARS - 1000 && (
                  <span className="ml-2 font-mono">
                    {draft.length.toLocaleString()}/{MAX_PROMPT_CHARS.toLocaleString()}
                  </span>
                )}
              </p>

              {active ? (
                active.phase === 'saving' ? (
                  <button
                    type="button"
                    disabled
                    className="border border-line-strong px-4 py-2 text-xs text-fg-muted opacity-60"
                  >
                    Saving…
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopGeneration}
                    disabled={active.phase === 'stopping'}
                    aria-label="Stop generation"
                    className="border border-gold px-4 py-2 text-xs font-medium text-gold-light disabled:opacity-60"
                  >
                    {active.phase === 'stopping' ? 'Stopping…' : 'Stop'}
                  </button>
                )
              ) : (
                <button
                  type="submit"
                  disabled={!canSend}
                  className="bg-gold px-4 py-2 text-xs font-semibold text-gold-ink disabled:opacity-40"
                >
                  {submitting ? 'Starting…' : 'Send'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </section>
  );
}

function RelayBadge({ status }: { status: RelayStatus }) {
  const connected = status === 'connected';
  const text: Record<RelayStatus, string> = {
    loading: 'Loading relay configuration',
    unavailable: 'Relay not configured',
    connecting: 'Connecting to relay',
    connected: 'Relay connected',
    reconnecting: 'Reconnecting to relay',
    offline: 'Browser offline',
    unauthorized: 'Relay session rejected',
  };
  return (
    <p className="mt-1 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-fg-faint">
      <span className={`size-1.5 ${connected ? 'bg-gold' : 'bg-fg-faint'}`} aria-hidden="true" />
      {text[status]}
    </p>
  );
}

function ChatNotices({
  relayStatus,
  deviceError,
  pageError,
  persistenceWarning,
  hasDevices,
  hasOnlineDevices,
  onReconnect,
  onDismissError,
}: {
  relayStatus: RelayStatus;
  deviceError: string | null;
  pageError: string | null;
  persistenceWarning: string | null;
  hasDevices: boolean;
  hasOnlineDevices: boolean;
  onReconnect: () => void;
  onDismissError: () => void;
}) {
  const toApp = useAppPath();
  const relayProblem =
    relayStatus === 'unavailable'
      ? 'Chat relay is not configured for this deployment.'
      : relayStatus === 'unauthorized'
        ? 'The relay rejected this session. Sign out and sign in again if reconnecting does not help.'
        : relayStatus === 'offline'
          ? 'This browser is offline. Hearth will reconnect when the network returns.'
          : relayStatus === 'reconnecting'
            ? 'The relay connection dropped. Reconnecting automatically; interrupted prompts are never replayed.'
            : null;

  if (
    !pageError &&
    !persistenceWarning &&
    !deviceError &&
    !relayProblem &&
    (hasOnlineDevices || !hasDevices)
  ) {
    return null;
  }

  return (
    <div className="space-y-2 border-b border-line px-4 py-3 text-xs">
      {!hasDevices && (
        <p className="text-fg-muted">
          No device is paired.{' '}
          <Link to={toApp('/pair')} className="text-gold underline underline-offset-2">
            Pair one
          </Link>{' '}
          to chat.
        </p>
      )}
      {hasDevices && !hasOnlineDevices && (
        <p className="text-fg-muted">All paired devices are offline. Start Hearth on a device.</p>
      )}
      {relayProblem && (
        <p className="text-fg-muted">
          {relayProblem}{' '}
          {(relayStatus === 'reconnecting' ||
            relayStatus === 'unauthorized' ||
            relayStatus === 'offline') && (
            <button
              type="button"
              onClick={onReconnect}
              className="text-gold underline underline-offset-2"
            >
              Reconnect now
            </button>
          )}
        </p>
      )}
      {deviceError && <p className="text-gold-light">Device status: {deviceError}</p>}
      {persistenceWarning && <p className="text-gold-light">{persistenceWarning}</p>}
      {pageError && (
        <p className="flex items-start justify-between gap-3 text-gold-light">
          <span>{pageError}</span>
          <button
            type="button"
            onClick={onDismissError}
            aria-label="Dismiss error"
            className="text-fg-muted"
          >
            ×
          </button>
        </p>
      )}
    </div>
  );
}

function toInferenceHistory(messages: PersistedMessage[]): ChatMessage[] {
  return messages
    .filter(
      (message) =>
        message.role !== 'assistant' ||
        (message.status === 'complete' && message.content.trim() !== ''),
    )
    .map(({ role, content }) => ({ role, content }));
}

function patchMessage(
  conversation: ConversationDetail | null,
  messageId: string,
  patch: Partial<PersistedMessage>,
): ConversationDetail | null {
  if (!conversation) return null;
  return {
    ...conversation,
    messages: conversation.messages.map((message) =>
      message.id === messageId ? { ...message, ...patch } : message,
    ),
  };
}

function localPatchFromUpdate(update: AssistantMessageUpdate): Partial<PersistedMessage> {
  const base = {
    content: update.content,
    revision: update.revision,
    status: update.status,
    updatedAt: new Date().toISOString(),
    finishReason: null,
    errorCode: null,
    errorMessage: null,
  } satisfies Partial<PersistedMessage>;

  if (update.status === 'complete') {
    return { ...base, finishReason: update.finishReason };
  }
  if (update.status === 'error') {
    return {
      ...base,
      errorCode: update.errorCode,
      errorMessage: update.errorMessage,
    };
  }
  return base;
}
