import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { ChatMessage } from '@hearthscale/protocol';
import { useAppPath } from '../route-paths.tsx';
import {
  appendConversationTurn,
  createConversation,
  getConversation,
  updateAssistantMessage,
  type AssistantMessageUpdate,
  type ConversationDetail,
  type DeviceSummary,
  type PersistedMessage,
} from '../api.ts';
import { useAppData } from '../app-data.tsx';
import { CheckIcon, ChevronDownIcon, StatusDot } from '../icons.tsx';
import { RelayIndicator } from '../PageHeader.tsx';
import { ChatTranscript } from './ChatTranscript.tsx';
import { Composer } from './Composer.tsx';
import type { RelayInferenceMessage, RelayStatus } from './useRelay.ts';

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
  const data = useAppData();
  const [conversation, setConversation] = useState<ConversationDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [selectedModel, setSelectedModel] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [persistenceWarning, setPersistenceWarning] = useState<string | null>(null);
  const [activityVersion, setActivityVersion] = useState(0);
  const activeRef = useRef<ActiveGeneration | null>(null);
  const skipConversationLoadRef = useRef<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const { setGenerationActive, refreshConversations } = data;
  const syncActivity = useCallback(() => {
    setActivityVersion((version) => version + 1);
    setGenerationActive(activeRef.current !== null);
  }, [setGenerationActive]);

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

  const { devices, onlineDevices } = data;
  const selectedDevice = useMemo(
    () => onlineDevices.find((device) => device.id === selectedDeviceId) ?? null,
    [onlineDevices, selectedDeviceId],
  );

  // Presence can change underneath the picker. Keep a still-valid user choice;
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
      syncActivity();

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
        syncActivity();
      }
      void refreshConversations();
    },
    [refreshConversations, syncActivity],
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

  // The socket lives in the shell; this page is its consumer while mounted.
  const { registerRelayHandlers } = data;
  useEffect(
    () =>
      registerRelayHandlers({
        onMessage: onRelayMessage,
        onDisconnect: onRelayDisconnect,
        onProtocolError: setPageError,
      }),
    [registerRelayHandlers, onRelayMessage, onRelayDisconnect],
  );

  // Leaving the chat surface mid-generation persists the interruption so the
  // row does not stay "streaming" forever. The relay socket itself survives
  // route changes now, but with no consumer the stream has nowhere to land.
  useEffect(
    () => () => {
      const active = activeRef.current;
      if (!active || active.terminal) return;
      active.terminal = true;
      activeRef.current = null;
      setGenerationActive(false);
      if (active.checkpointTimer !== null) clearTimeout(active.checkpointTimer);
      void updateAssistantMessage(active.conversationId, active.messageId, {
        content: active.content,
        revision: active.revision + 1,
        status: 'error',
        errorCode: 'INTERNAL',
        errorMessage: 'Generation was interrupted when the chat page closed.',
      });
    },
    [setGenerationActive],
  );

  const send = useCallback(
    async (content: string) => {
      if (content === '' || content.length > MAX_PROMPT_CHARS || submitting || activeRef.current) {
        return;
      }
      if (!selectedDevice || !selectedModel) {
        setPageError('Choose an online device and one of its installed models.');
        return;
      }
      if (data.relayStatus !== 'connected') {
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
      syncActivity();
      setConversation(detail);
      setDraft('');

      if (!conversationId) {
        skipConversationLoadRef.current = detail.id;
        void navigate(toApp(`/chat/${detail.id}`), { replace: true });
      }

      const sent = data.relaySendChat({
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
    },
    [
      conversationId,
      data,
      navigate,
      refreshConversations,
      selectedDevice,
      selectedModel,
      settleActive,
      submitting,
      syncActivity,
      toApp,
    ],
  );

  const stopGeneration = () => {
    const active = activeRef.current;
    if (!active || active.terminal || active.phase === 'stopping') return;
    active.phase = 'stopping';
    syncActivity();
    if (data.relayCancel(active.requestId)) return;

    active.revision += 1;
    void settleActive(active, {
      content: active.content,
      revision: active.revision,
      status: 'error',
      errorCode: 'INTERNAL',
      errorMessage: 'The relay disconnected before the stop request could be delivered.',
    });
  };

  const priorUserContent = (assistantSequence: number): string | null => {
    const priorUser = [...(conversation?.messages ?? [])]
      .reverse()
      .find((message) => message.role === 'user' && message.sequence < assistantSequence);
    return priorUser?.content ?? null;
  };

  const reusePrompt = (assistantSequence: number) => {
    const content = priorUserContent(assistantSequence);
    if (content === null) return;
    setDraft(content);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(content.length, content.length);
    });
  };

  const regenerate = (assistantSequence: number) => {
    const content = priorUserContent(assistantSequence);
    if (content === null) return;
    void send(content.trim());
  };

  const active = activeRef.current;
  void activityVersion; // State is the render trigger; the source of truth stays in the ref.
  const title =
    (conversationId
      ? (data.conversations?.find((item) => item.id === conversationId)?.title ??
        conversation?.title)
      : undefined) ?? 'New chat';
  const canSend =
    draft.trim() !== '' &&
    draft.trim().length <= MAX_PROMPT_CHARS &&
    selectedDevice !== null &&
    selectedModel !== '' &&
    data.relayStatus === 'connected' &&
    !submitting &&
    !active;
  const emptyState = !conversationId && (conversation?.messages.length ?? 0) === 0;

  return (
    <>
      <header
        className="flex shrink-0 items-center gap-3 border-b px-[18px] py-3"
        style={{ borderColor: 'var(--line)' }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <p className="m-0 max-w-[280px] overflow-hidden text-[14.5px] font-semibold text-ellipsis whitespace-nowrap">
            {title}
          </p>
          <ModelPicker
            devices={devices ?? []}
            onlineDevices={onlineDevices}
            selectedDevice={selectedDevice}
            selectedModel={selectedModel}
            open={pickerOpen}
            setOpen={setPickerOpen}
            disabled={active !== null}
            onPick={(deviceId, model) => {
              setSelectedDeviceId(deviceId);
              setSelectedModel(model);
              setPickerOpen(false);
            }}
          />
        </div>
        <RelayIndicator />
      </header>

      {emptyState ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center p-6">
          <h1 className="m-0 mb-[22px] text-center text-[28px] font-semibold tracking-[-0.02em]">
            What are you working on?
          </h1>
          <div className="w-full max-w-[720px]">
            <Notices
              relayStatus={data.relayStatus}
              runtimeError={data.runtimeError}
              deviceError={data.deviceError}
              pageError={pageError}
              persistenceWarning={persistenceWarning}
              hasDevices={(devices?.length ?? 0) > 0}
              hasOnlineDevices={onlineDevices.length > 0}
              onReconnect={data.relayReconnect}
              onDismissError={() => setPageError(null)}
            />
            <Composer
              draft={draft}
              onDraftChange={setDraft}
              onSend={() => void send(draft.trim())}
              onStop={null}
              canSend={canSend}
              stopping={false}
              disabled={false}
              placeholder={
                onlineDevices.length === 0
                  ? 'Bring a paired device online to start chatting'
                  : 'Message your local model'
              }
              autoFocus
              textareaRef={textareaRef}
            />
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div
            role="log"
            aria-label="Conversation transcript"
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
          >
            {detailLoading ? (
              <p className="px-6 py-10 text-sm" style={{ color: 'var(--fg2)' }}>
                Loading conversation…
              </p>
            ) : detailError ? (
              <div className="mx-auto max-w-lg px-6 py-16 text-center">
                <p className="mb-4 text-sm" style={{ color: 'var(--fg2)' }}>
                  {detailError}
                </p>
                <Link
                  to={toApp('/chat')}
                  className="inline-block rounded-(--r-sm) px-4 py-2 text-sm font-semibold no-underline"
                  style={{
                    background: 'linear-gradient(180deg,#ffd074,#ff9d2e)',
                    color: 'var(--goldink)',
                  }}
                >
                  Start a new chat
                </Link>
              </div>
            ) : (
              <ChatTranscript
                messages={conversation?.messages ?? []}
                activeMessageId={active?.messageId ?? null}
                canAct={!active && !submitting}
                onReusePrompt={reusePrompt}
                onRegenerate={regenerate}
              />
            )}
          </div>

          <div className="shrink-0 px-6 pt-1 pb-5">
            <div className="mx-auto max-w-[760px]">
              <Notices
                relayStatus={data.relayStatus}
                runtimeError={data.runtimeError}
                deviceError={data.deviceError}
                pageError={pageError}
                persistenceWarning={persistenceWarning}
                hasDevices={(devices?.length ?? 0) > 0}
                hasOnlineDevices={onlineDevices.length > 0}
                onReconnect={data.relayReconnect}
                onDismissError={() => setPageError(null)}
              />
              <Composer
                draft={draft}
                onDraftChange={setDraft}
                onSend={() => void send(draft.trim())}
                onStop={active && active.phase !== 'saving' ? stopGeneration : null}
                canSend={canSend}
                stopping={active?.phase === 'stopping'}
                disabled={false}
                placeholder="Message your local model"
                textareaRef={textareaRef}
              />
              <p
                className="mt-[9px] mb-0 text-center text-[11.5px]"
                style={{ color: 'var(--fg3)' }}
              >
                Enter to send · Shift+Enter for a new line · runs on your hardware
                {draft.length > MAX_PROMPT_CHARS - 1000 && (
                  <span className="ml-2 font-mono">
                    {draft.length.toLocaleString()}/{MAX_PROMPT_CHARS.toLocaleString()}
                  </span>
                )}
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function ModelPicker({
  devices,
  onlineDevices,
  selectedDevice,
  selectedModel,
  open,
  setOpen,
  disabled,
  onPick,
}: {
  devices: DeviceSummary[];
  onlineDevices: DeviceSummary[];
  selectedDevice: DeviceSummary | null;
  selectedModel: string;
  open: boolean;
  setOpen: (open: boolean) => void;
  disabled: boolean;
  onPick: (deviceId: string, model: string) => void;
}) {
  useEffect(() => {
    if (!open) return;
    const dismiss = () => setOpen(false);
    document.addEventListener('mousedown', dismiss);
    return () => document.removeEventListener('mousedown', dismiss);
  }, [open, setOpen]);

  const stopMouse = (event: MouseEvent) => event.stopPropagation();
  const offlineDevices = devices.filter((device) => !device.online);
  const selectedModelName =
    selectedDevice?.models.find((model) => model.id === selectedModel)?.name ?? null;
  const label = selectedDevice
    ? `${selectedDevice.name ?? 'Unnamed device'}${selectedModelName ? ` · ${selectedModelName}` : ''}`
    : 'No device online';

  return (
    <div className="relative" onMouseDown={stopMouse}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        disabled={disabled}
        aria-label="Choose device and model"
        className="flex cursor-pointer items-center gap-2 rounded-(--r-sm) border px-2.5 py-1.5 text-[12.5px] whitespace-nowrap hover:border-(--line2) hover:text-(--fg) disabled:cursor-default disabled:opacity-60"
        style={{ borderColor: 'var(--line)', background: 'var(--panel)', color: 'var(--fg2)' }}
      >
        <StatusDot size={6} on={selectedDevice !== null} />
        <span className="max-w-[260px] overflow-hidden text-ellipsis">{label}</span>
        <ChevronDownIcon size={13} />
      </button>

      {open && (
        <div
          className="absolute top-[calc(100%+8px)] left-0 z-40 w-[320px] rounded-(--r) border p-2"
          style={{
            borderColor: 'var(--line)',
            background: 'var(--panel)',
            boxShadow: 'var(--shadow)',
          }}
        >
          <p
            className="mx-2 mt-1 mb-2 font-mono text-[10px] tracking-[0.12em] uppercase"
            style={{ color: 'var(--fg3)' }}
          >
            Device · model
          </p>

          {onlineDevices.length === 0 && (
            <p className="m-0 px-2.5 pb-2 text-[13px]" style={{ color: 'var(--fg2)' }}>
              No device is online right now.
            </p>
          )}

          {onlineDevices.map((device) => (
            <div
              key={device.id}
              className="mb-1.5 rounded-(--r-sm) px-2.5 py-2 last:mb-0"
              style={{ background: 'var(--panel2)' }}
            >
              <div className="flex items-center gap-2">
                <StatusDot size={7} />
                <span className="text-[13.5px] font-medium">{device.name ?? 'Unnamed device'}</span>
                {device.hardware && (
                  <span className="ml-auto font-mono text-[10px]" style={{ color: 'var(--fg3)' }}>
                    {device.hardware.chip} · {formatMemory(device.hardware.memoryBytes)}
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex flex-col gap-0.5">
                {device.models.length === 0 && (
                  <p className="m-0 px-2 py-1 text-[12.5px]" style={{ color: 'var(--fg3)' }}>
                    No models installed yet
                  </p>
                )}
                {device.models.map((model) => {
                  const selected = selectedDevice?.id === device.id && selectedModel === model.id;
                  return (
                    <button
                      key={model.id}
                      type="button"
                      onClick={() => onPick(device.id, model.id)}
                      className={`flex cursor-pointer items-center gap-2 rounded border-0 px-2 py-[7px] text-left text-[13px] hover:bg-(--hover) ${
                        selected ? '' : 'pl-[29px]'
                      }`}
                      style={{
                        background: selected ? 'var(--panel)' : 'transparent',
                        color: selected ? 'var(--fg)' : 'var(--fg2)',
                      }}
                    >
                      {selected && <CheckIcon size={13} stroke="var(--gold)" />}
                      {model.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {offlineDevices.map((device) => (
            <div
              key={device.id}
              className="flex items-center gap-2 rounded-(--r-sm) p-2.5 opacity-55"
            >
              <StatusDot size={7} on={false} />
              <span className="text-[13.5px]">{device.name ?? 'Unnamed device'}</span>
              <span className="ml-auto text-[11.5px]" style={{ color: 'var(--fg3)' }}>
                {lastSeenShort(device)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Notices({
  relayStatus,
  runtimeError,
  deviceError,
  pageError,
  persistenceWarning,
  hasDevices,
  hasOnlineDevices,
  onReconnect,
  onDismissError,
}: {
  relayStatus: RelayStatus;
  runtimeError: string | null;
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
      ? (runtimeError ?? 'Chat relay is not configured for this deployment.')
      : relayStatus === 'unauthorized'
        ? 'The relay rejected this session. Sign out and sign in again if reconnecting does not help.'
        : relayStatus === 'offline'
          ? 'This browser is offline. Hearthscale will reconnect when the network returns.'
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
    <div className="mb-3 flex flex-col items-start gap-2">
      {!hasDevices && (
        <Notice>
          <StatusDot size={7} on={false} />
          No device is paired yet.
          <GoldLink to={toApp('/pair')}>Pair one</GoldLink>
        </Notice>
      )}
      {hasDevices && !hasOnlineDevices && (
        <Notice>
          <StatusDot size={7} on={false} />
          All paired devices are offline. Start Hearthscale on a device.
          <GoldLink to={toApp('/devices')}>View devices</GoldLink>
        </Notice>
      )}
      {relayProblem && (
        <Notice>
          <StatusDot size={7} on={false} />
          {relayProblem}
          {(relayStatus === 'reconnecting' ||
            relayStatus === 'unauthorized' ||
            relayStatus === 'offline') && (
            <button
              type="button"
              onClick={onReconnect}
              className="hs-gold-text cursor-pointer border-0 bg-transparent p-0 text-[13px] underline decoration-[#ff9d2e] underline-offset-3"
            >
              Reconnect now
            </button>
          )}
        </Notice>
      )}
      {deviceError && <Notice>Device status: {deviceError}</Notice>}
      {persistenceWarning && <Notice>{persistenceWarning}</Notice>}
      {pageError && (
        <Notice>
          {pageError}
          <button
            type="button"
            onClick={onDismissError}
            aria-label="Dismiss error"
            className="cursor-pointer border-0 bg-transparent p-0 text-[13px]"
            style={{ color: 'var(--fg3)' }}
          >
            ×
          </button>
        </Notice>
      )}
    </div>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-(--r) border px-[13px] py-[9px] text-[13px]"
      style={{ borderColor: 'var(--line)', color: 'var(--fg2)' }}
    >
      {children}
    </div>
  );
}

function GoldLink({ to, children }: { to: string; children: string }) {
  return (
    <Link
      to={to}
      className="hs-gold-text text-[13px] underline decoration-[#ff9d2e] underline-offset-3"
    >
      {children}
    </Link>
  );
}

function formatMemory(bytes: number): string {
  return `${Math.round(bytes / 1_000_000_000)} GB`;
}

function lastSeenShort(device: DeviceSummary): string {
  if (!device.lastSeenAt) return 'Offline';
  const seconds = Math.round((Date.now() - new Date(device.lastSeenAt).getTime()) / 1000);
  if (seconds < 3600) return `Offline · ${Math.max(1, Math.floor(seconds / 60))} min ago`;
  if (seconds < 86_400) return `Offline · ${Math.floor(seconds / 3600)} h ago`;
  return `Offline · ${Math.floor(seconds / 86_400)} d ago`;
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
