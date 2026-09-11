import type { ReactNode } from 'react';

/**
 * A thin line across a transcript with a caption in it: where a fork came
 * from, or where a fold's kept tail starts. Inline-style on the shell token
 * set; renders inside `.hs-shell`.
 * @category Chat
 */
export function ThreadMark({ children }: { children: ReactNode }) {
  const line = <span style={{ flex: 1, height: 1, background: 'var(--line)' }} />;
  return (
    <span
      className="hs-chat-date"
      style={{ display: 'flex', alignItems: 'center', gap: 10, alignSelf: 'stretch' }}
    >
      {line}
      <span>{children}</span>
      {line}
    </span>
  );
}
