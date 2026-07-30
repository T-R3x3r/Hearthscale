import { useEffect, useRef, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { PersistedMessage } from '../api.ts';
import { CopyIcon, EditIcon, RegenerateIcon } from '../icons.tsx';
import { CodeBlock } from './CodeBlock.tsx';

interface ChatTranscriptProps {
  messages: PersistedMessage[];
  activeMessageId: string | null;
  canAct: boolean;
  onReusePrompt: (assistantSequence: number) => void;
  onRegenerate: (assistantSequence: number) => void;
}

export function ChatTranscript({
  messages,
  activeMessageId,
  canAct,
  onReusePrompt,
  onRegenerate,
}: ChatTranscriptProps) {
  const endRef = useRef<HTMLDivElement>(null);
  const transcriptVersion = messages
    .map(
      (message) => `${message.id}:${message.revision}:${message.content.length}:${message.status}`,
    )
    .join('|');

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [transcriptVersion]);

  return (
    <div className="mx-auto w-full max-w-[760px] px-6 pt-8 pb-2">
      {messages.map((message) => (
        <MessageRow
          key={message.id}
          message={message}
          active={message.id === activeMessageId}
          canAct={canAct}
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
  onReusePrompt,
  onRegenerate,
}: {
  message: PersistedMessage;
  active: boolean;
  canAct: boolean;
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
  const waiting = streaming && active && message.content === '';
  const interrupted = streaming && !active;

  return (
    <div role="article" aria-label="Assistant message" className="mb-[30px]">
      {streaming && active && (
        <div
          className="hs-gold-text mb-2 flex items-center gap-2 font-mono text-[10px] tracking-[0.12em] uppercase"
          style={{ backgroundImage: 'linear-gradient(90deg,#ffd074,#ff9d2e)' }}
        >
          <span
            className="size-1.5 rounded-full"
            style={{
              background: 'linear-gradient(180deg,#ffd074,#ff9d2e)',
              animation: 'hs-pulse 1.4s ease-in-out infinite',
            }}
          />
          Streaming
        </div>
      )}

      {waiting ? (
        <div className="flex gap-1 py-2" aria-label="Model is thinking">
          {[0, 150, 300].map((delay) => (
            <span
              key={delay}
              className="size-1.5 rounded-full"
              style={{
                background: 'linear-gradient(180deg,#ffd074,#ff9d2e)',
                animation: `hs-pulse 1.4s ease-in-out ${delay}ms infinite`,
              }}
            />
          ))}
        </div>
      ) : message.content ? (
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

      {!streaming && (
        <div className="mt-3 -ml-1.5 flex items-center gap-0.5">
          <ActionButton
            title="Copy"
            onClick={() => void navigator.clipboard.writeText(message.content)}
          >
            <CopyIcon size={15} />
          </ActionButton>
          <ActionButton
            title="Regenerate"
            disabled={!canAct}
            onClick={() => onRegenerate(message.sequence)}
          >
            <RegenerateIcon size={15} />
          </ActionButton>
          <ActionButton
            title="Edit prompt"
            disabled={!canAct}
            onClick={() => onReusePrompt(message.sequence)}
          >
            <EditIcon size={15} />
          </ActionButton>
          {message.model && (
            <span
              className="ml-2 self-center font-mono text-[10px] tracking-[0.1em] uppercase"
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
      className="grid size-[30px] cursor-pointer place-items-center rounded-(--r-sm) border-0 bg-transparent hover:bg-(--hover) hover:text-(--fg) disabled:cursor-default disabled:opacity-40"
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
    <div
      className="mt-3 inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-(--r) border px-[13px] py-[9px] text-[13px]"
      style={{ borderColor: 'var(--line)', color: 'var(--fg2)' }}
    >
      <span
        className="font-mono text-[10px] tracking-[0.1em] uppercase"
        style={{ color: 'var(--fg3)' }}
      >
        {label}
      </span>
      {detail}
      {action && (
        <button
          type="button"
          onClick={action}
          className="hs-gold-text cursor-pointer border-0 bg-transparent p-0 text-[13px] underline decoration-[#ff9d2e] underline-offset-3"
        >
          Use prompt again
        </button>
      )}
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
