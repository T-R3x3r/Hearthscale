import type { ReactNode } from 'react';
import { HearthPulse } from './HearthPulse.js';

/**
 * A person's turn in the transcript: a filled bubble, right-aligned, with the
 * bottom-right corner squared off. Assistant replies are the opposite — plain
 * body text on the page background, no bubble at all.
 * @category Chat
 */
export function ChatBubble({ children }: { children: ReactNode }) {
  return (
    <div role="article" aria-label="User message" className="hs-chat-bubble mb-7 flex justify-end">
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
      className="hs-system-message mb-7 border-l-2 pl-4 text-[13.5px] whitespace-pre-wrap"
      style={{ borderColor: 'var(--gold)', color: 'var(--fg2)' }}
    >
      {children}
    </div>
  );
}

/**
 * The waiting state, formerly three gold dots in the transcript.
 *
 * @deprecated Replaced by `<HearthPulse>` — the mark itself is the waiting
 * state now, anchored under the reply it belongs to so it travels with the
 * text. This alias keeps outside callers building for one minor version; use
 * `<HearthPulse size={15} state={…} />` directly and delete it.
 * @category Chat
 */
export function TypingDots() {
  return <HearthPulse size={15} state="thinking" className="hs-typing-dots" />;
}

/** The gold "Streaming" banner shown above a reply that is still arriving. @category Chat */
export function StreamingIndicator() {
  return (
    <div
      className="hs-streaming-indicator hs-gold-text mb-2 flex items-center gap-2 font-mono text-[10px] tracking-[0.12em] uppercase"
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
