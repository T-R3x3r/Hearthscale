/**
 * How the person reads dates and numbers on this computer: the locale the
 * system's regional settings state, and the time zone the page lives in,
 * which follows the system's. The window reports it to the platform with
 * its computer, and every view gets it in its host context, again whenever
 * the window comes to the front with a change.
 */
import { useEffect, useState } from 'react';
import type { Region } from '@hearthscale/contract';

export async function currentRegion(): Promise<Region> {
  return {
    locale: await window.hearthscale.regionLocale(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}

export function useRegion(): Region | null {
  const [region, setRegion] = useState<Region | null>(null);
  useEffect(() => {
    const read = () =>
      void currentRegion().then(
        (now) =>
          setRegion((held) =>
            held?.locale === now.locale && held.timeZone === now.timeZone ? held : now,
          ),
        () => {},
      );
    read();
    window.addEventListener('focus', read);
    return () => window.removeEventListener('focus', read);
  }, []);
  return region;
}
