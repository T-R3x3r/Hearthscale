import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { InferenceAsk } from '@hearthscale/protocol';
import type { PersistedMessage, StoredPart } from '../api.ts';
import {
  AgentParts,
  AskCard,
  CopyIcon,
  EditIcon,
  GoldActionButton,
  HearthPulse,
  Notice,
  RegenerateIcon,
  type AskAnswer,
} from '@hearthscale/ui';
import { CodeBlock } from './CodeBlock.tsx';

/**
 * The most recent generation. `durationMs` is null while it is still running;
 * once set, the indicator stops and keeps the final time on screen until the
 * next run claims it.
 *
 * `tokens` counts completion tokens and rises live — one per streamed chunk,
 * which is exactly what an OpenAI-compatible engine emits — then the device's
 * own `inference.done.usage.completionTokens` replaces it outright at the end.
 * Output tokens rather than prompt+completion on purpose: it is the number that
 * can be known while the answer is still being written, and the one the timer
 * beside it makes sense of.
 *
 * The final swap is a plain jump, deliberately. A model that spends tokens
 * reasoning emits no chunk for them, so they land all at once when `usage`
 * arrives — dressing that up as a count-up would imply a live measurement the
 * wire cannot give. See `docs/mvp/SHORTCUTS.md` §4.4.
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
  pendingAsk: InferenceAsk | null;
  onAnswerAsk: (answer: AskAnswer) => void;
  onReusePrompt: (assistantSequence: number) => void;
  onRegenerate: (assistantSequence: number) => void;
}

export function ChatTranscript({
  messages,
  activeMessageId,
  canAct,
  lastRun,
  lastParts,
  pendingAsk,
  onAnswerAsk,
  onReusePrompt,
  onRegenerate,
}: ChatTranscriptProps) {
  const endRef = useRef<HTMLDivElement>(null);
  const transcriptVersion = messages
    .map(
      (message) => `${message.id}:${message.revision}:${message.content.length}:${message.status}`,
    )
    .join('|');

  // Layout, not passive: `useEffect` fires *after* the browser paints, so every
  // token that wrapped the text to a new line painted one line too low and then
  // snapped up on the following frame — measurably one frame per wrap while
  // pinned to the bottom. Running before paint makes the growth and the scroll
  // correction land in the same frame.
  useLayoutEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [transcriptVersion]);

  return (
    <div className="mx-auto w-full max-w-[760px] px-6 pt-8 pb-2 max-md:px-4 max-md:pt-5">
      {messages.map((message) => (
        <MessageRow
          key={message.id}
          message={message}
          active={message.id === activeMessageId}
          canAct={canAct}
          run={lastRun?.messageId === message.id ? lastRun : null}
          // The live list overlays only the running reply; everything else
          // renders the parts its row was saved with.
          parts={lastParts?.messageId === message.id ? lastParts.parts : (message.parts ?? [])}
          ask={message.id === activeMessageId ? pendingAsk : null}
          onAnswerAsk={onAnswerAsk}
          onReusePrompt={onReusePrompt}
          onRegenerate={onRegenerate}
        />
      ))}
      <div ref={endRef} />
    </div>
  );
}

function MessageRow({
  message,
  active,
  canAct,
  run,
  parts,
  ask,
  onAnswerAsk,
  onReusePrompt,
  onRegenerate,
}: {
  message: PersistedMessage;
  active: boolean;
  canAct: boolean;
  run: GenerationRun | null;
  parts: StoredPart[];
  ask: InferenceAsk | null;
  onAnswerAsk: (answer: AskAnswer) => void;
  onReusePrompt: (assistantSequence: number) => void;
  onRegenerate: (assistantSequence: number) => void;
}) {
  if (message.role === 'user') {
    return (
      <div role="article" aria-label="User message" className="mb-7 flex justify-end">
        <div
          className="max-w-[78%] px-4 py-3 text-[14.5px] leading-[1.65] whitespace-pre-wrap"
          style={{ background: 'var(--bubble)', borderRadius: '12px 12px 4px 12px' }}
        >
          {message.content}
        </div>
      </div>
    );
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

  return (
    <div role="article" aria-label="Assistant message" className="group mb-[30px]">
      {/* "Streaming" is a claim about tokens arriving, so it waits for the
          first one. The gap before that belongs to the RunIndicator below —
          waiting and streaming are different facts and get different marks. */}
      {streaming && active && message.content !== '' && (
        <div
          className="hs-gold-text mb-2 flex items-center gap-2 font-mono text-[10px] tracking-[0.12em] uppercase"
          style={{ backgroundImage: 'linear-gradient(90deg, var(--gold2), var(--gold))' }}
        >
          <span
            className="size-1.5 rounded-full"
            style={{
              background: 'var(--grad)',
              animation: 'hs-pulse 1.4s ease-in-out infinite',
            }}
          />
          Streaming
        </div>
      )}

      {/* Tool activity above the prose: the agent works first, then answers.
          True interleaving needs the message body itself to become a part
          list, which nothing reads at that granularity yet. */}
      <AgentParts parts={parts} />

      {ask && <AskCard ask={ask} onAnswer={onAnswerAsk} />}

      {message.content ? (
        <div className={`chat-markdown ${streaming && active ? 'hs-stream-tail' : ''}`}>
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
          {streaming && active && <span className="hs-caret" aria-hidden="true" />}
        </div>
      ) : null}

      {run && <RunIndicator run={run} />}

      {/* Chrome, not content: it stays out of the way until the pointer is over
          the reply it acts on. `opacity` rather than mounting, so the row keeps
          its space and nothing reflows on hover. Focus-within keeps it reachable
          by keyboard, and a pointer that cannot hover at all gets it always. */}
      {!streaming && (
        <div className="mt-1.5 -ml-1 flex items-center gap-0.5 opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
          <ActionButton
            title="Copy"
            onClick={() => void navigator.clipboard.writeText(message.content)}
          >
            <CopyIcon size={12} />
          </ActionButton>
          <ActionButton
            title="Regenerate"
            disabled={!canAct}
            onClick={() => onRegenerate(message.sequence)}
          >
            <RegenerateIcon size={12} />
          </ActionButton>
          <ActionButton
            title="Edit prompt"
            disabled={!canAct}
            onClick={() => onReusePrompt(message.sequence)}
          >
            <EditIcon size={12} />
          </ActionButton>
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

      {message.status === 'cancelled' && (
        <TranscriptNotice label="Stopped" detail="Generation was stopped before it finished." />
      )}
      {message.status === 'error' && (
        <TranscriptNotice
          label={humanErrorCode(message.errorCode)}
          detail={message.errorMessage ?? 'The model could not finish this response.'}
          {...(canAct ? { action: () => onReusePrompt(message.sequence) } : {})}
        />
      )}
      {interrupted && (
        <TranscriptNotice
          label="Interrupted"
          detail="This stream did not reach a terminal state. It will not be replayed automatically."
          {...(canAct ? { action: () => onReusePrompt(message.sequence) } : {})}
        />
      )}
    </div>
  );
}

