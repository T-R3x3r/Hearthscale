import type { ReactNode } from 'react';

/**
 * A caption: the small label above a group, beside a value or under a
 * mark. It is set in the interface font, in sentence case; monospace is for
 * code only.
 * @category Typography
 */
export function Label({ children }: { children: ReactNode }) {
  return <span className="hs-label">{children}</span>;
}

/**
 * Machine text inside a sentence or a row: a key, an id, a hash, a path,
 * in the interface font with even digits.
 * @category Typography
 */
export function Mono({ children }: { children: ReactNode }) {
  return <span className="hs-mono">{children}</span>;
}

export interface PageTitleProps {
  children: ReactNode;
  /** The single explanatory line under the heading. Keep it to one sentence. */
  lead?: ReactNode;
  /** Centred and larger: a page that opens with one question. */
  hero?: boolean;
}

/**
 * A page's opening heading, with its optional lead paragraph. Every routed
 * screen opens with exactly one.
 * @category Typography
 */
export function PageTitle({ children, lead, hero = false }: PageTitleProps) {
  return (
    <>
      <h1 className="hs-page-title" data-hero={hero ? 'true' : undefined}>
        {children}
      </h1>
      {lead && <p className="hs-page-lead">{lead}</p>}
    </>
  );
}
