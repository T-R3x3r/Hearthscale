/**
 * A site's own favicon for the rows that name an origin. The main process
 * fetches it from the site once and keeps it on disk; this side keeps the
 * last 64 answers, so a list of grants asks once per host.
 */
import { useEffect, useState, type ReactNode } from 'react';

const cache = new Map<string, string | null>();
const inFlight = new Map<string, Promise<string | null>>();

function ask(origin: string): Promise<string | null> {
  let asked = inFlight.get(origin);
  if (!asked) {
    asked = window.hearthscale
      .favicon(origin)
      .catch(() => null)
      .then((icon) => {
        cache.set(origin, icon);
        if (cache.size > 64) cache.delete(cache.keys().next().value!);
        inFlight.delete(origin);
        return icon;
      });
    inFlight.set(origin, asked);
  }
  return asked;
}

/** The site's favicon, with something of ours until it arrives and for the
 *  sites that offer none. */
export function SiteIcon({
  origin,
  size,
  fallback,
}: {
  origin: string;
  size: number;
  fallback: ReactNode;
}) {
  const [icon, setIcon] = useState<string | null>(cache.get(origin) ?? null);
  useEffect(() => {
    if (cache.has(origin)) {
      setIcon(cache.get(origin) ?? null);
      return;
    }
    let live = true;
    void ask(origin).then((answer) => {
      if (live) setIcon(answer);
    });
    return () => {
      live = false;
    };
  }, [origin]);
  // A hairline of light around the mark keeps a black favicon visible on the
  // dark scheme; on the light scheme the glow is white on white.
  return icon ? (
    <img
      src={icon}
      alt=""
      width={size}
      height={size}
      style={{ flex: 'none', borderRadius: 3, filter: 'drop-shadow(0 0 1px var(--glimmer))' }}
    />
  ) : (
    <>{fallback}</>
  );
}
