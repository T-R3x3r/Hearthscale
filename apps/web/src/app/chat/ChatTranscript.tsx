import { useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { PersistedMessage } from '../api.ts';

interface ChatTranscriptProps {
  messages: PersistedMessage[];
  activeMessageId: string | null;
  onReusePrompt: (assistantSequence: number) => void;
}

export function ChatTranscript({ messages, activeMessageId, onReusePrompt }: ChatTranscriptProps) {
  const endRef = useRef<HTMLDivElement>(null);
  const transcriptVersion = messages
    .map(
      (message) => `${message.id}:${message.revision}:${message.content.length}:${message.status}`,
    )
    .join('|');

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [transcriptVersion]);

  if (messages.length === 0) {
    return (
      <div className="flex min-h-72 flex-1 items-center justify-center px-6 py-16 text-center">
        <div className="max-w-md">
          <p className="mb-2 font-mono text-xs uppercase tracking-[0.16em] text-gold">
            Private relay ready
          </p>
          <h1 className="mb-3 text-2xl font-semibold">What are you working on?</h1>
          <p className="text-sm leading-6 text-fg-muted">
            Messages are relayed to the model running on your selected device. Hearthscale does not
            run inference in the cloud.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-8" aria-live="polite">
      {messages.map((message) => (
        <MessageRow
          key={message.id}
          message={message}
          active={message.id === activeMessageId}
          onReusePrompt={onReusePrompt}
        />
      ))}
      <div ref={endRef} />
    </div>
  );
}

function MessageRow({
  message,
  active,
  onReusePrompt,
}: {
  message: PersistedMessage;
  active: boolean;
  onReusePrompt: (assistantSequence: number) => void;
}) {
  if (message.role === 'user') {
    return (
      <article
        aria-label="User message"
        className="mb-8 ml-auto max-w-[85%] border border-line-strong bg-panel px-4 py-3 sm:max-w-[75%]"
      >
        <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-fg-faint">You</p>
        <div className="whitespace-pre-wrap text-sm leading-6">{message.content}</div>
      </article>
    );
  }

  if (message.role === 'system') {
    return (
      <article
        aria-label="System message"
        className="mb-8 border-l border-gold px-4 text-sm text-fg-muted"
      >
        <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-gold">System</p>
        <div className="whitespace-pre-wrap leading-6">{message.content}</div>
      </article>
    );
  }

  const waiting = message.status === 'streaming' && message.content === '';
  const interrupted = message.status === 'streaming' && !active;

  return (
    <article aria-label="Assistant message" className="mb-10">
      <div className="mb-3 flex items-center gap-2">
        <span className="size-2 bg-gold" aria-hidden="true" />
        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-fg-muted">
          {message.model ?? 'Local model'}
        </p>
        {message.status === 'streaming' && active && (
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-gold">
            Streaming
          </span>
        )}
      </div>

      {waiting && !interrupted ? (
        <div className="flex gap-1 py-2" aria-label="Model is thinking">
          <span className="size-1.5 animate-pulse bg-gold" />
          <span className="size-1.5 animate-pulse bg-gold [animation-delay:150ms]" />
          <span className="size-1.5 animate-pulse bg-gold [animation-delay:300ms]" />
        </div>
      ) : message.content ? (
        <div className="chat-markdown text-sm leading-7">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              a: ({ children, ...props }) => (
                <a {...props} target="_blank" rel="noreferrer">
                  {children}
                </a>
              ),
            }}
          >
            {message.content}
          </ReactMarkdown>
        </div>
      ) : null}

      {message.status === 'cancelled' && (
        <MessageNotice label="Stopped" detail="Generation was stopped before it finished." />
      )}
      {message.status === 'error' && (
        <MessageNotice
          label={humanErrorCode(message.errorCode)}
          detail={message.errorMessage ?? 'The model could not finish this response.'}
          action={() => onReusePrompt(message.sequence)}
        />
      )}
      {interrupted && (
        <MessageNotice
          label="Interrupted"
          detail="This stream did not reach a terminal state. It will not be replayed automatically."
          action={() => onReusePrompt(message.sequence)}
        />
      )}
    </article>
  );
}

function MessageNotice({
  label,
  detail,
  action,
}: {
  label: string;
  detail: string;
  action?: () => void;
}) {
  return (
    <div className="mt-4 border-l border-line-strong pl-3 text-xs text-fg-muted">
      <p>
        <span className="font-mono uppercase tracking-[0.1em] text-gold-light">{label}</span>
        {' — '}
        {detail}
      </p>
      {action && (
        <button
          type="button"
          onClick={action}
          className="mt-2 border border-line-strong px-2 py-1 text-fg transition-colors hover:border-gold"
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
