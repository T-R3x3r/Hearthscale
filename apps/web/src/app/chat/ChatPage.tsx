import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { ChatMessage, InferenceAsk } from '@hearthscale/protocol';
import { useAppPath } from '../route-paths.tsx';
import {
  appendConversationTurn,
  createConversation,
  getConversation,
  updateAssistantMessage,
  updateConversation,
  type AssistantMessageUpdate,
  type ConversationDetail,
  type DeviceSummary,
  type PersistedMessage,
  type StoredPart,
} from '../api.ts';
import { useAppData } from '../app-data.tsx';
import { useIsDesktop } from '../media.ts';
import { formatMemory, timeAgo } from '../format.ts';
import {
  type AgentPermissionMode,
  ArchiveIcon,
  CheckIcon,
  ChevronDownIcon,
  Composer,
  type Decision,
  EditIcon,
  GoldActionButton,
  Mark,
  IconButton,
  MenuItem,
  MenuSeparator,
  MonoLabel,
  Notice,
  PanelRightIcon,
  PlugIcon,
  QuestionCard,
  SearchIcon,
  Sheet,
  StatusDot,
  ToolsIcon,
} from '@hearthscale/ui';
import { PageHeader } from '../PageHeader.tsx';
import { RouteLink } from '../RouteLink.tsx';
import { ChatTranscript, type GenerationRun } from './ChatTranscript.tsx';
import { TaskPanel, isUserServer, toolRowsOf } from './TaskPanel.tsx';
import { isWebSearchPart, planOf, resultsOf } from './agent-view.ts';
import type { RelayInferenceMessage, RelayStatus } from './useRelay.ts';

/**
 * The empty screen's heading. Deliberately nameless: the product asks for an
 * email and a device, never a name, so "Welcome back, Simon" would either be
 * a guess or a field invented to fill a heading. These say the same warm thing
 * without claiming to know who is reading.
 */
const GREETINGS = [
  'Welcome back',
  'Ready when you are',
  'What are we working on?',
  'Where should we start?',
  'Good to see you',
];

const MAX_PROMPT_CHARS = 32_000;
/** Reclaim the context window deliberately (`docs/mvp/06-agent-harness.md` §7.6). */
const COMPACT_COMMAND = '/compact';

interface ActiveGeneration {
  requestId: string;
  conversationId: string;
  messageId: string;
  content: string;
  revision: number;
  /** Completion tokens seen so far — one per chunk, which is what both the
   *  engine's SSE stream and `fake-device` emit. */
  tokens: number;
  /** The turn's tool activity, upserted by partId; rides every save. */
  parts: StoredPart[];
  phase: 'streaming' | 'stopping' | 'saving';
  terminal: boolean;
  checkpointTimer: ReturnType<typeof setTimeout> | null;
  /**
   * The sequence behind each message we sent, `null` for a synthetic entry
   * like a compaction summary. `inference.compacted` addresses the array it
   * was given, and only this records what those indices meant (§7.6).
   */
  sentSequences: (number | null)[];
}

