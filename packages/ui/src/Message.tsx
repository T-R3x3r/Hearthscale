import type { ReactNode } from 'react';

/**
 * A person's turn in the transcript: a filled bubble, right-aligned, with the
 * bottom-right corner squared off. Assistant replies are the opposite — plain
 * body text on the page background, no bubble at all.
 * @category Chat
 */
export function ChatBubble({ children }: { children: ReactNode }) {
  return (
    <div role="article" aria-label="User message" className="mb-7 flex justify-end">
      <div
        className="max-w-[78%] px-4 py-3 text-[14.5px] leading-[1.65] whitespace-pre-wrap"
        style={{ background: 'var(--bubble)', borderRadius: '12px 12px 4px 12px' }}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * A system turn: no bubble, a gold rule down the left edge.
 * @category Chat
 */
export function SystemMessage({ children }: { children: ReactNode }) {
  return (
    <div
      aria-label="System message"
      className="mb-7 border-l-2 pl-4 text-[13.5px] whitespace-pre-wrap"
      style={{ borderColor: 'var(--gold)', color: 'var(--fg2)' }}
    >
      {children}
    </div>
  );
}

/** Three gold dots — the model has the prompt but no tokens have arrived. @category Chat */
export function TypingDots() {
  return (
    <div className="flex gap-1 py-2" aria-label="Model is thinking">
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          className="size-1.5 rounded-full"
          style={{
            background: 'var(--grad)',
            animation: `hs-pulse 1.4s ease-in-out ${delay}ms infinite`,
          }}
        />
      ))}
    </div>
  );
}

/** The gold "Streaming" banner shown above a reply that is still arriving. @category Chat */
export function StreamingIndicator() {
  return (
    <div
      className="hs-gold-text mb-2 flex items-center gap-2 font-mono text-[10px] tracking-[0.12em] uppercase"
      style={{ backgroundImage: 'linear-gradient(90deg, var(--gold2), var(--gold))' }}
    >
      <span
        className="size-1.5 rounded-full"
        style={{ background: 'var(--grad)', animation: 'hs-pulse 1.4s ease-in-out infinite' }}
      />
      Streaming
    </div>
  );
}
