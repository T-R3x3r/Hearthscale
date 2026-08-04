import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { ChatMessage, InferencePart } from '@hearthscale/protocol';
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
import { formatMemory, timeAgo } from '../format.ts';
import {
  CheckIcon,
  ChevronDownIcon,
  Composer,
  GoldActionButton,
  Notice,
  StatusDot,
} from '@hearthscale/ui';
import { PageHeader } from '../PageHeader.tsx';
import { RouteLink } from '../RouteLink.tsx';
import { ChatTranscript, type GenerationRun } from './ChatTranscript.tsx';
import type { RelayInferenceMessage, RelayStatus } from './useRelay.ts';

const MAX_PROMPT_CHARS = 32_000;

interface ActiveGeneration {
  requestId: string;
  conversationId: string;
  messageId: string;
  content: string;
  revision: number;
  /** Completion tokens seen so far — one per chunk, which is what both the
   *  engine's SSE stream and `fake-device` emit. */
  tokens: number;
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
  // The transcript's waiting indicator hangs off this: which reply it belongs
  // to, when it started, its token tally, and — once it lands — how long it took.
  const [lastRun, setLastRun] = useState<GenerationRun | null>(null);
  // Per-conversation, off by default; only offered when the selected model can
  // actually drive tools.
  const [agentOn, setAgentOn] = useState(false);
  // Live-only until Phase 2 persists parts: the newest reply's tool activity,
  // upserted by partId as the device re-sends each part's state changes.
  const [lastParts, setLastParts] = useState<{
    messageId: string;
    parts: InferencePart[];
  } | null>(null);
  const activeRef = useRef<ActiveGeneration | null>(null);
  const skipConversationLoadRef = useRef<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const { setGenerationActive, refreshConversations } = data;
  const syncActivity = useCallback(() => {
    setActivityVersion((version) => version + 1);
    setGenerationActive(activeRef.current !== null);
  }, [setGenerationActive]);

  /** Update the indicator only while it still belongs to the reply in hand — a
   *  late frame from a superseded generation must not touch a newer one. */
  const updateRun = useCallback(
    (messageId: string, update: (run: GenerationRun) => GenerationRun) => {
      setLastRun((run) => (run && run.messageId === messageId ? update(run) : run));
    },
    [],
  );