export function ChatPage() {
  const { conversationId } = useParams<{ conversationId?: string }>();
  const navigate = useNavigate();
  const toApp = useAppPath();
  const data = useAppData();
  const isDesktop = useIsDesktop();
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
  // How far the agent may go before it asks, per conversation. There is no
  // "off": the harness is how the product answers now, and `auto` — read
  // freely, ask before changing anything — is the mode that is safe to hand
  // someone who has not read a settings page.
  const [permissionMode, setPermissionMode] = useState<AgentPermissionMode>('auto');
  // The right-hand task panel. `null` means "follow the work": it appears when
  // the turn in hand starts calling tools and stays away in a plain chat,
  // where it would have nothing to say. Toggling it from the header pins it
  // open or shut until the conversation changes.
  const [panelPreference, setPanelPreference] = useState<boolean | null>(null);
  // Answers given this session, surfaced back as "Decisions on record". They
  // are not persisted — the wire carries the answer to the device, and no row
  // records what was asked (`docs/mvp/06-agent-harness.md` §4.1).
  const [decisions, setDecisions] = useState<Decision[]>([]);
  // Render mirror of the running turn's parts (the source of truth lives on
  // the active ref so saves carry it); finished turns render from the row.
  const [lastParts, setLastParts] = useState<{
    messageId: string;
    parts: StoredPart[];
  } | null>(null);
  // The card currently waiting for the user, if any.
  const [pendingAsk, setPendingAsk] = useState<InferenceAsk | null>(null);
  const activeRef = useRef<ActiveGeneration | null>(null);
  const skipConversationLoadRef = useRef<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  /** Set once the user scrolls away from the bottom; clears when they return. */
  const heldRef = useRef(false);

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
    // Left armed rather than cleared on consume: StrictMode replays effects,
    // and the replay's fetch — status still "streaming" in the database —
    // could land after a stop settled and overwrite "cancelled". Cleared only
    // when the user actually navigates to a different conversation.
    if (skipConversationLoadRef.current === conversationId) {
      setDetailLoading(false);
      return;
    }
    skipConversationLoadRef.current = null;

    let cancelled = false;
    setDetailLoading(true);
    setDetailError(null);
    setConversation(null);
    // Timings are a live-session fact; parts reload from the rows. Agent mode
    // is per conversation.
    setLastRun(null);
    setLastParts(null);
    setPendingAsk(null);
    setDecisions([]);
    setPermissionMode('auto');
    setPanelPreference(null);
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
  // A model that cannot call tools is not a mode the user chose — it is a fact
  // about the model. The control says so and locks, and the request goes
  // without an `agent` block, which is a plain chat and looks identical.
  const agentDisabledReason = !selectedDevice
    ? 'Bring a device online first'
    : modelToolSupport === 'none'
      ? 'This model cannot call tools, so it answers from the conversation alone'
      : null;

  // The user's click on an ask card. The card disappears immediately — the
  // device owns what happens next, and its parts/answer tell the story.
  const answerAsk = useCallback(
    (answer: { allow: boolean; text?: string; remember?: boolean }) => {
      const ask = pendingAsk;
      if (!ask) return;
      setPendingAsk(null);
      if (ask.kind === 'clarify') {
        setDecisions((current) => [
          ...current,
          { question: ask.title, answer: answer.text ?? 'Left to the agent' },
        ]);
      }
      data.relaySendAnswer({
        requestId: ask.requestId,
        askId: ask.askId,
        allow: answer.allow,
        ...(answer.text !== undefined ? { text: answer.text } : {}),
        ...(answer.remember !== undefined ? { remember: answer.remember } : {}),
      });
    },
    [data, pendingAsk],
  );

  const settleActive = useCallback(
    async (active: ActiveGeneration, update: AssistantMessageUpdate) => {
      if (activeRef.current !== active || active.terminal) return;
      active.terminal = true;
      active.phase = 'saving';
      setPendingAsk(null);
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
        parts: active.parts,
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
        const { requestId: _requestId, ...part } = message.payload;
        const index = active.parts.findIndex((existing) => existing.partId === part.partId);
        active.parts =
          index === -1
            ? [...active.parts, part]
            : active.parts.map((existing) => (existing.partId === part.partId ? part : existing));
        // Parts are revisioned state like content: without the bump, a part
        // that lands before the first token checkpoints at revision 0, which
        // the API refuses.
        active.revision += 1;
        setLastParts({ messageId: active.messageId, parts: active.parts });
        checkpointStreaming(active);
        return;
      }

      if (message.type === 'inference.ask') {
        setPendingAsk(message.payload);
        return;
      }

      if (message.type === 'inference.compacted') {
        void persistCompaction(active, message.payload);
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
            parts: active.parts,
          });
        } else {
          void settleActive(active, {
            content: active.content,
            revision: active.revision,
            status: 'complete',
            finishReason: message.payload.finishReason,
            parts: active.parts,
          });
        }
        return;
      }

      if (message.payload.code === 'CANCELLED') {
        void settleActive(active, {
          content: active.content,
          revision: active.revision,
          status: 'cancelled',
          parts: active.parts,
        });
        return;
      }
      void settleActive(active, {
        content: active.content,
        revision: active.revision,
        status: 'error',
        errorCode: message.payload.code,
        errorMessage: message.payload.message,
        parts: active.parts,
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

      // A command rather than a button: compaction is rare, and a user who
      // wants it knows they want it. It rides the ordinary turn — the command
      // is the user message, the device's confirmation the assistant one — so
      // it inherits cancellation, timeouts and persistence unchanged.
      const compactRequested = content.trim() === COMPACT_COMMAND;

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
        parts: [],
        phase: 'streaming',
        terminal: false,
        checkpointTimer: null,
        sentSequences: sentSequences(detail),
      };
      activeRef.current = active;
      setLastRun({ messageId: assistant.id, startedAt: Date.now(), durationMs: null, tokens: 0 });
      setLastParts(null);
      setPendingAsk(null);
      setDecisions([]);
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
        messages: toInferenceHistory(detail),
        // The agent block is what routes the device into the harness, and it
        // now rides every request the model can act on. It is omitted in
        // exactly one case — a model that cannot call tools — because sending
        // a mode to a model with no tools claims a capability it lacks.
        ...(agentDisabledReason && !compactRequested
          ? {}
          : { agent: { mode: permissionMode, ...(compactRequested ? { compact: true } : {}) } }),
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
      permissionMode,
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

  // Picked once per mount, not per render — a heading that reshuffles while
  // you type reads as a glitch rather than as warmth.
  const [greeting] = useState(() => GREETINGS[Math.floor(Math.random() * GREETINGS.length)]);

  /**
   * Stick to the bottom, unless the user has left it. `scrollTop` in a layout
   * effect rather than `scrollIntoView`: the transcript grows a line at a time
   * while tokens land, and `scrollIntoView` runs its own scroll on an element
   * that is still moving — which is a fight the page loses visibly. Reading
   * `held` from a ref rather than state keeps a scroll gesture from
   * re-rendering the transcript it is scrolling.
   */
  const transcriptVersion = (conversation?.messages ?? [])
    .map((message) => `${message.id}:${message.revision}:${message.content.length}`)
    .join('|');
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && !heldRef.current) el.scrollTop = el.scrollHeight;
  }, [transcriptVersion, pendingAsk]);

  const onTranscriptScroll = () => {
    const el = scrollRef.current;
    if (el) heldRef.current = el.scrollHeight - el.clientHeight - el.scrollTop > 40;
  };

  const title =
    (conversationId
      ? (data.conversations?.find((item) => item.id === conversationId)?.title ??
        conversation?.title)
      : undefined) ?? 'New chat';
  const emptyState = !conversationId && (conversation?.messages.length ?? 0) === 0;

  // A clarify question docks onto the composer; a permission or directory ask
  // is a gate on the timeline. One wire message, two places, because one is a
  // decision the user makes and the other is a grant they give.
  const question = pendingAsk?.kind === 'clarify' ? pendingAsk : null;
  const gate = pendingAsk && pendingAsk.kind !== 'clarify' ? pendingAsk : null;
  const questionOptions = (question?.choices ?? '')
    .split('\n')
    .map((choice) => choice.trim())
    .filter(Boolean);

  /**
   * A draft is sendable in two different situations, and the second is easy to
   * miss: while a clarify question is open the turn is still *running*, so
   * every "is anything in flight" guard says no. That left the composer
   * inviting an answer it then refused to send — placeholder reading "Type your
   * own answer", option number n+1 in the corner, and a disabled stop button
   * where send belongs. Answering a question is not starting a turn; it needs a
   * draft and a relay to carry it, and nothing else.
   */
  const answering = question !== null;
  const canSend =
    draft.trim() !== '' &&
    draft.trim().length <= MAX_PROMPT_CHARS &&
    data.relayStatus === 'connected' &&
    (answering || (selectedDevice !== null && selectedModel !== '' && !submitting && !active));

  const submitDraft = () => {
    const text = draft.trim();
    if (text === '') return;
    if (question) {
      answerAsk({ allow: true, text });
      setDraft('');
      return;
    }
    void send(text);
  };

  // The panel annotates the turn in hand and no other. The moment a new one
  // starts it goes empty and fills as that turn works — carrying the previous
  // turn's plan and results across the gap would show a finished task's
  // progress as if it were this one's.
  const lastAssistant = [...(conversation?.messages ?? [])]
    .reverse()
    .find((message) => message.role === 'assistant');
  const panelParts = active
    ? lastParts?.messageId === active.messageId
      ? lastParts.parts
      : []
    : (lastAssistant?.parts ?? []);
  // Web search is a built-in with its own card, not agent work: a turn that
  // only searched leaves the panel shut, exactly as a plain chat does.
  //
  // Auto-opening is a desktop-only courtesy. Narrower than `lg` the panel is a
  // sheet over the conversation, and one that appeared because the agent
  // touched a file would cover the very thing the user is reading.
  const panelWork = panelParts.some((part) => !isWebSearchPart(part));
  const panelOpen = panelPreference ?? (isDesktop && panelWork);
  const toolCount = toolRowsOf(selectedDevice).length;

  const permission = {
    mode: permissionMode,
    onModeChange: setPermissionMode,
    disabledReason: agentDisabledReason,
  };
  const addMenu = (
    <AddContextMenu
      device={selectedDevice}
      onOpenDevices={() => void navigate(toApp('/devices'))}
    />
  );
  const notices = (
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
  );

  return (
    <>
      <PageHeader
        title={title}
        actions={
          emptyState ? null : (
            <IconButton
              size="md"
              aria-label={panelOpen ? 'Hide the task panel' : 'Show the task panel'}
              title={panelOpen ? 'Hide the task panel' : 'Show the task panel'}
              onClick={() => setPanelPreference(!panelOpen)}
              style={panelOpen ? { color: 'var(--fg)' } : undefined}
            >
              <PanelRightIcon size={18} />
            </IconButton>
          )
        }
      >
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
        /* The composer sits just above optical centre — a 1 : 1.6 split, so
           the ideas below it have somewhere to be without the box drifting up
           the screen on a tall display. */
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 pt-1.5 pb-4 max-md:px-4">
          <div className="flex-[1_1_0]" />
          <div className="mx-auto w-full max-w-[720px]">
            <div className="flex items-center justify-center gap-3.5 pb-[30px]">
              {/* The handoff's `size` is mark height; the 27×21 aspect is fixed
                  brand geometry, so the width follows rather than being chosen. */}
              <Mark height={30} width={39} />
              <h1 className="m-0 text-[34px] font-medium tracking-[-0.01em]">{greeting}</h1>
            </div>
            {notices}
            <Composer
              draft={draft}
              onDraftChange={setDraft}
              onSend={submitDraft}
              onStop={null}
              canSend={canSend}
              placeholder={
                onlineDevices.length === 0
                  ? 'Bring a paired device online to start'
                  : 'Ask for any kind of work'
              }
              autoFocus
              permission={permission}
              toolCount={toolCount}
              addMenu={addMenu}
              textareaRef={textareaRef}
            />
            <IdeaList
              onPick={(prompt) => {
                setDraft(prompt);
                textareaRef.current?.focus();
              }}
            />
          </div>
          <div className="flex-[1.6_1_0]" />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1">
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div
              ref={scrollRef}
              onScroll={onTranscriptScroll}
              role="log"
              aria-label="Conversation transcript"
              // A stable gutter, so the column does not jump sideways the
              // first time an answer grows past the fold.
              style={{ scrollbarGutter: 'stable' }}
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
                    style={{ background: 'var(--grad)', color: 'var(--goldink)' }}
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
                  pendingGate={gate}
                  decisions={decisions}
                  onAnswerGate={(allow) => answerAsk({ allow })}
                  onReusePrompt={reusePrompt}
                  onRegenerate={regenerate}
                />
              )}
            </div>

            <div className="shrink-0 px-6 pt-1.5 pb-4 max-md:px-3 max-md:pb-3">
              <div className="mx-auto max-w-[720px]">
                {notices}
                {question && (
                  <QuestionCard
                    question={question.title}
                    options={questionOptions}
                    onPick={(label) => answerAsk({ allow: true, text: label })}
                    onSkip={() => answerAsk({ allow: false })}
                  />
                )}
                <Composer
                  draft={draft}
                  onDraftChange={setDraft}
                  onSend={submitDraft}
                  // Send, not stop, while a question waits: the primary action
                  // is the answer, and declining is what the card's Skip does.
                  onStop={active && active.phase !== 'saving' && !answering ? stopGeneration : null}
                  canSend={canSend}
                  stopping={active?.phase === 'stopping'}
                  placeholder={question ? 'Type your own answer' : 'Message your local model'}
                  permission={permission}
                  toolCount={toolCount}
                  addMenu={addMenu}
                  optionNumber={question ? String(questionOptions.length + 1) : null}
                  joined={question !== null}
                  textareaRef={textareaRef}
                />
                {/* One quiet line, and it is the disclaimer rather than a
                    keyboard hint: the gate already prints `Esc` and `Enter` on
                    its own buttons, and a question numbers its options, so
                    every shortcut is legible where it is used. */}
                <p
                  className="mt-2 mb-0 text-center text-[11px] leading-[1.5]"
                  style={{ color: 'var(--fg3)' }}
                >
                  Hearthscale can make mistakes. Check important work and info.
                  {draft.length > MAX_PROMPT_CHARS - 1000 && (
                    <span className="ml-2 font-mono">
                      {draft.length.toLocaleString()}/{MAX_PROMPT_CHARS.toLocaleString()}
                    </span>
                  )}
                </p>
              </div>
            </div>
          </div>

          {panelOpen && isDesktop && (
            <aside
              aria-label="Task panel"
              className="w-[336px] flex-none overflow-y-auto border-l"
              style={{ borderColor: 'var(--line)', background: 'var(--bg)' }}
            >
              <TaskPanel
                plan={planOf(panelParts, active !== null)}
                results={resultsOf(panelParts)}
                device={selectedDevice}
              />
            </aside>
          )}

          {panelOpen && !isDesktop && (
            <Sheet title="Task panel" onClose={() => setPanelPreference(false)}>
              <TaskPanel
                plan={planOf(panelParts, active !== null)}
                results={resultsOf(panelParts)}
                device={selectedDevice}
              />
            </Sheet>
          )}
        </div>
      )}
    </>
  );
}

