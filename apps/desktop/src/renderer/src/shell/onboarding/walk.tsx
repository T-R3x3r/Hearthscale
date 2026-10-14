/**
 * The walkthrough on screen: the client's own first run, then the
 * introduction of an enabled app.
 */
import { useEffect, useRef, useState } from 'react';
import type { AppRecord } from '@hearthscale/contract';
import { useShell } from '../context.ts';
import { AppOnboarding, ClientOnboarding } from './Onboarding.tsx';

export function useWalk(apps: AppRecord[]) {
  /** The walkthrough on screen, and nothing else while one is: the
   *  client's own first run until this install has finished it, then an
   *  app's introduction. */
  const [walk, setWalk] = useState<{ app: string | null } | null>(() =>
    window.hearthscale.onboardingSeen().client === true ? null : { app: null },
  );
  /** An app whose introduction was closed before its end: it is offered
   *  again at the next start, not again in this one. */
  const introDismissed = useRef(new Set<string>());
  // An enabled app's introduction, from the catalogue as it stands, and a
  // version the manifest raises shows the new one. The client's own first
  // run comes first, and one walkthrough is on screen at a time.
  useEffect(() => {
    if (walk) return;
    const seen = window.hearthscale.onboardingSeen();
    if (seen.client !== true) return;
    const app = apps.find(
      (a) =>
        a.state === 'enabled' &&
        a.manifest.onboarding !== undefined &&
        !introDismissed.current.has(a.id) &&
        Number(seen[a.id] ?? -1) < a.manifest.onboarding.version,
    );
    if (app) setWalk({ app: app.id });
  }, [apps, walk]);
  const closeWalk = () => {
    if (walk?.app) introDismissed.current.add(walk.app);
    setWalk(null);
  };
  const walkApp = walk?.app ? (apps.find((a) => a.id === walk.app) ?? null) : null;
  return { walk, setWalk, closeWalk, walkApp };
}

export type WalkState = ReturnType<typeof useWalk>;

export function Walk() {
  const { walk, walkApp, closeWalk } = useShell().walk;
  return (
    walk &&
    (walk.app === null ? (
      <ClientOnboarding onClose={closeWalk} />
    ) : walkApp ? (
      <AppOnboarding app={walkApp} onClose={closeWalk} />
    ) : null)
  );
}
