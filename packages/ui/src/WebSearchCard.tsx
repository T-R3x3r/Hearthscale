import { useState } from 'react';
import { SearchIcon } from './icons.js';

export interface WebSearchSource {
  /** `en.wikipedia.org` — the row's identity and the favicon's origin. */
  host: string;
  url: string;
  title: string;
}

export interface WebSearchCardProps {
  query: string;
  sources: WebSearchSource[];
  /** The search is still out. Sources arrive with the result, so it shows none. */
  running?: boolean;
  failed?: boolean;
}

/** Beyond this the rest collapse into a `+N`. Six is what the column fits. */
const MAX_SHOWN = 6;

/**
 * A web search, and what it read.
 *
 * Search is the one built-in that reaches the network, and it is the one tool
 * whose *sources* are the interesting part — an answer drawn from three pages
 * is worth more than the same answer with nothing behind it. So it gets its
 * own object rather than a tool chip: the query, then the sites, each a link.
 *
 * It never appears on the agent timeline. Asking a question and getting an
 * answer with citations is what a chat is; dressing it as machine operation
 * would put a rail and a task panel around an ordinary reply.
 * @category Chat
 */
export function WebSearchCard({
  query,
  sources,
  running = false,
  failed = false,
}: WebSearchCardProps) {
  const shown = sources.slice(0, MAX_SHOWN);
  const rest = sources.length - shown.length;

  return (
    <div className="hs-web-search-card mb-4 flex flex-col gap-2">
      <div className="flex items-center gap-2" style={{ color: 'var(--fg2)' }}>
        <SearchIcon size={15} />
        <span className="min-w-0 truncate text-[13.5px]">
          {query ? `Searched the web for “${query}”` : 'Searched the web'}
        </span>
      </div>

      {failed ? (
        <span className="text-[12.5px]" style={{ color: 'var(--fg3)' }}>
          The search did not come back. Nothing here is drawn from the web.
        </span>
      ) : running ? (
        <span className="text-[12.5px]" style={{ color: 'var(--fg3)' }}>
          Reading the results…
        </span>
      ) : sources.length === 0 ? (
        <span className="text-[12.5px]" style={{ color: 'var(--fg3)' }}>
          No sources came back with the results.
        </span>
      ) : (
        // Overlapped, then spread on hover: the stack says "a handful of
        // sources" at a glance and becomes a list of real links when reached
        // for. `pl` on the row offsets the first mark's own negative margin.
        <div className="flex items-center pl-[7px]">
          {shown.map((source) => (
            <Favicon key={source.host} source={source} />
          ))}
          {rest > 0 && (
            <span
              className="ml-1.5 font-mono text-[10.5px]"
              style={{ color: 'var(--fg3)' }}
              title={sources
                .slice(MAX_SHOWN)
                .map((source) => source.host)
                .join('\n')}
            >
              +{rest}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * One source, as a round mark.
 *
 * The icon is fetched from the source's own origin, never from a favicon
 * service: a third-party service would be told every site the user's agent
 * read, which is exactly the disclosure this product exists to avoid. The
 * user's browser asks the site it is already reading about, and nobody else.
 *
 * A site with no reachable `favicon.ico` falls back to a lettered disc, which
 * is why the border and fill are on the link rather than the image: the mark
 * looks the same either way.
 */
function Favicon({ source }: { source: WebSearchSource }) {
  const [broken, setBroken] = useState(false);

  return (
    <a
      href={source.url}
      target="_blank"
      rel="noreferrer noopener"
      title={`${source.title} — ${source.host}`}
      className="-ml-[7px] grid size-[22px] place-items-center overflow-hidden rounded-full border no-underline transition-transform hover:z-10 hover:scale-110"
      style={{
        borderColor: 'var(--line2)',
        background: 'var(--panel2)',
        color: 'var(--fg3)',
      }}
    >
      {broken ? (
        <span className="text-[10px] font-semibold uppercase">{source.host[0]}</span>
      ) : (
        <img
          src={`https://${source.host}/favicon.ico`}
          alt=""
          width={14}
          height={14}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
          style={{ display: 'block' }}
        />
      )}
    </a>
  );
}