/**
 * The `+` menu. Nothing here adds context on the spot, because the browser
 * cannot: a folder is granted by answering a `request_directory` gate in the
 * conversation, and servers and skills are files on the device. What each row
 * does is show the count and open the one page that lists them — Devices, not
 * Settings, which has no agent sections at all.
 *
 * Attachments are deliberately absent rather than present and disabled: the
 * wire has no way to carry a file into a turn, so the row would be a promise.
 */
function AddContextMenu({
  device,
  onOpenDevices,
}: {
  device: DeviceSummary | null;
  onOpenDevices: () => void;
}) {
  const folders = device?.agentFolders?.length ?? 0;
  const servers =
    device?.mcpServers?.filter((server) => server.status === 'ready' && isUserServer(server))
      .length ?? 0;
  const skills = device?.agentSkills?.filter((skill) => skill.loaded).length ?? 0;

  return (
    <>
      <MenuItem
        icon={<ArchiveIcon size={20} />}
        trailing={<MonoLabel>{folders}</MonoLabel>}
        onClick={onOpenDevices}
      >
        Folder access
      </MenuItem>
      <MenuItem
        icon={<PlugIcon size={20} />}
        trailing={<MonoLabel>{servers}</MonoLabel>}
        onClick={onOpenDevices}
      >
        MCP servers
      </MenuItem>
      <MenuSeparator />
      <MenuItem
        icon={<ToolsIcon size={20} />}
        trailing={<MonoLabel>{skills}</MonoLabel>}
        onClick={onOpenDevices}
      >
        Skills
      </MenuItem>
    </>
  );
}