/**
 * The mark, thinking, and how long this answer took — anchored to the bottom of
 * the reply it belongs to, so it travels down the page as tokens land instead
 * of sitting still above the composer.
 *
 * It stays on the last generation after it finishes, holding the final time,
 * and only that one: the next run mounts a new indicator further down and this
 * one unmounts with its message's turn.
 */
function RunIndicator({ run }: { run: GenerationRun }) {
  const { durationMs } = run;

  return (
    // `items-baseline` puts the text's baseline on the mark's floor — the bars
    // sit on the bottom edge of their own box, so the two line up exactly.
    // The 16px gap is deliberate: tighter and this reads as a footnote to the
    // last line rather than as the state of the whole reply.
    <div role="status" className="mt-4 flex items-baseline gap-[9px]">
      <HearthPulse size={15} state={durationMs === null ? 'thinking' : 'idle'} />
      {/* Lowercase, unlike <MonoLabel>: this is a measurement, not a caption.
          Nudged up off the baseline — the mark's round caps overshoot its box
          slightly, so a true baseline match sits visually low. */}
      <span
        className="relative top-[-1.5px] font-mono text-[10.5px] tracking-[0.04em]"
        style={{ color: 'var(--fg3)' }}
      >
        {durationMs === null ? (
          <LiveElapsed startedAt={run.startedAt} />
        ) : (
          formatElapsed(durationMs)
        )}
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

/** Ticks while a generation runs. Isolated so the tick re-renders this label
 *  alone and never the transcript around it. */
function LiveElapsed({ startedAt }: { startedAt: number }) {
  const [elapsed, setElapsed] = useState(() => Date.now() - startedAt);

  useEffect(() => {
    const id = setInterval(() => setElapsed(Date.now() - startedAt), 250);
    return () => clearInterval(id);
  }, [startedAt]);

  return <>{formatElapsed(elapsed)}</>;
}

/** Whole seconds, never finer — a jittering decimal reads as instrumentation
 *  rather than as how long the answer took. */
function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(total / 60);
  return minutes > 0 ? `${minutes}m ${total % 60}s` : `${total}s`;
}

/**
 * `847` · `1K` · `1.3K` · `12.4K` · `100K` · `1M` · `1.3M`.
 *
 * One decimal until the unit reaches three digits, then whole steps — so the
 * last digit is always worth reading. Both thresholds are set on the *rounded*
 * value rather than the raw one: 99,950 reads `100K`, not `99.9K`, and the jump
 * to `M` happens where `K` would otherwise round to `1000K`.
 */
function formatTokens(tokens: number): string {
  if (tokens < 1000) return String(tokens);
  const [divisor, unit] = tokens < 999_500 ? [1000, 'K'] : [1_000_000, 'M'];
  const value = tokens / divisor;
  return `${value >= 99.95 ? Math.round(value) : Math.round(value * 10) / 10}${unit}`;
}

function ActionButton({
  title,
  disabled = false,
  onClick,
  children,
}: {
  title: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className="grid size-[22px] cursor-pointer place-items-center rounded-(--r-sm) border-0 bg-transparent hover:bg-(--hover) hover:text-(--fg) disabled:cursor-default disabled:opacity-40"
      style={{ color: 'var(--fg3)' }}
    >
      {children}
    </button>
  );
}

function TranscriptNotice({
  label,
  detail,
  action,
}: {
  label: string;
  detail: string;
  action?: () => void;
}) {
  return (
    <div className="mt-3">
      <Notice>
        <span
          className="font-mono text-[10px] tracking-[0.1em] uppercase"
          style={{ color: 'var(--fg3)' }}
        >
          {label}
        </span>
        {detail}
        {action && <GoldActionButton onClick={action}>Use prompt again</GoldActionButton>}
      </Notice>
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
