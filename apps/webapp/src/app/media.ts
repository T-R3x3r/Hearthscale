import { useEffect, useState } from 'react';

/** Live media-query state; re-renders when the query flips. */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);

  useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = (event: MediaQueryListEvent) => setMatches(event.matches);
    media.addEventListener('change', onChange);
    setMatches(media.matches);
    return () => media.removeEventListener('change', onChange);
  }, [query]);

  return matches;
}

/** Phone layout: the sidebar becomes an overlay drawer, settings a bottom
 * sheet. Matches Tailwind's `max-md`. */
export const MOBILE_QUERY = '(max-width: 767px)';

export function useIsMobile(): boolean {
  return useMediaQuery(MOBILE_QUERY);
}

/** Wide enough to dock a 336px panel beside a readable transcript. Matches
 *  Tailwind's `lg`; narrower than this the chat's task panel is a sheet. */
export const DESKTOP_QUERY = '(min-width: 1024px)';

export function useIsDesktop(): boolean {
  return useMediaQuery(DESKTOP_QUERY);
}
