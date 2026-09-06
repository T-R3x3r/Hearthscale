import type { ReactNode } from 'react';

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
