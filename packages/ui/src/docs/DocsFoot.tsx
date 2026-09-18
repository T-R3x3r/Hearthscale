import { useEffect, useState } from 'react';
import { DocsIcon } from './icons.js';

/** When a documentation page was last committed, in the reader's own
 *  locale — set after mount, so a page built ahead of time and the browser
 *  never disagree. @category Docs */
export function DocsUpdated({ date }: { date: string }) {
  const [text, setText] = useState('');
  useEffect(() => {
    setText(new Date(date).toLocaleDateString(undefined, { dateStyle: 'long' }));
  }, [date]);
  return <p className="hs-docs-updated">Last updated on {text}</p>;
}

export interface DocsNeighbour {
  path: string;
  title: string;
  description: string;
}

/** The pages either side of a documentation page, as cards: two across
 *  when both exist, one across the width when one does. A click hands the
 *  page's address to the host. @category Docs */
export function DocsPager({
  previous,
  next,
  onNavigate,
}: {
  previous?: DocsNeighbour;
  next?: DocsNeighbour;
  onNavigate: (path: string) => void;
}) {
  const card = (page: DocsNeighbour, side: 'previous' | 'next') => (
    <a
      href={page.path}
      className="hs-docs-pager-card"
      data-side={side}
      onClick={(event) => {
        event.preventDefault();
        onNavigate(page.path);
      }}
    >
      <span className="hs-docs-pager-name">
        <DocsIcon name={side === 'previous' ? 'arrow-left-line' : 'arrow-right-line'} size={15} />
        {page.title}
      </span>
      <span className="hs-docs-pager-description">{page.description}</span>
    </a>
  );
  return (
    <div className="hs-docs-pager" data-both={Boolean(previous && next)}>
      {previous && card(previous, 'previous')}
      {next && card(next, 'next')}
    </div>
  );
}
