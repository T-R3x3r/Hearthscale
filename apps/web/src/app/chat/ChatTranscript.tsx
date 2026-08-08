import { useEffect, useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { InferenceAsk } from '@hearthscale/protocol';
import type { PersistedMessage, StoredPart } from '../api.ts';
import {
  AgentErrorCard,
  ArchiveIcon,
  ChatBubble,
  CopyIcon,
  type Decision,
  DecisionsCard,
  EditIcon,
  GuardIcon,
  HearthPulse,
  IconButton,
  MonoLabel,
  PermissionCard,
  RegenerateIcon,
  TimelineCollapse,
  TimelineCollapseStrip,
  TimelineEntry,
  TimelineStub,
  ToolChip,
  WebSearchCard,
  WorkingStatus,
} from '@hearthscale/ui';
import { CodeBlock } from './CodeBlock.tsx';
import {
  formatElapsed,
  isPlanPart,
  isWebSearchPart,
  planOf,
  toolChipOf,
  webSearchOf,
} from './agent-view.ts';

/**
 * The most recent generation. `durationMs` is null while it is still running;
 * once set, the indicator stops and keeps the final time on screen until the
 * next run claims it.
 *
 * `tokens` counts completion tokens and rises live — one per streamed chunk,
 * which is exactly what an OpenAI-compatible engine emits — then the device's
 * own `inference.done.usage.completionTokens` replaces it outright at the end.
 */
export interface GenerationRun {
  messageId: string;
  startedAt: number;
  durationMs: number | null;
  tokens: number;
}

/** The running reply's live tool activity; finished replies render from rows. */
export interface GenerationParts {
  messageId: string;
  parts: StoredPart[];
}

interface ChatTranscriptProps {
  messages: PersistedMessage[];
  activeMessageId: string | null;
  canAct: boolean;
  lastRun: GenerationRun | null;
  lastParts: GenerationParts | null;
  /** Permission and directory gates only — a clarify docks onto the composer. */
  pendingGate: InferenceAsk | null;
  /** Answers given during this session, in the order they were given. */
  decisions: Decision[];
  onAnswerGate: (allow: boolean) => void;
  onReusePrompt: (assistantSequence: number) => void;
  onRegenerate: (assistantSequence: number) => void;
}

/**
 * The transcript: the user's turn as a bubble, and the agent's as a vertical
 * timeline of everything it did to answer — every tool call, every gate,
 * every decision on record — with the answer itself at the end of the rail.
 *
 * The timeline is the whole argument of the design: never a spinner without a
 * subject, never an action without a visible grant, never a silent failure.
 * A turn that used no tools has no timeline and looks exactly as it always did.
 */
export function ChatTranscript({
  messages,
  activeMessageId,
  canAct,
  lastRun,
  lastParts,
  pendingGate,
  decisions,
  onAnswerGate,
  onReusePrompt,
  onRegenerate,
}: ChatTranscriptProps) {
  return (
    <div className="mx-auto w-full max-w-[720px] px-6 pt-[34px] pb-2 max-md:px-4 max-md:pt-5">
      {messages.map((message) => (
        <MessageTurn
          key={message.id}
          message={message}
          active={message.id === activeMessageId}
          canAct={canAct}
          run={lastRun?.messageId === message.id ? lastRun : null}
          // The live list overlays only the running reply; everything else
          // renders the parts its row was saved with.
          parts={lastParts?.messageId === message.id ? lastParts.parts : (message.parts ?? [])}
          gate={message.id === activeMessageId ? pendingGate : null}
          decisions={message.id === activeMessageId ? decisions : []}
          onAnswerGate={onAnswerGate}
          onReusePrompt={onReusePrompt}
          onRegenerate={onRegenerate}
        />
      ))}
    </div>
  );
}

function MessageTurn({
  message,
  active,
  canAct,
  run,
  parts,
  gate,
  decisions,
  onAnswerGate,
  onReusePrompt,
  onRegenerate,
}: {
  message: PersistedMessage;
  active: boolean;
  canAct: boolean;
  run: GenerationRun | null;
  parts: StoredPart[];
  gate: InferenceAsk | null;
  decisions: Decision[];
  onAnswerGate: (allow: boolean) => void;
  onReusePrompt: (assistantSequence: number) => void;
  onRegenerate: (assistantSequence: number) => void;
}) {
  if (message.role === 'user') {
    return <ChatBubble>{message.content}</ChatBubble>;
  }

  if (message.role === 'system') {
    return (
      <div
        aria-label="System message"
        className="mb-7 border-l-2 pl-4 text-[13.5px] whitespace-pre-wrap"
        style={{ borderColor: 'var(--gold)', color: 'var(--fg2)' }}
      >
        {message.content}
      </div>
    );
  }

  const streaming = message.status === 'streaming';
  const interrupted = streaming && !active;
  const working = streaming && active;
  // Web search is a built-in and is not agent work: a turn that only searched
  // stays a plain chat, with its sources above the answer and no rail at all.
  const searches = parts.filter(isWebSearchPart);
  const toolParts = parts.filter((part) => !isWebSearchPart(part));
  // A turn that reached for nothing has no rail, and its answer is indented by
  // nothing either — that is what makes a plain chat look exactly as it did.
  const onRail = timelineEntries(toolParts).length > 0 || gate !== null || decisions.length > 0;

  return (
    <div role="article" aria-label="Assistant message" className="group mb-[30px]">
      {onRail && (
        <AgentTimeline
          parts={toolParts}
          live={working}
          gate={gate}
          decisions={decisions}
          onAnswerGate={onAnswerGate}
          collapsible={!working}
          continues={message.content !== ''}
        />
      )}

      {/* Sources sit above the answer they informed, at the answer's own
          indent, so the reading order is: what I looked at, then what I said. */}
      {searches.length > 0 && (
        <div className={onRail ? 'pl-[34px]' : ''}>
          {searches.map((part) => {
            const search = webSearchOf(part);
            return (
              <WebSearchCard
                key={search.partId}
                query={search.query}
                sources={search.sources}
                running={search.running}
                failed={search.failed}
              />
            );
          })}
        </div>
      )}

      {message.content !== '' && (
        <div className={`relative mb-6 ${onRail ? 'pl-[34px]' : ''}`}>
          {/* The answer is the last node on the rail. It draws no line of its
              own: whatever sits above it — the last entry, or the collapsed
              stub — already runs its rail past its own bottom edge and down to
              here. A second rail belonging to this element would paint over
              the dot above it, because it comes later in the document. */}
          {onRail && (
            <span
              aria-hidden="true"
              className="absolute top-[13px] left-[8.5px] size-[9px] rounded-full"
              style={{ background: 'var(--gold)' }}
            />
          )}
          <div className={`chat-markdown ${working ? 'hs-stream-tail' : ''}`}>
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                a: ({ children, ...props }) => (
                  <a {...props} target="_blank" rel="noreferrer">
                    {children}
                  </a>
                ),
                pre: CodeBlock,
              }}
            >
              {message.content}
            </ReactMarkdown>
            {working && <span className="hs-caret" aria-hidden="true" />}
          </div>

          {/* Directly under the prose, above the row of buttons — the readout
              belongs to the answer, and the buttons are chrome that acts on it.
              Below them it reads as a footer to the whole turn and floats too
              far from the text it measures. */}
          {run && (!onRail || !working) && <RunIndicator run={run} />}

          {/* Chrome, not content: it stays out of the way until the pointer is
              over the reply it acts on. `opacity` rather than mounting, so the
              row keeps its space and nothing reflows on hover. */}
          {!streaming && (
            <div className="mt-3 -ml-1.5 flex items-center gap-0.5 opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
              <IconButton
                size="sm"
                aria-label="Copy reply"
                title="Copy"
                onClick={() => void navigator.clipboard.writeText(message.content)}
              >
                <CopyIcon size={16} />
              </IconButton>
              <IconButton
                size="sm"
                aria-label="Run again"
                title="Run again"
                disabled={!canAct}
                onClick={() => onRegenerate(message.sequence)}
              >
                <RegenerateIcon size={16} />
              </IconButton>
              <IconButton
                size="sm"
                aria-label="Edit the prompt"
                title="Edit the prompt"
                disabled={!canAct}
                onClick={() => onReusePrompt(message.sequence)}
              >
                <EditIcon size={16} />
              </IconButton>
              {message.model && (
                <span
                  className="ml-1.5 self-center font-mono text-[8.5px] tracking-[0.1em] uppercase"
                  style={{ color: 'var(--fg3)' }}
                >
                  {message.model}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Two indicators, and never both at once. A turn that reached for tools
          gets the working status while it works — a subject, a phase and a
          clock. Every turn, tool-using or not, then gets the small readout
          under its answer: the mark, how long it took, how many tokens. That
          readout is the whole indicator for a plain chat, which is what a plain
          chat has always looked like.

          It lives inside the answer, above the buttons; this is only the case
          where there is no answer yet — a plain chat still waiting on its first
          token, which is exactly when a reader most wants to see a clock. */}
      {working && onRail && <WorkingIndicator parts={toolParts} gate={gate} run={run} />}
      {run && message.content === '' && !onRail && <RunIndicator run={run} />}

      {message.status === 'cancelled' && (
        <TurnFailure
          label="Stopped"
          detail={null}
          remedy={canAct ? () => onReusePrompt(message.sequence) : null}
        >
          Generation was stopped before it finished. Whatever the agent had already done stands —
          nothing was rolled back.
        </TurnFailure>
      )}
      {message.status === 'error' && (
        <TurnFailure
          label={humanErrorCode(message.errorCode)}
          detail={message.errorMessage}
          remedy={canAct ? () => onReusePrompt(message.sequence) : null}
        >
          The turn stopped here. Anything the agent had already done on your device stands; nothing
          after this point ran.
        </TurnFailure>
      )}
      {interrupted && (
        <TurnFailure
          label="Interrupted"
          detail={null}
          remedy={canAct ? () => onReusePrompt(message.sequence) : null}
        >
          This stream never reached a terminal state. It is not replayed automatically, so nothing
          runs twice.
        </TurnFailure>
      )}
    </div>
  );
}

// ---------- The timeline ----------

/**
 * Everything the agent did, on the rail. Collapses to a 26px stub once the
 * turn is finished — the work is the evidence, and evidence is worth keeping,
 * but it should not stand between the reader and the answer once there is one.
 */
function AgentTimeline({
  parts,
  live,
  gate,
  decisions,
  onAnswerGate,
  collapsible,
  continues,
}: {
  parts: StoredPart[];
  live: boolean;
  gate: InferenceAsk | null;
  decisions: Decision[];
  onAnswerGate: (allow: boolean) => void;
  collapsible: boolean;
  /** The answer follows on the same rail, so the last entry keeps its line. */
  continues: boolean;
}) {
  const [open, setOpen] = useState(false);
  const entries = timelineEntries(parts);
  const hasContent = entries.length > 0 || gate !== null || decisions.length > 0;
  if (!hasContent) return null;

  const expanded = !collapsible || open;

  return (
    <>
      {!expanded && <TimelineStub onClick={() => setOpen(true)} />}
      <TimelineCollapse open={expanded}>
        <div>
          <div className="relative">
            {collapsible && expanded && <TimelineCollapseStrip onClick={() => setOpen(false)} />}

            {entries.map((entry, index) => {
              const last =
                index === entries.length - 1 &&
                gate === null &&
                decisions.length === 0 &&
                !live &&
                !continues;
              if (entry.kind === 'plan') {
                return (
                  <TimelineEntry key={entry.key} last={last}>
                    <Say title="Wrote a plan" meta={`${entry.steps} steps`} chip={null} />
                  </TimelineEntry>
                );
              }
              const failed = entry.part.status === 'failed';
              return (
                <TimelineEntry
                  key={entry.key}
                  tone={failed ? 'danger' : entry.part.status === 'running' ? 'active' : 'neutral'}
                  last={last}
                >
                  <Say
                    title={entry.part.title}
                    meta={STATUS_META[entry.part.status]}
                    chip={toolChipOf(entry.part.title)}
                    {...(failed && entry.part.detail ? { failure: entry.part.detail } : {})}
                  />
                </TimelineEntry>
              );
            })}

            {decisions.length > 0 && (
              <TimelineEntry last={gate === null && !live && !continues}>
                <DecisionsCard decisions={decisions} />
              </TimelineEntry>
            )}

            {gate && (
              <TimelineEntry tone="active" last={!live && !continues}>
                <PermissionCard
                  icon={
                    gate.kind === 'directory' ? <ArchiveIcon size={20} /> : <GuardIcon size={20} />
                  }
                  label={
                    gate.kind === 'directory' ? 'Permission · folder access' : 'Permission · action'
                  }
                  detail={gate.detail}
                  acceptLabel={gate.kind === 'directory' ? 'Add folder' : 'Allow'}
                  declineLabel="Not now"
                  onAccept={() => onAnswerGate(true)}
                  onDecline={() => onAnswerGate(false)}
                >
                  {gate.title}
                </PermissionCard>
              </TimelineEntry>
            )}
          </div>
        </div>
      </TimelineCollapse>
    </>
  );
}

type TimelineItem =
  { kind: 'part'; key: string; part: StoredPart } | { kind: 'plan'; key: string; steps: number };

/**
 * The parts, with every `todo` call folded into the single entry the design
 * asks for. The model rewrites the whole plan each time it changes a step, so
 * a call per step would fill the rail with "Updating the plan" and nothing
 * else — the plan's actual content lives in the task panel.
 */
function timelineEntries(parts: StoredPart[]): TimelineItem[] {
  const steps = planOf(parts, false).length;
  const items: TimelineItem[] = [];
  let planPlaced = false;

  for (const part of parts) {
    if (isPlanPart(part)) {
      if (!planPlaced && steps > 0) {
        planPlaced = true;
        items.push({ kind: 'plan', key: part.partId, steps });
      }
      continue;
    }
    items.push({ kind: 'part', key: part.partId, part });
  }
  return items;
}

const STATUS_META: Record<StoredPart['status'], string> = {
  pending: 'Queued',
  running: 'Running',
  completed: 'Done',
  failed: 'Failed',
};

/** Plain agent narration: one line of what it did, and the receipt under it. */
function Say({
  title,
  meta,
  chip,
  failure,
}: {
  title: string;
  meta: string;
  chip: { name: string; verb: string } | null;
  failure?: string;
}) {
  return (
    <div>
      <p className="m-0 text-[15.5px] leading-[1.55]">{title}</p>
      {failure && (
        <pre
          className="mt-2 mb-0 max-h-40 overflow-y-auto font-mono text-[13px] leading-[1.5] whitespace-pre-wrap"
          style={{ color: 'var(--fg2)' }}
        >
          {failure}
        </pre>
      )}
      <div className="mt-[7px] flex flex-wrap items-center gap-2">
        <MonoLabel>{meta}</MonoLabel>
        {chip && <ToolChip name={chip.name} verb={chip.verb} />}
      </div>
    </div>
  );
}

// ---------- The working indicator ----------

/**
 * What is happening, with a subject. The label names the thing being done —
 * the running tool, the answer being written, the question being waited on —
 * because "Thinking" tells a user nothing they could act on.
 */
function WorkingIndicator({
  parts,
  gate,
  run,
}: {
  parts: StoredPart[];
  gate: InferenceAsk | null;
  run: GenerationRun | null;
}) {
  const running = [...parts].reverse().find((part) => part.status === 'running');
  const plan = planOf(parts, true);
  const stepIndex = plan.findIndex((step) => step.state === 'running');

  const label = gate
    ? 'Waiting on your approval'
    : (running?.title ?? (parts.length > 0 ? 'Writing the answer' : 'Reading your message'));

  const phase = gate
    ? 'Blocked · needs one approval'
    : plan.length > 0 && stepIndex >= 0
      ? `Step ${stepIndex + 1} of ${plan.length}`
      : 'Working';

  return (
    <WorkingStatus
      label={label}
      meta={
        <>
          {phase}
          {run && (
            <>
              {' · '}
              <Elapsed startedAt={run.startedAt} />
            </>
          )}
          {run && run.tokens > 0 && ` · ${run.tokens.toLocaleString()} tokens`}
        </>
      }
      thinking={gate === null}
    />
  );
}

/**
 * The mark, thinking, and how long this answer took — anchored under the reply
 * it belongs to, so it travels down the page as tokens land instead of sitting
 * still above the composer.
 *
 * It stays after the run finishes, holding the final time, and only on the
 * last generation: the next run mounts a new one further down and this one
 * unmounts with its message's turn.
 */
function RunIndicator({ run }: { run: GenerationRun }) {
  const { durationMs } = run;

  return (
    // `items-baseline` puts the text's baseline on the mark's floor — the bars
    // sit on the bottom edge of their own box, so the two line up exactly.
    <div role="status" className="mt-4 flex items-baseline gap-[9px]">
      <HearthPulse size={15} state={durationMs === null ? 'thinking' : 'idle'} />
      {/* Lowercase, unlike <MonoLabel>: this is a measurement, not a caption.
          Nudged up off the baseline — the mark's round caps overshoot its box
          slightly, so a true baseline match sits visually low. */}
      <span
        className="relative top-[-1.5px] font-mono text-[10.5px] tracking-[0.04em]"
        style={{ color: 'var(--fg3)' }}
      >
        {durationMs === null ? <Elapsed startedAt={run.startedAt} /> : formatElapsed(durationMs)}
        {run.tokens > 0 ? (
          ` · ${formatTokens(run.tokens)} tokens`
        ) : durationMs === null ? (
          <ThinkingDots />
        ) : null}
      </span>
    </div>
  );
}

/**
 * Shown where the token count will be, while there is nothing to count: the
 * model is prefilling or reasoning, and a reasoning model can do that for
 * minutes with no visible output at all. The timer alone reads as a hang;
 * "thinking…" with loading dots reads as work.
 */
function ThinkingDots() {
  return (
    <span aria-label="thinking">
      {' · thinking'}
      {[0, 1, 2].map((index) => (
        <span
          key={index}
          aria-hidden="true"
          style={{
            opacity: 0,
            animation: `hs-think-dot 1.2s ease-in-out ${index * 0.15}s infinite`,
          }}
        >
          .
        </span>
      ))}
    </span>
  );
}

/**
 * `847` · `1K` · `1.3K` · `12.4K` · `100K` · `1M` · `1.3M`.
 *
 * One decimal until the unit reaches three digits, then whole steps — so the
 * last digit is always worth reading. Both thresholds are set on the *rounded*
 * value rather than the raw one: 99,950 reads `100K`, not `99.9K`.
 */
function formatTokens(tokens: number): string {
  if (tokens < 1000) return String(tokens);
  const [divisor, unit] = tokens < 999_500 ? [1000, 'K'] : [1_000_000, 'M'];
  const value = tokens / divisor;
  return `${value >= 99.95 ? Math.round(value) : Math.round(value * 10) / 10}${unit}`;
}

/** Ticks while a generation runs. Isolated so the tick re-renders this label
 *  alone and never the transcript around it. */
function Elapsed({ startedAt }: { startedAt: number }) {
  const [elapsed, setElapsed] = useState(() => Date.now() - startedAt);

  useEffect(() => {
    const id = setInterval(() => setElapsed(Date.now() - startedAt), 250);
    return () => clearInterval(id);
  }, [startedAt]);

  return <>{formatElapsed(elapsed)}</>;
}

// ---------- Failures ----------

function TurnFailure({
  label,
  detail,
  remedy,
  children,
}: {
  label: string;
  detail: string | null;
  remedy: (() => void) | null;
  children: ReactNode;
}) {
  return (
    <div className="pl-[34px]">
      <AgentErrorCard
        label={label}
        {...(detail ? { detail } : {})}
        {...(remedy ? { remedy: { label: 'Use the prompt again', onClick: remedy } } : {})}
      >
        {children}
      </AgentErrorCard>
    </div>
  );
}

function humanErrorCode(code: PersistedMessage['errorCode']): string {
  switch (code) {
    case 'DEVICE_OFFLINE':
      return 'Device offline';
    case 'MODEL_NOT_LOADED':
      return 'Model unavailable';
    case 'TIMEOUT':
      return 'Timed out';
    case 'CANCELLED':
      return 'Cancelled';
    case 'UNAUTHORIZED':
      return 'Not authorized';
    case 'INTERNAL':
    case null:
      return 'Generation failed';
  }
}
