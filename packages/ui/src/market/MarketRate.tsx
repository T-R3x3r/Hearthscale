import { useEffect, useState } from 'react';
import type { MarketRating } from '@hearthscale/contract';
import { useFloatingTips } from '../ShellMenu.js';
import { RateGlyph, RatedGlyph } from '../shell-icons.js';

/** What the api answers of the reader's own rating. */
type Own =
  | { kind: 'reading' }
  | { kind: 'unread' }
  | { kind: 'signed-out' }
  | { kind: 'publisher' }
  | { kind: 'rated'; stars: number | null };

const STARS = [1, 2, 3, 4, 5] as const;

/**
 * The site's rating control: five stars the signed-in reader sets, and
 * presses again to take back. A reader who is not signed in is sent to
 * sign in and brought back to `returnTo`; the publisher of the entry rates
 * none of their own. The stars take no press while the reader's rating is
 * read. `onRated` is told the entry's rating after each change.
 * @category Market
 */
export function MarketRate({
  id,
  returnTo,
  onRated,
}: {
  id: string;
  returnTo: string;
  onRated: (rating: MarketRating | null) => void;
}) {
  const [own, setOwn] = useState<Own>({ kind: 'reading' });
  const [failed, setFailed] = useState(false);
  const tips = useFloatingTips();
  const address = `/api/market/${encodeURIComponent(id)}/rating`;
  useEffect(() => {
    void fetch(address, { headers: { accept: 'application/json' } })
      .then(async (r) => {
        if (!r.ok) return setOwn({ kind: 'unread' });
        const body = (await r.json()) as
          { signedIn: false } | { signedIn: true; stars: number | null; publisher: boolean };
        if (!body.signedIn) return setOwn({ kind: 'signed-out' });
        setOwn(body.publisher ? { kind: 'publisher' } : { kind: 'rated', stars: body.stars });
      })
      .catch(() => setOwn({ kind: 'unread' }));
  }, [address]);

  const rate = async (stars: number | null) => {
    const r = await fetch(address, {
      method: stars === null ? 'DELETE' : 'PUT',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      ...(stars !== null && { body: JSON.stringify({ stars }) }),
    }).catch(() => null);
    if (!r?.ok) return setFailed(true);
    const body = (await r.json()) as { rating: MarketRating | null };
    setFailed(false);
    setOwn({ kind: 'rated', stars });
    onRated(body.rating);
  };

  if (own.kind === 'unread') {
    return <span className="hs-market-rate-failed">Ratings are not available right now</span>;
  }
  if (own.kind === 'signed-out') {
    return (
      <a
        className="hs-glassbtn hs-market-rate-in"
        href={`/account?returnTo=${encodeURIComponent(returnTo)}`}
      >
        Sign in to rate
      </a>
    );
  }
  const given = own.kind === 'rated' ? own.stars : null;
  const publisher = own.kind === 'publisher';
  const { hover, tip } = tips('rate', publisher ? 'You publish this entry.' : undefined);
  return (
    <div
      className="hs-market-rate"
      role="group"
      aria-label="Your rating"
      aria-busy={own.kind === 'reading'}
      {...hover}
    >
      {STARS.map((n) => (
        <button
          key={n}
          type="button"
          className="hs-market-rate-star"
          aria-label={`${n} of 5`}
          aria-pressed={given === n}
          data-lit={given !== null && n <= given ? 'true' : undefined}
          disabled={own.kind !== 'rated'}
          onClick={() => void rate(given === n ? null : n)}
        >
          {given !== null && n <= given ? <RatedGlyph size={22} /> : <RateGlyph size={22} />}
        </button>
      ))}
      {failed && <span className="hs-market-rate-failed">Not saved</span>}
      {tip}
    </div>
  );
}
