import { Mark } from '../Logo.js';

/**
 * The site's install control: the client's own store page for the entry,
 * through the `hearthscale:` scheme, and the download for a reader who has
 * no client yet.
 * @category Market
 */
export function MarketOpenInClient({ id }: { id: string }) {
  return (
    <>
      <a className="hs-glassbtn hs-market-open" href={`hearthscale://install?id=${id}`}>
        <Mark width={18} height={14} />
        Open in Hearthscale
      </a>
      <a className="hs-market-get" href="/download">
        Get Hearthscale
      </a>
    </>
  );
}