/**
 * Openers for the empty screen. Deliberately phrased as the kind of work the
 * harness can actually take on — files, search, the web, a document — rather
 * than as feature names. Clicking one fills the draft; it never sends.
 */
const IDEAS: { label: string; prompt: string; tools: string; icon: ReactNode }[] = [
  {
    label: 'Sort out my Downloads folder',
    prompt: 'Have a look at my Downloads folder and sort it out. Do not delete anything.',
    tools: 'files · read + write',
    icon: <ArchiveIcon size={18} />,
  },
  {
    label: 'Find every mention of something in a folder',
    prompt: 'Search a folder on this machine for every mention of ',
    tools: 'files · search',
    icon: <SearchIcon size={18} />,
  },
  {
    label: 'Look something up and summarise it',
    prompt: 'Search the web for ',
    tools: 'web · search',
    icon: <PlugIcon size={18} />,
  },
  {
    label: 'Read a document and pull out what matters',
    prompt: 'Read this document and pull out the points that matter: ',
    tools: 'files · read',
    icon: <EditIcon size={18} />,
  },
];

function IdeaList({ onPick }: { onPick: (prompt: string) => void }) {
  return (
    <div className="px-1 pt-[34px]">
      <MonoLabel>Ideas for you</MonoLabel>
      <div className="mt-3 flex flex-col gap-0.5">
        {IDEAS.map((idea) => (
          <button
            key={idea.label}
            type="button"
            onClick={() => onPick(idea.prompt)}
            className="flex cursor-pointer items-center gap-3.5 rounded-(--r) border-0 bg-transparent px-2.5 py-[11px] text-left hover:bg-(--hover)"
          >
            <span
              className="grid size-8 flex-none place-items-center rounded-(--r-sm) border"
              style={{
                borderColor: 'var(--line)',
                background: 'var(--panel)',
                color: 'var(--fg2)',
              }}
            >
              {idea.icon}
            </span>
            <span className="flex-1 text-[14.5px] font-semibold">{idea.label}</span>
            <span className="font-mono text-[10.5px]" style={{ color: 'var(--fg3)' }}>
              {idea.tools}
            </span>
          </button>
        ))}
      </div>
    </div>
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
    <div className="mb-3 flex flex-col items-center gap-2">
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

/**
 * The sequence behind each entry of {@link toInferenceHistory}, in the same
 * order. `null` marks a synthetic entry — today only a compaction summary,
 * which no row produced. Kept in lockstep with `toInferenceHistory` by
 * construction: both walk the same filters.
 */
function sentSequences(conversation: ConversationDetail): (number | null)[] {
  const { watermark, summary } = compactionOf(conversation);
  const compacted = summary !== null;

  const rows = conversation.messages
    .filter((message) => !compacted || message.sequence > watermark)
    .filter(
      (message) =>
        message.role !== 'assistant' ||
        (message.status === 'complete' && message.content.trim() !== ''),
    )
    .map((message): number | null => message.sequence);

  return compacted ? [null, ...rows] : rows;
}

/**
 * Record a summary the device produced, so the messages it covers stop being
 * sent. The device cannot write this itself — the conversation routes take the
 * browser's session cookie, and a device holds a device token (§7.1).
 */
async function persistCompaction(
  active: ActiveGeneration,
  payload: { summary: string; fromIndex: number; throughIndex: number },
): Promise<void> {
  // `throughIndex` is exclusive, so the last folded entry is the one before
  // it. A synthetic entry carries no sequence; walk back to the last real one.
  let watermark: number | null = null;
  for (
    let index = Math.min(payload.throughIndex, active.sentSequences.length) - 1;
    index >= 0;
    index--
  ) {
    const sequence = active.sentSequences[index];
    if (sequence !== null && sequence !== undefined) {
      watermark = sequence;
      break;
    }
  }
  if (watermark === null) return;

  await updateConversation(active.conversationId, {
    compactedThroughSequence: watermark,
    compactionSummary: payload.summary,
  });
}

/**
 * What the model is asked to read, which is not the same as what the user
 * sees (§7.6). Messages a compaction already folded are replaced by its
 * summary; they stay in the transcript, and this is the only place the
 * difference exists.
 */
function toInferenceHistory(conversation: ConversationDetail): ChatMessage[] {
  const { watermark, summary } = compactionOf(conversation);
  const compacted = summary !== null;

  const history = conversation.messages
    .filter((message) => !compacted || message.sequence > watermark)
    .filter(
      (message) =>
        message.role !== 'assistant' ||
        (message.status === 'complete' && message.content.trim() !== ''),
    )
    .map(({ role, content }): ChatMessage => ({ role, content }));

  // The summary leads, so the device finds it where it expects the earlier
  // one — which is what makes the next compaction an update rather than a
  // summary of summaries.
  return summary !== null ? [{ role: 'system', content: summary }, ...history] : history;
}

/**
 * The compaction state, normalised.
 *
 * ⚠️ **Both fields must be checked for `undefined`, not just `null`.** An API
 * response predating these columns — or any response whose selection omits
 * them — delivers `undefined`, and `undefined !== null` is true. Reading that
 * as "this conversation is compacted" produced a history of one system message
 * with `content: undefined`, which failed wire validation on every send and
 * surfaced as "the relay connection closed", a connection error for what was
 * never a connection problem. Both fields must be present together: a
 * watermark without a summary would silently drop messages.
 */
function compactionOf(conversation: ConversationDetail): {
  watermark: number;
  summary: string | null;
} {
  const watermark = conversation.compactedThroughSequence;
  const summary = conversation.compactionSummary;
  if (typeof watermark !== 'number' || typeof summary !== 'string' || summary === '') {
    return { watermark: -1, summary: null };
  }
  return { watermark, summary };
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
    ...(update.parts !== undefined ? { parts: update.parts } : {}),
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
