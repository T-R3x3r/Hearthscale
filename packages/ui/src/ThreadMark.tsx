import type { ReactNode } from 'react';

/**
 * A thin line across a transcript with a caption in it: where a fork came
 * from, where earlier messages were compacted, or where the model reads
 * word for word again.
 * @category Chat
 */
export function ThreadMark({ children }: { children: ReactNode }) {
  return (
    <span className="hs-thread-mark">
      <span className="hs-thread-mark-line" />
      <span className="hs-thread-mark-text">{children}</span>
      <span className="hs-thread-mark-line" />
    </span>
  );
}