  useEffect(() => {
    if (!conversationId) {
      setConversation(null);
      setDetailLoading(false);
      setDetailError(null);
      setLastRun(null);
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
    // Timings and tool activity are live-session facts, not persisted state —
    // a reopened conversation shows neither. Agent mode is per conversation.
    setLastRun(null);
    setLastParts(null);
    setAgentOn(false);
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

  // 'native' | 'generic' | 'none' from the device's own /props probe; absent on
  // mirrors written before the field existed. Missing means "can't".
  const modelToolSupport =
    selectedDevice?.models.find((model) => model.id === selectedModel)?.toolSupport ?? 'none';
  const agentDisabledReason = !selectedDevice
    ? 'Bring a device online to use agent mode'
    : modelToolSupport === 'none'
      ? 'This model cannot use tools — agent mode is unavailable'
      : null;

  // Support can vanish under an on toggle: a device swap, a model swap. Turn
  // it off rather than sending a mode the device would run without tools.
  useEffect(() => {
    if (agentDisabledReason) setAgentOn(false);
  }, [agentDisabledReason]);

  const settleActive = useCallback(
    async (active: ActiveGeneration, update: AssistantMessageUpdate) => {
      if (activeRef.current !== active || active.terminal) return;
      active.terminal = true;
      active.phase = 'saving';
      // Stop the clock the moment the stream reaches a terminal state, not when
      // the save round-trip finishes — the wait the number describes is the
      // model's, not Postgres'.
      updateRun(active.messageId, (run) =>
        run.durationMs === null ? { ...run, durationMs: Date.now() - run.startedAt } : run,
      );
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
    [refreshConversations, syncActivity, updateRun],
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

      if (message.type === 'inference.part') {
        const part = message.payload;
        setLastParts((current) => {
          const parts = current?.messageId === active.messageId ? current.parts : [];
          const index = parts.findIndex((existing) => existing.partId === part.partId);
          const next =
            index === -1
              ? [...parts, part]
              : parts.map((existing) => (existing.partId === part.partId ? part : existing));
          return { messageId: active.messageId, parts: next };
        });
        return;
      }

      if (message.type === 'inference.chunk') {
        active.content += message.payload.delta;
        active.revision += 1;
        if (message.payload.delta !== '') active.tokens += 1;
        const tokens = active.tokens;
        setConversation((current) =>
          patchMessage(current, active.messageId, {
            content: active.content,
            revision: active.revision,
            status: 'streaming',
            updatedAt: new Date().toISOString(),
          }),
        );
        updateRun(active.messageId, (run) => ({ ...run, tokens }));
        checkpointStreaming(active);
        return;
      }

      active.revision += 1;
      if (message.type === 'inference.done') {
        // The chunk tally has been counting up live; the device's own figure is
        // authoritative, so let it settle the final number. `usage` is optional
        // on the wire — without it the live count simply stands.
        const { usage } = message.payload;
        if (usage) {
          updateRun(active.messageId, (run) => ({ ...run, tokens: usage.completionTokens }));
        }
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
    [checkpointStreaming, settleActive, updateRun],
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
        tokens: 0,
        phase: 'streaming',
        terminal: false,
        checkpointTimer: null,
      };
      activeRef.current = active;
      setLastRun({ messageId: assistant.id, startedAt: Date.now(), durationMs: null, tokens: 0 });
      setLastParts(null);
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
        ...(agentOn && !agentDisabledReason ? { agent: { mode: 'auto' as const } } : {}),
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
      agentDisabledReason,
      agentOn,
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
      <PageHeader title={title}>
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
      </PageHeader>

      {emptyState ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center p-6 max-md:p-4">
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
              agent={{
                on: agentOn,
                onToggle: () => setAgentOn((on) => !on),
                disabledReason: agentDisabledReason,
              }}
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
                    background: 'var(--grad)',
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
                lastRun={lastRun}
                lastParts={lastParts}
                onReusePrompt={reusePrompt}
                onRegenerate={regenerate}
              />
            )}
          </div>

          <div className="shrink-0 px-6 pt-1 pb-5 max-md:px-3 max-md:pb-3">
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
                agent={{
                  on: agentOn,
                  onToggle: () => setAgentOn((on) => !on),
                  disabledReason: agentDisabledReason,
                }}
                textareaRef={textareaRef}
              />
              <p
                className="mt-[9px] mb-0 text-center text-[11.5px] max-md:hidden"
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
        <span className="max-w-[260px] overflow-hidden text-ellipsis max-md:max-w-[32vw]">
          {label}
        </span>
        <ChevronDownIcon size={13} />
      </button>

      {/* On phones the panel is pinned to the viewport, not the trigger: a
          320px menu anchored to either edge of the trigger runs off-screen,
          and which edge depends on the title's length. */}
      {open && (
        <div
          className="z-40 rounded-(--r) border p-2 max-md:fixed max-md:inset-x-3 max-md:top-[65px] md:absolute md:top-[calc(100%+8px)] md:left-0 md:w-[320px]"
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
          <RouteLink to={toApp('/pair')}>Pair one</RouteLink>
        </Notice>
      )}
      {hasDevices && !hasOnlineDevices && (
        <Notice>
          <StatusDot size={7} on={false} />
          All paired devices are offline. Start Hearthscale on a device.
          <RouteLink to={toApp('/devices')}>View devices</RouteLink>
        </Notice>
      )}
      {relayProblem && (
        <Notice>
          <StatusDot size={7} on={false} />
          {relayProblem}
          {(relayStatus === 'reconnecting' ||
            relayStatus === 'unauthorized' ||
            relayStatus === 'offline') && (
            <GoldActionButton onClick={onReconnect}>Reconnect now</GoldActionButton>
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

function lastSeenShort(device: DeviceSummary): string {
  if (!device.lastSeenAt) return 'Offline';
  return `Offline · ${timeAgo(device.lastSeenAt)}`;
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
